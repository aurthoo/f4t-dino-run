You are working on the Dino Run repo, a free online endless runner game. It is a React + TypeScript app bundled with Vite. The game runs inside an iframe within Free4Talk rooms via the Free4Talk External App Integration Protocol.

## Project overview

Dino Run is a React + TypeScript + Vite app for the Free4Talk external app store:

- **React 19** with TypeScript ~6.0
- **Vite 8** for dev server and bundling (rolldown-based toolchain)
- **ESLint 10** with flat config (`eslint.config.js`)
- **Zustand 5** for state management
- **Zod 4** for runtime validation (available, use where parsing untrusted data)
- **Vitest** for unit-testing the pure game logic; **node:test** for store and layout tests
- **pnpm** as the package manager

## Dev commands

All commands run from the repo root. Use `pnpm` (not npm or yarn).

```bash
pnpm install          # install dependencies
pnpm dev              # start Vite dev server (default: http://localhost:5173)
pnpm build            # type-check (tsc -b) then production build
pnpm lint             # ESLint across the repo
pnpm test             # node:test store/layout tests + vitest game-logic tests
pnpm preview          # serve the production build locally
```

Run a single test file:

```bash
pnpm vitest run tests/dinoRun.test.ts
node --test tests/free4talkStore.test.mjs
```

## High-level architecture

### App shell — `src/App.tsx`

`App.tsx` is the Free4Talk integration layer. It:

1. Calls `window.Free4Talk()` once and subscribes to `free4talk:me`, `free4talk:participant-list`, `free4talk:display-mode`, `free4talk:ready`, and `free4talk:message` window events.
2. Mirrors incoming event data into `useFree4TalkStore`.
3. Calls `free4Talk.sendReady()` after a 1s delay to signal the host that initialization is complete.
4. Renders `<main><Game /></main>` plus a footer.
5. Syncs the game best score into the Free4Talk store and force-mutes audio when the room is `MINIMIZED`.

`public/free4talk.js` is the host-provided API library, loaded via a `<script>` tag in `index.html`.

### State — `src/store/`

- `free4talkStore.ts` — Zustand store holding Free4Talk host state: `me`, `participantList`, `participantScores`, `displayMode`, `isReady`, `myBestScore`. No persistence.
- `gameStore.ts` — Zustand store for game-local state: `best` score and `muted` flag, persisted to `localStorage` under `dino-run-store`.

Components read the stores with Zustand selectors; cross-cutting updates use `useStore.getState()` outside React (e.g. inside event listeners).

### Game — `src/components/Game.tsx` + `src/utils/dinoRun.ts`

Dino Run follows a strict split:

- `src/utils/dinoRun.ts` — **pure logic only**: constants, types, and functions (`createWorld`, `startWorld`, `jump`, `setDuck`, `togglePause`, `spawnObstacle`, `step`). No DOM, no audio, no React. `step(world, dt, input)` returns `{ events, result }` so the component decides what to draw, hear, and persist.
- `src/components/Game.tsx` — owns the `<canvas>`, the `requestAnimationFrame` loop, DPR-aware resizing, keyboard/pointer/touch input, HUD, overlays (start/paused/game-over), Web Audio beeps, and score sharing. It syncs a minimal HUD/phase snapshot into React state from the loop and writes the best score to `gameStore`.

The canvas is 480×320 (landscape). The game phases are `ready`, `playing`, `paused`, and `over`; the run ends on the first obstacle collision.

### Entry point — `src/main.tsx`

Standard React 19 root: `createRoot(...).render(<StrictMode><App /></StrictMode>)`. `index.html` loads `/src/main.tsx` as a module and `/free4talk.js` as a classic script.

### Path aliases

`tsconfig.app.json` and `tsconfig.node.json` both map `@/*` → `./src/*`. Vite resolves the same alias via `vite.config.ts`. Prefer `@/...` imports for new code.

## Code style

### TypeScript

- `strict: true`, plus `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, and `verbatimModuleSyntax`.
- `verbatimModuleSyntax` is on: use `import type { ... }` for type-only imports.
- Target is `ES2022` with `bundler` module resolution; `erasableSyntaxOnly` is enabled (no TS enums, no constructor parameter properties).
- Unused parameters must be prefixed with `_`.

### React components

- Function components with hooks only.
- Props interfaces are named `<Component>Props` and exported when shared.
- Heavy per-frame state (world simulation) lives in refs, not React state; React state holds only the small snapshot the UI renders.

### Formatting (Prettier defaults)

- 2-space indentation, double quotes in TS/TSX, semicolons, trailing commas.
- Run `pnpm lint` before committing; ESLint enforces the React hooks rules, react-refresh boundaries, and TypeScript rules from `typescript-eslint`'s recommended type-checked config.

### Testing

- Game logic tests live in `tests/*.test.ts` and run under Vitest (`tests/dinoRun.test.ts`).
- Store and layout tests live in `tests/*.test.mjs` and run under Node's built-in test runner (`node --test`).
- `pnpm test` runs both. Keep pure logic in `src/utils/` so it stays testable without a DOM.

## Gotchas and conventions

- **Do not remove `public/free4talk.js` or the `<script>` tag for it** — `window.Free4Talk` is injected by that file and `global.d.ts` declares its shape for TypeScript.
- `global.d.ts` declares the `Free4Talk` global and `Window.Free4Talk`; keep it in sync if the host API changes.
- The app must stay silent when `displayMode === "MINIMIZED"` — the mute wiring lives in `App.tsx`; preserve it.
- Obstacle spawn spacing is computed in **time, not pixels** (see the comment in `spawnObstacle`); changing it naively creates unwinnable "land straight into a hit" patterns.
- Best score and mute state persist under the `dino-run-store` localStorage key; renaming it resets user data.
- ESLint flat config covers `**/*.{ts,tsx,js,mjs,cjs}` but ignores `dist` and generated config files; add new lint-relevant files to those globs if needed.
