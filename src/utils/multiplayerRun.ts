import {
  createWorld,
  jump,
  setDuck,
  speedFor,
  step,
  type Cloud,
  type DinoEvent,
  type DinoWorld,
  type Obstacle,
} from "./dinoRun";

export const LANE_W = 240;
export const LANE_DINO_X = 40;
export const ROUND_TARGET = 500;
export const MULTIPLAYER_PROTOCOL_VERSION = 1;

export type MultiPhase = "lobby" | "playing" | "paused" | "over" | "host-lost";

export interface PlayerState {
  seat: 0 | 1;
  ready: boolean;
  alive: boolean;
  score: number;
  best: number;
}

export interface RoundResult {
  winnerId: string | "draw";
  reason: "target" | "both-down" | "opponent-left";
  scores: Record<string, number>;
}

export interface MultiWorld {
  phase: MultiPhase;
  epoch: number;
  revision: number;
  seats: [string | null, string | null];
  players: Record<string, PlayerState>;
  lanes: [DinoWorld, DinoWorld];
  target: number;
  result: RoundResult | null;
}

export type ClientAction =
  | { type: "ready"; ready: boolean }
  | { type: "start" }
  | { type: "jump" }
  | { type: "duck"; down: boolean }
  | { type: "return-to-lobby" };

export type AppliedAction =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "not-player"
        | "wrong-phase"
        | "not-ready"
        | "spectator"
        | "dead"
        | "not-owner"
        | "missing-seat";
    };

export interface MultiEvent {
  playerId: string;
  type: DinoEvent["type"];
}

export interface StepResult {
  events: MultiEvent[];
  ended: boolean;
  result: RoundResult | null;
}

export interface Snapshot {
  type: "snapshot";
  protocolVersion: number;
  epoch: number;
  revision: number;
  phase: MultiPhase;
  seats: [string | null, string | null];
  players: Record<string, PlayerState>;
  lanes: [DinoWorld, DinoWorld];
  target: number;
  result: RoundResult | null;
}

function createIdleLane(): DinoWorld {
  const lane = createWorld(0, LANE_W);
  lane.dino.x = LANE_DINO_X;
  lane.phase = "ready";
  return lane;
}

function createPlayingLane(best: number): DinoWorld {
  const lane = createWorld(best, LANE_W);
  lane.dino.x = LANE_DINO_X;
  lane.phase = "playing";
  return lane;
}

function scoreMap(world: MultiWorld): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const id of Object.keys(world.players)) scores[id] = world.players[id]!.score;
  return scores;
}

export function createLobby(ownerId: string, guestIds: string[] = []): MultiWorld {
  const players: Record<string, PlayerState> = {
    [ownerId]: { seat: 0, ready: false, alive: false, score: 0, best: 0 },
  };
  const seats: [string | null, string | null] = [ownerId, null];

  const firstGuest = guestIds.find((id) => id !== ownerId);
  if (firstGuest) {
    seats[1] = firstGuest;
    players[firstGuest] = {
      seat: 1,
      ready: false,
      alive: false,
      score: 0,
      best: 0,
    };
  }

  return {
    phase: "lobby",
    epoch: 0,
    revision: 0,
    seats,
    players,
    lanes: [createIdleLane(), createIdleLane()],
    target: ROUND_TARGET,
    result: null,
  };
}

export function assignGuest(world: MultiWorld, guestId: string): boolean {
  if (world.phase !== "lobby") return false;
  if (world.seats[1] !== null) return false;
  if (guestId === world.seats[0]) return false;
  if (world.players[guestId]) return false;

  world.seats[1] = guestId;
  world.players[guestId] = {
    seat: 1,
    ready: false,
    alive: false,
    score: 0,
    best: 0,
  };
  world.revision += 1;
  return true;
}

export function releasePlayer(world: MultiWorld, playerId: string): void {
  const player = world.players[playerId];
  if (!player) return;

  if (world.phase === "lobby") {
    if (world.seats[player.seat] === playerId) world.seats[player.seat] = null;
    delete world.players[playerId];
    world.revision += 1;
    return;
  }

  if (world.phase === "playing" || world.phase === "paused") {
    const otherId = world.seats[0] === playerId ? world.seats[1] : world.seats[0];
    const other = otherId ? world.players[otherId] : undefined;
    const winnerId = other && other.alive && otherId ? otherId : "draw";
    world.result = {
      winnerId,
      reason: "opponent-left",
      scores: scoreMap(world),
    };
    world.phase = "over";
    if (world.seats[player.seat] === playerId) world.seats[player.seat] = null;
    delete world.players[playerId];
    world.revision += 1;
  }
}

export function setReady(
  world: MultiWorld,
  playerId: string,
  ready: boolean,
): boolean {
  const player = world.players[playerId];
  if (!player || world.phase !== "lobby") return false;
  if (world.seats[player.seat] !== playerId) return false;
  player.ready = ready;
  world.revision += 1;
  return true;
}

export function startRound(
  world: MultiWorld,
): { ok: true } | { ok: false; reason: string } {
  if (world.phase !== "lobby" && world.phase !== "over") {
    return { ok: false, reason: "wrong-phase" };
  }

  const [ownerId, guestId] = world.seats;
  if (!ownerId || !guestId) return { ok: false, reason: "missing-seat" };

  const owner = world.players[ownerId];
  const guest = world.players[guestId];
  if (!owner || !guest) return { ok: false, reason: "missing-seat" };

  if (world.phase === "lobby" && (!owner.ready || !guest.ready)) {
    return { ok: false, reason: "waiting-for-ready" };
  }

  world.epoch += 1;
  world.revision = 0;
  world.phase = "playing";
  world.result = null;

  world.players[ownerId] = {
    seat: 0,
    ready: false,
    alive: true,
    score: 0,
    best: owner.best,
  };
  world.players[guestId] = {
    seat: 1,
    ready: false,
    alive: true,
    score: 0,
    best: guest.best,
  };
  world.lanes[0] = createPlayingLane(owner.best);
  world.lanes[1] = createPlayingLane(guest.best);

  return { ok: true };
}

export function returnToLobby(
  world: MultiWorld,
  playerId: string,
): boolean {
  if (playerId !== world.seats[0]) return false;
  if (world.phase !== "over") return false;

  const ownerBest = world.players[playerId]?.best ?? 0;
  world.phase = "lobby";
  world.epoch += 1;
  world.revision = 0;
  world.seats = [playerId, null];
  world.players = {
    [playerId]: {
      seat: 0,
      ready: false,
      alive: false,
      score: 0,
      best: ownerBest,
    },
  };
  world.lanes = [createIdleLane(), createIdleLane()];
  world.result = null;
  return true;
}

type StartFailureReason = "not-ready" | "missing-seat" | "wrong-phase";

function reasonForStart(reason: string): StartFailureReason {
  switch (reason) {
    case "waiting-for-ready":
      return "not-ready";
    case "missing-seat":
      return "missing-seat";
    case "wrong-phase":
      return "wrong-phase";
    default:
      return "wrong-phase";
  }
}

export function applyAction(
  world: MultiWorld,
  playerId: string,
  action: ClientAction,
): AppliedAction {
  const player = world.players[playerId];
  if (!player) return { ok: false, reason: "not-player" };

  const isOwner = playerId === world.seats[0];

  switch (action.type) {
    case "ready":
      if (world.phase !== "lobby") return { ok: false, reason: "wrong-phase" };
      if (!setReady(world, playerId, action.ready)) {
        return { ok: false, reason: "not-player" };
      }
      return { ok: true };

    case "start": {
      if (!isOwner) return { ok: false, reason: "not-owner" };
      const result = startRound(world);
      return result.ok ? { ok: true } : { ok: false, reason: reasonForStart(result.reason) };
    }

    case "return-to-lobby": {
      if (!isOwner) return { ok: false, reason: "not-owner" };
      if (!returnToLobby(world, playerId)) {
        return { ok: false, reason: "wrong-phase" };
      }
      return { ok: true };
    }

    case "jump": {
      if (world.phase !== "playing") return { ok: false, reason: "wrong-phase" };
      if (!player.alive) return { ok: false, reason: "dead" };
      const lane = world.lanes[player.seat];
      if (lane.phase !== "playing") return { ok: false, reason: "dead" };
      jump(lane);
      return { ok: true };
    }

    case "duck": {
      if (world.phase !== "playing") return { ok: false, reason: "wrong-phase" };
      if (!player.alive) return { ok: false, reason: "dead" };
      const lane = world.lanes[player.seat];
      if (lane.phase !== "playing") return { ok: false, reason: "dead" };
      setDuck(lane, action.down);
      return { ok: true };
    }
  }
}

export function stepRound(world: MultiWorld, dt: number): StepResult {
  if (world.phase !== "playing") {
    return { events: [], ended: false, result: null };
  }

  // Every simulation tick changes the world (distance/speed/obstacles), so the
  // revision must advance even when the round does not end. Guests reject
  // snapshots that reuse a revision, or they would freeze on an older state.
  world.revision += 1;

  const events: MultiEvent[] = [];
  const activeSeats = [0, 1].filter((seat) => {
    const id = world.seats[seat];
    const player = id ? world.players[id] : undefined;
    return Boolean(id && player?.alive && world.lanes[seat].phase === "playing");
  });

  if (activeSeats.length === 0) {
    world.phase = "over";
    world.result = {
      winnerId: "draw",
      reason: "both-down",
      scores: scoreMap(world),
    };
    return { events, ended: true, result: world.result };
  }

  const sharedSpeed = speedFor(
    Math.max(...activeSeats.map((seat) => world.players[world.seats[seat]!]!.score)),
  );

  for (const seat of activeSeats) {
    const id = world.seats[seat]!;
    const lane = world.lanes[seat];
    const player = world.players[id]!;
    lane.speed = sharedSpeed;
    const { events: laneEvents, result } = step(lane, dt, { duck: lane.duckHeld });
    for (const event of laneEvents) events.push({ playerId: id, type: event.type });

    player.score = lane.score;
    player.best = lane.best;

    if (result) {
      player.alive = false;
      lane.phase = "over";
    }
  }

  const aliveScores = [0, 1]
    .map((seat) => {
      const id = world.seats[seat];
      const player = id ? world.players[id] : undefined;
      return player?.alive ? player.score : Number.NEGATIVE_INFINITY;
    })
    .filter((score) => score !== Number.NEGATIVE_INFINITY);
  const nextSpeed = speedFor(aliveScores.length ? Math.max(...aliveScores) : 0);
  world.lanes[0].speed = nextSpeed;
  world.lanes[1].speed = nextSpeed;

  const aliveNow = [0, 1]
    .map((seat) => {
      const id = world.seats[seat];
      const player = id ? world.players[id] : undefined;
      return id && player ? { id, player } : null;
    })
    .filter((entry): entry is { id: string; player: PlayerState } =>
      Boolean(entry?.player.alive),
    );

  const reached = aliveNow.find((entry) => entry.player.score >= world.target);
  if (reached) {
    world.phase = "over";
    world.result = {
      winnerId: reached.id,
      reason: "target",
      scores: scoreMap(world),
    };
    return { events, ended: true, result: world.result };
  }

  if (aliveNow.length === 0) {
    const ranked = [0, 1]
      .map((seat) => {
        const id = world.seats[seat];
        const player = id ? world.players[id] : undefined;
        return id && player ? { id, player } : null;
      })
      .filter((entry): entry is { id: string; player: PlayerState } =>
        Boolean(entry),
      )
      .sort((a, b) => b.player.score - a.player.score);

    world.phase = "over";
    world.result = {
      winnerId:
        ranked.length === 2 && ranked[0]!.player.score === ranked[1]!.player.score
          ? "draw"
          : (ranked[0]?.id ?? "draw"),
      reason: "both-down",
      scores: scoreMap(world),
    };
    return { events, ended: true, result: world.result };
  }

  return { events, ended: false, result: null };
}

export function createSnapshot(world: MultiWorld): Snapshot {
  return {
    type: "snapshot",
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    epoch: world.epoch,
    revision: world.revision,
    phase: world.phase,
    seats: [world.seats[0], world.seats[1]],
    players: structuredClone(world.players),
    lanes: [structuredClone(world.lanes[0]), structuredClone(world.lanes[1])],
    target: world.target,
    result: world.result
      ? { ...world.result, scores: { ...world.result.scores } }
      : null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function parseDino(value: unknown): DinoWorld["dino"] | null {
  if (!isRecord(value)) return null;
  const { x, y, vy, onGround, ducking } = value;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(vy)) return null;
  if (typeof onGround !== "boolean" || typeof ducking !== "boolean") return null;
  return { x, y, vy, onGround, ducking };
}

function parseObstacle(value: unknown): Obstacle | null {
  if (!isRecord(value)) return null;
  if (value.kind !== "bird" && value.kind !== "cactus") return null;
  const { x, y, w, h, wing } = value;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(w) || !isFiniteNumber(h) || !isFiniteNumber(wing)) {
    return null;
  }
  if (w <= 0 || h <= 0) return null;

  if (value.kind === "bird") {
    return { kind: "bird", x, y, w, h, wing };
  }

  const rawN = value.n;
  const rawOw = value.ow;
  const rawBig = value.big;
  if (
    (rawN !== undefined &&
      (typeof rawN !== "number" ||
        !Number.isInteger(rawN) ||
        rawN < 1 ||
        rawN > 4)) ||
    (rawOw !== undefined &&
      (typeof rawOw !== "number" || !isFiniteNumber(rawOw) || rawOw <= 0)) ||
    (rawBig !== undefined && typeof rawBig !== "boolean")
  ) {
    return null;
  }
  const n = typeof rawN === "number" ? rawN : 1;
  const ow = typeof rawOw === "number" ? rawOw : 16;
  const big = typeof rawBig === "boolean" ? rawBig : false;
  return { kind: "cactus", x, y, w, h, wing, n, ow, big };
}

function parseCloud(value: unknown): Cloud | null {
  if (!isRecord(value)) return null;
  const { x, y, s } = value;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(s) || s <= 0) {
    return null;
  }
  return { x, y, s };
}

function parseLane(value: unknown): DinoWorld | null {
  if (!isRecord(value)) return null;
  if (value.width !== LANE_W) return null;

  const phase = value.phase;
  if (
    phase !== "ready" &&
    phase !== "playing" &&
    phase !== "paused" &&
    phase !== "over"
  ) {
    return null;
  }

  const dino = parseDino(value.dino);
  const obstacles = Array.isArray(value.obstacles)
    ? value.obstacles.map(parseObstacle)
    : null;
  const clouds = Array.isArray(value.clouds)
    ? value.clouds.map(parseCloud)
    : null;

  if (
    !dino ||
    !obstacles ||
    !clouds ||
    obstacles.some((obstacle) => obstacle === null) ||
    clouds.some((cloud) => cloud === null)
  ) {
    return null;
  }

  const { speed, distance, score, best, legT, groundOff, shake, flashT, milestone } =
    value;
  if (
    !isFiniteNumber(speed) ||
    !isFiniteNumber(distance) ||
    !isFiniteNumber(score) ||
    !isFiniteNumber(best) ||
    !isFiniteNumber(legT) ||
    !isFiniteNumber(groundOff) ||
    !isFiniteNumber(shake) ||
    !isFiniteNumber(flashT) ||
    !isFiniteNumber(milestone)
  ) {
    return null;
  }
  if (score < 0 || best < 0) return null;

  const spawnT = value.spawnT;
  const spawnGap = value.spawnGap;
  const duckHeld = value.duckHeld;
  const frames = value.frames;
  if (
    (spawnT !== undefined && !isFiniteNumber(spawnT)) ||
    (
      spawnGap !== undefined &&
      (typeof spawnGap !== "number" ||
        (!Number.isFinite(spawnGap) && spawnGap !== Infinity))
    ) ||
    typeof duckHeld !== "boolean" ||
    (frames !== undefined && (!isFiniteNumber(frames) || !Number.isInteger(frames)))
  ) {
    return null;
  }

  return {
    width: LANE_W,
    phase,
    dino,
    obstacles: obstacles as Obstacle[],
    clouds: clouds as Cloud[],
    speed,
    distance,
    score,
    best,
    spawnT: spawnT ?? 0,
    spawnGap: spawnGap ?? 0,
    legT,
    groundOff,
    shake,
    flashT,
    milestone,
    duckHeld: duckHeld as boolean,
    frames: frames ?? 0,
  };
}

function parsePlayer(value: unknown): PlayerState | null {
  if (!isRecord(value)) return null;
  if (value.seat !== 0 && value.seat !== 1) return null;
  if (typeof value.ready !== "boolean" || typeof value.alive !== "boolean") {
    return null;
  }
  if (!isFiniteNumber(value.score) || !isFiniteNumber(value.best)) return null;
  if (value.score < 0 || value.best < 0) return null;
  return {
    seat: value.seat,
    ready: value.ready,
    alive: value.alive,
    score: value.score,
    best: value.best,
  };
}

export function parseSnapshot(value: unknown): Snapshot | null {
  if (!isRecord(value)) return null;
  if (value.type !== "snapshot") return null;
  if (value.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION) return null;
  if (!isFiniteNumber(value.epoch) || !isFiniteNumber(value.revision)) return null;
  if (value.epoch < 0 || value.revision < 0) return null;

  const phase = value.phase;
  if (
    phase !== "lobby" &&
    phase !== "playing" &&
    phase !== "paused" &&
    phase !== "over" &&
    phase !== "host-lost"
  ) {
    return null;
  }

  if (!Array.isArray(value.seats) || value.seats.length !== 2) return null;
  if (!value.seats.every((id) => id === null || isNonEmptyString(id))) {
    return null;
  }
  const seats: [string | null, string | null] = [value.seats[0] as string | null, value.seats[1] as string | null];

  if (!isRecord(value.players)) return null;
  const players: Record<string, PlayerState> = {};
  for (const [id, raw] of Object.entries(value.players)) {
    if (!isNonEmptyString(id)) return null;
    const player = parsePlayer(raw);
    if (!player) return null;
    players[id] = player;
  }

  for (let seat = 0; seat < 2; seat += 1) {
    const id = seats[seat];
    if (id === null) continue;
    const player = players[id];
    if (!player || player.seat !== seat) return null;
  }
  for (const [id, player] of Object.entries(players)) {
    if (seats[player.seat] !== id) return null;
  }

  if (!Array.isArray(value.lanes) || value.lanes.length !== 2) return null;
  const lanes = value.lanes.map(parseLane);
  if (lanes.some((lane) => lane === null)) return null;

  if (!isFiniteNumber(value.target) || value.target <= 0) return null;

  let result: RoundResult | null = null;
  if (value.result !== null && value.result !== undefined) {
    if (!isRecord(value.result)) return null;
    const winnerId = value.result.winnerId;
    if (winnerId !== "draw" && !isNonEmptyString(winnerId)) return null;
    if (
      value.result.reason !== "target" &&
      value.result.reason !== "both-down" &&
      value.result.reason !== "opponent-left"
    ) {
      return null;
    }
    if (!isRecord(value.result.scores)) return null;
    const scores: Record<string, number> = {};
    for (const [id, raw] of Object.entries(value.result.scores)) {
      if (!isNonEmptyString(id) || !isFiniteNumber(raw) || raw < 0) return null;
      scores[id] = raw;
    }
    result = {
      winnerId: winnerId as string | "draw",
      reason: value.result.reason as RoundResult["reason"],
      scores,
    };
  }

  return {
    type: "snapshot",
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    epoch: value.epoch,
    revision: value.revision,
    phase,
    seats,
    players,
    lanes: lanes as [DinoWorld, DinoWorld],
    target: value.target,
    result,
  };
}