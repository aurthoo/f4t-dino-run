# Free4Talk External App Integration for Dino Run

This document explains the Free4Talk External App integration for the Dino Run
game. Based on the Free4Talk External App Integration Protocol.

## Before You Start

### Prerequisites

- Node.js 18+ and pnpm/yarn
- Free4Talk account with Developer Mode enabled
- The app runs inside an iframe within Free4Talk rooms

### Key Concepts

- **External Apps** run inside iframes in Free4Talk rooms
- Communication via `window.postMessage` with `window.parent`
- Participant IDs are temporary and room-scoped
- Three display modes: `NORMAL`, `MINIMIZED`, and custom
- Two protocols for messages: `TCP` (reliable) and `UDP` (best-effort)

### Supported Features in Dino Run

- ✅ Send and receive messages between participants
- ✅ Lobby roster, per-round seats, readiness, and owner-only start
- ✅ Two synchronized players in one owner-authoritative session
- ✅ Read-only spectators for additional participants
- ✅ Display participant names as text (the host renders profile iframes)
- ✅ Handle display mode changes (auto-mute when minimized)
- ✅ Owner/guest role management and host-lost handling
- ✅ TCP and UDP message sending (the app uses TCP for authoritative traffic)

### Unsupported / Limited Features

- ❌ Permanent user identification (IDs change per room)
- ❌ Backend integration (use your own HTTPS backend if needed)
- ❌ Monetization (Free4Talk apps must be free and non-commercial)
- ❌ Collecting personal information

## Integration Protocol

### 1. Initialize Free4Talk

```javascript
// In App.tsx (already implemented)
const free4Talk = window.Free4Talk();
// After setting up event listeners:
free4Talk.sendReady();
```

### 2. Receive Initial Information

Free4Talk sends initial data in this order:

1. `ME` - Current participant `{ id, role }`
2. `PARTICIPANT_LIST` - Array of `{ id, role }`
3. `DISPLAY_MODE` - `'NORMAL'` or `'MINIMIZED'`
4. `READY` - Initialization complete

### 3. Handle Events

The following CustomEvents are dispatched on `window`:

| Event                        | Detail                                    | Description                      |
| ---------------------------- | ----------------------------------------- | -------------------------------- |
| `free4talk:me`               | `{ from, data: { id, role } }`            | Current participant info         |
| `free4talk:participant-list` | `{ from, data: [{ id, role }] }`          | Updated participant list         |
| `free4talk:display-mode`     | `{ from, data: 'NORMAL' \| 'MINIMIZED' }` | Display mode change              |
| `free4talk:ready`            | `{ from, data }`                          | Initialization complete          |
| `free4talk:message`          | `{ from, data: string }`                  | Message from another participant |

### 4. Send Messages

#### Send a Message

```javascript
const free4Talk = window.Free4Talk();
free4Talk.sendMessage("participant-id", "Hello!");
```

#### Send TCP Message (Reliable)

```javascript
free4Talk.sendTcpMessage("participant-id", "Important data");
```

#### Send UDP Message (Best-Effort, Real-Time)

```javascript
free4Talk.sendUdpMessage("participant-id", "Real-time data");
```

### 5. Participant Profiles

This app does not render name/avatar iframes; the Free4Talk host renders participant profiles. Participant info is received through the `free4talk:me` and `free4talk:participant-list` events.

### 6. Display Mode Handling

When `DISPLAY_MODE` is `MINIMIZED`, your app **must mute all audio output**. Dino Run keeps the best/muted state in its Zustand store and calls `setMuted(true)` from an effect on `free4talk:display-mode`; it does not auto-unmute when returning to `NORMAL`, so an explicit mute is respected.

## Project Structure

```
f4t-dino-run/
├── src/
│   ├── App.tsx                # Root component with Free4Talk integration
│   ├── main.tsx               # React root rendering
│   ├── components/Game.tsx    # Multiplayer canvas, input, HUD, overlays
│   ├── components/LobbyOverlay.tsx
│   ├── components/ResultOverlay.tsx
│   ├── net/multiplayerSession.ts   # Owner-authoritative session/transport
│   ├── net/useMultiplayerSession.ts
│   ├── store/free4talkStore.ts # Free4Talk participant and room state
│   ├── store/gameStore.ts     # Zustand store (best score, mute state)
│   └── utils/
│       ├── dinoRun.ts        # Pure lane physics/constants
│       ├── multiplayerRun.ts # Pure shared world, seats, round/snapshots
│       └── drawMultiRun.ts   # Two-lane canvas rendering
└── vite.config.ts
```

## Free4Talk library in this app

- `index.html` loads the client with `<script src="/free4talk.js"></script>`
- `public/free4talk.js` provides `window.Free4Talk()` and dispatches the `free4talk:*` CustomEvents
- `App.tsx` registers those listeners, calls `sendReady()`, and syncs the local best score into the Free4Talk store
- There is no separate `main.js` or `window.antFree4Talk` wrapper in this app

## Testing Locally

### Developer Mode

1. Open Free4Talk with developer mode:

   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```

2. Open App Store and Add New App

3. Load your app at `http://localhost:5173/`

4. The app should:
   - Initialize and send `READY` to Free4Talk
   - Receive `ME`, `PARTICIPANT_LIST`, `DISPLAY_MODE`
   - Handle display mode changes
   - Show the lobby roster with seats/roles/ready; guest READY works; owner START stays disabled until both players are ready and enables after
   - Start the shared round with two lanes; guest input affects only the guest lane; spectators see the state with no controls
   - Owner pause/resume syncs to all clients; guest/spectator have no RESUME
   - Allow message sending/receiving

### Local Development

```bash
# Start dev server
pnpm dev

# Build for production
pnpm build

# Lint
pnpm lint
```

## Publishing Requirements

### Required Files

- `index.html` - Main application entry point
- `icon.png` - 48×48 pixel PNG icon
- All JavaScript, CSS, and assets

### Hosting

- Public GitHub repository
- GitHub Pages enabled
- App accessible via `https://username.github.io/repo/path/`

### Publishing Request

Send email to: `free4talk.help@gmail.com`

```
Subject: Request to Publish an External App on Free4Talk

App Name: Dino Run
App Description: A React-based endless runner with a lobby, two synchronized players, and read-only spectators.
GitHub Username: your-username
GitHub Repository: your-repo
App Path: /
Contact Email: developer@example.com
```

### Content Policy

- ✅ Free and non-commercial
- ✅ No advertisements or monetization
- ✅ No personal information collection
- ✅ No prohibited authentication systems
- ✅ Follow Integration Protocol
- ✅ No negative performance impact on Free4Talk

### Important Notes

- Keep GitHub repository public
- Do not rename/move app directory after publication
- Do not remove `index.html` or `icon.png`
- Contact Free4Talk if changing repository or app path

```

## Development Checklist

### Before Testing
- [ ] Free4Talk Developer Mode enabled
- [ ] App loaded in a Free4Talk room
- [ ] `window.parent` available (running in iframe)
- [ ] CORS/origin validation working

### During Testing
- [ ] `free4talk:ready` event received
- [ ] `free4talk:me` event received with participant ID
- [ ] `free4talk:participant-list` updated correctly
- [ ] `free4talk:display-mode` handled (mute/unmute)
- [ ] Lobby roster/seats/ready shown; owner START gated until both players ready
- [ ] Two-player round runs in two lanes; spectator is read-only; guest input affects only its lane
- [ ] Owner pause/resume syncs to all clients; guest/spectator have no RESUME
- [ ] Messages sent and received via TCP/UDP
- [ ] Profile iframes render correctly

### Before Publishing
- [ ] All required files present (`index.html`, `icon.png`)
- [ ] GitHub Pages configured
- [ ] No advertisements or monetization
- [ ] Privacy policy reviewed
- [ ] Integration Protocol followed
- [ ] Email sent to Free4Talk team
```
