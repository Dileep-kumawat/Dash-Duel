/**
 * ═══════════════════════════════════════════════════════════════
 *  MULTIPLAYER PLATFORMER — CLIENT
 *  public/game.js
 *
 *  Networking model:
 *  ┌─────────────────────────────────────────────────────────┐
 *  │  Client                        Server                   │
 *  │  ──────────────────────────    ─────────────────────    │
 *  │  Capture keys every frame      Receive input packets    │
 *  │  → send INPUT at 20 Hz ───────►process at 20 Hz tick   │
 *  │  Apply input locally           Run authoritative        │
 *  │  (CLIENT-SIDE PREDICTION)      physics on all players   │
 *  │                                                         │
 *  │  ◄─────────────────── broadcast state every tick ──     │
 *  │                                                         │
 *  │  RECONCILIATION:               (only server positions   │
 *  │  own player → correct +        are ever "real")         │
 *  │  re-simulate from server       ─────────────────────    │
 *  │                                                         │
 *  │  INTERPOLATION:                                         │
 *  │  remote players → render                                │
 *  │  100ms behind real-time        (smooth, no jitter)      │
 *  └─────────────────────────────────────────────────────────┘
 * ═══════════════════════════════════════════════════════════════
 */

'use strict';

// ─────────────────────────────────────────────────────────────
//  CANVAS SETUP
// ─────────────────────────────────────────────────────────────
const canvas  = document.getElementById('gameCanvas');
const ctx     = canvas.getContext('2d');
const CANVAS_W = canvas.width;   // 900
const CANVAS_H = canvas.height;  // 500

// ─────────────────────────────────────────────────────────────
//  SERVER-SENT CONSTANTS (filled on 'init')
// ─────────────────────────────────────────────────────────────
let myId     = null;
let MAP      = null;
let MAP_COLS = 0, MAP_ROWS = 0;
let TILE_SIZE = 32;
let PLAYER_W  = 26, PLAYER_H = 38;
let PHYSICS   = {};  // { GRAVITY, JUMP_FORCE, MOVE_SPEED, FRICTION, MAX_FALL }
let GOAL      = {};  // { x, y, w, h }

// ─────────────────────────────────────────────────────────────
//  GAME STATE (local mirror of what the server tells us)
// ─────────────────────────────────────────────────────────────
let phase     = 'connecting'; // connecting | waiting | countdown | playing | ended
let countdown = 3;
let winnerNum = null;

// ─────────────────────────────────────────────────────────────
//  LOCAL (PREDICTED) PLAYER STATE
//
//  This is what WE draw for our own character.
//  It is updated immediately on key press (prediction),
//  then corrected when the server's authoritative state arrives.
// ─────────────────────────────────────────────────────────────
let localPlayer = null;   // { x, y, vx, vy, onGround, color, playerNum, ... }

// ─────────────────────────────────────────────────────────────
//  PENDING INPUTS (for client-side reconciliation)
//
//  Every input we send to the server is saved here until the
//  server acknowledges it (via lastProcessedInput echo).
//  On reconciliation we re-simulate all unacknowledged inputs
//  on top of the server's corrected position.
// ─────────────────────────────────────────────────────────────
let pendingInputs = [];   // Array<{ seq, left, right, jump }>
let inputSeq      = 0;    // monotonically increasing sequence number

// ─────────────────────────────────────────────────────────────
//  REMOTE PLAYER INTERPOLATION BUFFER
//
//  We store the last N server snapshots with their arrival
//  timestamps.  At render time we pick a point 100ms in the
//  past and linearly interpolate the remote player's position
//  between the two snapshots that bracket that time.
//
//  This hides network jitter and makes movement smooth,
//  at the cost of 100ms of visual latency for remote players.
// ─────────────────────────────────────────────────────────────
const INTERP_DELAY  = 100;  // ms: how far behind real-time we render remotes
const STATE_BUF_MAX = 30;   // max snapshots to keep in buffer

let stateBuffer = [];  // Array<{ time: DOMHighResTimeStamp, players: {...} }>

// ─────────────────────────────────────────────────────────────
//  INPUT STATE
// ─────────────────────────────────────────────────────────────
const keys = { left: false, right: false, jump: false };
let jumpBuffered = false;  // true for exactly ONE physics tick after Space down

// ─────────────────────────────────────────────────────────────
//  CAMERA
// ─────────────────────────────────────────────────────────────
let camX = 0, camY = 0;

// ─────────────────────────────────────────────────────────────
//  SOCKET CONNECTION
// ─────────────────────────────────────────────────────────────
const socket = io({ transports: ['websocket'] });

// ── init: received once on connect ───────────────────────────
socket.on('init', (data) => {
  myId      = data.myId;
  MAP       = data.map;
  MAP_COLS  = data.mapCols;
  MAP_ROWS  = data.mapRows;
  TILE_SIZE = data.tileSize;
  PLAYER_W  = data.playerW;
  PLAYER_H  = data.playerH;
  PHYSICS   = data.physics;
  GOAL      = data.goal;

  // Clone our player from the server's initial state
  const me = data.state.players[myId];
  if (me) {
    localPlayer = { ...me };
  }

  applyServerState(data.state);
  updateOverlay(data.state);
});

// ── state: authoritative snapshot broadcast every server tick ─
socket.on('state', (serverState) => {
  // ── 1. Store snapshot for remote interpolation ─────────────
  stateBuffer.push({ time: performance.now(), players: serverState.players });
  if (stateBuffer.length > STATE_BUF_MAX) stateBuffer.shift();

  // ── 2. Reconcile our own player ───────────────────────────
  reconcileLocalPlayer(serverState.players[myId]);

  // ── 3. Update phase / UI ──────────────────────────────────
  applyServerState(serverState);
  updateOverlay(serverState);
});

socket.on('server_full',       () => showError('Server is full — try again later.'));
socket.on('game_in_progress',  () => showError('A game is already in progress.'));
socket.on('connect_error',     () => showError('Connection failed.'));

// ─────────────────────────────────────────────────────────────
//  CLIENT-SIDE RECONCILIATION
//
//  Called every time we receive the server's position for us.
//  1. Remove inputs the server has already processed.
//  2. Reset our local position to the server's position.
//  3. Re-simulate the remaining (unacknowledged) inputs so we
//     stay in sync without snapping/teleporting.
// ─────────────────────────────────────────────────────────────
function reconcileLocalPlayer(serverMe) {
  if (!serverMe || !localPlayer) return;

  // Drop inputs the server has already incorporated
  pendingInputs = pendingInputs.filter(
    (inp) => inp.seq > serverMe.lastProcessedInput
  );

  // Reset to authoritative position
  localPlayer.x        = serverMe.x;
  localPlayer.y        = serverMe.y;
  localPlayer.vx       = serverMe.vx;
  localPlayer.vy       = serverMe.vy;
  localPlayer.onGround = serverMe.onGround;
  localPlayer.finished = serverMe.finished;

  // Re-apply all unacknowledged inputs on top of server state.
  // This "catches us up" to the present frame without visible snapping.
  for (const inp of pendingInputs) {
    applyInputLocal(localPlayer, inp);
  }
}

// ─────────────────────────────────────────────────────────────
//  REMOTE PLAYER INTERPOLATION
//
//  Returns interpolated positions for all players EXCEPT us.
//  We look back INTERP_DELAY ms in the snapshot buffer and
//  linearly interpolate between the two bracketing snapshots.
// ─────────────────────────────────────────────────────────────
function getInterpolatedRemotes() {
  if (stateBuffer.length < 2) {
    // Not enough snapshots yet — use latest
    const latest = stateBuffer[stateBuffer.length - 1];
    if (!latest) return {};
    const result = {};
    for (const [id, p] of Object.entries(latest.players)) {
      if (id !== myId) result[id] = { ...p };
    }
    return result;
  }

  const renderTime = performance.now() - INTERP_DELAY;

  // Find the two snapshots that bracket renderTime
  let before = null, after = null;
  for (let i = 0; i < stateBuffer.length - 1; i++) {
    if (stateBuffer[i].time <= renderTime && stateBuffer[i + 1].time >= renderTime) {
      before = stateBuffer[i];
      after  = stateBuffer[i + 1];
      break;
    }
  }

  // If renderTime is beyond the buffer (client ahead of server) use latest
  if (!before) {
    const snap = stateBuffer[stateBuffer.length - 1];
    const result = {};
    for (const [id, p] of Object.entries(snap.players)) {
      if (id !== myId) result[id] = { ...p };
    }
    return result;
  }

  // Interpolation factor t ∈ [0, 1]
  const span = after.time - before.time;
  const t    = span > 0 ? Math.min(1, Math.max(0, (renderTime - before.time) / span)) : 1;

  const result = {};
  for (const [id, bp] of Object.entries(before.players)) {
    if (id === myId) continue;
    const ap = after.players[id];
    if (!ap) {
      result[id] = { ...bp };
      continue;
    }
    result[id] = {
      ...bp,
      x: lerp(bp.x, ap.x, t),
      y: lerp(bp.y, ap.y, t),
    };
  }
  return result;
}

const lerp = (a, b, t) => a + (b - a) * t;

// ─────────────────────────────────────────────────────────────
//  LOCAL PHYSICS ENGINE
//
//  ★ MUST be a byte-for-byte copy of applyInput() in server.js ★
//  Any divergence causes prediction drift and visible rubber-banding.
// ─────────────────────────────────────────────────────────────

function tileAt(col, row) {
  if (!MAP) return 0;
  if (row < 0 || row >= MAP_ROWS) return 1;
  if (col < 0 || col >= MAP_COLS) return 1;
  return MAP[row][col];
}

function applyInputLocal(player, input) {
  const { GRAVITY, JUMP_FORCE, MOVE_SPEED, FRICTION, MAX_FALL } = PHYSICS;

  // Horizontal acceleration
  if (input.left)  player.vx -= MOVE_SPEED;
  if (input.right) player.vx += MOVE_SPEED;
  player.vx *= FRICTION;
  if (Math.abs(player.vx) < 0.05) player.vx = 0;

  // Jump (only when grounded)
  if (input.jump && player.onGround) {
    player.vy       = JUMP_FORCE;
    player.onGround = false;
  }

  // ── Integrate X + horizontal collision ──────────────────
  player.x += player.vx;
  {
    const tL = Math.floor(player.x / TILE_SIZE);
    const tR = Math.floor((player.x + PLAYER_W - 1) / TILE_SIZE);
    const tT = Math.floor(player.y / TILE_SIZE);
    const tB = Math.floor((player.y + PLAYER_H - 1) / TILE_SIZE);

    if (player.vx > 0) {
      for (let r = tT; r <= tB; r++) {
        if (tileAt(tR, r)) { player.x = tR * TILE_SIZE - PLAYER_W; player.vx = 0; break; }
      }
    } else if (player.vx < 0) {
      for (let r = tT; r <= tB; r++) {
        if (tileAt(tL, r)) { player.x = (tL + 1) * TILE_SIZE; player.vx = 0; break; }
      }
    }
  }

  // ── Gravity + integrate Y + vertical collision ───────────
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
      for (let c = tL; c <= tR; c++) {
        if (tileAt(c, tB)) {
          player.y        = tB * TILE_SIZE - PLAYER_H;
          player.vy       = 0;
          player.onGround = true;
          break;
        }
      }
    } else if (player.vy < 0) {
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
//  INPUT CAPTURE
// ─────────────────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  switch (e.code) {
    case 'ArrowLeft':  case 'KeyA': keys.left  = true;  break;
    case 'ArrowRight': case 'KeyD': keys.right = true;  break;
    case 'Space': case 'ArrowUp': case 'KeyW':
      if (!e.repeat) {
        keys.jump    = true;
        jumpBuffered = true;  // one-shot: triggers jump on next physics tick
      }
      break;
  }
  // Prevent page scroll on arrow keys / space
  if (['Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)) {
    e.preventDefault();
  }
});

document.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'ArrowLeft':  case 'KeyA': keys.left  = false; break;
    case 'ArrowRight': case 'KeyD': keys.right = false; break;
    case 'Space': case 'ArrowUp': case 'KeyW':
      keys.jump = false;
      break;
  }
});

// ─────────────────────────────────────────────────────────────
//  PHYSICS TICK  (20 Hz — matches server tick rate)
//
//  Every 50ms we:
//  1. Sample current key state into an input packet
//  2. Apply it locally (prediction)
//  3. Save it to pendingInputs (for reconciliation)
//  4. Send it to the server
//
//  Using setInterval here rather than rAF so the physics
//  rate is fixed and matches the server regardless of
//  monitor refresh rate.
// ─────────────────────────────────────────────────────────────
setInterval(() => {
  if (phase !== 'playing' || !localPlayer || !myId) return;

  const input = {
    seq:   ++inputSeq,
    left:  keys.left,
    right: keys.right,
    jump:  jumpBuffered,   // only true for ONE tick (prevents held-jump spam)
  };

  // Predict locally
  applyInputLocal(localPlayer, input);

  // Save for reconciliation
  pendingInputs.push(input);

  // Cap pending buffer (safety valve against disconnect lag)
  if (pendingInputs.length > 120) pendingInputs.shift();

  // Send to server
  socket.emit('input', input);

  // Reset the one-shot jump flag
  jumpBuffered = false;

}, 1000 / 20);  // 50ms

// ─────────────────────────────────────────────────────────────
//  CAMERA
// ─────────────────────────────────────────────────────────────
function updateCamera() {
  if (!localPlayer || !MAP) return;
  const worldW = MAP_COLS * TILE_SIZE;
  const worldH = MAP_ROWS * TILE_SIZE;

  // Center camera on local player (with deadzone for feel)
  const targetX = localPlayer.x + PLAYER_W / 2 - CANVAS_W / 2;
  const targetY = localPlayer.y + PLAYER_H / 2 - CANVAS_H / 2;

  // Smooth camera (exponential ease)
  camX += (targetX - camX) * 0.12;
  camY += (targetY - camY) * 0.12;

  // Clamp to world bounds
  camX = Math.max(0, Math.min(worldW - CANVAS_W, camX));
  camY = Math.max(0, Math.min(worldH - CANVAS_H, camY));
}

// ─────────────────────────────────────────────────────────────
//  RENDERING
// ─────────────────────────────────────────────────────────────

// Precompute tile colors
const TILE_COLORS = {
  ground: '#2a4a7f',
  groundTop: '#3a6aaf',
  groundLight: '#4a8adf',
};

// Star field for background
const STARS = Array.from({ length: 120 }, () => ({
  x: Math.random() * 900,
  y: Math.random() * 500,
  r: Math.random() * 1.5 + 0.2,
  a: Math.random() * 0.7 + 0.1,
}));

let flagAnim = 0;   // waving flag animation tick

function drawBackground() {
  // Deep space gradient
  const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  grad.addColorStop(0, '#060618');
  grad.addColorStop(1, '#0d0d2a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Stars (parallax: move at 30% of camera speed)
  ctx.save();
  ctx.translate(-camX * 0.3 % CANVAS_W, 0);
  for (const s of STARS) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle   = '#fff';
    ctx.beginPath();
    ctx.arc(((s.x - camX * 0.08) % (CANVAS_W + 40) + CANVAS_W + 40) % (CANVAS_W + 40), s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawMap() {
  if (!MAP) return;

  // Only render tiles visible in the current viewport (culling)
  const startCol = Math.max(0, Math.floor(camX / TILE_SIZE));
  const endCol   = Math.min(MAP_COLS - 1, Math.ceil((camX + CANVAS_W) / TILE_SIZE));
  const startRow = Math.max(0, Math.floor(camY / TILE_SIZE));
  const endRow   = Math.min(MAP_ROWS - 1, Math.ceil((camY + CANVAS_H) / TILE_SIZE));

  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      if (!MAP[r][c]) continue;

      const px = c * TILE_SIZE - camX;
      const py = r * TILE_SIZE - camY;

      // Check if tile above is air (= top surface)
      const isTop = r === 0 || !MAP[r - 1][c];

      // Tile body
      ctx.fillStyle = '#1e3a5a';
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

      // Tile top highlight
      if (isTop) {
        ctx.fillStyle = '#3a8adf';
        ctx.fillRect(px, py, TILE_SIZE, 3);
        ctx.fillStyle = '#2a6abf';
        ctx.fillRect(px, py + 3, TILE_SIZE, 3);
      }

      // Subtle grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth   = 0.5;
      ctx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);

      // Tile inner highlight (left + top edges)
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(px, py, 1, TILE_SIZE);
    }
  }
}

function drawGoal() {
  if (!GOAL || !MAP) return;

  const gx = GOAL.x - camX;
  const gy = GOAL.y - camY;
  const gw = GOAL.w;
  const gh = GOAL.h;

  // Goal glow zone
  const glowGrad = ctx.createRadialGradient(
    gx + gw / 2, gy + gh / 2, 0,
    gx + gw / 2, gy + gh / 2, gw * 0.8
  );
  glowGrad.addColorStop(0, 'rgba(255, 220, 50, 0.18)');
  glowGrad.addColorStop(1, 'rgba(255, 220, 50, 0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(gx - gw * 0.5, gy - gh * 0.5, gw * 2, gh * 2);

  // Animated flag pole
  const poleX  = gx + gw / 2;
  const poleTop = gy;
  const poleBot = gy + gh + 14;

  ctx.strokeStyle = '#aaa';
  ctx.lineWidth   = 3;
  ctx.beginPath();
  ctx.moveTo(poleX, poleBot);
  ctx.lineTo(poleX, poleTop - 40);
  ctx.stroke();

  // Waving flag (sinusoidal deformation)
  flagAnim += 0.07;
  const flagW  = 36;
  const flagH  = 22;
  const flagY  = poleTop - 40;

  ctx.fillStyle = '#ffd700';
  ctx.beginPath();
  ctx.moveTo(poleX, flagY);
  for (let i = 0; i <= flagW; i++) {
    const wave = Math.sin(flagAnim + i * 0.18) * 5;
    ctx.lineTo(poleX + i, flagY + (i / flagW) * flagH + wave);
  }
  ctx.lineTo(poleX + flagW, flagY + flagH);
  for (let i = flagW; i >= 0; i--) {
    const wave = Math.sin(flagAnim + i * 0.18) * 5;
    ctx.lineTo(poleX + i, flagY + flagH * 0.6 + (i / flagW) * flagH * 0.4 + wave);
  }
  ctx.closePath();
  ctx.fill();

  // Star in flag
  ctx.fillStyle = '#1a1a1a';
  ctx.font      = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('★', poleX + flagW / 2, flagY + flagH * 0.7);

  // "FINISH" label
  ctx.fillStyle   = 'rgba(255,215,0,0.9)';
  ctx.font        = 'bold 11px Courier New';
  ctx.textAlign   = 'center';
  ctx.fillText('FINISH', gx + gw / 2, gy - 55);
}

function drawPlayer(p, isLocal) {
  const px = Math.round(p.x - camX);
  const py = Math.round(p.y - camY);
  const w  = PLAYER_W;
  const h  = PLAYER_H;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(px + 3, py + h, w - 2, 4);

  // Body gradient
  const bodyGrad = ctx.createLinearGradient(px, py, px, py + h);
  bodyGrad.addColorStop(0, lightenColor(p.color, 40));
  bodyGrad.addColorStop(1, p.color);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(px, py, w, h);

  // Visor (helmet top half)
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(px + 4, py + 4, w - 8, h * 0.32);

  // Visor shine
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(px + 6, py + 6, (w - 12) * 0.5, 4);

  // Body center stripe
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(px + w * 0.4, py + h * 0.35, 3, h * 0.45);

  // Outline
  ctx.strokeStyle = isLocal ? '#fff' : 'rgba(255,255,255,0.4)';
  ctx.lineWidth   = isLocal ? 1.5 : 1;
  ctx.strokeRect(px, py, w, h);

  // Player number label
  ctx.fillStyle   = '#fff';
  ctx.font        = `bold 10px Courier New`;
  ctx.textAlign   = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`P${p.playerNum}`, px + w / 2, py - 10);

  // "YOU" marker for local player
  if (isLocal) {
    ctx.fillStyle = '#fff';
    ctx.font      = '8px Courier New';
    ctx.fillText('YOU', px + w / 2, py - 22);
  }

  ctx.textBaseline = 'alphabetic';
}

function lightenColor(hex, amount) {
  const num = parseInt(hex.slice(1), 16);
  const r   = Math.min(255, (num >> 16) + amount);
  const g   = Math.min(255, ((num >> 8) & 0xff) + amount);
  const b   = Math.min(255, (num & 0xff) + amount);
  return `rgb(${r},${g},${b})`;
}

function drawHUD() {
  if (phase !== 'playing' && phase !== 'ended') return;
  if (!MAP) return;

  const worldW = MAP_COLS * TILE_SIZE;

  // Progress bar background
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(10, 10, CANVAS_W - 20, 8);

  // Draw progress for each player
  const players = getAllPlayers();
  for (const [, p] of players) {
    const pct = Math.min(1, Math.max(0, p.x / (GOAL.x + GOAL.w)));
    ctx.fillStyle = p.color;
    ctx.fillRect(10, 10, (CANVAS_W - 20) * pct, 8);
  }

  // Progress bar border
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth   = 1;
  ctx.strokeRect(10, 10, CANVAS_W - 20, 8);

  // Goal flag icon on progress bar
  ctx.fillStyle   = '#ffd700';
  ctx.font        = '12px monospace';
  ctx.textAlign   = 'right';
  ctx.fillText('★', CANVAS_W - 12, 20);
  ctx.textAlign   = 'left';

  // Player labels (left side)
  let lx = 10, ly = 36;
  for (const [id, p] of players) {
    const pct = Math.floor(Math.min(100, Math.max(0, p.x / (GOAL.x + GOAL.w) * 100)));
    ctx.fillStyle   = p.color;
    ctx.font        = 'bold 11px Courier New';
    ctx.textAlign   = 'left';
    ctx.fillText(`P${p.playerNum} ${pct}%`, lx, ly);
    lx += 100;
  }
}

// Helper: yields all players (local + remote interpolated)
function* getAllPlayers() {
  if (localPlayer && myId) yield [myId, localPlayer];

  const remotes = getInterpolatedRemotes();
  for (const [id, p] of Object.entries(remotes)) {
    if (id !== myId) yield [id, p];
  }
}

function render(ts) {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

  if (!MAP || phase === 'connecting' || phase === 'waiting') {
    // Just draw a dark background — overlay handles the UI
    ctx.fillStyle = '#060618';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    return;
  }

  updateCamera();
  drawBackground();

  ctx.save();
  // All world-space drawing uses this transform
  // (canvas coords = world coords − camera offset)

  drawMap();
  drawGoal();

  // Draw remote players FIRST (behind local player)
  const remotes = getInterpolatedRemotes();
  for (const [id, p] of Object.entries(remotes)) {
    if (id !== myId) drawPlayer(p, false);
  }

  // Draw local player on top
  if (localPlayer) drawPlayer(localPlayer, true);

  ctx.restore();

  // HUD is drawn in screen-space (no camera transform)
  drawHUD();
}

// ─────────────────────────────────────────────────────────────
//  RENDER LOOP  (60 fps via requestAnimationFrame)
// ─────────────────────────────────────────────────────────────
function renderLoop(ts) {
  render(ts);
  requestAnimationFrame(renderLoop);
}
requestAnimationFrame(renderLoop);

// ─────────────────────────────────────────────────────────────
//  OVERLAY UI MANAGEMENT
// ─────────────────────────────────────────────────────────────
const overlay   = document.getElementById('overlay');
const ovTitle   = document.getElementById('ov-title');
const ovBody    = document.getElementById('ov-body');

function applyServerState(s) {
  phase     = s.phase;
  countdown = s.countdown;
  winnerNum = s.winnerNum;
}

function updateOverlay(s) {
  phase = s.phase;

  if (phase === 'waiting') {
    const count = Object.keys(s.players).length;
    overlay.classList.remove('hidden');
    ovTitle.textContent = 'DASH DUEL';
    ovBody.innerHTML = `
      <div class="subtitle">${count === 0 ? 'Connecting…' : 'Waiting for opponent…'}</div>
      <div class="dot-row"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>
      <div style="font-size:11px;color:#6666aa;margin-top:6px;letter-spacing:2px;">
        ${count}/2 PLAYERS CONNECTED
      </div>`;
    return;
  }

  if (phase === 'countdown') {
    overlay.classList.remove('hidden');
    ovTitle.textContent = 'GET READY';
    ovBody.innerHTML = `
      <div class="big-num" key="${s.countdown}">${s.countdown}</div>
      <div class="subtitle">RACE STARTS SOON</div>`;
    return;
  }

  if (phase === 'playing') {
    overlay.classList.add('hidden');
    return;
  }

  if (phase === 'ended') {
    overlay.classList.remove('hidden');
    const colorClass = s.winnerNum === 1 ? 'p1color' : 'p2color';
    const isUs       = s.winner === myId;
    ovTitle.textContent = isUs ? '🏆 YOU WIN!' : 'DEFEAT';
    ovBody.innerHTML = `
      <div class="winner-label">WINNER</div>
      <div class="winner-name ${colorClass}">PLAYER ${s.winnerNum}</div>
      <div class="subtitle" style="margin-top:12px;">${isUs ? 'Incredible speed!' : 'Better luck next time.'}</div>
      <div class="restart-msg">Refresh to play again</div>`;
    return;
  }
}

function showError(msg) {
  overlay.classList.remove('hidden');
  ovTitle.textContent = '⚠ ERROR';
  ovBody.innerHTML = `<div class="subtitle">${msg}</div>`;
}
