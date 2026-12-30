# Draft reply to Free4Talk — Dino Run multiplayer update

Draft only. Send it after the user decides whether to also run a live Free4Talk room.

To: free4talk.help@gmail.com
Subject: Re: Dino Run — multiplayer update (lobby + two-player shared session)

Hello Free4Talk team,

Thank you for the review and for the clear feedback. I have updated the Dino Run
external app so it is no longer a standalone game: it now has a lobby and a
two-player shared session inside the room.

What changed

- Lobby
  - Participants who join see the room roster, with seat, role (owner/guest/
    spectator), ready state, and a "you" badge.
  - The owner is seat 1 and keeps it. The first guest to join takes seat 2.
    Everyone else is a spectator and can watch but not play.
  - Players mark themselves ready. The owner can start only when both seats are
    filled and both players are ready. Guests cannot start.
  - Seats are per round. When a round ends, everyone returns to the lobby and
    seats are cleared, so a new guest can take the open seat.

- Multiplayer gameplay
  - One owner-authoritative session drives the game; guests send actions and
    receive synchronized state. There is no peer-to-peer authority and no
    client-side simulation.
  - Two players share one round in two side-by-side lanes and see each
    other's dino, actions, scores, and round result. A round ends when a player
    reaches 500 points or when both players are down (higher score wins; a tie
    is a draw).
  - A third participant is an app-level spectator: they see the same live
    session but have no controls and cannot start, ready, jump, duck, or end
    the round.
  - If the owner leaves, guests see host-lost; there is no host takeover. A new
    owner starts a fresh lobby/session rather than resuming the old one.
  - If the owner minimizes the room, the round pauses and resumes when the room
    is normal again. Guest minimize does not pause the owner's round.

- Preserved behavior
  - The existing lane rules, scoring, speed ramp, medals, pause, touch
    JUMP/DUCK controls, mute-on-minimized behavior, and the existing visual
    style are kept.
  - The app remains static: no app server, database, accounts, or login, and no
    new runtime dependencies.

How it was verified

- `pnpm test`, `pnpm lint`, and `pnpm build` pass. The suite covers pure
  shared-world rules (seats, readiness, round end, shared speed, snapshot
  validation/staleness) and the in-memory two/three-client session transport
  (ready/start gating, lane isolation, spectator blocking, pause/resume,
  host-lost, stale/invalid messages).
- I also ran a temporary three-client mock-parent harness with the built app:
  owner, guest, and spectator iframes with the real UI, mocked Free4Talk
  handshake, and a message relay. It passed 17/17 checks, including lobby
  rosters, owner-only start gating, both players playing, touch controls for
  players only, spectator read-only, host pause synced to the other clients,
  no guest/spectator RESUME controls, and resume syncing.

I want to be precise: that browser check used a mock parent harness, not a live
Free4Talk room with two real profiles. I am running a live-room check and will
confirm the final result before treating the submission as fully verified.

Known limitations

- At most two players per round; a third participant is a spectator.
- No direct bumping/combat or team play in this update.
- No accounts, persistent identities, or cross-room state.

Thank you for the review. I would be glad to address anything else the review
team needs.

Best regards,
Aurtho