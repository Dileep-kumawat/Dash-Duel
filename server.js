/**
 * ═══════════════════════════════════════════════════════════════
 *  MULTIPLAYER PLATFORMER — AUTHORITATIVE SERVER
 *  server.js
 *
 *  Architecture:
 *  • Clients send INPUTS (not positions)
 *  • Server runs physics and sends authoritative state back
 *  • Server ticks at 20 Hz (50ms intervals)
 *  • Each player's input queue is drained every tick
 * ═══════════════════════════════════════════════════════════════
 */

const express = require('express');
const http    = require('http');
const { Server } = require('socket.io');
const path    = require('path');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*' },
  // Lower ping frequency for snappier feel
  pingInterval: 2000,
  pingTimeout:  5000,
});

// Serve client files from /public
app.use(express.static(path.join(__dirname, 'public')));

// ─────────────────────────────────────────────────────────────
//  SHARED PHYSICS CONSTANTS
//  These MUST match the values in public/game.js exactly,
//  so client-side prediction stays in sync with server physics.
// ─────────────────────────────────────────────────────────────
const PHYSICS = {
  GRAVITY:    0.7,   // pixels/tick² downward acceleration
  JUMP_FORCE: -15,   // initial vertical velocity on jump (negative = up)
  MOVE_SPEED: 5,     // horizontal velocity added per tick when key held
  FRICTION:   0.80,  // horizontal velocity damping (< 1 = slows down)
  MAX_FALL:   22,    // terminal velocity (max downward speed)
};

const TILE_SIZE = 32;  // pixels per tile (world unit)
const PLAYER_W  = 26;  // player hitbox width
const PLAYER_H  = 38;  // player hitbox height
const TICK_RATE = 20;  // server ticks per second
const TICK_MS   = 1000 / TICK_RATE; // 50ms per tick

// ─────────────────────────────────────────────────────────────
//  MAP DEFINITION  (2D array: 0 = air, 1 = solid tile)
//  22 rows × 80 columns → world: 2560 × 704 px
//  Players race LEFT → RIGHT; goal platform is at far right.
// ─────────────────────────────────────────────────────────────
const MAP_COLS = 80;
const MAP_ROWS = 22;

function buildMap() {
  // Start with all-air
  const m = Array.from({ length: MAP_ROWS }, () => Array(MAP_COLS).fill(0));

  // Helper: fill a horizontal span
  const row = (r, cStart, cEnd) => {
    for (let c = cStart; c <= cEnd; c++) {
      if (c >= 0 && c < MAP_COLS && r >= 0 && r < MAP_ROWS) m[r][c] = 1;
    }
  };

  // ── Ground floor ──────────────────────────────────────────
  row(21, 0, 79);

  // ── Pits (gaps in ground — fall in = respawn) ─────────────
  // Pit 1
  m[21][14] = 0; m[21][15] = 0; m[21][16] = 0;
  // Pit 2
  m[21][30] = 0; m[21][31] = 0; m[21][32] = 0;
  // Pit 3
  m[21][46] = 0; m[21][47] = 0; m[21][48] = 0;
  // Pit 4
  m[21][62] = 0; m[21][63] = 0; m[21][64] = 0;

  // ── Platforms (stepping stones across pits & shortcuts) ───
  //   Left warm-up zone
  row(18,  4,  8);   // low platform near start
  row(16, 11, 14);   // bridge over pit 1 (lower route)
  row(14, 11, 13);   // upper shortcut left
  row(17, 19, 23);   // landing after pit 1
  row(15, 25, 28);   // mid-section
  row(16, 28, 32);   // bridge over pit 2
  row(13, 35, 39);   // high platform after pit 2
  row(17, 37, 41);   // ground-level shortcut
  row(15, 43, 47);   // run-up to pit 3
  row(14, 47, 51);   // bridge over pit 3
  row(12, 52, 56);   // high middle section
  row(16, 53, 57);   // lower route after pit 3
  row(15, 59, 63);   // before pit 4
  row(13, 63, 67);   // bridge over pit 4
  row(11, 68, 72);   // penultimate high platform
  row(15, 70, 74);   // ground approach
  row(13, 74, 77);   // pre-goal platform
  row( 9, 76, 79);   // ★ GOAL PLATFORM (elevated) ★

  return m;
}

const MAP = buildMap();

// Goal zone: the area just above the goal platform
const GOAL = {
  x: 76 * TILE_SIZE,
  y:  8 * TILE_SIZE,   // triggers slightly above platform surface
  w:  4 * TILE_SIZE,
  h:  3 * TILE_SIZE,
};

// Spawn positions (on ground near left edge)
const SPAWNS = [
  { x: 1 * TILE_SIZE, y: 19 * TILE_SIZE },  // Player 1
  { x: 3 * TILE_SIZE, y: 19 * TILE_SIZE },  // Player 2
];

// ─────────────────────────────────────────────────────────────
//  PHYSICS ENGINE  (server-authoritative)
//
//  applyInput()  is the single source of truth for all movement.
//  The client mirrors this function exactly for prediction.
// ─────────────────────────────────────────────────────────────

/** Returns 1 if the tile at grid position (col, row) is solid, else 0.
 *  World boundaries are treated as solid walls/ceiling/floor. */
function tileAt(col, row) {
  if (row < 0 || row >= MAP_ROWS) return 1; // ceiling & floor boundary
  if (col < 0 || col >= MAP_COLS) return 1; // side boundary
  return MAP[row][col];
}

/**
 * Step the physics for one tick, given an input packet.
 * Mutates `player` in-place.
 *
 * @param {Object} player  - { x, y, vx, vy, onGround }
 * @param {Object} input   - { left, right, jump }
 */
function applyInput(player, input) {
  const { GRAVITY, JUMP_FORCE, MOVE_SPEED, FRICTION, MAX_FALL } = PHYSICS;

  // ── Horizontal movement ──────────────────────────────────
  if (input.left)  player.vx -= MOVE_SPEED;
  if (input.right) player.vx += MOVE_SPEED;

  // Friction (air and ground use same friction for simplicity)
  player.vx *= FRICTION;
  if (Math.abs(player.vx) < 0.05) player.vx = 0;

  // ── Jump: only allowed when on solid ground ───────────────
  if (input.jump && player.onGround) {
    player.vy       = JUMP_FORCE;
    player.onGround = false;
  }

  // ── Integrate X, resolve horizontal collisions ────────────
  player.x += player.vx;

  {
    const tL = Math.floor(player.x / TILE_SIZE);
    const tR = Math.floor((player.x + PLAYER_W - 1) / TILE_SIZE);
    const tT = Math.floor(player.y / TILE_SIZE);
    const tB = Math.floor((player.y + PLAYER_H - 1) / TILE_SIZE);

    if (player.vx > 0) {
      for (let r = tT; r <= tB; r++) {
        if (tileAt(tR, r)) {
          player.x  = tR * TILE_SIZE - PLAYER_W;
          player.vx = 0;
          break;
        }
      }
    } else if (player.vx < 0) {
      for (let r = tT; r <= tB; r++) {
        if (tileAt(tL, r)) {
          player.x  = (tL + 1) * TILE_SIZE;
          player.vx = 0;
          break;
        }
      }
    }
  }

  // ── Apply gravity, integrate Y, resolve vertical collisions ──
  player.vy += GRAVITY;
  if (player.vy > MAX_FALL) player.vy = MAX_FALL;
  player.y += player.vy;
  player.onGround = false;

  {
    const tL = Math.floor(player.x / TILE_SIZE);
    const tR = Math.floor((player.x + PLAYER_W - 1) / TILE_SIZE);
    const tT = Math.floor(player.y / TILE_SIZE);
    const tB = Math.floor((player.y + PLAYER_H - 1) / TILE_SIZE);

    if (player.vy > 0) {
      // Falling down — check bottom edge
      for (let c = tL; c <= tR; c++) {
        if (tileAt(c, tB)) {
          player.y        = tB * TILE_SIZE - PLAYER_H;
          player.vy       = 0;
          player.onGround = true;
          break;
        }
      }
    } else if (player.vy < 0) {
      // Moving up — check top edge
      for (let c = tL; c <= tR; c++) {
        if (tileAt(c, tT)) {
          player.y  = (tT + 1) * TILE_SIZE;
          player.vy = 0;
          break;
        }
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  GAME STATE
// ─────────────────────────────────────────────────────────────
let state = {
  phase:    'waiting',  // 'waiting' | 'countdown' | 'playing' | 'ended'
  countdown: 3,
  winner:    null,      // socket.id of winner, or null
  winnerNum: null,
  players:   {},        // socketId → playerObject
};

// Input queues: buffered inputs waiting to be processed next tick
// Map<socketId, Array<{seq, left, right, jump}>>
const inputQueues = new Map();

function makePlayer(socketId, spawnIdx) {
  const spawn = SPAWNS[spawnIdx] || SPAWNS[0];
  return {
    id:                 socketId,
    playerNum:          spawnIdx + 1,
    color:              spawnIdx === 0 ? '#00c8ff' : '#ff7b3a',
    x:                  spawn.x,
    y:                  spawn.y,
    vx:                 0,
    vy:                 0,
    onGround:           false,
    finished:           false,
    lastProcessedInput: 0,  // echoed to client for reconciliation
  };
}

/** Strip internal-only fields before broadcasting */
function publicPlayer(p) {
  return {
    id:                 p.id,
    playerNum:          p.playerNum,
    color:              p.color,
    x:                  p.x,
    y:                  p.y,
    vx:                 p.vx,
    vy:                 p.vy,
    onGround:           p.onGround,
    finished:           p.finished,
    lastProcessedInput: p.lastProcessedInput,
  };
}

function publicState() {
  const players = {};
  for (const [id, p] of Object.entries(state.players)) {
    players[id] = publicPlayer(p);
  }
  return {
    phase:     state.phase,
    countdown: state.countdown,
    winner:    state.winner,
    winnerNum: state.winnerNum,
    players,
  };
}

function resetGame() {
  state = {
    phase:    'waiting',
    countdown: 3,
    winner:    null,
    winnerNum: null,
    players:   {},
  };
  inputQueues.clear();
}

// ─────────────────────────────────────────────────────────────
//  COUNTDOWN
// ─────────────────────────────────────────────────────────────
let countdownTimer = null;

function startCountdown() {
  state.phase    = 'countdown';
  state.countdown = 3;
  io.emit('state', publicState());

  countdownTimer = setInterval(() => {
    state.countdown--;
    if (state.countdown <= 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      state.phase    = 'playing';
    }
    io.emit('state', publicState());
  }, 1000);
}

// ─────────────────────────────────────────────────────────────
//  SERVER GAME LOOP  — runs at TICK_RATE Hz
// ─────────────────────────────────────────────────────────────
setInterval(() => {
  if (state.phase !== 'playing') return;

  for (const [id, player] of Object.entries(state.players)) {
    const queue = inputQueues.get(id) || [];

    if (queue.length === 0) {
      // No input this tick — still run physics so gravity/inertia work
      applyInput(player, { left: false, right: false, jump: false });
    } else {
      // Process every queued input in arrival order.
      // This ensures fast-typing clients don't skip inputs.
      for (const inp of queue) {
        applyInput(player, inp);
        player.lastProcessedInput = inp.seq; // echo for client reconciliation
      }
      inputQueues.set(id, []); // drain the queue
    }

    // ── Pit / out-of-bounds respawn ──────────────────────────
    if (player.y > MAP_ROWS * TILE_SIZE + 64) {
      const spawn = SPAWNS[player.playerNum - 1] || SPAWNS[0];
      player.x  = spawn.x;
      player.y  = spawn.y;
      player.vx = 0;
      player.vy = 0;
    }

    // ── Goal detection ────────────────────────────────────────
    if (!player.finished) {
      const px = player.x + PLAYER_W / 2;
      const py = player.y + PLAYER_H / 2;
      if (
        px > GOAL.x && px < GOAL.x + GOAL.w &&
        py > GOAL.y && py < GOAL.y + GOAL.h
      ) {
        player.finished  = true;
        state.winner     = id;
        state.winnerNum  = player.playerNum;
        state.phase      = 'ended';
        // Broadcast updated state with 'ended' phase immediately
        io.emit('state', publicState());
        return; // stop processing this tick
      }
    }
  }

  // Broadcast authoritative state to ALL clients every tick
  io.emit('state', publicState());

}, TICK_MS);

// ─────────────────────────────────────────────────────────────
//  SOCKET.IO — connection handling
// ─────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[+] Connected: ${socket.id}`);

  // Reject if room is full
  if (Object.keys(state.players).length >= 2) {
    socket.emit('server_full');
    socket.disconnect(true);
    return;
  }

  // If game already in progress, reject
  if (state.phase === 'playing' || state.phase === 'ended') {
    socket.emit('game_in_progress');
    socket.disconnect(true);
    return;
  }

  // Assign player slot
  const spawnIdx = Object.keys(state.players).length; // 0 or 1
  state.players[socket.id] = makePlayer(socket.id, spawnIdx);
  inputQueues.set(socket.id, []);

  // Send init packet:
  // • myId      – so client knows which player it is
  // • map       – tile grid for collision + rendering
  // • constants – physics params for client-side prediction
  // • goal      – goal zone for rendering
  // • state     – current game state
  socket.emit('init', {
    myId:     socket.id,
    map:      MAP,
    mapCols:  MAP_COLS,
    mapRows:  MAP_ROWS,
    tileSize: TILE_SIZE,
    playerW:  PLAYER_W,
    playerH:  PLAYER_H,
    physics:  PHYSICS,
    goal:     GOAL,
    state:    publicState(),
  });

  // Notify everyone about new player
  io.emit('state', publicState());

  // Start when two players are present
  if (Object.keys(state.players).length === 2) {
    startCountdown();
  }

  // ── INPUT event ──────────────────────────────────────────
  // Client sends { seq, left, right, jump } each physics tick (~20/sec)
  socket.on('input', (inp) => {
    if (state.phase !== 'playing') return;
    if (!inp || typeof inp.seq !== 'number')  return;

    const queue = inputQueues.get(socket.id);
    if (queue) queue.push(inp);
  });

  // ── DISCONNECT ───────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`[-] Disconnected: ${socket.id}`);
    delete state.players[socket.id];
    inputQueues.delete(socket.id);

    if (Object.keys(state.players).length === 0) {
      resetGame();
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
    } else {
      // One player remains — reset to waiting
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      state.phase    = 'waiting';
      state.countdown = 3;
      state.winner    = null;
      state.winnerNum = null;
      // Restore remaining player to spawn
      for (const p of Object.values(state.players)) {
        const spawn = SPAWNS[p.playerNum - 1] || SPAWNS[0];
        p.x  = spawn.x;  p.y  = spawn.y;
        p.vx = 0;        p.vy = 0;
        p.finished = false;
        p.lastProcessedInput = 0;
        // Re-number as player 1
        p.playerNum = 1;
        p.color     = '#00c8ff';
      }
      io.emit('state', publicState());
    }
  });
});

// ─────────────────────────────────────────────────────────────
//  START SERVER
// ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🎮 Multiplayer Platformer server running`);
  console.log(`   http://localhost:${PORT}\n`);
  console.log(`   Tick rate : ${TICK_RATE} Hz  (${TICK_MS}ms/tick)`);
  console.log(`   World     : ${MAP_COLS * TILE_SIZE} × ${MAP_ROWS * TILE_SIZE} px`);
  console.log(`   Tile size : ${TILE_SIZE} px\n`);
});
