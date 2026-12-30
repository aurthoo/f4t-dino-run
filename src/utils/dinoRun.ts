export const W = 480;
export const H = 320;
export const GROUND = 252; // y of the ground line

export const DINO_X = 70;
export const DINO_W = 36;
export const DINO_H = 42;
export const DUCK_W = 50;
export const DUCK_H = 26;

export const GRAVITY = 0.85;
export const JUMP_V = -12.2;

export const BASE_SPEED = 5.4;
export const MAX_SPEED = 11;
export const SPEED_STEP = 0.5;
export const SPEED_EVERY = 100; // score gained per speed step

export const BIRD_SCORE = 300; // birds only appear past this score
export const BIRD_CHANCE = 0.28;
export const BIRD_LOW = true; // low birds must be ducked under
export const BIRD_LOW_CHANCE = 0.55;

export const HIT_PADDING = 5; // forgiving hitbox — pixel-perfect deaths feel unfair

export type DinoPhase = "ready" | "playing" | "paused" | "over";

export interface Dino {
  x: number;
  y: number;
  vy: number;
  onGround: boolean;
  ducking: boolean;
}

export type ObstacleKind = "bird" | "cactus";

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  wing: number;
  // cactus-only fields
  n?: number;
  ow?: number;
  big?: boolean;
}

export interface Cloud {
  x: number;
  y: number;
  s: number;
}

export interface DinoWorld {
  width: number;
  phase: DinoPhase;
  dino: Dino;
  obstacles: Obstacle[];
  clouds: Cloud[];
  speed: number;
  distance: number;
  score: number;
  best: number;
  spawnT: number;
  spawnGap: number;
  legT: number;
  groundOff: number;
  shake: number;
  flashT: number;
  milestone: number;
  duckHeld: boolean;
  frames: number;
}

export interface DinoEvent {
  type: "jump" | "land" | "point" | "duck" | "hit";
}

export interface GameResult {
  score: number;
  best: number;
  isRecord: boolean;
  medal: string;
}

export interface InputState {
  duck: boolean;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function speedFor(score: number): number {
  return Math.min(
    MAX_SPEED,
    BASE_SPEED + Math.floor(score / SPEED_EVERY) * SPEED_STEP,
  );
}

export function medalFor(score: number): string {
  if (score >= 1000) return "👑";
  if (score >= 600) return "🥇";
  if (score >= 300) return "🥈";
  if (score >= 100) return "🥉";
  return "🦎";
}

export function dinoBox(world: DinoWorld): Box {
  const { dino } = world;
  if (dino.ducking) {
    return { x: dino.x, y: GROUND - DUCK_H, w: DUCK_W, h: DUCK_H };
  }
  return { x: dino.x, y: dino.y, w: DINO_W, h: DINO_H };
}

export function hitTest(a: Box, b: Box): boolean {
  const pad = HIT_PADDING;
  return (
    a.x + pad < b.x + b.w &&
    a.x + a.w - pad > b.x &&
    a.y + pad < b.y + b.h &&
    a.y + a.h - pad > b.y
  );
}

function makeCloud(width: number): Cloud {
  return {
    x: Math.random() * width,
    y: 30 + Math.random() * 60,
    s: 0.6 + Math.random() * 0.6,
  };
}

function recycleCloud(cloud: Cloud, width: number): void {
  cloud.x = width + 30 + Math.random() * 60;
  cloud.y = 26 + Math.random() * 66;
  cloud.s = 0.6 + Math.random() * 0.6;
}

export function createWorld(best = 0, width = W): DinoWorld {
  return {
    width,
    phase: "ready",
    dino: {
      x: DINO_X,
      y: GROUND - DINO_H,
      vy: 0,
      onGround: true,
      ducking: false,
    },
    obstacles: [],
    clouds: [makeCloud(width), makeCloud(width), makeCloud(width), makeCloud(width)],
    speed: BASE_SPEED,
    distance: 0,
    score: 0,
    best,
    spawnT: 0,
    spawnGap: 230,
    legT: 0,
    groundOff: 0,
    shake: 0,
    flashT: 0,
    milestone: 0,
    duckHeld: false,
    frames: 0,
  };
}

export function startWorld(best: number): DinoWorld {
  const world = createWorld(best);
  world.phase = "playing";
  return world;
}

/** Jump when on the ground. Returns true when the jump happened. */
export function jump(world: DinoWorld): boolean {
  if (world.phase !== "playing") return false;
  const { dino } = world;
  if (!dino.onGround) return false;
  dino.vy = JUMP_V;
  dino.onGround = false;
  dino.ducking = false;
  return true;
}

/** Hold/release duck. Returns true when a fresh duck start happened. */
export function setDuck(world: DinoWorld, on: boolean): boolean {
  world.duckHeld = on;
  if (
    on &&
    world.phase === "playing" &&
    world.dino.onGround &&
    !world.dino.ducking
  ) {
    return true;
  }
  return false;
}

export function togglePause(world: DinoWorld): void {
  if (world.phase === "playing") world.phase = "paused";
  else if (world.phase === "paused") world.phase = "playing";
}

export function spawnObstacle(world: DinoWorld): void {
  const canBird = world.score > BIRD_SCORE;
  const isBird = canBird && Math.random() < BIRD_CHANCE;

  if (isBird) {
    // Two flight heights, told apart by ducking:
    //   low  — collides standing or jumping; hold duck to slip under
    //   high — safe while running; jumping into it is the mistake
    const low = Math.random() < BIRD_LOW_CHANCE;
    world.obstacles.push({
      kind: "bird",
      x: world.width + 20,
      w: 34,
      h: 26,
      y: low ? GROUND - 58 : GROUND - 96,
      wing: 0,
    });
  } else {
    const big = Math.random() < 0.42;
    const n = !big && Math.random() < 0.3 ? 2 : 1; // doubles
    const oh = big ? 50 : 34;
    const ow = big ? 24 : 16;
    world.obstacles.push({
      kind: "cactus",
      x: world.width + 20,
      w: ow * n + (n - 1) * 4,
      h: oh,
      y: GROUND - oh,
      n,
      ow,
      big,
      wing: 0,
    });
  }

  // Spawn spacing must be measured in time, not pixels: a jump stays airborne
  // for ~29 frames plus a few frames of reaction time, so arrival intervals
  // below ~34 frames fall into the "land straight into a hit" resonance zone.
  // The mean stays above the safe line with ±15% jitter for variety.
  const target = Math.max(28, 38 - (world.speed - BASE_SPEED) * 1.6);
  world.spawnGap = world.speed * target * (0.75 + Math.random() * 0.5);
}

function updateEffects(world: DinoWorld, dt: number): void {
  if (world.shake > 0) world.shake = Math.max(0, world.shake - 0.08 * dt);
  if (world.flashT > 0) world.flashT = Math.max(0, world.flashT - 0.05 * dt);

  // Clouds drift in every state, so the start screen is not frozen.
  for (const cloud of world.clouds) {
    cloud.x -=
      (world.phase === "playing" ? world.speed * 0.22 : 0.5) * dt * cloud.s;
    if (cloud.x < -70) recycleCloud(cloud, world.width);
  }
}

function finishGame(world: DinoWorld): GameResult {
  world.phase = "over";
  world.shake = 1;
  world.flashT = 1;

  const isRecord = world.score > world.best;
  if (isRecord) world.best = world.score;

  return {
    score: world.score,
    best: world.best,
    isRecord,
    medal: medalFor(world.score),
  };
}

export function step(
  world: DinoWorld,
  dt: number,
  input: InputState,
): { events: DinoEvent[]; result: GameResult | null } {
  const events: DinoEvent[] = [];

  world.frames += 1;
  updateEffects(world, dt);

  if (world.phase !== "playing") return { events, result: null };

  // dino physics
  const { dino } = world;
  dino.vy += GRAVITY * dt;
  dino.y += dino.vy * dt;
  if (dino.y >= GROUND - DINO_H) {
    if (!dino.onGround) events.push({ type: "land" });
    dino.y = GROUND - DINO_H;
    dino.vy = 0;
    dino.onGround = true;
  } else {
    dino.onGround = false;
  }

  if (setDuck(world, input.duck)) events.push({ type: "duck" });

  dino.ducking = world.duckHeld && dino.onGround;

  if (dino.onGround) world.legT += world.speed * 0.09 * dt;

  // world scroll and score
  world.distance += world.speed * dt;
  world.groundOff = (world.groundOff + world.speed * dt) % 40;
  const newScore = Math.floor(world.distance / 10);
  if (newScore !== world.score) {
    const passed =
      Math.floor(newScore / SPEED_EVERY) >
      Math.floor(world.score / SPEED_EVERY);
    world.score = newScore;
    if (passed) {
      world.milestone = 1;
      events.push({ type: "point" });
    }
  }
  if (world.milestone > 0) {
    world.milestone = Math.max(0, world.milestone - 0.04 * dt);
  }

  // speed ramp
  world.speed = speedFor(world.score);

  // obstacles
  for (let i = world.obstacles.length - 1; i >= 0; i--) {
    const obstacle = world.obstacles[i];
    obstacle.x -= world.speed * dt;
    if (obstacle.kind === "bird") obstacle.wing += 0.22 * dt;
    if (obstacle.x + obstacle.w < -20) {
      world.obstacles.splice(i, 1);
      continue;
    }
    if (hitTest(dinoBox(world), obstacle)) {
      events.push({ type: "hit" });
      const result = finishGame(world);
      return { events, result };
    }
  }

  world.spawnT += world.speed * dt;
  if (world.spawnT >= world.spawnGap) {
    world.spawnT = 0;
    spawnObstacle(world);
  }

  return { events, result: null };
}
