import { describe, expect, test } from "vitest";
import { GROUND, JUMP_V } from "../src/utils/dinoRun";
import {
  ROUND_TARGET,
  assignGuest,
  applyAction,
  createLobby,
  createSnapshot,
  parseSnapshot,
  releasePlayer,
  returnToLobby,
  setReady,
  startRound,
  stepRound,
  type MultiWorld,
} from "../src/utils/multiplayerRun";

function twoPlayerLobby(): MultiWorld {
  const world = createLobby("owner", ["guest"]);
  setReady(world, "owner", true);
  setReady(world, "guest", true);
  return world;
}

function clearSpawns(world: MultiWorld): void {
  world.lanes[0].spawnGap = Number.POSITIVE_INFINITY;
  world.lanes[1].spawnGap = Number.POSITIVE_INFINITY;
}

function placeCactus(lane: MultiWorld["lanes"][number], x: number): void {
  lane.obstacles.push({
    kind: "cactus",
    x,
    y: GROUND - 34,
    w: 16,
    h: 34,
    wing: 0,
  });
  lane.spawnGap = Number.POSITIVE_INFINITY;
}

describe("multiplayer lobby and seats", () => {
  test("owner takes seat 0, first guest seat 1, later guests are spectators", () => {
    const world = createLobby("owner", ["guest1", "guest2"]);

    expect(world.seats).toEqual(["owner", "guest1"]);
    expect(world.players.owner.seat).toBe(0);
    expect(world.players.guest1.seat).toBe(1);
    expect(world.players.guest2).toBeUndefined();
    expect(assignGuest(world, "guest2")).toBe(false);
  });

  test("a lobby guest can take the open seat and a new id cannot join mid-game", () => {
    const world = createLobby("owner");
    expect(world.seats[1]).toBeNull();
    expect(assignGuest(world, "guest")).toBe(true);
    expect(world.seats[1]).toBe("guest");
    expect(assignGuest(world, "other")).toBe(false);

    startRound(world);
    expect(assignGuest(world, "late")).toBe(false);
    expect(world.seats[1]).toBe("guest");
  });

  test("start is blocked until both players are ready", () => {
    const world = createLobby("owner", ["guest"]);

    expect(startRound(world)).toEqual({ ok: false, reason: "waiting-for-ready" });
    expect(setReady(world, "owner", true)).toBe(true);
    expect(startRound(world)).toEqual({ ok: false, reason: "waiting-for-ready" });

    expect(setReady(world, "guest", true)).toBe(true);
    expect(startRound(world)).toEqual({ ok: true });
    expect(world.phase).toBe("playing");
    expect(world.epoch).toBe(1);
    expect(world.revision).toBe(0);
    expect(world.players.owner.score).toBe(0);
    expect(world.players.guest.score).toBe(0);
    expect(world.lanes[0].phase).toBe("playing");
    expect(world.lanes[1].phase).toBe("playing");
  });

  test("rematch from over keeps the seats and resets scores and readiness", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);

    world.players.owner.score = 123;
    world.players.guest.score = 45;
    world.phase = "over";
    world.result = {
      winnerId: "owner",
      reason: "target",
      scores: { owner: 123, guest: 45 },
    };

    expect(startRound(world)).toEqual({ ok: true });
    expect(world.phase).toBe("playing");
    expect(world.epoch).toBe(2);
    expect(world.players.owner.score).toBe(0);
    expect(world.players.guest.score).toBe(0);
    expect(world.players.owner.ready).toBe(false);
    expect(world.players.owner.alive).toBe(true);
    expect(world.lanes[0].score).toBe(0);
  });

  test("return to lobby is owner-only and clears seats and readiness", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    world.phase = "over";
    world.result = {
      winnerId: "guest",
      reason: "target",
      scores: { owner: 100, guest: 500 },
    };

    expect(returnToLobby(world, "guest")).toBe(false);
    expect(returnToLobby(world, "owner")).toBe(true);
    expect(world.phase).toBe("lobby");
    expect(world.seats).toEqual(["owner", null]);
    expect(world.players.guest).toBeUndefined();
    expect(world.players.owner.ready).toBe(false);
    expect(world.players.owner.best).toBe(0);
  });
});

describe("multiplayer actions", () => {
  test("guest start is rejected and actions target the sender's lane", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);

    expect(applyAction(world, "guest", { type: "start" })).toEqual({
      ok: false,
      reason: "not-owner",
    });
    expect(applyAction(world, "owner", { type: "jump" })).toEqual({ ok: true });
    expect(world.lanes[0].dino.vy).toBe(JUMP_V);
    expect(world.lanes[1].dino.vy).toBe(0);

    expect(applyAction(world, "guest", { type: "duck", down: true })).toEqual({
      ok: true,
    });
    expect(world.lanes[1].duckHeld).toBe(true);
    expect(world.lanes[0].duckHeld).toBe(false);
  });

  test("dead players, spectators, and wrong phases are rejected", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);

    world.players.guest.alive = false;
    world.lanes[1].phase = "over";

    expect(applyAction(world, "guest", { type: "jump" })).toEqual({
      ok: false,
      reason: "dead",
    });
    expect(applyAction(world, "guest", { type: "duck", down: true })).toEqual({
      ok: false,
      reason: "dead",
    });
    expect(applyAction(world, "guest", { type: "ready", ready: true })).toEqual({
      ok: false,
      reason: "wrong-phase",
    });
    expect(applyAction(world, "spectator", { type: "jump" })).toEqual({
      ok: false,
      reason: "not-player",
    });
  });

  test("releasing a lobby guest frees the seat, while release in play ends the round", () => {
    const lobby = createLobby("owner", ["guest"]);
    releasePlayer(lobby, "guest");
    expect(lobby.seats[1]).toBeNull();
    expect(lobby.players.guest).toBeUndefined();

    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    releasePlayer(world, "guest");
    expect(world.phase).toBe("over");
    expect(world.result?.reason).toBe("opponent-left");
    expect(world.result?.winnerId).toBe("owner");
    expect(world.seats[1]).toBeNull();
    expect(world.players.guest).toBeUndefined();
  });
});

describe("multiplayer simulation", () => {
  test("both lanes advance and shared speed follows the higher score", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    clearSpawns(world);

    world.lanes[0].distance = 1000;
    world.lanes[0].score = 100;
    world.lanes[1].distance = 500;
    world.lanes[1].score = 50;

    const result = stepRound(world, 20);
    expect(result.ended).toBe(false);
    expect(world.lanes[0].score).toBeGreaterThan(100);
    expect(world.lanes[1].score).toBeGreaterThan(50);
    expect(world.lanes[0].speed).toBe(world.lanes[1].speed);
    expect(world.lanes[0].speed).toBeGreaterThan(5.4);
  });

  test("one lane crash leaves the other alive and the round continues", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    clearSpawns(world);

    placeCactus(world.lanes[1], 40);

    const first = stepRound(world, 1);
    expect(world.players.guest.alive).toBe(false);
    expect(world.lanes[1].phase).toBe("over");
    expect(world.phase).toBe("playing");
    expect(first.ended).toBe(false);

    stepRound(world, 20);
    expect(world.players.owner.score).toBeGreaterThan(0);

    const guestDistance = world.lanes[1].distance;
    stepRound(world, 20);
    expect(world.lanes[1].distance).toBe(guestDistance);

    world.lanes[0].distance = (ROUND_TARGET - 1) * 10;
    world.lanes[0].score = ROUND_TARGET - 1;
    const second = stepRound(world, 20);
    expect(second.ended).toBe(true);
    expect(second.result?.winnerId).toBe("owner");
    expect(second.result?.reason).toBe("target");
  });

  test("both crashes picks the higher score and a tie is a draw", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    clearSpawns(world);

    placeCactus(world.lanes[0], 40);
    placeCactus(world.lanes[1], 40);
    world.lanes[0].distance = 1000;
    world.lanes[0].score = 100;
    world.lanes[1].distance = 2000;
    world.lanes[1].score = 200;

    const result = stepRound(world, 1);
    expect(result.ended).toBe(true);
    expect(result.result?.reason).toBe("both-down");
    expect(result.result?.winnerId).toBe("guest");

    const tieWorld = twoPlayerLobby();
    expect(startRound(tieWorld).ok).toBe(true);
    clearSpawns(tieWorld);
    placeCactus(tieWorld.lanes[0], 40);
    placeCactus(tieWorld.lanes[1], 40);
    tieWorld.lanes[0].distance = 1000;
    tieWorld.lanes[0].score = 100;
    tieWorld.lanes[1].distance = 1000;
    tieWorld.lanes[1].score = 100;
    const tie = stepRound(tieWorld, 1);
    expect(tie.ended).toBe(true);
    expect(tie.result?.winnerId).toBe("draw");
  });

  test("pause freezes simulation and emits no events", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    clearSpawns(world);
    world.phase = "paused";

    const distance = world.lanes[0].distance;
    const result = stepRound(world, 1);
    expect(result.events).toHaveLength(0);
    expect(world.lanes[0].distance).toBe(distance);
  });
});

describe("multiplayer snapshots", () => {
  test("a valid snapshot round-trips and malformed snapshots are rejected", () => {
    const world = twoPlayerLobby();
    expect(startRound(world).ok).toBe(true);
    const snapshot = createSnapshot(world);

    const parsed = parseSnapshot(snapshot);
    expect(parsed).not.toBeNull();
    expect(parsed?.epoch).toBe(world.epoch);
    expect(parsed?.revision).toBe(world.revision);
    expect(parsed?.players.owner.score).toBe(0);

    const badWidth = {
      ...snapshot,
      lanes: [snapshot.lanes[0], { ...snapshot.lanes[1], width: 480 }],
    };
    expect(parseSnapshot(badWidth)).toBeNull();

    const ghostPlayer = {
      ...snapshot,
      players: {
        ...snapshot.players,
        ghost: { seat: 1, ready: false, alive: false, score: 0, best: 0 },
      },
    };
    expect(parseSnapshot(ghostPlayer)).toBeNull();

    const badPhase = { ...snapshot, phase: "bogus" };
    expect(parseSnapshot(badPhase)).toBeNull();

    const badObstacle = {
      ...snapshot,
      lanes: [
        snapshot.lanes[0],
        {
          ...snapshot.lanes[1],
          obstacles: [
            { kind: "cactus", x: 0, y: 0, w: -1, h: 1, wing: 0 },
          ],
        },
      ],
    };
    expect(parseSnapshot(badObstacle)).toBeNull();

    const negativeScore = {
      ...snapshot,
      lanes: [snapshot.lanes[0], { ...snapshot.lanes[1], score: -1 }],
    };
    expect(parseSnapshot(negativeScore)).toBeNull();
  });
});