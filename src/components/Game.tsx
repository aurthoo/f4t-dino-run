import { useCallback, useEffect, useRef, useState } from "react";
import {
  DINO_W,
  DUCK_W,
  DUCK_H,
  DINO_H,
  GROUND,
  H,
  W,
  createWorld,
  jump,
  setDuck,
  startWorld,
  step,
  togglePause,
  type DinoEvent,
  type DinoPhase,
  type DinoWorld,
  type GameResult,
  type Obstacle,
} from "../utils/dinoRun";
import { useGameStore } from "../store/gameStore";

function drawDino(ctx: CanvasRenderingContext2D, world: DinoWorld): void {
  const { dino, frames } = world;
  const ducking = dino.ducking;
  const x = dino.x;
  const y = ducking ? GROUND - DUCK_H : dino.y;
  const w = ducking ? DUCK_W : DINO_W;
  const h = ducking ? DUCK_H : DINO_H;
  const body = "#4ea24e";
  const dark = "#3b7d3b";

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
  // snout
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
  for (let i = 0; i < n; i++) {
    const bx = o.x + i * (ow + 4);
    ctx.beginPath();
    ctx.roundRect(bx, o.y, ow, o.h, 6);
    ctx.fill();
    // arms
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

function drawDinoRun(ctx: CanvasRenderingContext2D, world: DinoWorld): void {
  ctx.save();
  if (world.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * 8 * world.shake,
      (Math.random() - 0.5) * 8 * world.shake,
    );
  }

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
  sky.addColorStop(0, "#dceef7");
  sky.addColorStop(1, "#f2e7cf");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, GROUND + 2);

  // sun
  ctx.fillStyle = "rgba(255,214,110,.85)";
  ctx.beginPath();
  ctx.arc(W - 62, 52, 24, 0, Math.PI * 2);
  ctx.fill();

  // clouds
  ctx.fillStyle = "rgba(255,255,255,.9)";
  for (const cloud of world.clouds) {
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
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = "#c9b88c";
  ctx.fillRect(0, GROUND, W, 3);
  ctx.fillStyle = "rgba(120,102,66,.5)";
  for (let g = -1; g < 14; g++) {
    const gx = g * 40 - world.groundOff;
    ctx.fillRect(gx, GROUND + 12, 14, 3);
    ctx.fillRect(gx + 22, GROUND + 26, 8, 3);
    ctx.fillRect(gx + 8, GROUND + 44, 18, 3);
  }

  // obstacles
  for (const obstacle of world.obstacles) {
    if (obstacle.kind === "bird") drawBird(ctx, obstacle);
    else drawCactus(ctx, obstacle);
  }

  drawDino(ctx, world);

  // milestone flash
  if (world.milestone > 0) {
    ctx.fillStyle = `rgba(255,255,255,${world.milestone * 0.35})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<DinoWorld | null>(null);
  const bestRef = useRef(0);
  const mutedRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);

  const best = useGameStore((state) => state.best);
  const muted = useGameStore((state) => state.muted);
  const setBest = useGameStore((state) => state.setBest);
  const toggleMuted = useGameStore((state) => state.toggleMuted);

  const [hud, setHud] = useState({ score: 0, best: 0 });
  const [phase, setPhase] = useState<DinoPhase>("ready");
  const [final, setFinal] = useState<GameResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    bestRef.current = best;
  }, [best]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const beep = useCallback(
    (
      freq: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.12,
    ) => {
      if (mutedRef.current) return;
      try {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return;

        audioRef.current ??= new AudioCtor();
        const audio = audioRef.current;
        if (audio.state === "suspended") void audio.resume();

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = freq;
        gain.gain.setValueAtTime(volume, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          audio.currentTime + duration,
        );
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start();
        oscillator.stop(audio.currentTime + duration);
      } catch {
        // Audio is optional; game play continues without it.
      }
    },
    [],
  );

  const playEvent = useCallback(
    (event: DinoEvent) => {
      switch (event.type) {
        case "jump":
          beep(430, 0.09, "square", 0.07);
          window.setTimeout(() => beep(700, 0.07, "square", 0.05), 60);
          break;
        case "land":
          beep(160, 0.05, "sine", 0.05);
          break;
        case "point":
          beep(880, 0.07, "square", 0.06);
          window.setTimeout(() => beep(1180, 0.08, "square", 0.05), 70);
          break;
        case "duck":
          beep(240, 0.04, "sine", 0.04);
          break;
        case "hit":
          beep(200, 0.22, "sawtooth", 0.14);
          window.setTimeout(() => beep(110, 0.3, "sawtooth", 0.12), 120);
          break;
      }
    },
    [beep],
  );

  const sync = useCallback((world: DinoWorld) => {
    setHud((previous) =>
      previous.score === world.score && previous.best === world.best
        ? previous
        : { score: world.score, best: world.best },
    );
    setPhase((previous) => (previous === world.phase ? previous : world.phase));
  }, []);

  const startGame = useCallback(() => {
    worldRef.current = startWorld(bestRef.current);
    setHud({ score: 0, best: bestRef.current });
    setFinal(null);
    setCopied(false);
    setPhase("playing");
  }, []);

  const shareScore = useCallback(async () => {
    const world = worldRef.current;
    if (!world) return;

    const text = `Dino Run — ${world.score} points\n${window.location.href}`;

    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };

    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // Clipboard unavailable; leave the score on screen.
      }
      document.body.removeChild(area);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done();
      } else {
        fallback();
      }
    } catch {
      fallback();
    }
  }, []);

  const doJump = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;

    if (world.phase === "ready" || world.phase === "over") {
      startGame();
      return;
    }
    if (jump(world)) playEvent({ type: "jump" });
  }, [startGame, playEvent]);

  const doDuck = useCallback(
    (on: boolean) => {
      const world = worldRef.current;
      if (!world) return;
      if (setDuck(world, on)) playEvent({ type: "duck" });
    },
    [playEvent],
  );

  const doPause = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    togglePause(world);
    sync(world);
  }, [sync]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    if (!worldRef.current) worldRef.current = createWorld(bestRef.current);

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      // Next frame first: one broken frame must never kill the whole loop.
      raf = requestAnimationFrame(loop);
      const dt = Math.min((time - last) / 16.666, 2.5);
      last = time;

      const world = worldRef.current;
      if (!world) return;

      try {
        const { events, result } = step(world, dt, { duck: world.duckHeld });
        for (const event of events) playEvent(event);
        drawDinoRun(ctx, world);

        if (result) {
          setFinal(result);
          if (result.isRecord) setBest(result.best);
        }

        sync(world);
      } catch (error) {
        console.error(error);
      }
    };

    raf = requestAnimationFrame(loop);
    const onVisibility = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [playEvent, setBest, sync]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = (event.key || "").toLowerCase();
      if (
        key === " " ||
        key === "spacebar" ||
        key === "arrowup" ||
        key === "w"
      ) {
        event.preventDefault();
        if (!event.repeat) doJump();
      } else if (key === "arrowdown" || key === "s") {
        event.preventDefault();
        doDuck(true);
      } else if (key === "p" || key === "escape") {
        event.preventDefault();
        doPause();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const key = (event.key || "").toLowerCase();
      if (key === "arrowdown" || key === "s") doDuck(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [doJump, doDuck, doPause]);

  return (
    <>
      <div
        className="wrap"
        id="wrap"
        onPointerDown={(event) => {
          const target = event.target as HTMLElement;
          if (target.id === "mute-btn") return;
          if (target.closest(".btn-row")) return; // overlay buttons handle themselves
          doJump();
        }}
      >
        <canvas ref={canvasRef} width={W} height={H} />

        <div className="hud">
          <div className="hud-item">
            <small>SCORE</small>
            <span>{hud.score}</span>
          </div>
          <div className="hud-item">
            <small>BEST</small>
            <span>{hud.best}</span>
          </div>
        </div>

        <button
          id="mute-btn"
          type="button"
          title="Toggle sound"
          onClick={(event) => {
            event.stopPropagation();
            event.currentTarget.blur();
            toggleMuted();
          }}
        >
          {muted ? "🔇" : "🔊"}
        </button>

        {phase === "paused" && <div className="paused-tag">PAUSED</div>}

        {phase === "ready" && (
          <div className="overlay">
            <div className="icon-big">🦖</div>
            <div className="title">
              <span>DINO RUN</span>
              <span className="sub">RUN · JUMP · DODGE</span>
            </div>
            <div className="tip">
              Press <b>SPACE</b> / <b>↑</b> to jump · hold <b>↓</b> to duck
              <br />
              On mobile tap <b>JUMP</b> or hold <b>DUCK</b>
            </div>
            <div className="best">
              {best > 0 ? `Best: ${best}` : "First time!"}
            </div>
            <div className="btn-row">
              <button
                className="btn-primary"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  event.currentTarget.blur();
                  startGame();
                }}
              >
                START
              </button>
            </div>
          </div>
        )}

        {phase === "over" && final && (
          <div className="overlay">
            <div className="medal">{final.medal}</div>
            <div className="over-title">GAME OVER</div>
            <div className="score-final">{final.score}</div>
            {final.isRecord && <div className="new-record">🏆 NEW RECORD!</div>}
            <div className="best">Best: {final.best}</div>
            <div className="btn-row">
              <button
                className="btn-primary"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  event.currentTarget.blur();
                  startGame();
                }}
              >
                PLAY AGAIN
              </button>
              <button
                className="btn-ghost"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  event.currentTarget.blur();
                  void shareScore();
                }}
              >
                {copied ? "Copied!" : "SHARE SCORE"}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="touch-row">
        <button
          className="btn-jump"
          type="button"
          onPointerDown={(event) => {
            event.preventDefault();
            doJump();
          }}
        >
          JUMP
        </button>
        <button
          className="btn-duck"
          type="button"
          onPointerDown={(event) => {
            event.preventDefault();
            doDuck(true);
            if (
              event.currentTarget.setPointerCapture &&
              event.pointerId !== undefined
            ) {
              try {
                event.currentTarget.setPointerCapture(event.pointerId);
              } catch {
                // Pointer capture is best-effort.
              }
            }
          }}
          onPointerUp={() => doDuck(false)}
          onPointerCancel={() => doDuck(false)}
          onPointerLeave={() => doDuck(false)}
          onLostPointerCapture={() => doDuck(false)}
        >
          DUCK
        </button>
      </div>
    </>
  );
}
