// Local persistence. No network, ever.
const KEY = 'bloxorz_save_v1';

const DEFAULTS = {
  unlocked: 1, best: {}, fallsTotal: 0, sound: true, lastLevel: 1,
  impactSound: 'classic',   // settings: landing sound id
  texture: 'metal',         // settings: block texture theme
};

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return { ...DEFAULTS, ...(s || {}) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage full/blocked: play on */ }
}

// Scoring: perfect par = 1000, each extra move -15, each fall -100, floor 100.
export function scoreFor(moves, par, falls) {
  return Math.max(100, 1000 - Math.max(0, moves - par) * 15 - falls * 100);
}

export function rankFor(moves, par) {
  if (moves <= par) return 'S';
  if (moves <= par + 3) return 'A';
  if (moves <= par + 7) return 'B';
  return 'C';
}
