# Dino Run — Design (replacing Breakout)

Date: 2026-12-28 · Status: approved by user in conversation

## Intent

This repo is a copy of the Breakout Free4Talk External App. Replace the Breakout
game (logic + UI + docs) with **Dino Run**, ported from
https://github.com/mashukui/web-games/blob/main/dino-run/index.html. Everything
outside the game itself — Free4Talk integration, stores, responsive shell,
build/test tooling — stays as is.

## Goals

- Remove all Breakout code, tests, and docs.
- Port Dino Run to the existing architecture: pure logic module + `Game.tsx`
  canvas component, so the rules stay testable with Vitest.
- Update `README.md`, `AGENTS.md`, `index.html`, `package.json` to Dino Run.

## Non-goals

- No i18n (English only, like the current app; the source's i18n plumbing is
  dropped).
- No change to Free4Talk protocol handling, mute-on-minimize, footer, or
  publishing flow.

## Decided

- **Architecture** mirrors Breakout's: `src/utils/dinoRun.ts` holds pure game
  logic (no DOM/audio/React), `src/components/Game.tsx` owns canvas, rAF loop,
  DPR scaling, input, HUD, overlays, Web Audio.
- **Canvas** is 480×320 landscape (source), so `.wrap`/`.touch-row` sizing uses
  the 1.5 aspect ratio instead of Breakout's 0.75.
- **Game features kept from the source**: jump/duck, cacti + two bird heights,
  time-based spawn spacing, speed ramp (+0.5 per 100 points, max 11),
  score = floor(distance/10), milestone flash every 100 points, pause
  (P/Esc), medal thresholds (👑1000 🥇600 🥈300 🥉100 🦎), on-screen
  JUMP/DUCK touch buttons, share score.
- **Store**: `gameStore` shape unchanged (`best`, `muted`); persisted key
  renamed `breakout-store` → `dino-run-store` (Breakout's high score is not a
  meaningful Dino Run score).
- **Docs**: README and AGENTS.md rewritten for Dino Run; `index.html` title,
  meta description, and favicon changed to 🦖.

## For the builder

- `public/icon.png` (48×48) still shows the Breakout icon; a new Dino Run icon
  is a manual asset task.
- `tests/dinoRun.test.ts` replaces `tests/breakout.test.ts`;
  `tests/responsive-layout.test.mjs` expectations updated for the new aspect
  ratio.
