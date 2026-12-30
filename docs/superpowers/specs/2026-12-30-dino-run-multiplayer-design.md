# Dino Run — Multiplayer Design (Free4Talk)

Date: 2026-12-30 · Status: approved by user in conversation · Builder check: nothing important left

## Intent

Free4Talk reviewed the app and rejected the standalone game: External Apps are
supposed to create interaction between participants. This design adds a lobby
and a two-player shared session so at least two people can play together in one
room, with everyone else able to follow.

## Goals

- A lobby where participants join before play, see who is present, take a
  player seat when one is open, mark ready, and let the owner start once both
  players are ready.
- One shared game session with exactly two players. Their inputs and state are
  synchronized; both see each other's dino and actions.
- Additional participants in the room can watch the same session read-only.
- Keep the app static, dependency-light, and inside the existing Vite/React/TS
  architecture. No app server, database, account, or login.
- Preserve the single-player lane rules, scoring, medals, mute-on-minimize, and
  the existing visual style as far as they apply.

## Non-goals / anti-goals

- No chat, emotes, or social/messaging features.
- No more than two players in a round. A third participant is an app-level
  spectator, not a player.
- No direct bumping, combat, or team play in this slice. The two players
  interact by sharing one session and seeing each other's actions; a combat
  variant can be a separate design.
- No host takeover. If the owner leaves, guests see host-lost/ended.
- No authoritative game state in localStorage/IndexedDB. Local best score may
  remain local.
- No accounts, persistent identities, or cross-room state.
- No new runtime dependencies.

## Constraints

- React 19 + TypeScript strict, Vite 8, Zustand, Vitest, node:test. pnpm.
- The app runs in a Free4Talk iframe. Communication is `window.postMessage` to
  `window.parent`, TCP for authoritative state/actions. UDP is not used for
  authoritative data.
- The platform documents only `OWNER` and `GUEST`; there is no spectator role.
  Non-player guests are app-level spectators.
- Production `PARTICIPANT_LIST` carries remote participants only; the local
  participant arrives only in `ME`. The app must synthesize self for every
  roster/seat calculation and must never gate readiness or start on self
  appearing in the list.
- Exactly one Free4Talk `OWNER` per session. Do not elect or promote
  ownership. If runtime discovery shows zero, multiple, or changing owners, stop
  before game authority and treat it as host-lost/new-session rather than
  split-brain.
- Participant ids are room-scoped and may not survive refresh. A same-id return
  can reclaim a seat; a new id is a new participant and must not inherit an old
  seat, board, or score.
- A new participant never fills an empty seat mid-game. Pausing keeps the seat
  and board; replacement requires a new game/lobby.
- The app must show a clear "run inside Free4Talk" state when opened outside
  the host or when the parent/origin check fails.
- Canvas is 480×320 landscape. Keep the existing DPR-aware resize, touch
  controls, and overlay styling language.
- The app must stay silent (muted) when `DISPLAY_MODE === "MINIMIZED"`.

## Approaches considered

1. **Owner-authoritative shared session (chosen).** The Free4Talk `OWNER` owns
   the world. Guests send intents (ready, start, jump, duck) over TCP. The
   owner validates against seats, epoch, phase, and sender, steps the shared
   world once per frame, and broadcasts full snapshots at about 30 Hz. Guests
   render the latest snapshot and never simulate authoritative state. The
   owner loop starts once, not in an `isOwner`-keyed effect. This matches the
   platform's one-owner model and the proven chess-app pattern, and it gives
   one deterministic result for both players and spectators.

2. **Peer-to-peer or client-authoritative.** Rejected. There is no trusted
   authority, clients can diverge or cheat, and host leave has no safe
   takeover. It also cannot give spectators a single coherent state.

3. **Keep single-player and add a separate two-player mode.** Rejected. Two
   code paths can diverge, and the review asks for one shared session, not an
   add-on.

## Gameplay call (my call, not a user decision)

Two lanes side by side in the same 480×320 canvas. Both lanes share speed and
ground; each lane has its own dino, obstacle stream, score, and personal best.
A round ends when either player reaches 500 points, or when both players have
crashed. If one player reaches 500, that player wins. If both crash before
500, the higher score wins; a tie is a draw. A crashed player keeps their seat
and spectates until the round ends; they do not take a new seat mid-round.
Third+ guests are spectators. After a round, the owner can rematch with the
same seats or return to the lobby and clear seats so a new guest can take the
open seat. This is the "interact" for this slice: synchronized shared world,
visible opponents, shared pace, head-to-head score. Direct bumping/combat is
out of scope.

## Data model

### Lane composition

`src/utils/dinoRun.ts` remains the single-player physics module. The new
`src/utils/multiplayerRun.ts` composes two `DinoWorld` values as lanes and
reuses its constants, `jump`, `setDuck`, `spawnObstacle`, `step`, collision,
and scoring helpers. It does not copy physics. The single-player module keeps
its existing behavior and tests; the app replaces its single-player flow with
the shared session.

```ts
interface MultiWorld {
  phase: "lobby" | "playing" | "paused" | "over" | "host-lost";
  epoch: number;          // increments every new round/lobby reset
  revision: number;       // monotonic per epoch, increments on every publish
  seats: (string | null)[]; // [owner, guest-or-null]
  players: Record<string, {
    seat: 0 | 1;
    ready: boolean;
    alive: boolean;
    score: number;
    best: number;
  }>;
  lanes: [DinoWorld, DinoWorld];
  target: number;         // 500
  result: RoundResult | null;
}

interface RoundResult {
  winnerId: string | "draw";
  reason: "target" | "both-down";
  scores: Record<string, number>;
}
```

A lane's `DinoWorld.phase` is `"over"` when that player has crashed; the
multi-world phase remains `"playing"` while at least one lane is alive. The
owner skips stepping a lane that is not `"playing"`. Shared speed is
`speedFor(max(player scores))` and is applied to both lanes before each step.

### Snapshot

Every authoritative state change publishes a full, JSON-safe snapshot. Schema
version is 1.

```ts
interface Snapshot {
  type: "snapshot";
  protocolVersion: 1;
  epoch: number;
  revision: number;
  phase: MultiWorld["phase"];
  seats: (string | null)[];
  players: Record<string, {
    seat: 0 | 1;
    ready: boolean;
    alive: boolean;
    score: number;
    best: number;
  }>;
  lanes: [
    { score: number; best: number; dino: Dino; obstacles: Obstacle[];
      clouds: Cloud[]; speed: number; distance: number; legT: number;
      groundOff: number; shake: number; flashT: number; milestone: number;
      phase: DinoPhase },
    // same shape for lane 2
  ];
  target: number;
  result: RoundResult | null;
}
```

The snapshot includes clouds for rendering, but gameplay state is the dino,
obstacles, scores, seats, phase, and result. Validation checks finite numbers,
array lengths, valid kinds/enums, and expected counts. An invalid snapshot is
ignored and triggers a resync request; it is never partially applied.

### Messages

Guest/owner to owner (TCP):

- `{ type: "ready", ready: boolean }`
- `{ type: "start" }` — owner only; ignored from guests.
- `{ type: "jump" }` — discrete, only for the sender's live lane.
- `{ type: "duck", down: boolean }` — level input, throttled by the sender.
- `{ type: "resync" }` — asks the owner for the current snapshot.
- `{ type: "return-to-lobby" }` — owner-only in this slice; guests see
  "waiting for host" after a round.

Owner to everyone (TCP): a full `Snapshot` on every discrete change and at
about 30 Hz while playing. The owner also publishes immediately on lobby
changes, start, pause, resume, round end, and host-lost.

The forwarded `from` identifies the sender. A `senderId` inside the payload is
never trusted. Messages from an unknown id, a spectator, a dead lane, a stale
epoch, or an invalid phase are dropped silently (the owner UI explains the
reason locally where useful).

## Session and lobby rules

- **Identity/roster.** `ME` is local identity. Build the effective roster as
  `[ME, ...PARTICIPANT_LIST.filter(p => p.id !== ME.id)]` for display and seat
  logic. Treat the list as full snapshots but tolerate repeats and
  out-of-order delivery.
- **Seats.** Seat 0 is the owner, fixed. Seat 1 is the first guest who joins
  an open seat in the lobby. Everyone else is a spectator. Seats are per round.
  A new id never fills a seat mid-game. In the lobby, a new guest takes an open
  seat; if the seat is full, they spectate. After a round ends, returning to
  the lobby clears seats and readiness so new guests can take them.
- **Readiness.** A player can toggle ready. The owner can start only when both
  seats are filled, both are ready, and the phase is lobby. The UI disables
  Start and shows the reason ("Waiting for opponent", "Waiting for both to
  ready", "Spectator"). A guest's `start` is ignored by the owner.
- **Round start.** Owner `start` increments the epoch, resets both lanes,
  clears readiness, sets both players alive, and sets phase `playing`. It
  publishes immediately.
- **Round play.** The owner drains queued actions in arrival order, applies
  each to the sender's live lane, steps both lanes once, updates shared speed,
  checks the target/both-down result, and publishes at the cadence. A stale
  epoch or a phase that no longer accepts an action is dropped.
- **Round end.** Set phase `over`, store the result, publish. The owner sees
  Rematch (start a new round with the same seats) and Lobby (clear seats/readiness,
  phase lobby, epoch increments). Guests see the result and "waiting for host";
  they cannot start or end the round.
- **Pause.** The owner pausing (P/Esc) pauses the authoritative round and
  publishes; input is frozen and the board/score do not change. When the
  owner's display mode becomes `MINIMIZED`, the owner pauses and publishes
  `paused`; returning to `NORMAL` resumes only if seats/players are still
  valid. A guest minimizing does not pause by default. A paused/new-game/over
  snapshot must not re-enable input or restart the round.
- **Seated departure.** If a seated player leaves, the owner pauses and marks
  the seat empty; a new id must not fill it mid-round. The owner can end the
  round and return to the lobby. A same-id return in the lobby can reclaim the
  seat; in a round it does not.
- **Host leave.** Guests identify the single `OWNER` in the effective roster.
  If it disappears (or zero/multiple owners appear), they set phase
  `host-lost`, stop accepting input, and show that the session ended. There is
  no takeover. A later `OWNER` is a new session with a fresh lobby, not a
  resume.
- **Refresh/new id.** A refreshed guest may get a new id and therefore spectate
  if seats are full. A same-id return can reclaim a seat only in the lobby or
  when the seat is legitimately open; it never inherits an old board or score.
- **Resync.** A guest requests a snapshot on roster/identity changes, after a
  gap, or when it rejects an invalid/stale snapshot. The owner replies with a
  full snapshot. Duplicate bootstrap responses must not create a second guest
  session or reset sequence state.

## Client behavior

- The owner simulates its world on a 60 Hz interval (not `requestAnimationFrame` — rAF is paused in background iframes, which exposed the bug in the mock harness) and renders it. Guests
  render the latest snapshot. If 30 Hz looks steppy, raise the publish cadence
  rather than letting guests simulate ahead.
- The owner runs one loop started once (not an effect keyed on `isOwner`). It
  drains the action queue, steps, and publishes. Guests keep sending input at
  about 20 Hz and never guess authoritative state.
- Lobby, playing, paused, and over are visually distinct. The roster shows
  every participant with name/avatar when the official profile iframe is
  available and a text fallback otherwise (`Guest <short id>`), plus seat,
  role, ready, and "you" badges. Names are display-only; ids are identity.
- Only a player sees JUMP/DUCK controls and the keyboard/pointer input. A
  spectator sees the scores and the world but no controls. After game over,
  input is disabled for everyone until the owner starts a new round or the
  lobby resets.
- The owner's local audio keeps the existing beeps; audio is muted in
  `MINIMIZED`. Guests do not need audio for authoritative state; optional
  local feedback is out of scope.
- Opening outside Free4Talk, or failing the parent/origin check, shows a clear
  "Open this app inside a Free4Talk room" state instead of a blank canvas.

## Files

- `src/utils/multiplayerRun.ts` (new) — pure shared world, seats, round
  transitions, action application, snapshot serialization/validation. No DOM,
  audio, or React.
- `src/net/multiplayerSession.ts` (new) — Free4Talk message routing, parent
  origin capture, owner tick/publish loop, action queue, resync, roster
  reconciliation, host-lost detection. No rendering.
- `src/components/Game.tsx` (modify) — lobby and result overlays, two-lane
  rendering, local input actions, HUD for both players, role guards, pause,
  rematch/lobby buttons.
- `src/App.tsx` (modify) — wire the session, synthesize self, handle display
  mode/owner pause, standalone gate, keep the existing store/mute behavior.
- `src/utils/dinoRun.ts` — keep as the lane physics module; no behavior change
  unless a test requires it.
- `tests/multiplayerRun.test.ts` (new) — pure rules/snapshot tests.
- `tests/multiplayerSession.test.ts` (new) — in-memory two/three-client
  transport tests for convergence, spectator blocking, stale/invalid
  messages, and host-lost.
- `README.md`, `AGENTS.md`, `FREE4TALK.md` — update the architecture and
  multiplayer behavior; remove stale Breakout references.

## Test plan

- Pure: owner seat 0, first guest seat 1, second guest spectator; lobby start
  rejected until both ready; start resets epoch/lanes/scores; shared speed;
  lane crash leaves the other alive and the round continues; target 500 ends
  with the winner; both crash picks the higher score, tie is draw; a dead lane
  is not stepped; stale/duplicate/invalid snapshots rejected; higher epoch
  applied; input for a spectator/other seat/dead lane ignored; pause freezes
  scores; host-lost with no owner; new id mid-game does not take a seat;
  seated departure in lobby frees the seat, in play pauses.
- Session: two-client in-memory transport — owner starts, guest readies and
  plays, scores converge, third participant is read-only, pause/resume, rematch,
  refresh/new id, stale snapshot rejection. Use the real pure logic, no mocked
  clock/state.
- Browser: mock-parent harness with owner, guest, and spectator iframes/pages,
  driven with real input; verify lobby, ready, start, both dinos moving,
  scores, spectator blocking, pause, and game over. If real Free4Talk developer
  mode with two browser profiles is available, run that too and label the
  result real-room. Otherwise report mock-verified explicitly; never present a
  mock as a real-room pass.
- Gates: `pnpm test`, `pnpm lint`, `pnpm build`; then load the dev server and
  production preview. Green gates do not prove a canvas game runs; drive it
  with real input.

## Publishing / resubmission

Keep the repo public and Pages enabled; do not move the app path or rename
index.html/icon.png. After implementation and verification, draft a reply to
`free4talk.help@gmail.com` with the same subject and required fields, stating
that the lobby and two-player shared session were implemented and how they
were verified (real room if run, otherwise mock-verified). Publication is not
guaranteed; be ready for another review.

## Implementation status and verification (2026-12-30)

Implemented:
- `src/utils/multiplayerRun.ts` — two-lane shared world, seats, lobby/round
  transitions, actions, shared speed, round end rules, snapshots/validation.
- `src/net/multiplayerSession.ts` — owner-authoritative session, action queue,
  60 Hz owner tick, ~30 Hz snapshots, epoch/revision, resync, roster
  reconciliation, host-lost, minimize pause.
- `src/net/useMultiplayerSession.ts` — React wiring, parent/origin, standalone
  state, event relay.
- `src/components/Game.tsx`, `LobbyOverlay.tsx`, `ResultOverlay.tsx`,
  `src/utils/drawMultiRun.ts` — two-lane rendering, local input, HUD, lobby,
  result, role guards, touch controls, mute-on-minimize.
- `src/utils/dinoRun.ts` — lane-width-aware physics (240 shared lanes, 480
  single-player default).

Verified (mock, not a live Free4Talk room):
- `pnpm test`: node:test 7/7 and Vitest 40/40 across `dinoRun`,
  `multiplayerRun`, and `multiplayerSession`.
- `pnpm lint` clean; `pnpm build` succeeds.
- Temporary three-client mock-parent harness (owner/guest/spectator iframes
  running the built app, real DOM clicks and keyboard dispatch, mocked
  `ME`/`PARTICIPANT_LIST`/`READY`): 17/17 checks pass — remote-only roster
  synthesis, start gating, both players playing, touch controls only for
  players, spectator read-only, host pause synced to guest/spectator, no
  guest/spectator RESUME, resume synced. The harness was removed after the
  run so it is not shipped in `dist`.

Harness issues found and fixed:
- The owner tick on `requestAnimationFrame` was paused in background iframes;
  the owner now ticks on a 60 Hz interval.
- Pause/resume/minimize did not bump the world revision, so guests rejected
  the pause snapshot as a duplicate; discrete phase changes now increment it.
- The harness relay compared iframe elements instead of `contentWindow` in
  `event.source`, so no messages were forwarded; fixed in the harness.

Real Free4Talk room verification: not run. Do not present the mock harness as
a live-room pass.