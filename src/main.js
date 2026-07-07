import '@fontsource/press-start-2p';
import '@fontsource/vt323';
import './style.css';

import { LEVELS } from './levels.js';
import PARS from './pars.json';
import { parseLevel, initialState, applyMove, switchCube } from './engine.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { sfx, unlockAudio, setMuted, isMuted, IMPACT_CHOICES, setImpactChoice, previewImpact } from './audio.js';
import { loadSave, writeSave, scoreFor, rankFor } from './save.js';

const $ = id => document.getElementById(id);

const save = loadSave();
setMuted(!save.sound);

const canvas = $('game');
const renderer = new Renderer(canvas);
const input = new Input();

// ---------- game state ----------
let screen = 'title';        // title | select | settings | intro | play | fallwait | complete | finished
let levelIdx = 0;            // 0-based
let parsed = null;
let state = null;
let moves = 0, falls = 0;
let introTimer = 0;

// ---------- HUD ----------
function hud() {
  $('hud-stage').textContent = `STAGE ${String(levelIdx + 1).padStart(2, '0')}`;
  $('hud-name').textContent = LEVELS[levelIdx].name;
  $('hud-moves').textContent = String(moves).padStart(3, '0');
  $('hud-par').textContent = String(PARS[levelIdx]).padStart(3, '0');
  $('hud-falls').textContent = String(falls).padStart(2, '0');
  const best = save.best[levelIdx + 1];
  $('hud-best').textContent = best ? String(best.moves).padStart(3, '0') : '---';
  $('hud-split').style.visibility = state && state.split ? 'visible' : 'hidden';
}

function totalScore() {
  return Object.values(save.best).reduce((s, b) => s + (b.score || 0), 0);
}

function show(name) {
  for (const s of ['title', 'select', 'settings', 'intro', 'complete', 'finished', 'hud']) {
    $(`scr-${s}`)?.classList.toggle('hidden', s !== name);
  }
  if (name === 'play' || name === 'intro' || name === 'complete') $('scr-hud').classList.remove('hidden');
  screen = name === 'hud' ? screen : name;
}

// ---------- level flow ----------
function startLevel(i, { keepFalls = false } = {}) {
  levelIdx = i;
  save.lastLevel = i + 1;
  writeSave(save);
  parsed = parseLevel(LEVELS[i]);
  state = initialState(parsed);
  moves = 0;
  if (!keepFalls) falls = 0;
  input.clear();
  renderer.loadLevel(parsed);
  for (const [gname, tiles] of Object.entries(renderer.bridges)) {
    renderer.setBridge(gname, ((state.mask >> +gname) & 1) === 1, false);
  }
  renderer.setBlock(state);
  hud();
  // stage intro card
  $('intro-stage').textContent = `STAGE ${String(i + 1).padStart(2, '0')}`;
  $('intro-name').textContent = LEVELS[i].name;
  show('intro');
  screen = 'intro';
  introTimer = 1.3;
}

function resetAfterFall() {
  state = initialState(parsed);
  moves = 0;
  pendingSwap = false;
  input.clear();
  for (const gname of Object.keys(renderer.bridges)) {
    renderer.setBridge(gname, ((state.mask >> +gname) & 1) === 1, false);
  }
  // restore broken fragile tiles
  for (const m of Object.values(renderer.fragileMeshes)) {
    m.visible = true; m.position.y = -0.12; m.rotation.z = 0;
  }
  renderer.setBlock(state);
  hud();
  screen = 'play';
  pump(); // a key still held keeps rolling with zero re-press needed
}

function completeLevel() {
  sfx.win();
  const par = PARS[levelIdx];
  const sc = scoreFor(moves, par, falls);
  const prev = save.best[levelIdx + 1];
  if (!prev || sc > prev.score || (sc === prev.score && moves < prev.moves)) {
    save.best[levelIdx + 1] = { moves, score: sc };
  }
  save.unlocked = Math.max(save.unlocked, Math.min(50, levelIdx + 2));
  writeSave(save);
  $('done-stage').textContent = `STAGE ${String(levelIdx + 1).padStart(2, '0')} CLEAR`;
  $('done-stats').innerHTML =
    `MOVES ${moves}  ·  PAR ${par}  ·  FALLS ${falls}<br>SCORE ${sc}  ·  RANK ${rankFor(moves, par)}`;
  $('done-next').textContent = levelIdx + 1 >= 50 ? 'PRESS ENTER' : 'PRESS ENTER FOR NEXT STAGE';
  show('complete');
}

function nextLevel() {
  if (levelIdx + 1 >= 50) {
    $('fin-score').textContent = `TOTAL SCORE ${totalScore()}`;
    show('finished');
  } else {
    startLevel(levelIdx + 1);
  }
}

// ---------- moves ----------
function tryMove(dir) {
  if (screen !== 'play' || renderer.busy) return;
  const prev = state;
  const r = applyMove(parsed, prev, dir);
  const dur = (input.held.length || input.buffer.length) ? 130 : 165;

  if (!r.ok) {
    // roll/step into the void, then fall
    moves++; falls++; save.fallsTotal++; writeSave(save);
    hud();
    screen = 'fallwait';
    const ev = r.events.find(e => e.type === 'fall' || e.type === 'break');
    const after = () => {
      sfx.fall();
      const fin = () => { setTimeout(() => { resetAfterFall(); }, 120); };
      if (ev.type === 'break') { sfx.breakTile(); renderer.animateBreak(ev.cells, fin); }
      else if (prev.split) renderer.animateCubeFall(ev.cube ?? prev.active, dir, fin);
      else renderer.animateFall(dir, fin);
    };
    renderer.animateRoll(prev, dir, r.state, dur, after);
    return;
  }

  moves++;
  state = r.state;
  renderer.animateRoll(prev, dir, state, dur, () => {
    sfx.impact(); // same clang whether it lands flat or upright
    let teleported = false;
    for (const e of r.events) {
      if (e.type === 'switch') {
        sfx.switch();
        if (e.changes.length) sfx.bridge();
        for (const ch of e.changes) renderer.setBridge(String(ch.bridge), ch.open);
      } else if (e.type === 'teleport') {
        teleported = true;
        sfx.teleport();
        renderer.teleportEffect(state, () => pump());
      } else if (e.type === 'merge') {
        sfx.merge();
      } else if (e.type === 'win') {
        completeLevel();
        return;
      }
    }
    hud();
    if (!teleported) pump();
  });
  hud();
}

// run the next buffered/held move immediately after an animation ends
let pendingSwap = false;
function pump() {
  if (screen !== 'play') return;
  if (pendingSwap) {
    pendingSwap = false;
    if (state.split) {
      state = switchCube(state);
      renderer.setActiveHighlight(state);
      sfx.ui();
    }
  }
  const tap = input.nextTap();
  if (tap) { tryMove(tap); return; }
  // held key: repeat with a small gap so holding feels deliberate, not frantic
  const dir = input.heldDir();
  if (dir) {
    setTimeout(() => {
      if (screen === 'play' && !renderer.busy && input.heldDir() === dir) tryMove(dir);
    }, 90);
  }
}

// ---------- menus ----------
function buildLevelSelect() {
  const grid = $('level-grid');
  grid.innerHTML = '';
  for (let i = 1; i <= 50; i++) {
    const b = document.createElement('button');
    const locked = i > save.unlocked;
    b.className = 'lvl' + (locked ? ' locked' : '');
    const best = save.best[i];
    b.innerHTML = locked ? `<span>${i}</span><small>?</small>`
      : `<span>${i}</span><small>${best ? best.moves + 'm' : 'NEW'}</small>`;
    if (!locked) b.onclick = () => { sfx.select(); startLevel(i - 1); };
    else b.onclick = () => sfx.deny();
    grid.appendChild(b);
  }
  $('sel-score').textContent = `TOTAL SCORE ${totalScore()}`;
}

function openTitle() {
  $('btn-continue').style.display = save.unlocked > 1 ? '' : 'none';
  $('btn-sound').textContent = `SOUND: ${isMuted() ? 'OFF' : 'ON'}`;
  $('title-score').textContent = save.unlocked > 1 ? `TOTAL SCORE ${totalScore()}` : '';
  show('title');
}

$('btn-continue').onclick = () => { sfx.select(); startLevel(Math.min(save.unlocked, 50) - 1); };
$('btn-new').onclick = () => { sfx.select(); startLevel(0); };
$('btn-select').onclick = () => { sfx.select(); buildLevelSelect(); show('select'); };
$('btn-sound').onclick = () => {
  setMuted(!isMuted());
  save.sound = !isMuted();
  writeSave(save);
  $('btn-sound').textContent = `SOUND: ${isMuted() ? 'OFF' : 'ON'}`;
  sfx.select();
};
$('btn-settings').onclick = () => { sfx.select(); buildSettings(); show('settings'); };
$('btn-set-back').onclick = () => { sfx.ui(); openTitle(); };
$('btn-sel-back').onclick = () => { sfx.ui(); openTitle(); };
$('btn-fin-menu').onclick = () => { sfx.select(); openTitle(); };

// ---------- settings ----------
const TEXTURES = [['wood', 'WOOD'], ['metal', 'METAL'], ['glass', 'GLASS']];

function buildSettings() {
  const so = $('sound-opts');
  so.innerHTML = '';
  for (const c of IMPACT_CHOICES) {
    const b = document.createElement('button');
    b.className = 'opt' + (save.impactSound === c.id ? ' sel' : '');
    b.textContent = c.label;
    b.onclick = () => {
      unlockAudio();
      save.impactSound = c.id;
      setImpactChoice(c.id);
      writeSave(save);
      for (const el of so.children) el.classList.remove('sel');
      b.classList.add('sel');
      previewImpact(c.id); // audition it right away
    };
    so.appendChild(b);
  }
  const to = $('tex-opts');
  to.innerHTML = '';
  for (const [id, label] of TEXTURES) {
    const b = document.createElement('button');
    b.className = 'opt' + (save.texture === id ? ' sel' : '');
    b.textContent = label;
    b.onclick = () => {
      save.texture = id;
      renderer.applyTheme(id);
      if (state) renderer.setActiveHighlight(state);
      writeSave(save);
      for (const el of to.children) el.classList.remove('sel');
      b.classList.add('sel');
      sfx.select();
    };
    to.appendChild(b);
  }
}

// ---------- global keys ----------
input.on('dir', (dir) => {
  unlockAudio();
  if (screen === 'play') {
    if (renderer.busy) input.bufferMove(dir);
    else tryMove(dir);
  } else if (screen === 'intro') {
    introTimer = 0; // skip card, keep the press
    show('hud'); screen = 'play';
    tryMove(dir);
  }
});
input.on('action', () => {
  unlockAudio();
  if (screen === 'title') $('btn-continue').style.display !== 'none' ? $('btn-continue').click() : $('btn-new').click();
  else if (screen === 'intro') { introTimer = 0; show('hud'); screen = 'play'; }
  else if (screen === 'play') {
    if (renderer.busy) pendingSwap = true;
    else if (state.split) {
      state = switchCube(state);
      renderer.setActiveHighlight(state);
      sfx.ui();
    }
  } else if (screen === 'complete') nextLevel();
  else if (screen === 'finished') openTitle();
});
input.on('restart', () => {
  if (screen === 'play' && !renderer.busy) { sfx.ui(); resetAfterFall(); hud(); }
});
input.on('mute', () => {
  setMuted(!isMuted());
  save.sound = !isMuted(); writeSave(save);
  $('btn-sound').textContent = `SOUND: ${isMuted() ? 'OFF' : 'ON'}`;
});
input.on('menu', () => {
  if (['play', 'complete', 'intro', 'settings', 'select'].includes(screen)) {
    sfx.ui();
    openTitle();
  }
});

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (screen === 'intro') {
    introTimer -= dt;
    if (introTimer <= 0) { show('hud'); screen = 'play'; }
  }
  renderer.update(dt);
  renderer.render();
  requestAnimationFrame(frame);
}

addEventListener('resize', () => renderer.resize());
addEventListener('pointerdown', () => unlockAudio(), { once: true });

// apply persisted settings
setImpactChoice(save.impactSound);
renderer.applyTheme(save.texture);

openTitle();
// preload a level behind the title screen so the scene isn't empty
startLevelPreview();
function startLevelPreview() {
  parsed = parseLevel(LEVELS[Math.min(save.unlocked, 50) - 1]);
  state = initialState(parsed);
  renderer.loadLevel(parsed);
  renderer.setBlock(state);
  for (const gname of Object.keys(renderer.bridges)) {
    renderer.setBridge(gname, ((state.mask >> +gname) & 1) === 1, false);
  }
}
requestAnimationFrame(frame);
