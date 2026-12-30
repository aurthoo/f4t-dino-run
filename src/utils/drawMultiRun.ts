import {
  DINO_H,
  DINO_W,
  DUCK_H,
  DUCK_W,
  GROUND,
  H,
  type DinoWorld,
  type Obstacle,
} from "./dinoRun";
import {
  LANE_W,
  type PlayerState,
} from "./multiplayerRun";

interface DrawLaneOptions {
  player: PlayerState | null;
  seat: 0 | 1;
  localSeat: number | null;
}

function drawDino(
  ctx: CanvasRenderingContext2D,
  world: DinoWorld,
  body: string,
  dark: string,
): void {
  const { dino, frames } = world;
  const ducking = dino.ducking;
  const x = dino.x;
  const y = ducking ? GROUND - DUCK_H : dino.y;
  const w = ducking ? DUCK_W : DINO_W;
  const h = ducking ? DUCK_H : DINO_H;

  ctx.save();
  if (world.flashT > 0) {
    ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(frames * 0.9));
  }

  // tail
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(x - 4, y + h * 0.45);
  ctx.lineTo(x - 16, y + h * 0.2);
  ctx.lineTo(x - 4, y + h * 0.8);
  ctx.closePath();
  ctx.fill();

  // body
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(x, y + 10, w - 12, h - 10, 7);
  ctx.fill();

  // head
  const hx = x + w - 26;
  const hy = y - 2;
  ctx.beginPath();
  ctx.roundRect(hx, hy, 26, 20, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(hx + 18, hy + 8, 10, 9, 3);
  ctx.fill();

  // eye
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.roundRect(hx + 15, hy + 4, 8, 8, 2);
  ctx.fill();
  ctx.fillStyle = "#16301c";
  ctx.beginPath();
  ctx.arc(hx + 20, hy + 8, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // legs (two-frame run cycle)
  ctx.fillStyle = dark;
  if (ducking) {
    ctx.beginPath();
    ctx.roundRect(x + 6, GROUND - 8, 10, 8, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + 26, GROUND - 8, 10, 8, 2);
    ctx.fill();
  } else {
    const swing = Math.sin(world.legT) > 0;
    const legY = y + h - 4;
    ctx.beginPath();
    ctx.roundRect(x + (swing ? 5 : 9), legY, 8, 12, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(x + (swing ? 19 : 15), legY, 8, 12, 3);
    ctx.fill();
  }
  ctx.restore();
}

function drawCactus(ctx: CanvasRenderingContext2D, o: Obstacle): void {
  ctx.fillStyle = "#3f8f4f";
  const n = o.n ?? 1;
  const ow = o.ow ?? 16;
  for (let i = 0; i < n; i += 1) {
    const bx = o.x + i * (ow + 4);
    ctx.beginPath();
    ctx.roundRect(bx, o.y, ow, o.h, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(bx - 7, o.y + o.h * 0.34, 8, 6, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(bx - 7, o.y + o.h * 0.34, 6, o.h * 0.26, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(bx + ow - 1, o.y + o.h * 0.22, 8, 6, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(bx + ow + 1, o.y + o.h * 0.22, 6, o.h * 0.3, 3);
    ctx.fill();
  }
}

function drawBird(ctx: CanvasRenderingContext2D, o: Obstacle): void {
  const up = Math.sin(o.wing) > 0;
  ctx.fillStyle = "#3a4a58";
  ctx.beginPath();
  ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, 14, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(o.x + o.w - 4, o.y + o.h / 2 - 5, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#e8a33d";
  ctx.beginPath();
  ctx.moveTo(o.x + o.w + 1, o.y + o.h / 2 - 5);
  ctx.lineTo(o.x + o.w + 10, o.y + o.h / 2 - 2);
  ctx.lineTo(o.x + o.w + 1, o.y + o.h / 2 + 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#4a5c6b";
  if (up) {
    ctx.beginPath();
    ctx.ellipse(o.x + 10, o.y + 2, 12, 6, -0.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(o.x + 10, o.y + o.h - 2, 12, 6, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLane(
  ctx: CanvasRenderingContext2D,
  lane: DinoWorld,
  offsetX: number,
  options: DrawLaneOptions,
): void {
  const { player, seat, localSeat } = options;
  const dead = Boolean(player && !player.alive && lane.phase === "over");
  const body = seat === 0 ? "#4ea24e" : "#e08a3c";
  const dark = seat === 0 ? "#3b7d3b" : "#b96f2c";

  ctx.save();
  ctx.translate(offsetX, 0);
  if (lane.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * 8 * lane.shake,
      (Math.random() - 0.5) * 8 * lane.shake,
    );
  }

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, "#dceef7");
  sky.addColorStop(1, "#f2e7cf");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, LANE_W, GROUND + 2);

  // sun
  ctx.fillStyle = "rgba(255,214,110,.85)";
  ctx.beginPath();
  ctx.arc(LANE_W - 62, 52, 24, 0, Math.PI * 2);
  ctx.fill();

  // clouds
  ctx.fillStyle = "rgba(255,255,255,.9)";
  for (const cloud of lane.clouds) {
    ctx.beginPath();
    ctx.roundRect(cloud.x, cloud.y, 46 * cloud.s, 14 * cloud.s, 7 * cloud.s);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(
      cloud.x + 10 * cloud.s,
      cloud.y - 8 * cloud.s,
      26 * cloud.s,
      14 * cloud.s,
      7 * cloud.s,
    );
    ctx.fill();
  }

  // ground
  ctx.fillStyle = "#e2d3ab";
  ctx.fillRect(0, GROUND, LANE_W, H - GROUND);
  ctx.fillStyle = "#c9b88c";
  ctx.fillRect(0, GROUND, LANE_W, 3);
  ctx.fillStyle = "rgba(120,102,66,.5)";
  for (let g = -1; g < 8; g += 1) {
    const gx = g * 40 - lane.groundOff;
    ctx.fillRect(gx, GROUND + 12, 14, 3);
    ctx.fillRect(gx + 22, GROUND + 26, 8, 3);
    ctx.fillRect(gx + 8, GROUND + 44, 18, 3);
  }

  // obstacles
  for (const obstacle of lane.obstacles) {
    if (obstacle.kind === "bird") drawBird(ctx, obstacle);
    else drawCactus(ctx, obstacle);
  }

  drawDino(ctx, lane, body, dark);

  if (lane.milestone > 0) {
    ctx.fillStyle = `rgba(255,255,255,${lane.milestone * 0.35})`;
    ctx.fillRect(0, 0, LANE_W, H);
  }

  // seat plate
  const label = `P${seat + 1}${localSeat === seat ? " · YOU" : ""}`;
  ctx.fillStyle = "rgba(15,30,40,.58)";
  ctx.beginPath();
  ctx.roundRect(8, 8, localSeat === seat ? 128 : 104, 52, 9);
  ctx.fill();
  ctx.fillStyle = dead ? "#ffd76e" : "#ffffff";
  ctx.font = "800 15px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 18, 24);
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,.82)";
  ctx.fillText(
    `${dead ? "DOWN" : "SCORE"} ${player?.score ?? 0}`,
    18,
    44,
  );

  if (dead) {
    ctx.fillStyle = "rgba(15,30,40,.38)";
    ctx.fillRect(0, 0, LANE_W, H);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CRASHED", LANE_W / 2, H / 2 - 10);
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.fillText("spectating", LANE_W / 2, H / 2 + 18);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  ctx.restore();
}

export interface MultiDrawView {
  lanes: [DinoWorld, DinoWorld];
  players: Record<string, PlayerState>;
  seats: [string | null, string | null];
  localSeat?: number | null;
}

export function drawMultiWorld(
  ctx: CanvasRenderingContext2D,
  view: MultiDrawView,
): void {
  for (const seat of [0, 1] as const) {
    const id = view.seats[seat];
    const player = id ? view.players[id] : undefined;
    drawLane(ctx, view.lanes[seat], seat * LANE_W, {
      player: player ?? null,
      seat,
      localSeat: view.localSeat ?? null,
    });
  }

  ctx.save();
  ctx.fillStyle = "rgba(15,30,40,.22)";
  ctx.fillRect(LANE_W - 1, 0, 2, H);
  ctx.restore();
}