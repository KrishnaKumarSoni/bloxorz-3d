// Pure game logic — no DOM, no Three. Shared by the app and the Node BFS verifier.
//
// Level grid chars:
//   .        void
//   #        floor tile
//   S        start (floor, block begins standing here)
//   G        goal hole (win when standing on it, otherwise acts as floor)
//   F        fragile tile (collapses if the full block stands on it)
//   a-f      soft switch  (triggers on any contact, incl. split cubes)
//   A-F      heavy switch (triggers only when the full block stands on it)
//   1-9      bridge tile group (present only while its group is open)
//   T,U      teleport-split switch (any contact by the full block; splits it)
//
// Level object: { name, g:[rows], act:{ ch:[[op,bridge],...] }, on:[bridges], tp:{ T:[[x,z],[x,z]] } }
//   op: 't' toggle | '1' open | '0' close

export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export function parseLevel(level) {
  const rows = level.g;
  const h = rows.length;
  const w = Math.max(...rows.map(r => r.length));
  const grid = [];
  let start = null;
  for (let z = 0; z < h; z++) {
    const row = [];
    for (let x = 0; x < w; x++) {
      let c = rows[z][x] || '.';
      if (c === 'S') { start = [x, z]; c = '#'; }
      row.push(c);
    }
    grid.push(row);
  }
  let mask = 0;
  for (const b of level.on || []) mask |= 1 << b;
  return {
    w, h, grid, start,
    act: level.act || {},
    tp: level.tp || {},
    initMask: mask,
    name: level.name || '',
  };
}

export function initialState(parsed) {
  return {
    a: [...parsed.start], b: [...parsed.start], // occupied cells (a===b when standing)
    split: false, active: 0,                     // split-cube mode
    mask: parsed.initMask,                       // open-bridge bitmask
  };
}

export function cloneState(s) {
  return { a: [...s.a], b: [...s.b], split: s.split, active: s.active, mask: s.mask };
}

export function isStanding(s) {
  return !s.split && s.a[0] === s.b[0] && s.a[1] === s.b[1];
}

// Tile char at cell, honoring bridge state. null => nothing to stand on.
export function tileAt(parsed, mask, x, z) {
  if (x < 0 || z < 0 || x >= parsed.w || z >= parsed.h) return null;
  const c = parsed.grid[z][x];
  if (c === '.') return null;
  if (c >= '1' && c <= '9') return (mask >> (c.charCodeAt(0) - 48)) & 1 ? c : null;
  return c;
}

// Compute the new cell pair for a whole-block roll. Returns { a, b }.
function rollCells(s, dx, dz) {
  const [ax, az] = s.a, [bx, bz] = s.b;
  if (ax === bx && az === bz) {
    // standing -> lie down, occupying the next two cells
    return { a: [ax + dx, az + dz], b: [ax + 2 * dx, az + 2 * dz] };
  }
  if (az === bz && Math.abs(ax - bx) === 1) {
    // lying along x
    const lo = Math.min(ax, bx), hi = Math.max(ax, bx);
    if (dx === 1) return { a: [hi + 1, az], b: [hi + 1, az] };
    if (dx === -1) return { a: [lo - 1, az], b: [lo - 1, az] };
    return { a: [lo, az + dz], b: [hi, az + dz] };
  }
  // lying along z
  const lo = Math.min(az, bz), hi = Math.max(az, bz);
  if (dz === 1) return { a: [ax, hi + 1], b: [ax, hi + 1] };
  if (dz === -1) return { a: [ax, lo - 1], b: [ax, lo - 1] };
  return { a: [ax + dx, lo], b: [ax + dx, hi] };
}

// Apply a move. Returns { ok, state, events } — events drive rendering/audio.
// events: {type:'fall'|'break', cells}  {type:'switch', ch, changes:[{bridge,open}]}
//         {type:'teleport', ch}  {type:'merge'}  {type:'win'}
export function applyMove(parsed, state, dir) {
  const [dx, dz] = DIRS[dir];
  const s = cloneState(state);
  const events = [];

  if (s.split) {
    const cell = s.active === 0 ? s.a : s.b;
    cell[0] += dx; cell[1] += dz;
    // support: each cube independently
    for (const c of [s.a, s.b]) {
      if (tileAt(parsed, s.mask, c[0], c[1]) === null) {
        return { ok: false, state: s, events: [{ type: 'fall', cells: [[...c]], cube: c === s.a ? 0 : 1 }] };
      }
    }
    // soft switches under the moved cube
    triggerCell(parsed, s, cell[0], cell[1], false, true, events);
    if (tileAt(parsed, s.mask, s.a[0], s.a[1]) === null || tileAt(parsed, s.mask, s.b[0], s.b[1]) === null) {
      // a switch it just pressed closed a bridge underneath a cube
      const dead = tileAt(parsed, s.mask, s.a[0], s.a[1]) === null ? 0 : 1;
      return { ok: false, state: s, events: [...events, { type: 'fall', cells: [[...(dead ? s.b : s.a)]], cube: dead }] };
    }
    // merge if adjacent
    const md = Math.abs(s.a[0] - s.b[0]) + Math.abs(s.a[1] - s.b[1]);
    if (md === 1) {
      s.split = false;
      sortCells(s);
      events.push({ type: 'merge' });
    }
    return { ok: true, state: s, events };
  }

  const wasStanding = isStanding(s);
  const { a, b } = rollCells(s, dx, dz);
  s.a = a; s.b = b;
  sortCells(s);
  const standing = isStanding(s);

  // support check
  const cells = standing ? [s.a] : [s.a, s.b];
  for (const c of cells) {
    if (tileAt(parsed, s.mask, c[0], c[1]) === null) {
      return { ok: false, state: s, events: [{ type: 'fall', cells: cells.map(c => [...c]) }] };
    }
  }
  // fragile collapses under a standing block
  if (standing && parsed.grid[s.a[1]][s.a[0]] === 'F') {
    return { ok: false, state: s, events: [{ type: 'break', cells: [[...s.a]] }] };
  }

  // triggers
  for (const c of cells) triggerCell(parsed, s, c[0], c[1], standing, false, events);

  // a triggered switch may have closed a bridge under the block itself
  for (const c of (isStanding(s) ? [s.a] : s.split ? [] : [s.a, s.b])) {
    if (tileAt(parsed, s.mask, c[0], c[1]) === null) {
      return { ok: false, state: s, events: [...events, { type: 'fall', cells: [[...c]] }] };
    }
  }

  // win
  if (isStanding(s) && parsed.grid[s.a[1]][s.a[0]] === 'G') {
    events.push({ type: 'win' });
    return { ok: true, state: s, events, won: true };
  }
  return { ok: true, state: s, events };
}

function sortCells(s) {
  if (s.b[1] < s.a[1] || (s.b[1] === s.a[1] && s.b[0] < s.a[0])) {
    const t = s.a; s.a = s.b; s.b = t;
  }
}

function triggerCell(parsed, s, x, z, standing, isCube, events) {
  const c = parsed.grid[z][x];
  if (c >= 'a' && c <= 'f') {
    applyActions(parsed, s, c, events); // soft: any contact
  } else if (c >= 'A' && c <= 'F') {
    if (standing && !isCube) applyActions(parsed, s, c, events); // heavy: full block standing
  } else if ((c === 'T' || c === 'U') && !isCube && !s.split) {
    const t = parsed.tp[c];
    if (t) {
      s.split = true;
      s.a = [...t[0]]; s.b = [...t[1]];
      s.active = 0;
      events.push({ type: 'teleport', ch: c });
    }
  }
}

function applyActions(parsed, s, ch, events) {
  const acts = parsed.act[ch];
  if (!acts) return;
  const changes = [];
  for (const [op, bridge] of acts) {
    const bit = 1 << bridge;
    const was = (s.mask & bit) !== 0;
    let now = was;
    if (op === 't') now = !was;
    else if (op === '1') now = true;
    else if (op === '0') now = false;
    if (now !== was) {
      s.mask = now ? s.mask | bit : s.mask & ~bit;
      changes.push({ bridge, open: now });
    }
  }
  events.push({ type: 'switch', ch, changes });
}

export function switchCube(state) {
  if (!state.split) return state;
  const s = cloneState(state);
  s.active = 1 - s.active;
  return s;
}

export function stateKey(s) {
  return `${s.a[0]},${s.a[1]},${s.b[0]},${s.b[1]},${s.split ? 1 : 0},${s.mask}`;
}

// BFS solver. Returns minimum number of rolls, or -1 if unsolvable.
// In split mode either cube may move (cube switching is free, as in the game).
export function solve(parsed, maxStates = 2_000_000) {
  const start = initialState(parsed);
  const seen = new Set([normKey(start)]);
  let frontier = [start];
  let depth = 0;
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      for (const dir of ['up', 'down', 'left', 'right']) {
        const variants = s.split ? [{ ...cloneState(s), active: 0 }, { ...cloneState(s), active: 1 }] : [s];
        for (const v of variants) {
          const r = applyMove(parsed, v, dir);
          if (!r.ok) continue;
          if (r.won) return depth + 1;
          const k = normKey(r.state);
          if (seen.has(k)) continue;
          seen.add(k);
          if (seen.size > maxStates) return -1;
          next.push(r.state);
        }
      }
    }
    frontier = next;
    depth++;
  }
  return -1;
}

// Key ignoring `active` and with split cubes order-normalized.
function normKey(s) {
  let { a, b } = s;
  if (s.split && (b[1] < a[1] || (b[1] === a[1] && b[0] < a[0]))) { const t = a; a = b; b = t; }
  return `${a[0]},${a[1]},${b[0]},${b[1]},${s.split ? 1 : 0},${s.mask}`;
}
