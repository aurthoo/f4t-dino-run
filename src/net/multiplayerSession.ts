import type { Free4TalkParticipant } from "../store/free4talkStore";
import {
  applyAction,
  assignGuest,
  createLobby,
  createSnapshot,
  parseSnapshot,
  releasePlayer,
  stepRound,
  type ClientAction,
  type MultiWorld,
  type Snapshot,
} from "../utils/multiplayerRun";

export type SessionStatus =
  | "connecting"
  | "lobby"
  | "playing"
  | "paused"
  | "over"
  | "host-lost"
  | "error";

interface SessionOptions {
  me: Free4TalkParticipant;
  getRemote: () => Free4TalkParticipant[];
  send: (to: string | string[], data: unknown) => void;
  sendParent: (data: unknown) => void;
  onSnapshot: (snapshot: Snapshot) => void;
  onStatus: (status: SessionStatus) => void;
  now?: () => number;
  publishIntervalMs?: number;
}

interface QueuedAction {
  playerId: string;
  action: ClientAction;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAction(value: unknown): ClientAction | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case "ready":
      return typeof value.ready === "boolean"
        ? { type: "ready", ready: value.ready }
        : null;
    case "start":
      return { type: "start" };
    case "jump":
      return { type: "jump" };
    case "duck":
      return typeof value.down === "boolean"
        ? { type: "duck", down: value.down }
        : null;
    case "return-to-lobby":
      return { type: "return-to-lobby" };
    default:
      return null;
  }
}

export class MultiplayerSession {
  private readonly me: Free4TalkParticipant;
  private readonly getRemote: () => Free4TalkParticipant[];
  private readonly send: (to: string | string[], data: unknown) => void;
  private readonly sendParent: (data: unknown) => void;
  private readonly onSnapshot: (snapshot: Snapshot) => void;
  private readonly onStatus: (status: SessionStatus) => void;
  private readonly now: () => number;
  private readonly publishIntervalMs: number;

  private remote: Free4TalkParticipant[] = [];
  private world: MultiWorld | null = null;
  private lastSnapshot: Snapshot | null = null;
  private lastApplied: { epoch: number; revision: number } | null = null;
  private ownerId: string | null = null;
  private queue: QueuedAction[] = [];
  private status: SessionStatus = "connecting";
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private lastPublish = 0;
  private running = false;
  private parentReady = false;
  private readyRetry: ReturnType<typeof setTimeout> | null = null;
  private pausedByUser = false;
  private pausedByMinimize = false;
  private lastResync = Number.NEGATIVE_INFINITY;
  private disposed = false;

  constructor(options: SessionOptions) {
    this.me = options.me;
    this.getRemote = options.getRemote;
    this.send = options.send;
    this.sendParent = options.sendParent;
    this.onSnapshot = options.onSnapshot;
    this.onStatus = options.onStatus;
    this.now = options.now ?? Date.now;
    this.publishIntervalMs = options.publishIntervalMs ?? 33;
    this.remote = options.getRemote();

    if (this.me.role === "OWNER") {
      this.world = createLobby(
        this.me.id,
        this.getRemote()
          .filter((participant) => participant.role === "GUEST")
          .map((participant) => participant.id),
      );
      this.publishNow();
    } else {
      this.syncGuestRoster();
    }
  }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastTick = this.now();
    this.sendParent({ cmd: "READY" });

    this.readyRetry = setTimeout(() => {
      if (!this.parentReady && !this.disposed) {
        this.sendParent({ cmd: "READY" });
      }
    }, 1500);

    if (this.world) {
      this.tickTimer = setInterval(() => {
        if (this.disposed || !this.running) return;
        const now = this.now();
        const dt = Math.min((now - this.lastTick) / 1000, 0.25);
        this.lastTick = now;
        if (this.world) this.tick(dt);
      }, 1000 / 60);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.running = false;
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
    if (this.readyRetry) clearTimeout(this.readyRetry);
    this.readyRetry = null;
  }

  setMe(me: Free4TalkParticipant): void {
    if (me.id === this.me.id && me.role === this.me.role) return;
    // Identity is stable for an app session. If it changes, reset to a fresh
    // lobby rather than inheriting seats or scores.
    this.world = null;
    this.lastSnapshot = null;
    this.lastApplied = null;
    this.ownerId = null;
    this.queue = [];
    if (me.role === "OWNER") {
      this.world = createLobby(me.id, []);
      this.publishNow();
    } else {
      this.syncGuestRoster();
    }
  }

  setRemote(remote: Free4TalkParticipant[]): void {
    this.remote = remote;
    if (this.world) this.syncOwnerRoster();
    else this.syncGuestRoster();
  }

  setDisplayMode(mode: "NORMAL" | "MINIMIZED"): void {
    if (!this.world) return;

    if (mode === "MINIMIZED") {
      if (this.world.phase === "playing") {
        this.world.phase = "paused";
        this.pausedByUser = false;
        this.pausedByMinimize = true;
        this.world.revision += 1;
        this.publishNow();
      }
      return;
    }

    if (this.pausedByMinimize && !this.pausedByUser && this.world.phase === "paused") {
      this.world.phase = "playing";
      this.pausedByMinimize = false;
      this.world.revision += 1;
      this.publishNow();
    }
  }

  togglePause(): void {
    if (!this.world) return;
    if (this.world.phase === "playing") {
      this.world.phase = "paused";
      this.pausedByUser = true;
      this.pausedByMinimize = false;
      this.world.revision += 1;
      this.publishNow();
    } else if (this.world.phase === "paused" && this.pausedByUser) {
      this.world.phase = "playing";
      this.pausedByUser = false;
      this.world.revision += 1;
      this.publishNow();
    }
  }

  handleMessage(from: string, data: unknown): void {
    if (this.world) {
      if (isRecord(data) && data.type === "resync") {
        this.publishNow();
        return;
      }
      const action = parseAction(data);
      if (action) this.queue.push({ playerId: from, action });
      return;
    }

    if (from !== this.ownerId) return;
    if (isRecord(data) && data.type === "snapshot") {
      const snapshot = parseSnapshot(data);
      if (snapshot) {
        this.applyGuestSnapshot(snapshot);
      } else if (this.now() - this.lastResync >= 1000) {
        this.lastResync = this.now();
        this.sendResync();
      }
      return;
    }
  }

  handleParentReady(): void {
    this.parentReady = true;
    if (this.readyRetry) {
      clearTimeout(this.readyRetry);
      this.readyRetry = null;
    }
    if (this.world) {
      if (this.world.phase === "lobby" || this.world.phase === "over") {
        this.publishNow();
      }
    } else {
      this.sendResync();
    }
  }

  sendAction(action: ClientAction): void {
    if (this.world) {
      this.queue.push({ playerId: this.me.id, action });
      return;
    }
    if (this.ownerId) this.send([this.ownerId], action);
  }

  sendResync(): void {
    if (this.ownerId) this.send([this.ownerId], { type: "resync" });
  }

  getWorld(): MultiWorld | null {
    return this.world;
  }

  getSnapshot(): Snapshot | null {
    return this.lastSnapshot;
  }

  getStatus(): SessionStatus {
    return this.status;
  }

  tick(dtSeconds: number): void {
    if (!this.world || this.disposed) return;

    let dirty = false;
    while (this.queue.length > 0) {
      const queued = this.queue.shift()!;
      const result = applyAction(this.world, queued.playerId, queued.action);
      if (result.ok) dirty = true;
    }

    if (this.world.phase === "playing") {
      stepRound(this.world, dtSeconds);
      // Keep publishing while playing; the cadence coalesces the frames.
      dirty = true;
    }

    if (dirty && this.world.phase !== "paused") this.publishMaybe();
  }

  private publishMaybe(): void {
    if (this.world && this.now() - this.lastPublish >= this.publishIntervalMs) {
      this.publishNow();
    }
  }

  publishNow(): void {
    if (!this.world) return;
    const snapshot = createSnapshot(this.world);
    this.lastSnapshot = snapshot;
    this.lastPublish = this.now();
    this.onSnapshot(snapshot);
    if (this.status !== this.world.phase) {
      this.status = this.world.phase;
      this.onStatus(this.status);
    }

    const others = this.remote
      .filter((participant) => participant.id !== this.me.id)
      .map((participant) => participant.id);
    if (others.length > 0) this.send(others, snapshot);
  }

  private syncOwnerRoster(): void {
    if (!this.world) return;
    const remoteIds = new Set(
      this.remote
        .filter((participant) => participant.id !== this.me.id)
        .map((participant) => participant.id),
    );
    let changed = false;

    for (const seat of [0, 1] as const) {
      const seatedId = this.world.seats[seat];
      if (seatedId && seatedId !== this.me.id && !remoteIds.has(seatedId)) {
        releasePlayer(this.world, seatedId);
        changed = true;
      }
    }

    if (this.world.phase === "lobby") {
      for (const participant of this.remote) {
        if (participant.id === this.me.id) continue;
        if (!this.world.players[participant.id] && assignGuest(this.world, participant.id)) {
          changed = true;
        }
      }
    }

    if (changed) this.publishNow();
  }

  private syncGuestRoster(): void {
    const owners = this.remote.filter((participant) => participant.role === "OWNER");

    if (owners.length === 0) {
      if (this.ownerId !== null) {
        this.ownerId = null;
        this.lastSnapshot = null;
        this.lastApplied = null;
        this.setStatus("host-lost");
      }
      return;
    }

    if (owners.length > 1) {
      this.setStatus("error");
      return;
    }

    const nextOwnerId = owners[0]!.id;
    if (nextOwnerId !== this.ownerId) {
      this.ownerId = nextOwnerId;
      this.lastSnapshot = null;
      this.lastApplied = null;
      this.setStatus("connecting");
    }
    if (this.lastSnapshot === null) this.sendResync();
  }

  private applyGuestSnapshot(snapshot: Snapshot): void {
    if (
      this.lastApplied &&
      snapshot.epoch < this.lastApplied.epoch
    ) {
      return;
    }
    if (
      this.lastApplied &&
      snapshot.epoch === this.lastApplied.epoch &&
      snapshot.revision <= this.lastApplied.revision
    ) {
      return;
    }

    this.lastSnapshot = snapshot;
    this.lastApplied = { epoch: snapshot.epoch, revision: snapshot.revision };
    this.status = snapshot.phase;
    this.onStatus(snapshot.phase);
    this.onSnapshot(snapshot);
  }

  private setStatus(status: SessionStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatus(status);
  }
}