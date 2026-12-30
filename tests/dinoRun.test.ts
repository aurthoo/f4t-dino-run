import { describe, expect, test, vi } from "vitest";
import {
  BASE_SPEED,
  DUCK_H,
  DINO_H,
  GROUND,
  JUMP_V,
  MAX_SPEED,
  createWorld,
  dinoBox,
  hitTest,
  jump,
  medalFor,
  setDuck,
  speedFor,
  spawnObstacle,
  startWorld,
  step,
  togglePause,
  type DinoWorld,
} from "../src/utils/dinoRun";

const noDuck = { duck: false };

function clearSpawnAhead(world: DinoWorld): void {
  // Keep the run testable: no obstacles spawn until the test says so.
  world.spawnGap = Number.POSITIVE_INFINITY;
}

function placeObstacle(
  world: DinoWorld,
  overrides: Partial<DinoWorld["obstacles"][number]> = {},
): void {
  world.obstacles.push({
    kind: "cactus",
    x: world.dino.x,
    y: GROUND - 34,
    w: 16,
    h: 34,
    wing: 0,
    ...overrides,
  });
}

describe("dino run setup", () => {
  test("creates a ready world with a standing dino and drifting clouds", () => {
    const world = createWorld(0);

    expect(world.phase).toBe("ready");
    expect(world.score).toBe(0);
    expect(world.dino.y).toBe(GROUND - DINO_H);
    expect(world.dino.onGround).toBe(true);
    expect(world.clouds).toHaveLength(4);
    expect(world.obstacles).toHaveLength(0);
  });

  test("startWorld begins playing with the persisted best score", () => {
    const world = startWorld(250);

    expect(world.phase).toBe("playing");
    expect(world.best).toBe(250);
    expect(world.speed).toBe(BASE_SPEED);
  });

  test("a lane uses its own width for clouds and spawns", () => {
    const lane = createWorld(0, 240);

    expect(lane.width).toBe(240);
    expect(lane.clouds.every((cloud) => cloud.x >= 0 && cloud.x < 240)).toBe(true);

    spawnObstacle(lane);
    expect(lane.obstacles[0].x).toBe(260);

    const full = createWorld(0);
    expect(full.width).toBe(480);
    expect(full.clouds.every((cloud) => cloud.x >= 0 && cloud.x < 480)).toBe(true);
  });
});

describe("dino actions", () => {
  test("jump launches upward only when on the ground", () => {
    const world = startWorld(0);

    expect(jump(world)).toBe(true);
    expect(world.dino.vy).toBe(JUMP_V);
    expect(world.dino.onGround).toBe(false);

    expect(jump(world)).toBe(false); // no double jump
  });

  test("jump is ignored outside playing state", () => {
    const world = createWorld(0);
    expect(jump(world)).toBe(false);
    expect(world.phase).toBe("ready");
  });

  test("duck shrinks the hitbox while held on the ground", () => {
    const world = startWorld(0);

    expect(setDuck(world, true)).toBe(true);
    step(world, 1, { duck: true });

    expect(world.dino.ducking).toBe(true);
    const box = dinoBox(world);
    expect(box.h).toBe(DUCK_H);
    expect(box.y).toBe(GROUND - DUCK_H);

    setDuck(world, false);
    step(world, 1, noDuck);
    expect(world.dino.ducking).toBe(false);
  });

  test("pause toggles between playing and paused", () => {
    const world = startWorld(0);

    togglePause(world);
    expect(world.phase).toBe("paused");
    togglePause(world);
    expect(world.phase).toBe("playing");
  });
});

describe("dino run physics and scoring", () => {
  test("gravity brings the dino back to the ground with a land event", () => {
    const world = startWorld(0);
    clearSpawnAhead(world);
    jump(world);

    let landed = false;
    for (let i = 0; i < 120; i++) {
      const { events } = step(world, 1, noDuck);
      if (events.some((event) => event.type === "land")) landed = true;
    }

    expect(landed).toBe(true);
    expect(world.dino.onGround).toBe(true);
    expect(world.dino.y).toBe(GROUND - DINO_H);
  });

  test("score grows with distance and speed ramps every 100 points", () => {
    const world = startWorld(0);
    clearSpawnAhead(world);

    for (let i = 0; i < 200; i++) step(world, 1, noDuck);

    expect(world.score).toBeGreaterThan(0);
    expect(speedFor(world.score)).toBeGreaterThan(BASE_SPEED);
    expect(speedFor(10000)).toBe(MAX_SPEED);
  });

  test("crossing a 100-point milestone fires a point event", () => {
    const world = startWorld(0);
    clearSpawnAhead(world);
    world.distance = 995;

    let fired = false;
    for (let i = 0; i < 20; i++) {
      const { events } = step(world, 1, noDuck);
      if (events.some((event) => event.type === "point")) fired = true;
    }

    expect(fired).toBe(true);
    expect(world.milestone).toBeGreaterThanOrEqual(0);
  });

  test("medal thresholds match the desert rankings", () => {
    expect(medalFor(1000)).toBe("👑");
    expect(medalFor(600)).toBe("🥇");
    expect(medalFor(300)).toBe("🥈");
    expect(medalFor(100)).toBe("🥉");
    expect(medalFor(99)).toBe("🦎");
  });
});

describe("dino run obstacles", () => {
  test("spawns cacti below the bird threshold and keeps spacing sane", () => {
    const world = startWorld(0);

    for (let i = 0; i < 20; i++) spawnObstacle(world);

    expect(world.obstacles.every((o) => o.kind === "cactus")).toBe(true);
    expect(world.spawnGap).toBeGreaterThan(0);
  });

  test("low birds sit within duck range while high birds sit above standing", () => {
    const world = startWorld(500);
    world.score = 500;

    // Force birds: 0.1 < BIRD_CHANCE, then alternate low/high via BIRD_LOW_CHANCE.
    const random = vi.spyOn(Math, "random").mockImplementation(() => 0.1);
    try {
      spawnObstacle(world);
    } finally {
      random.mockRestore();
    }

    const birds = world.obstacles.filter((o) => o.kind === "bird");
    expect(birds).toHaveLength(1);
    expect(birds[0].y).toBe(GROUND - 58); // 0.1 < 0.55 → low bird

    // First roll picks the kind (bird), second roll picks the height.
    const high = vi
      .spyOn(Math, "random")
      .mockImplementationOnce(() => 0.1)
      .mockImplementationOnce(() => 0.9);
    try {
      spawnObstacle(world);
    } finally {
      high.mockRestore();
    }

    const highBird = world.obstacles.find(
      (o) => o.kind === "bird" && o.y === GROUND - 96,
    );
    expect(highBird).toBeDefined();
  });

  test("hit test tolerates the forgiving padding", () => {
    const box = { x: 0, y: 0, w: 10, h: 10 };
    expect(hitTest(box, { x: 4, y: 4, w: 2, h: 2 })).toBe(true);
    expect(hitTest(box, { x: 6, y: 6, w: 1, h: 1 })).toBe(false);
  });
});

describe("dino run game over", () => {
  test("colliding with an obstacle ends the run with medal and record", () => {
    const world = startWorld(10);
    clearSpawnAhead(world);
    world.distance = 3500; // score will exceed the old best of 10
    step(world, 1, noDuck);
    placeObstacle(world);

    const { events, result } = step(world, 1, noDuck);

    expect(events.some((event) => event.type === "hit")).toBe(true);
    expect(world.phase).toBe("over");
    expect(result).not.toBeNull();
    expect(result?.score).toBe(351); // 3500 + two frames of travel
    expect(result?.best).toBe(351);
    expect(result?.isRecord).toBe(true);
    expect(result?.medal).toBe("🥈");
  });

  test("a non-record run keeps the previous best", () => {
    const world = startWorld(9999);
    clearSpawnAhead(world);
    placeObstacle(world);

    const { result } = step(world, 1, noDuck);

    expect(result?.isRecord).toBe(false);
    expect(result?.best).toBe(9999);
    expect(world.best).toBe(9999);
  });

  test("world stops simulating once the run is over", () => {
    const world = startWorld(0);
    clearSpawnAhead(world);
    placeObstacle(world);
    step(world, 1, noDuck);

    const distance = world.distance;
    const { events } = step(world, 1, noDuck);

    expect(world.distance).toBe(distance);
    expect(events).toHaveLength(0);
  });
});
