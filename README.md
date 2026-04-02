```
██████╗  █████╗ ███████╗██╗  ██╗    ██████╗ ██╗   ██╗███████╗██╗
██╔══██╗██╔══██╗██╔════╝██║  ██║    ██╔══██╗██║   ██║██╔════╝██║
██║  ██║███████║███████╗███████║    ██║  ██║██║   ██║█████╗  ██║
██║  ██║██╔══██║╚════██║██╔══██║    ██║  ██║██║   ██║██╔══╝  ██║
██████╔╝██║  ██║███████║██║  ██║    ██████╔╝╚██████╔╝███████╗███████╗
╚═════╝ ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝   ╚═════╝  ╚═════╝ ╚══════╝╚══════╝
```

> **A real-time, 2-player competitive platformer race - built on a fully authoritative server with client-side prediction and interpolation.**

---

## 🎮 What Is Dash Duel?

Dash Duel is a browser-based, head-to-head platformer race. Two players connect from anywhere in the world, spawn on the left side of a shared 2D level, and sprint — leaping across pits, climbing platforms, and outmaneuvering each other — to reach the **★ golden finish flag** first.

There are no weapons, no power-ups, no gimmicks. Just pure platforming skill and a ruthless race to the end.

Live Link :- https://dash-duel-l3qv.onrender.com/

---

## ✨ Feature Highlights

| Feature | Details |
|---|---|
| 🌐 Real-time multiplayer | Two players, any location, via Socket.IO WebSockets |
| ⚡ Zero input lag | Client-side prediction — your character responds instantly |
| 🔁 Smooth remote movement | 100ms interpolation buffer eliminates jitter |
| 🛡️ Cheat-proof | Server-authoritative physics — positions can't be faked |
| 🗺️ Handcrafted level | 2560 × 704px tile map with 4 pits and 18 platforms |
| 💀 Pit respawn | Fall into a pit → respawn at start; race continues |
| 🏁 Race mode | First to reach the finish flag wins; winner screen displayed |
| 🎬 Lobby system | Countdown starts automatically when both players connect |
| 📸 Progress HUD | Live progress bar tracks both players across the top |
| 🌌 Parallax starfield | Multi-layer scrolling background for depth |
| 🏴 Animated goal flag | Sinusoidal wave animation on the finish flag |
| 📱 No install needed | Runs entirely in the browser — no plugins, no downloads |

---

## 🕹️ How to Play

### Objective
Race from the **left side** of the map to the **★ golden flag** on the far **right**. The first player to enter the goal zone wins.

### Controls

```
┌─────────────────────────────────────────────────────┐
│   ACTION          PLAYER 1         PLAYER 2         │
│   ──────────────────────────────────────────────    │
│   Move Left       ← Arrow          A                │
│   Move Right      → Arrow          D                │
│   Jump            Space / ↑        W                │
└─────────────────────────────────────────────────────┘
```

> Both control schemes work simultaneously on the same keyboard, so two people can play on one machine during testing. Online, each player uses their own keyboard.

### Tips & Strategy

- **Don't fall into pits.** The 4 ground-level pits respawn you at the start — a devastating setback mid-race.
- **Use the upper platforms.** The high route (rows 9–13 on the tile grid) is faster but riskier.
- **Time your jumps.** Momentum carries you — tap briefly for short hops, hold direction for distance.
- **Watch your opponent's progress bar** (top of screen) to know when to push harder.

---

## 🗺️ Level Map

The level is a **22-row × 80-column** tile grid (each tile = 32×32 px), making the world **2560 × 704 pixels** wide.

```
Col:  0         10        20        30        40        50        60        70       79
      |         |         |         |         |         |         |         |         |

R 9:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████  ← GOAL ★
R11:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████
R12:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████
R13:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████  ·  ·  ·  ████████  ████████
R14:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████  ·  ·  ████████
R15:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████  ·  ·  ·  ████████  ████████
R16:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████  ·  ·  ·  ████████  ·  ████████
R17:  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████  ·  ████████
R18:  ·  ·  ·  ·  ████████  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ████████
R19:  P1 ·  P2  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·
R21:  ████████████████·PIT·██████████████·PIT·██████████████·PIT·████████████·PIT·████

        ^                                                                            ^
     SPAWN                                                                       GROUND END
```

### Terrain Breakdown

```
Feature         Count    Description
──────────────────────────────────────────────────────────────
Ground Floor       1     Full-width base (row 21), broken by 4 pits
Pits               4     3-tile gaps in the ground floor → instant respawn
Platforms         18     Floating tiles at varying heights and widths
Goal Platform      1     Elevated platform at col 76–79, row 9 (top of map)
Spawn Points       2     P1 at col 1, P2 at col 3 (both row 19)
```

---

## ⚙️ Physics Reference

All values run at **20 Hz** (one physics tick = 50ms):

```
Constant       Value    Unit              Effect
──────────────────────────────────────────────────────────────
GRAVITY         0.7     px/tick²          Downward pull each tick
JUMP_FORCE    -15.0     px/tick           Initial upward velocity on jump
MOVE_SPEED      5.0     px/tick           Horizontal push per tick (held key)
FRICTION        0.80    multiplier        vx *= 0.80 every tick (momentum decay)
MAX_FALL       22.0     px/tick           Terminal velocity (cap on vy)
PLAYER_W       26       px                Hitbox width (AABB collision)
PLAYER_H       38       px                Hitbox height (AABB collision)
TILE_SIZE      32       px                One grid cell = 32×32 pixels
```

> The client mirrors these constants **exactly** for client-side prediction. Any drift between client and server physics would cause visible rubber-banding.

---

## 🌐 Multiplayer Architecture

Dash Duel implements the **gold standard** of real-time multiplayer: a fully authoritative server where clients send inputs, not positions.

```
┌──────────────────────────────────────────────────────────────────┐
│  Client (Your Browser)              Server (Node.js)             │
│  ──────────────────────             ─────────────────────────    │
│                                                                  │
│  ① Key pressed (16ms render loop)                                │
│  ② Build input packet:             ③ Receive input:              │
│     { seq:42,                          queue it per-player       │
│       left: false,                                               │
│       right: true,                 ④ Every 50ms (20 Hz tick):    │
│       jump: false }                    drain all input queues    │
│                          ─────────►   applyInput(player, inp)    │
│                                       echo lastProcessedInput    │
│  ③ Apply input LOCALLY                detect goal / pit          │
│     (prediction — zero lag)           broadcast full state       │
│     save to pendingInputs[]  ◄─────                              │
│                                                                  │
│  ④ Server state arrives:                                         │
│     RECONCILIATION                                               │
│     a) drop inputs where                                         │
│        seq ≤ lastProcessedInput                                  │
│     b) reset pos = server pos                                    │
│     c) re-simulate remaining                                     │
│        pending inputs → "now"                                    │
│                                                                  │
│  ⑤ Remote player:                                                │
│     INTERPOLATION                                                │
│     buffer 30 snapshots                                          │
│     render at (now − 100ms)                                      │
│     lerp between two frames → smooth                             │
└──────────────────────────────────────────────────────────────────┘
```

### The Three Pillars

#### 1. Client-Side Prediction
When you press a key, your character moves **immediately** — before the server responds. The input is applied locally and queued for the server. This eliminates all perceived input lag regardless of your ping.

#### 2. Server Reconciliation
When the server's authoritative position arrives, the client:
- Drops inputs the server already processed (acknowledged via `lastProcessedInput`)
- Resets to the server's position
- Re-simulates all remaining unacknowledged inputs forward

This corrects any prediction drift without any visible snap or teleport.

#### 3. Remote Player Interpolation
Instead of jumping the remote player directly to each newly received position (which would look jittery at 20 Hz), the client buffers the last **30 server snapshots** and renders the remote player at **`now − 100ms`**, interpolating smoothly between the two snapshots that bracket that timestamp. The result is buttery motion at the cost of 100ms of visual delay for the opponent — a trade-off industry games have used for decades.

### Server Tick Model

```
Server game loop (setInterval, 50ms):
┌────────────────────────────────────────┐
│ if phase !== 'playing': return         │
│ for each connected player:             │
│   queue = inputQueues[player.id]       │
│   for each input in queue:             │
│     applyInput(player, input)          │  ← same physics as client
│     lastProcessedInput = input.seq     │
│   clear queue                          │
│   if player.y > world bottom:          │
│     respawn at spawn point             │
│   if player overlaps GOAL zone:        │
│     phase = 'ended', broadcast winner  │
│     return early                       │
│ io.emit('state', publicState())        │  ← broadcast every tick
└────────────────────────────────────────┘
```

### Network Events

```
Direction        Event              Payload
─────────────────────────────────────────────────────────────
Client → Server  input              { seq, left, right, jump }
Server → Client  init               { myId, map, physics, goal, state }
Server → Client  state              { phase, countdown, winner, players }
Server → Client  server_full        (no payload — connection rejected)
Server → Client  game_in_progress   (no payload — game already running)
```

---

## 🏗️ Project Structure

```
dash-duel/
├── package.json            ← Node dependencies (express, socket.io)
├── server.js               ← Authoritative server + physics engine + map
│                               • buildMap()
│                               • applyInput()     ← the source of truth
│                               • Server game loop (20 Hz)
│                               • Socket.IO connection handling
│                               • Countdown, respawn, goal detection
│
└── public/                 ← Static files served to the browser
    ├── index.html          ← Canvas shell + overlay UI + CSS
    └── game.js             ← Client game engine
                                • applyInputLocal() ← mirrors server exactly
                                • reconcileLocalPlayer()
                                • getInterpolatedRemotes()
                                • Camera, rendering, HUD
                                • Input capture (keydown/keyup)
                                • Physics tick (20 Hz setInterval)
                                • Render loop (60 fps rAF)
```

---

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) **v16 or higher**
- A modern browser (Chrome, Firefox, Edge, Safari)

### Local Setup (60 seconds)

```bash
# 1. Enter the project folder
cd dash-duel

# 2. Install dependencies
npm install

# 3. Start the server
npm start
#  → 🎮 Server running at http://localhost:3000

# 4. Open TWO browser windows at:
#    http://localhost:3000
#    (use different browsers or one incognito tab)
```

**That's it.** The lobby auto-starts the countdown when both players connect.

### Development Mode (auto-restart on save)

```bash
npm run dev     # uses nodemon
```

---

## ☁️ Deployment

### Render.com (Recommended — free tier)

1. Push your code to a **GitHub repository**.
2. Go to [render.com](https://render.com) → **New** → **Web Service**
3. Connect your GitHub repo
4. Configure:

```
Build Command:   npm install
Start Command:   npm start
Environment:     Node
Plan:            Free
```

5. Click **Deploy**. Render provides a public HTTPS URL like:
   `https://dash-duel.onrender.com`

> **Note:** Render's free tier spins down after 15 minutes of inactivity. The first visitor after idle takes ~30 seconds to wake it.

### Railway.app

```bash
# Install CLI
npm install -g @railway/cli

# Deploy
railway login
railway init
railway up
```

Railway automatically sets `PORT` via `process.env.PORT` — the server already handles this.

### Fly.io

```bash
fly launch         # auto-detects Node.js
fly deploy
```

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port the HTTP server binds to |

No other configuration is required.

---

## 🎛️ Customization

### Tuning Physics

Edit the `PHYSICS` object in `server.js` — **and mirror the values in `game.js`** (they must match for prediction to work):

```js
// server.js  AND  game.js (keep in sync!)
const PHYSICS = {
  GRAVITY:    0.7,   // increase for heavier feel, decrease for floaty
  JUMP_FORCE: -15,   // more negative = higher jump
  MOVE_SPEED: 5,     // higher = faster acceleration
  FRICTION:   0.80,  // closer to 1.0 = more slippery (ice-like)
  MAX_FALL:   22,    // increase to allow faster falling
};
```

### Changing Tick Rate

```js
// server.js
const TICK_RATE = 20;   // Hz — try 30 for smoother sync (costs more CPU/bandwidth)
```

### Building a New Level

Edit `buildMap()` in `server.js`. The map is a **22 × 80** 2D array:
- `0` = empty air
- `1` = solid tile

```js
// Example: add a platform at row 10, columns 20–25
row(10, 20, 25);

// Example: add a pit at row 21, columns 40–42
m[21][40] = 0; m[21][41] = 0; m[21][42] = 0;
```

Then update `GOAL` to point to your new finish platform:

```js
const GOAL = {
  x: 76 * TILE_SIZE,   // X position of goal zone
  y:  8 * TILE_SIZE,   // Y position of goal zone
  w:  4 * TILE_SIZE,   // width of trigger area
  h:  3 * TILE_SIZE,   // height of trigger area
};
```

### Interpolation Delay

```js
// game.js
const INTERP_DELAY = 100;  // ms behind real-time for remote players
// Lower = less visual delay but more jitter on bad connections
// Higher = smoother but opponent appears more "delayed"
```

---

## 📊 Technical Specs

```
Metric                  Value
────────────────────────────────────────────────
Server language         Node.js (v16+)
Real-time transport     Socket.IO 4.x (WebSocket)
Client rendering        HTML5 Canvas 2D API
Physics tick rate       20 Hz  (50ms per tick)
Render rate             60 fps (requestAnimationFrame)
Interpolation delay     100ms
Snapshot buffer size    30 frames
World dimensions        2560 × 704 px
Tile size               32 × 32 px
Map grid                22 rows × 80 columns
Player hitbox           26 × 38 px (AABB)
Max players             2 per server instance
Input payload size      ~32 bytes per tick
State broadcast size    ~400 bytes per tick (both players)
Estimated bandwidth     ~17 KB/s per client (upload + download)
```

---

## 🧠 How the Collision System Works

Collision uses **Axis-Aligned Bounding Box (AABB)** against the tile grid. The player rectangle is tested tile-by-tile after each axis integration:

```
1. Apply horizontal velocity → player.x += vx
2. Find tile columns/rows overlapping the player AABB
3. If moving RIGHT: check right edge column for solid tiles
      → push player left to tile boundary, set vx = 0
   If moving LEFT:  check left edge column
      → push player right to tile boundary, set vx = 0

4. Apply gravity → vy += GRAVITY
5. Apply vertical velocity → player.y += vy
6. If moving DOWN: check bottom edge row
      → push player up to tile boundary, vy = 0, onGround = true
   If moving UP:   check top edge row
      → push player down to tile boundary, vy = 0
```

This per-axis approach means the player slides along surfaces instead of getting stuck in corners.

---

## 🐛 Known Limitations & Future Ideas

### Current Limitations
- **2 players maximum** per server instance — a third connection is rejected
- **No reconnect support** — disconnecting during a game requires a page refresh
- **No persistent scores** — win/loss tracking is session-only
- **Single map** — one hardcoded level

### Ideas for Extension
- [ ] Multiple rooms (multiple concurrent games)
- [ ] Moving platforms
- [ ] Power-ups (speed boost, jump pad)
- [ ] Animated character sprites (replace solid rectangles)
- [ ] Sound effects (jump, land, win fanfare)
- [ ] Mobile touch controls overlay
- [ ] Replay system (all inputs are already logged per frame!)
- [ ] Spectator mode (connect as observer, not player)
- [ ] Best-of-3 match format

---

## 📚 Further Reading

The networking model in Dash Duel is directly inspired by industry-proven techniques:

- **[Valve: Source Multiplayer Networking](https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking)** — The canonical reference for lag compensation, client prediction, and interpolation. Essential reading.
- **[Gabriel Gambetta: Fast-Paced Multiplayer (4-part series)](https://www.gabrielgambetta.com/client-server-game-architecture.html)** — Clearest explanation of client-side prediction and reconciliation with interactive demos.
- **[Socket.IO Documentation](https://socket.io/docs/v4/)** — Reference for the transport layer used in this game.
- **[HTML5 Canvas API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)** — The rendering API powering the visuals.

---

## 📄 License

MIT — do whatever you want with it. Build on top of it, learn from it, ship it.

---

*Built with Node.js · Socket.IO · HTML5 Canvas*

*Sprint. Jump. Win.*