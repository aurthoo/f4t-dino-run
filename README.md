# Dino Run - Free4Talk External App

**Dino Run** is a React-based endless runner game built as an External App for [Free4Talk](https://free4talk.com). A dinosaur sprints through the desert; jump the cacti, duck the birds, and survive as the speed climbs. It runs inside an iframe within Free4Talk rooms, communicating through the Free4Talk Integration Protocol.

## Overview

Dino Run is a classic endless runner. Jump with `SPACE`, `↑`, a click, or a tap; hold `↓` to duck under low-flying birds; press `P` or `Esc` to pause. The game features:

- **Endless desert run** with cacti (single, double, big) and two bird heights that appear past 300 points
- **Speed ramp** — the world gets +0.5 faster every 100 points, up to a cap
- **Score and best HUD** with a milestone flash every 100 points
- **Best score persistence**, medal rankings, and a new-record badge
- **Sound toggle** and automatic muting when the room is minimized
- **On-screen JUMP / DUCK buttons** so touch players are never stuck
- **Share score** via clipboard
- **Responsive canvas** (480×320 landscape) for desktop and mobile

The app follows the [Free4Talk External App Integration Protocol](https://github.com/daoquangphuong/app-store), communicating with Free4Talk via `window.postMessage` and rendering participant profiles using iframes.

## Development

### Prerequisites

- Node.js 18+ and pnpm
- Free4Talk account with Developer Mode enabled
- The app runs inside an iframe within Free4Talk rooms

### Local Development

```bash
# Start development server
pnpm dev

# Build for production
pnpm build

# Lint code
pnpm lint

# Run unit tests
pnpm test

# Preview production build
pnpm preview
```

### Project Structure

```
f4t-dino-run/
├── src/
│   ├── App.tsx               # Root component with Free4Talk integration
│   ├── App.css               # Layout, canvas, HUD, overlays, touch controls
│   ├── main.tsx              # React root rendering
│   ├── components/Game.tsx   # Dino Run canvas, input, loop, HUD, audio
│   ├── store/free4talkStore.ts # Free4Talk participant and room state
│   ├── store/gameStore.ts     # Zustand store (best score, mute state)
│   └── utils/dinoRun.ts       # Pure game constants, types, and logic
├── public/
│   ├── free4talk.js          # Free4Talk API library
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── tests/
│   ├── dinoRun.test.ts       # Pure logic tests
│   ├── free4talkStore.test.mjs
│   └── responsive-layout.test.mjs
├── vite.config.ts            # Vite configuration
├── eslint.config.js          # ESLint configuration
├── tsconfig.json             # TypeScript config
├── tsconfig.app.json         # App TypeScript config
├── tsconfig.node.json        # Node TypeScript config
└── package.json              # Dependencies
```

### Free4Talk Integration

The app integrates with Free4Talk using the official protocol:

1. **Initialization**: `window.Free4Talk()` is called in `App.tsx` to initialize the Free4Talk context
2. **Ready state**: `free4Talk.sendReady()` sends the initialization complete signal
3. **Participant info**: Receives `ME`, `PARTICIPANT_LIST`, and `DISPLAY_MODE` events
4. **Message handling**: Sends and receives TCP/UDP messages between participants
5. **Profile rendering**: Renders participant name and avatar iframes
6. **Display mode handling**: Mutes audio when the display mode is `MINIMIZED`

Key event listeners in `App.tsx`:

- `free4talk:me` - Current participant info `{ id, role }`
- `free4talk:participant-list` - Array of participant objects
- `free4talk:display-mode` - `'NORMAL'` or `'MINIMIZED'`
- `free4talk:ready` - Initialization complete
- `free4talk:message` - Message from another participant

The pure game logic lives in `src/utils/dinoRun.ts`; `Game.tsx` owns only the canvas, rAF loop, input, HUD, overlays, and audio. This keeps the rules testable with `pnpm test`.

### Testing Locally

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Open App Store and Add New App
3. Load your app at `http://localhost:5173/`
4. Verify:
   - `free4talk:ready` event received
   - `free4talk:me` event received with participant ID
   - `free4talk:participant-list` updated correctly
   - `free4talk:display-mode` handled (audio mutes when minimized)
   - START (or `SPACE` / tap) begins the run; `↑` jumps, `↓` ducks, on-screen buttons work
   - Score climbs as you run; the game-over overlay shows after a collision
   - PLAY AGAIN resets; best and mute persist across reload

### Publishing Requirements

#### Required Files

- `index.html` - Main application entry point
- `icon.png` - 48×48 pixel PNG icon (must exist in `public/`)

#### Hosting

- Public GitHub repository with GitHub Pages enabled
- App accessible via `https://username.github.io/repo/path/`

#### Publishing Request

Send email to: `free4talk.help@gmail.com`

```
Subject: Request to Publish an External App on Free4Talk

App Name: Dino Run
App Description: A React-based endless runner where a dinosaur jumps cacti and ducks birds through an ever-faster desert.
GitHub Username: your-username
GitHub Repository: your-repo
App Path: /
Contact Email: developer@example.com
```

#### Content Policy

- ✅ Free and non-commercial
- ✅ No advertisements or monetization
- ✅ No personal information collection
- ✅ Follow Integration Protocol
- ✅ No negative performance impact on Free4Talk

#### Important Notes

- Keep GitHub repository public
- Do not rename/move app directory after publication
- Do not remove `index.html` or `icon.png`
- Contact Free4Talk if changing repository or app path

## Available Scripts

| Script         | Description                                       |
| -------------- | ------------------------------------------------- |
| `pnpm dev`     | Start development server at http://localhost:5173 |
| `pnpm build`   | Build production bundle                           |
| `pnpm lint`    | Run ESLint                                        |
| `pnpm test`    | Run unit tests                                    |
| `pnpm preview` | Preview production build                          |

## License

MIT License - feel free to use this code for your own Free4Talk External App.
