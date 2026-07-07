// Procedural retro sound engine — WebAudio only, no samples.
let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    loadImpactSamples();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Real recorded metal impacts (Kenney "Impact Sounds", CC0 / public domain),
// bundled locally in public/sounds — no network beyond our own origin.
const IMPACT_FILES = [
  'impactMetal_medium_000.ogg', 'impactMetal_medium_001.ogg', 'impactMetal_medium_002.ogg',
  'impactMetal_medium_003.ogg', 'impactMetal_medium_004.ogg',
  'impactMetal_heavy_000.ogg', 'impactMetal_heavy_001.ogg', 'impactMetal_heavy_002.ogg',
  'impactMetal_heavy_003.ogg', 'impactMetal_heavy_004.ogg',
];
// User-selectable impact sounds (chosen in Settings, persisted in the save).
export const IMPACT_CHOICES = [
  { id: 'classic', label: 'CLASSIC CLANG' },
  { id: 'wood-block', label: 'WOOD BLOCK', file: 'wood-block.mp3' },
  { id: 'wood-hit', label: 'WOOD HIT', file: 'wood-hit.mp3' },
  { id: 'wood-step', label: 'WOOD STEP', file: 'wood-step.mp3' },
  { id: 'soft-tap', label: 'SOFT TAP', file: 'soft-tap.mp3' },
  { id: 'metal-tap', label: 'METAL TAP', file: 'metal-tap.mp3' },
];
const impactBufs = [];       // classic: pool of recorded metal hits
const customBufs = {};       // id -> decoded buffer for the custom choices
let impactChoice = 'classic';
let lastImpact = -1;

export function setImpactChoice(id) { impactChoice = id; }

// Strip leading/trailing silence so every impact fires dead on time.
// The onset threshold is relative to each file's OWN peak, so a soft sound
// with a slow fade-in and a loud sharp one both get cut right at the audible
// hit — not at some fixed level a quiet noise-floor would trip early.
// Result: all sounds start ~3ms before their real attack, evenly across.
function trimSilence(buf) {
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const n = buf.length;

  // per-file peak
  let peak = 0;
  for (const d of chans) for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  if (peak < 1e-4) return buf; // effectively silent — leave alone

  const onThresh = Math.max(0.02, peak * 0.22);  // start of the audible hit
  const offThresh = Math.max(0.01, peak * 0.06); // release tail cutoff

  let start = 0;
  outer:
  for (; start < n; start++) {
    for (const d of chans) if (Math.abs(d[start]) > onThresh) break outer;
  }
  if (start >= n) return buf;
  let end = n - 1;
  tail:
  for (; end > start; end--) {
    for (const d of chans) if (Math.abs(d[end]) > offThresh) break tail;
  }

  const pre = Math.max(0, start - ((buf.sampleRate * 0.003) | 0)); // 3ms pre-roll
  const len = Math.min(n, end + ((buf.sampleRate * 0.06) | 0)) - pre; // +60ms tail
  if (pre === 0 && len >= n) return buf; // already tight
  const out = ctx.createBuffer(buf.numberOfChannels, Math.max(1, len), buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    out.getChannelData(c).set(chans[c].subarray(pre, pre + len));
  }
  return out;
}

function loadImpactSamples() {
  const base = (import.meta.env?.BASE_URL || '/') + 'sounds/';
  for (const f of IMPACT_FILES) {
    fetch(base + f)
      .then(r => r.arrayBuffer())
      .then(b => ctx.decodeAudioData(b))
      .then(buf => impactBufs.push(trimSilence(buf)))
      .catch(() => { /* fall back to the synth clank */ });
  }
  for (const c of IMPACT_CHOICES) {
    if (!c.file) continue;
    fetch(base + c.file)
      .then(r => r.arrayBuffer())
      .then(b => ctx.decodeAudioData(b))
      .then(buf => { customBufs[c.id] = trimSilence(buf); })
      .catch(() => {});
  }
}

function playBuffer(buf, rate = 1, gain = 0.75) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g).connect(master);
  src.start();
}

// Audition a sound from the settings screen (always plays, even while muted).
export function previewImpact(id) {
  if (!ensure()) return;
  if (id !== 'classic' && customBufs[id]) { playBuffer(customBufs[id], 1, 0.85); return; }
  if (impactBufs.length) playBuffer(impactBufs[(Math.random() * impactBufs.length) | 0], 1, 0.85);
  else clank(ctx.currentTime, 0.3);
}

export function unlockAudio() { ensure(); }
export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function env(gainNode, t0, a, peak, d) {
  const g = gainNode.gain;
  g.setValueAtTime(0.0001, t0);
  g.exponentialRampToValueAtTime(peak, t0 + a);
  g.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function tone(type, freq, t0, dur, peak = 0.3, glideTo = null) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
  env(g, t0, 0.005, peak, dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

// Dead-metal CLANK: a thick slab dropped on stone. Percussive and noise-
// dominant — no sustained pitch, no beating, no glide (those read as "boing").
let noiseBuf = null;
function getNoise() {
  if (!noiseBuf) {
    const len = Math.ceil(ctx.sampleRate * 0.5);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function noiseHit(t0, freq, q, peak, dur, type = 'bandpass') {
  const src = ctx.createBufferSource();
  src.buffer = getNoise();
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t0, 0.001, peak, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0, Math.random() * 0.3, dur + 0.05);
}

function clank(t0, peak) {
  // contact snap — over in 15ms
  noiseHit(t0, 1800, 0.7, peak * 0.9, 0.015, 'highpass');
  // dense mid-band body: filtered noise bursts = the "clank" itself
  noiseHit(t0, 480 * (0.95 + Math.random() * 0.1), 2.6, peak * 0.95, 0.1);
  noiseHit(t0, 900 * (0.95 + Math.random() * 0.1), 3.0, peak * 0.6, 0.075);
  noiseHit(t0, 1550 * (0.95 + Math.random() * 0.1), 2.2, peak * 0.42, 0.055);
  noiseHit(t0, 2700 * (0.95 + Math.random() * 0.1), 1.6, peak * 0.28, 0.04);
  // faint metallic color: three short, quiet inharmonic partials, damped fast
  for (const f of [432, 1170, 1890]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f * (0.97 + Math.random() * 0.06);
    env(g, t0, 0.001, peak * 0.11, 0.06);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + 0.12);
  }
  // low floor thump for weight
  tone('sine', 64, t0, 0.09, peak * 0.95, 44);
}

function noise(t0, dur, peak, freq = 800, q = 1) {
  const len = Math.ceil(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t0, 0.003, peak, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  impact() { // one landing hit, flat or upright alike — sound picked in Settings
    if (muted || !ensure()) return;
    const drift = 0.94 + Math.random() * 0.12;
    if (impactChoice !== 'classic' && customBufs[impactChoice]) {
      playBuffer(customBufs[impactChoice], drift);
      return;
    }
    if (impactBufs.length) {
      // random recorded metal hit (never the same twice in a row)
      let i = (Math.random() * impactBufs.length) | 0;
      if (impactBufs.length > 1 && i === lastImpact) i = (i + 1) % impactBufs.length;
      lastImpact = i;
      playBuffer(impactBufs[i], drift);
    } else {
      clank(ctx.currentTime, 0.3); // synth fallback while samples decode
    }
  },
  switch() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    tone('square', 660, t, 0.05, 0.16);
    tone('square', 990, t + 0.07, 0.09, 0.16);
  },
  bridge() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    tone('sawtooth', 120, t, 0.22, 0.14, 240);
    noise(t + 0.16, 0.07, 0.2, 900, 1);
  },
  breakTile() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    noise(t, 0.25, 0.4, 2400, 0.5);
    tone('square', 220, t, 0.18, 0.14, 90);
  },
  fall() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    tone('sawtooth', 520, t, 0.7, 0.22, 60);
    tone('square', 260, t + 0.05, 0.65, 0.12, 40);
  },
  teleport() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) tone('sine', 400 + i * 220, t + i * 0.045, 0.1, 0.14);
    noise(t, 0.3, 0.08, 4000, 0.3);
  },
  merge() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    tone('sine', 300, t, 0.08, 0.2, 440);
    tone('sine', 440, t + 0.08, 0.12, 0.2, 660);
  },
  win() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    const seq = [392, 523, 659, 784, 1047];
    seq.forEach((f, i) => {
      tone('square', f, t + i * 0.11, 0.16, 0.16);
      tone('triangle', f / 2, t + i * 0.11, 0.2, 0.2);
    });
  },
  ui() {
    if (muted || !ensure()) return;
    tone('square', 880, ctx.currentTime, 0.04, 0.1);
  },
  select() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    tone('square', 523, t, 0.06, 0.14);
    tone('square', 784, t + 0.06, 0.1, 0.14);
  },
  deny() {
    if (muted || !ensure()) return;
    const t = ctx.currentTime;
    tone('square', 180, t, 0.12, 0.18, 120);
  },
};
