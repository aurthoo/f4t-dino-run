import { describe, expect, test } from "vitest";
import { MultiplayerSession } from "../src/net/multiplayerSession";
import type { Free4TalkParticipant } from "../src/store/free4talkStore";
import type { Snapshot } from "../src/utils/multiplayerRun";

const ownerMe: Free4TalkParticipant = { id: "owner", role: "OWNER" };
const guestMe: Free4TalkParticipant = { id: "guest", role: "GUEST" };
const spectatorMe: Free4TalkParticipant = { id: "spectator", role: "GUEST" };

interface Room {
  sessions: Map<string, MultiplayerSession>;
  sent: Array<{ from: string; to: string; data: unknown }>;
  get: (id: string) => MultiplayerSession;
  setRemote: (id: string, remote: Free4TalkParticipant[]) => void;
}

function createRoom(participants: Free4TalkParticipant[]): Room {
  const sessions = new Map<string, MultiplayerSession>();
  const rosters = new Map<string, Free4TalkParticipant[]>();
  const sent: Array<{ from: string; to: string; data: unknown }> = [];
  const clock = 1000;

  for (const participant of participants) {
    rosters.set(
      participant.id,
      participants.filter((other) => other.id !== participant.id),
    );
  }

  const relay = (from: string, to: string, data: unknown) => {
    sent.push({ from, to, data });
    sessions.get(to)?.handleMessage(from, data);
  };

  const make = (me: Free4TalkParticipant) => {
    const session = new MultiplayerSession({
      me,
      getRemote: () => rosters.get(me.id) ?? [],
      send: (to, data) => {
        for (const recipient of Array.isArray(to) ? to : [to]) {
          relay(me.id, recipient, data);
        }
      },
      sendParent: () => {},
      onSnapshot: () => {},
      onStatus: () => {},
      now: () => clock,
      publishIntervalMs: 0,
    });
    return session;
  };

  // Guests first so the owner's lobby snapshot reaches them.
  for (const participant of participants) {
    if (participant.role !== "OWNER") sessions.set(participant.id, make(participant));
  }
  const owner = participants.find((participant) => participant.role === "OWNER")!;
  sessions.set(owner.id, make(owner));

  return {
    sessions,
    sent,
    get: (id) => {
      const session = sessions.get(id);
      if (!session) throw new Error(`missing session ${id}`);
      return session;
    },
    setRemote: (id, remote) => {
      rosters.set(id, remote);
      sessions.get(id)?.setRemote(remote);
    },
  };
}

function startGame(room: Room): void {
  const owner = room.get("owner");
  owner.sendAction({ type: "ready", ready: true });
  room.get("guest").sendAction({ type: "ready", ready: true });
  owner.tick(1 / 60);
  owner.sendAction({ type: "start" });
  owner.tick(1 / 60);
}

function run(session: MultiplayerSession, seconds: number): void {
  const tickLength = 1 / 60;
  const count = Math.max(1, Math.ceil(seconds / tickLength));
  for (let i = 0; i < count; i += 1) session.tick(tickLength);
}

describe("multiplayer session", () => {
  test("owner lobby reaches the guest with seats and players", () => {
    const room = createRoom([ownerMe, guestMe]);
    const owner = room.get("owner");
    const guest = room.get("guest");

    expect(owner.getSnapshot()?.phase).toBe("lobby");
    const guestSnapshot = guest.getSnapshot();
    expect(guestSnapshot?.phase).toBe("lobby");
    expect(guestSnapshot?.seats).toEqual(["owner", "guest"]);
    expect(guestSnapshot?.players.guest.seat).toBe(1);
    expect(guestSnapshot?.players.guest.ready).toBe(false);
  });

  test("both ready and owner start produce a synchronized playing session", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);

    const owner = room.get("owner").getSnapshot()!;
    const guest = room.get("guest").getSnapshot()!;
    expect(owner.phase).toBe("playing");
    expect(guest.phase).toBe("playing");
    expect(owner.players.owner.alive).toBe(true);
    expect(owner.players.guest.alive).toBe(true);
    expect(owner.lanes[0].speed).toBe(owner.lanes[1].speed);

    run(room.get("owner"), 3);

    const afterOwner = room.get("owner").getSnapshot()!;
    const afterGuest = room.get("guest").getSnapshot()!;
    expect(afterOwner.players.owner.score).toBeGreaterThan(0);
    expect(afterGuest.players.guest.score).toBe(afterOwner.players.guest.score);
    expect(afterGuest.players.owner.score).toBe(afterOwner.players.owner.score);
  });

  test("guest jump and duck affect only the guest lane", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);
    const owner = room.get("owner");

    room.get("guest").sendAction({ type: "jump" });
    owner.tick(1 / 60);
    const jumped = owner.getSnapshot()!;
    expect(jumped.lanes[1].dino.vy).toBeLessThan(-10);
    expect(jumped.lanes[0].dino.vy).toBeGreaterThan(-1);

    room.get("guest").sendAction({ type: "duck", down: true });
    owner.tick(1 / 60);
    const ducked = owner.getSnapshot()!;
    expect(ducked.lanes[1].duckHeld).toBe(true);
    expect(ducked.lanes[0].duckHeld).toBe(false);

    owner.sendAction({ type: "jump" });
    owner.tick(1 / 60);
    const ownerJumped = owner.getSnapshot()!;
    expect(ownerJumped.lanes[0].dino.vy).toBeLessThan(-10);
  });

  test("a third participant is a spectator and cannot act", () => {
    const room = createRoom([ownerMe, guestMe, spectatorMe]);
    startGame(room);

    const spectator = room.get("spectator");
    expect(spectator.getSnapshot()?.players.spectator).toBeUndefined();
    expect(spectator.getSnapshot()?.seats).toEqual(["owner", "guest"]);

    spectator.sendAction({ type: "ready", ready: true });
    spectator.sendAction({ type: "start" });
    spectator.sendAction({ type: "jump" });
    room.get("owner").tick(1 / 60);

    const ownerSnapshot = room.get("owner").getSnapshot()!;
    expect(Object.keys(ownerSnapshot.players).sort()).toEqual(["guest", "owner"]);
    expect(ownerSnapshot.phase).toBe("playing");
    expect(ownerSnapshot.result).toBeNull();
  });

  test("stale snapshots are ignored and invalid snapshots request a resync", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);
    const owner = room.get("owner");
    const guest = room.get("guest");
    const current = guest.getSnapshot()!;

    const older: Snapshot = {
      ...current,
      revision: Math.max(0, current.revision - 100),
    };
    guest.handleMessage("owner", older);
    expect(guest.getSnapshot()?.revision).toBe(current.revision);

    const invalid: Snapshot = {
      ...current,
      phase: "bogus" as Snapshot["phase"],
    };
    const before = room.sent.length;
    guest.handleMessage("owner", invalid);

    const resyncMessages = room.sent.slice(before).filter(
      (message) =>
        message.to === "owner" &&
        typeof message.data === "object" &&
        message.data !== null &&
        (message.data as { type?: string }).type === "resync",
    );
    expect(resyncMessages).toHaveLength(1);

    owner.tick(1 / 60);
    expect(guest.getSnapshot()?.phase).toBe("playing");
  });

  test("losing the owner marks the guest host-lost, and a new owner requests a resync", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);
    const guest = room.get("guest");

    room.setRemote("guest", []);
    expect(guest.getStatus()).toBe("host-lost");
    expect(guest.getSnapshot()).toBeNull();

    const owner2: Free4TalkParticipant = { id: "owner2", role: "OWNER" };
    room.setRemote("guest", [owner2]);
    expect(guest.getStatus()).toBe("connecting");
    const resync = room.sent
      .slice()
      .reverse()
      .find(
        (message) =>
          message.to === "owner2" &&
          typeof message.data === "object" &&
          message.data !== null &&
          (message.data as { type?: string }).type === "resync",
      );
    expect(resync).toBeDefined();
  });

  test("lobby guests take the open seat, but mid-game newcomers do not", () => {
    const room = createRoom([ownerMe, guestMe]);
    const owner = room.get("owner");

    room.setRemote("owner", []);
    expect(owner.getSnapshot()?.seats[1]).toBeNull();

    room.setRemote("owner", [guestMe]);
    expect(owner.getSnapshot()?.seats).toEqual(["owner", "guest"]);
    expect(owner.getSnapshot()?.players.guest.seat).toBe(1);

    startGame(room);
    const spectator: Free4TalkParticipant = { id: "spectator", role: "GUEST" };
    room.setRemote("owner", [guestMe, spectator]);
    const snapshot = owner.getSnapshot()!;
    expect(snapshot.players.spectator).toBeUndefined();
    expect(snapshot.seats).toEqual(["owner", "guest"]);
  });

  test("owner pause freezes play and minimize pause resumes on NORMAL", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);
    const owner = room.get("owner");

    const world = owner.getWorld()!;
    for (const lane of world.lanes) {
      lane.obstacles.length = 0;
      lane.spawnGap = Number.POSITIVE_INFINITY;
    }

    run(owner, 3);
    const before = owner.getSnapshot()!;
    owner.togglePause();
    expect(owner.getSnapshot()?.phase).toBe("paused");
    run(owner, 0.2);
    const paused = owner.getSnapshot()!;
    expect(paused.players.owner.score).toBe(before.players.owner.score);
    expect(paused.lanes[0].distance).toBe(before.lanes[0].distance);
    expect(paused.revision).toBeGreaterThan(before.revision);
    const guestPaused = room.get("guest").getSnapshot()!;
    expect(guestPaused.phase).toBe("paused");
    expect(guestPaused.revision).toBeGreaterThanOrEqual(paused.revision);

    owner.togglePause();
    expect(owner.getSnapshot()?.phase).toBe("playing");
    run(owner, 3);
    expect(owner.getSnapshot()?.players.owner.score).toBeGreaterThan(
      before.players.owner.score,
    );

    owner.setDisplayMode("MINIMIZED");
    expect(owner.getSnapshot()?.phase).toBe("paused");
    const minimizedScore = owner.getSnapshot()?.players.owner.score;
    run(owner, 0.2);
    expect(owner.getSnapshot()?.players.owner.score).toBe(minimizedScore);

    owner.setDisplayMode("NORMAL");
    expect(owner.getSnapshot()?.phase).toBe("playing");
    run(owner, 3);
    expect(owner.getSnapshot()?.players.owner.score).toBeGreaterThan(
      minimizedScore!,
    );
  });

  test("guest display mode does not pause the owner", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);
    room.get("guest").setDisplayMode("MINIMIZED");
    room.get("owner").tick(1 / 60);
    expect(room.get("owner").getSnapshot()?.phase).toBe("playing");
  });

  test("a guest resync request gets a fresh snapshot", () => {
    const room = createRoom([ownerMe, guestMe]);
    startGame(room);
    const guest = room.get("guest");
    const before = guest.getSnapshot()!;

    const marker = room.sent.length;
    guest.sendResync();
    const reply = room.sent.slice(marker).find(
      (message) =>
        message.from === "owner" &&
        message.to === "guest" &&
        typeof message.data === "object" &&
        message.data !== null &&
        (message.data as { type?: string }).type === "snapshot",
    );
    expect(reply).toBeDefined();
    expect(guest.getSnapshot()?.epoch).toBe(before.epoch);
  });
});