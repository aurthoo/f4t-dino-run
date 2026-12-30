import { useCallback, useEffect, useRef } from "react";
import { useGameStore } from "../store/gameStore";
import { useMultiplayerSession } from "../net/useMultiplayerSession";
import { drawMultiWorld } from "../utils/drawMultiRun";
import { H, W } from "../utils/dinoRun";
import type { ClientAction } from "../utils/multiplayerRun";
import { LobbyOverlay } from "./LobbyOverlay";
import { ResultOverlay } from "./ResultOverlay";

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isOwnerRef = useRef(false);
  const seatRef = useRef<0 | 1 | null>(null);
  const mutedRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);
  const wasAliveRef = useRef<boolean | null>(null);

  const muted = useGameStore((state) => state.muted);
  const toggleMuted = useGameStore((state) => state.toggleMuted);

  const {
    status,
    snapshot,
    snapshotRef,
    worldRef,
    roster,
    me,
    isOwner,
    isPlayer,
    seat,
    sendAction,
    togglePause,
    standalone,
    parentOrigin,
  } = useMultiplayerSession();

  const phase = snapshot?.phase ?? "connecting";
  const localPlayer = me && snapshot ? snapshot.players[me.id] : undefined;
  const canPlay =
    (phase === "playing" || phase === "paused") && Boolean(localPlayer);

  useEffect(() => {
    isOwnerRef.current = isOwner;
  }, [isOwner]);

  useEffect(() => {
    seatRef.current = seat;
  }, [seat]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const ensureAudio = useCallback((): AudioContext | null => {
    if (mutedRef.current) return null;
    try {
      if (!audioRef.current) {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return null;
        audioRef.current = new AudioCtor();
      }
      if (audioRef.current.state === "suspended") {
        void audioRef.current.resume();
      }
      return audioRef.current;
    } catch {
      return null;
    }
  }, []);

  const beep = useCallback(
    (
      freq: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.12,
    ) => {
      const audio = ensureAudio();
      if (!audio) return;
      try {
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
    [ensureAudio],
  );

  const send = useCallback(
    (action: ClientAction) => {
      sendAction(action);
      if (action.type === "jump") beep(430, 0.09, "square", 0.07);
      else if (action.type === "duck") beep(240, 0.04, "sine", 0.04);
    },
    [sendAction, beep],
  );

  const doJump = useCallback(() => {
    if (canPlay) send({ type: "jump" });
  }, [canPlay, send]);

  const doDuck = useCallback(
    (on: boolean) => {
      if (canPlay) send({ type: "duck", down: on });
    },
    [canPlay, send],
  );

  const doPause = useCallback(() => {
    if (isOwner && (phase === "playing" || phase === "paused")) {
      togglePause();
    }
  }, [isOwner, phase, togglePause]);

  useEffect(() => {
    const alive = localPlayer?.alive ?? null;
    if (wasAliveRef.current === true && alive === false) {
      beep(200, 0.22, "sawtooth", 0.14);
      window.setTimeout(() => beep(110, 0.3, "sawtooth", 0.12), 120);
    }
    wasAliveRef.current = alive;
  }, [localPlayer?.alive, beep]);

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

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const ownerWorld = isOwnerRef.current ? worldRef.current : null;
      const snap = snapshotRef.current;

      if (ownerWorld) {
        drawMultiWorld(ctx, {
          lanes: ownerWorld.lanes,
          players: ownerWorld.players,
          seats: ownerWorld.seats,
          localSeat: seatRef.current,
        });
      } else if (snap) {
        drawMultiWorld(ctx, {
          lanes: snap.lanes,
          players: snap.players,
          seats: snap.seats,
          localSeat: seatRef.current,
        });
      } else {
        ctx.clearRect(0, 0, W, H);
      }
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
    };
  }, [snapshotRef, worldRef]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = (event.key || "").toLowerCase();
      if (key === " " || key === "spacebar" || key === "arrowup" || key === "w") {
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
          if (target.closest(".overlay") || target.closest(".btn-row")) return;
          if (canPlay && isPlayer) send({ type: "jump" });
        }}
      >
        <canvas ref={canvasRef} width={W} height={H} />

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

        {standalone ? (
          <div className="overlay">
            <div className="icon-big">🦖</div>
            <div className="title">
              <span>OPEN INSIDE FREE4TALK</span>
              <span className="sub">MULTIPLAYER LOBBY</span>
            </div>
            <div className="tip">
              This app needs a Free4Talk room.
              <br />
              Open it from a room&apos;s App Store to play with others.
            </div>
          </div>
        ) : phase === "connecting" || (!snapshot && status === "connecting") ? (
          <div className="overlay">
            <div className="icon-big">🦖</div>
            <div className="title">
              <span>CONNECTING</span>
              <span className="sub">FREE4TALK ROOM</span>
            </div>
            <div className="tip">
              Waiting for the room to hand you a participant slot.
            </div>
          </div>
        ) : status === "error" ? (
          <div className="overlay">
            <div className="icon-big">⚠️</div>
            <div className="title">
              <span>SESSION ERROR</span>
              <span className="sub">MULTIPLAYER</span>
            </div>
            <div className="tip">
              The Free4Talk session could not start. Reload the app and try again.
            </div>
          </div>
        ) : phase === "lobby" && snapshot ? (
          <LobbyOverlay
            roster={roster}
            snapshot={snapshot}
            meId={me?.id ?? null}
            isOwner={isOwner}
            parentOrigin={parentOrigin}
            onReady={(ready) => send({ type: "ready", ready })}
            onStart={() => send({ type: "start" })}
          />
        ) : phase === "paused" ? (
          <div className="overlay">
            <div className="over-title">PAUSED</div>
            {isOwner ? (
              <div className="btn-row">
                <button
                  className="btn-primary"
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    event.currentTarget.blur();
                    togglePause();
                  }}
                >
                  RESUME
                </button>
              </div>
            ) : (
              <div className="tip">Waiting for the host to resume.</div>
            )}
          </div>
        ) : phase === "over" && snapshot ? (
          <ResultOverlay
            snapshot={snapshot}
            meId={me?.id ?? null}
            isOwner={isOwner}
            isPlayer={isPlayer}
            onRematch={() => send({ type: "start" })}
            onReturnToLobby={() => send({ type: "return-to-lobby" })}
          />
        ) : phase === "host-lost" ? (
          <div className="overlay">
            <div className="icon-big">🚪</div>
            <div className="title">
              <span>HOST LEFT</span>
              <span className="sub">SESSION ENDED</span>
            </div>
            <div className="tip">
              The room owner left, so this session cannot continue. There is no
              automatic takeover.
            </div>
          </div>
        ) : null}
      </div>

      {canPlay && isPlayer ? (
        <div className="touch-row">
          <button
            className="btn-jump"
            type="button"
            onPointerDown={(event) => {
              event.preventDefault();
              send({ type: "jump" });
            }}
          >
            JUMP
          </button>
          <button
            className="btn-duck"
            type="button"
            onPointerDown={(event) => {
              event.preventDefault();
              send({ type: "duck", down: true });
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
      ) : null}
    </>
  );
}