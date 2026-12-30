# Dino Run Multiplayer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Free4Talk lobby and a two-player owner-authoritative shared Dino Run session, with spectators read-only, while preserving the existing visual style and build/test gates.

**Architecture:** Pure shared-world module composes two `DinoWorld` lanes; a session layer owns Free4Talk messaging, seats, the owner tick, snapshots, epoch/revision, and roster reconciliation; the React component owns canvas rendering, input, HUD, and overlays. The app is multiplayer-only inside Free4Talk, with a clear standalone state.

**Tech Stack:** React 19, TypeScript strict, Vite 8, Zustand, Vitest, node:test, pnpm. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-30-dino-run-multiplayer-design.md`

> **Status:** implemented and verified with a temporary three-client mock-parent harness (17/17 checks) and the full test/lint/build gates. Real Free4Talk room verification was not run. See the design doc's "Implementation status and verification" section.

## Global Constraints

- Static app, no new runtime dependencies, no app server/database/accounts.
- Free4Talk TCP for all authoritative messages; UDP not used.
- One owner; no host takeover; host-lost when the owner disappears.
- Production `PARTICIPANT_LIST` is remote-only; synthesize self from `ME`.
- A new participant id never fills an empty seat mid-game; same-id return rules only.
- Shared state never in localStorage/IndexedDB; local best score stays local.
- Keep the 480×320 canvas, DPR resize, touch controls, muted-in-MINIMIZED behavior, and existing visual style.
- `pnpm test`, `pnpm lint`, and `pnpm build` must pass before claiming done. Do not commit or push unless the owner asks.

## Review Focus

1. Stale or duplicate snapshots: guests must ignore an older epoch/lower revision and an equal revision, and request a resync only when the snapshot is invalid.
   Test: `tests/multiplayerRun.test.ts` revision/epoch acceptance plus `tests/multiplayerSession.test.ts` stale/invalid transport.
2. Invalid snapshot shape: a malformed payload must never partially apply; the guest asks for a full resync.
   Test: `parseSnapshot` rejects bad lanes/players/enums; session sends `resync` once.
3. Spectator input: a third participant must not be able to ready, start, jump, duck, or end the round.
   Test: `applyAction` rejects spectator actions; session test with a third client shows no state change.
4. New id mid-game: a newcomer must not take an open/occupied seat or inherit a board/score; in the lobby they may take the open seat.
   Test: `assignGuest`/session roster tests for lobby versus playing.
5. Host leave/minimize: guests show host-lost with no takeover; owner minimize pauses and resumes without changing scores/board; guest minimize does not pause.
   Test: session roster-removal host-lost test; pause/resume pure/session test.

---

### Task 1: Lane width support in `dinoRun.ts`

**Files:**
- Modify: `src/utils/dinoRun.ts`
- Test: `tests/dinoRun.test.ts`

**Interfaces:**
- Add `width: number` to `DinoWorld`.
- Change `createWorld(best = 0, width = W): DinoWorld` to use `width` for clouds and store it.
- `makeCloud(width)` / `recycleCloud(cloud, width)` use the lane width.
- `spawnObstacle` uses `world.width + 20` instead of `W + 20`.
- `updateEffects` uses `world.width` for cloud recycling.
- Existing single-player calls keep 480 and existing behavior/tests.

- [ ] **Step 1: Write failing tests**
  Add tests: `createWorld(0, 240).width === 240`; all cloud x in `[0, 240)`; after `spawnObstacle`, the new obstacle `x === 260`; `createWorld(0)` still has width 480 and clouds within 480.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm vitest run tests/dinoRun.test.ts -t "lane width"`
  Expected: FAIL because `width`/the new behavior does not exist.

- [ ] **Step 3: Implement the width parameter**
  Add the field and thread it through cloud creation/recycling and obstacle spawning. Keep `W` as the default single-player width.

- [ ] **Step 4: Run tests**
  Run: `pnpm vitest run tests/dinoRun.test.ts`
  Expected: PASS, including all existing single-player tests.

- [ ] **Step 5: Commit only if asked**
  Otherwise leave the working tree changed.

---

### Task 2: Pure shared-world model, lobby, seats, and actions

**Files:**
- Create: `src/utils/multiplayerRun.ts`
- Test: `tests/multiplayerRun.test.ts`

**Interfaces:**
- Export `LANE_W = 240`, `LANE_DINO_X = 40`, `ROUND_TARGET = 500`, `MULTIPLAYER_PROTOCOL_VERSION = 1`.
- Export `MultiPhase`, `PlayerState`, `RoundResult`, `MultiWorld`, `ClientAction`, `AppliedAction`.
- `createLobby(ownerId: string, guestIds?: string[]): MultiWorld`
- `assignGuest(world: MultiWorld, guestId: string): boolean`
- `releasePlayer(world: MultiWorld, playerId: string): void`
- `setReady(world: MultiWorld, playerId: string, ready: boolean): boolean`
- `startRound(world: MultiWorld): { ok: true } | { ok: false; reason: string }`
- `applyAction(world: MultiWorld, playerId: string, action: ClientAction): AppliedAction`
- `returnToLobby(world: MultiWorld): boolean`
- `stepRound(world: MultiWorld, dt: number): StepResult`
- `createSnapshot(world: MultiWorld): Snapshot`
- `parseSnapshot(value: unknown): Snapshot | null`

Rules:
- Seat 0 is the owner, seat 1 the first guest. Lobby only for new seats; playing/over never assigns a new id.
- `startRound` succeeds in lobby only with both seats filled and both ready; in over with both seats filled (rematch). It increments epoch, resets lanes/scores/readiness/alive, sets playing, revision 0.
- `applyAction` handles ready, owner-only start/return-to-lobby, and jump/duck for a live player in the sender's seat. Spectators, dead players, wrong seats, and wrong phases are rejected.
- `releasePlayer` in lobby clears the seat; in playing/paused ends the round with `reason: "opponent-left"` and the other player as winner; over is a no-op.
- Every mutation increments `revision` when it changes state.
- `stepRound` is task 3; keep its signature here.

- [ ] **Step 1: Write failing tests**
  Cover: owner seat 0, first guest seat 1, second guest rejected; assign in playing rejected; ready toggle; start blocked until both ready and succeeds when both ready; start from guest rejected; jump/duck applied to the sender's lane; dead/spectator actions rejected; release in lobby frees seat, release in play ends with opponent-left; rematch from over starts with same seats; return-to-lobby owner-only.
  Use deterministic lanes: after creating a lobby, set `world.lanes[0]`/`[1]` to known states and call `applyAction`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm vitest run tests/multiplayerRun.test.ts -t "lobby"`
  Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the model and lobby/actions**
  Reuse `DinoWorld`, `jump`, `setDuck`, and `speedFor` from `dinoRun`. Do not copy physics. Lane creation uses `createWorld(best, LANE_W)` and sets `dino.x = LANE_DINO_X`.

- [ ] **Step 4: Run tests**
  Run: `pnpm vitest run tests/multiplayerRun.test.ts`
  Expected: PASS for lobby/action tests.

- [ ] **Step 5: Commit only if asked**

---

### Task 3: Simulation, round result, snapshots, and validation

**Files:**
- Modify: `src/utils/multiplayerRun.ts`
- Test: `tests/multiplayerRun.test.ts`

**Interfaces:**
- `stepRound(world, dt)` returns `{ events: MultiEvent[]; ended: boolean; result: RoundResult | null }`.
- `MultiEvent = { playerId: string; type: "jump" | "land" | "point" | "duck" | "hit" }`.
- `Snapshot` and `LaneSnapshot` as designed; include `width` in each lane snapshot.
- `parseSnapshot` rejects malformed/non-finite/invalid-enum data and inconsistent seats/players.

Rules:
- Shared speed is `speedFor(max(player scores))`, applied to both lanes before stepping.
- Skip lanes whose `DinoWorld.phase !== "playing"` or whose player is not alive.
- On a lane result, mark that player dead, set lane phase `"over"`, sync score/best.
- End on any alive lane reaching 500 (`reason: "target"`), or when no lanes are alive (`reason: "both-down"`; higher score wins, tie draw).
- `releasePlayer` opponent-left uses `reason: "opponent-left"` and the other player as winner.
- Increment revision when scores, deaths, phase, or result change.
- `createSnapshot` includes full lanes for rendering plus seats/players/phase/epoch/revision/target/result.
- `parseSnapshot` validates two lanes, lane width 240, finite numbers, valid dino/obstacle/cloud fields, valid player/seat consistency, and enum values.

- [ ] **Step 1: Write failing tests**
  Cover: both lanes advance and share speed; one lane crash leaves the other alive and the round continues; 500 ends with the winner; both crash picks higher score/tie draw; dead lane is not stepped; pause returns no events; snapshot round-trips; malformed snapshots (missing lane, bad obstacle, non-finite, inconsistent seat) return null.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm vitest run tests/multiplayerRun.test.ts -t "stepRound"`
  Expected: FAIL because `stepRound`/snapshot validation do not exist.

- [ ] **Step 3: Implement simulation/snapshots**
  Drive both lanes through the existing `step`; map lane results to player state; build plain snapshots; validate with a strict type guard.

- [ ] **Step 4: Run tests**
  Run: `pnpm vitest run tests/multiplayerRun.test.ts`
  Expected: PASS for all pure tests.

- [ ] **Step 5: Commit only if asked**

---

### Task 4: Free4Talk session layer and in-memory transport tests

**Files:**
- Create: `src/net/multiplayerSession.ts`
- Test: `tests/multiplayerSession.test.ts`

**Interfaces:**
- `MultiplayerSession` constructor takes `{ me, getRemote, send, sendParent, onSnapshot, onStatus, now? }`.
- Methods: `start()`, `dispose()`, `setMe()`, `setRemote()`, `setDisplayMode()`, `handleMessage(from, data)`, `sendAction(action)`, `tick(dt)`, `publishNow()`, `getWorld()`, `getSnapshot()`.
- Owner: owns `MultiWorld`, assigns seats in lobby from remote ids, releases/end on seated departure, drains actions, ticks at 60 Hz, publishes immediately on discrete changes and ~30 Hz during play.
- Guest: stores the last accepted snapshot/epoch/revision, applies higher epochs/same-epoch higher revisions, sends `resync` on invalid or gap, ignores stale/duplicate, detects owner/host-lost from the roster, sends actions to the current owner.
- Parent READY triggers an owner lobby publish or guest resync; app READY is sent once with one retry.
- Display mode MINIMIZED pauses the owner with a minimize reason; NORMAL resumes only that reason. Guest minimize does not pause.

- [ ] **Step 1: Write failing in-memory transport tests**
  Build two sessions (owner/guest) with a relay; a third spectator session. Assert: owner lobby snapshot reaches guest; guest ready + owner start reaches playing; both lanes advance and scores converge; guest jump/duck affects only the guest lane; spectator receives snapshots but cannot act; stale/invalid snapshot handling; host-lost when the owner is removed from the guest roster; lobby new guest takes seat 2; mid-game new guest does not.
  Use explicit `tick(dt)`/`publishNow()` and a controllable `now` for cadence; do not use real time or mocked game clocks.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm vitest run tests/multiplayerSession.test.ts`
  Expected: FAIL because the session does not exist.

- [ ] **Step 3: Implement the session**
  Keep rendering out of it. Use the pure module for all state transitions. Send payloads as objects over the injected transport. Route owner/guest behavior by the local `ME` role. Latch owner departure; do not resurrect a stale roster.

- [ ] **Step 4: Run tests**
  Run: `pnpm vitest run tests/multiplayerSession.test.ts`
  Expected: PASS for session/transport tests.

- [ ] **Step 5: Commit only if asked**

---

### Task 5: Lobby, two-lane rendering, input, HUD, and result UI

**Files:**
- Modify: `src/components/Game.tsx`
- Create: `src/components/Lobby.tsx` (or equivalent lobby panel)
- Create: `src/components/ResultPanel.tsx` (or equivalent result panel)
- Create: `src/net/useMultiplayerSession.ts` (hook wiring the session to React)
- Modify: `src/App.tsx`
- Modify: `src/App.css`
- Test: existing pure/session tests plus a browser harness (Task 6)

**Interfaces:**
- The hook returns `{ status, snapshotRef, ui, isOwner, isPlayer, seat, players, roster, sendAction, startRound, returnToLobby, rematch }` or equivalent, with the latest snapshot in a ref for 60 Hz canvas drawing and discrete UI in React state.
- `Game.tsx` renders two 240px lanes side by side; owner draws its live world, guests draw the latest snapshot. Local players see JUMP/DUCK and keyboard input; spectators see no controls. Lobby shows the effective roster (self synthesized), seat/role/ready/you badges, Ready for players, Start for the owner only when both are ready, and spectator/waiting reasons. Result shows both scores, winner/draw, owner Rematch/Lobby, guest waiting state. Pause is owner-only; host-lost/standalone states are distinct.
- Reuse the existing palette/overlay styles; add minimal styles for two lanes/roster/badges. Keep the mute button and footer.

- [ ] **Step 1: Write failing tests where feasible**
  Pure/session tests already cover rules. Add a small hook/render test only if the repo has a DOM harness; otherwise the browser harness is the failure-first check for lobby/start/input/spectator/pause/result.

- [ ] **Step 2: Run existing tests and verify no regressions**
  Run: `pnpm test`
  Expected: existing single-player/store/layout tests still pass.

- [ ] **Step 3: Implement the hook and UI**
  Replace the single-player start/play/over flow with the session-driven lobby/play/result flow. Keep the canvas loop alive once; owner renders the live world, guests render the latest snapshot. Input goes through `sendAction`; the owner's own input goes through the same queue. Disable controls for spectators/over/paused/remote players.

- [ ] **Step 4: Implement App wiring and standalone gate**
  Wire the session to ME/PARTICIPANT_LIST/DISPLAY_MODE/parent READY; synthesize self for roster; show "Open this app inside a Free4Talk room" outside the host or when the parent/origin check fails; keep mute-on-minimize and the footer.

- [ ] **Step 5: Run build/lint and fix type/lint issues**
  Run: `pnpm build && pnpm lint`
  Expected: PASS.

- [ ] **Step 6: Commit only if asked**

---

### Task 6: Verification, docs, and resubmission note

**Files:**
- Test/verification: temporary or checked-in two-client mock-parent harness (owner, guest, spectator)
- Modify: `README.md`, `AGENTS.md`, `FREE4TALK.md` as needed
- Draft: Free4Talk resubmission email

- [ ] **Step 1: Run all gates**
  Run: `pnpm test`, `pnpm lint`, `pnpm build`
  Expected: PASS.

- [ ] **Step 2: Browser/mock-parent verification**
  Serve the app and a harness page with two app iframes (owner/guest) plus an optional spectator. Inject `ME`, remote-only `PARTICIPANT_LIST`, and `READY`; relay TCP MESSAGE commands. Drive Ready/Start on the owner, play both lanes, verify both scores/dinos converge, spectator read-only, pause/resume, rematch/lobby, and host-lost when the owner is removed. If real Free4Talk dev mode with two profiles is available, run that too. Label results real-room or mock-verified; never present a mock as real-room.

- [ ] **Step 3: Manual/visual check**
  Load the dev server and production preview; verify canvas is not blank, controls work, lobby/roster is readable, and the minimized mute behavior still holds. Bring tabs to front; backgrounded rAF is throttled and is not an app bug.

- [ ] **Step 4: Update docs and draft the resubmission email**
  Update README/AGENTS/FREE4TALK.md architecture and multiplayer behavior; remove stale Breakout references. Draft an email to `free4talk.help@gmail.com` with the same subject and required fields, stating what was implemented and exactly what was verified (real room or mock-verified).

- [ ] **Step 5: Final report**
  - Report what changed, which tests/gates ran, what was verified in the browser, what remains (e.g., real-room submission if the user sends the email), and any known limitations. Do not claim a real-room pass that was not run.

---

## Final verification log (2026-12-30)

- `pnpm build`: success (30 modules, production bundle).
- `pnpm lint`: clean (exit 0).
- `pnpm test`: node:test 7/7; Vitest 3 files / 40 tests / 40 pass.
- Temporary three-client mock-parent harness: 17/17 checks pass (rosters, remote-only self synthesis, start gating, both playing, touch controls for players only, spectator read-only, host pause synced, no guest/spectator RESUME, resume synced). Harness removed from `public/` afterward.
- Bugs found by the harness and fixed: owner tick on rAF in background iframes -> 60 Hz interval; pause snapshot with an unchanged revision rejected by guests -> pause/resume/minimize bump the revision; harness relay compared iframe elements instead of `contentWindow`.
- Real Free4Talk room: not run. Report mock-verified only.