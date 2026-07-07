// BFS-verifies all 50 levels are solvable and writes src/pars.json (min moves per level).
import { parseLevel, solve, tileAt } from './src/engine.js';
import { LEVELS } from './src/levels.js';
import { writeFileSync } from 'node:fs';

let fail = 0;
const pars = [];

LEVELS.forEach((lvl, i) => {
  const problems = [];
  // structural checks
  const starts = lvl.g.join('').split('S').length - 1;
  const goals = lvl.g.join('').split('G').length - 1;
  if (starts !== 1) problems.push(`expected 1 start, found ${starts}`);
  if (goals < 1) problems.push('no goal');
  const chars = new Set(lvl.g.join('').replace(/[.#SGF]/g, ''));
  for (const c of chars) {
    if (c >= '1' && c <= '9') {
      const wired = Object.values(lvl.act || {}).some(list => list.some(([, b]) => b === +c));
      const initiallyOn = (lvl.on || []).includes(+c);
      if (!wired && !initiallyOn) problems.push(`bridge ${c} has no switch and is never open`);
    } else if (/[a-fA-F]/.test(c)) {
      if (!(lvl.act || {})[c]) problems.push(`switch ${c} not wired`);
    } else if (c === 'T' || c === 'U') {
      if (!(lvl.tp || {})[c]) problems.push(`teleport ${c} has no targets`);
    } else {
      problems.push(`unknown char '${c}'`);
    }
  }
  let parsed = null;
  try {
    parsed = parseLevel(lvl);
    for (const [ch, targets] of Object.entries(lvl.tp || {})) {
      for (const [x, z] of targets) {
        const t = parsed.grid[z]?.[x];
        if (!t || t === '.' ) problems.push(`teleport ${ch} target ${x},${z} is void`);
        if (t >= '1' && t <= '9') problems.push(`teleport ${ch} target ${x},${z} is a bridge tile`);
      }
    }
  } catch (e) {
    problems.push(`parse error: ${e.message}`);
  }

  let par = -1;
  if (parsed && problems.length === 0) {
    const t0 = performance.now();
    par = solve(parsed);
    const ms = (performance.now() - t0).toFixed(0);
    if (par < 0) problems.push('UNSOLVABLE (BFS exhausted)');
    else console.log(`ok  L${String(i + 1).padStart(2)} ${lvl.name.padEnd(16)} par=${String(par).padStart(3)}  (${ms}ms)`);
  }
  if (problems.length) {
    fail++;
    console.log(`BAD L${String(i + 1).padStart(2)} ${lvl.name.padEnd(16)} ${problems.join(' | ')}`);
  }
  pars.push(par);
});

console.log(`\n${LEVELS.length - fail}/${LEVELS.length} levels pass`);
if (fail === 0) {
  writeFileSync(new URL('./src/pars.json', import.meta.url), JSON.stringify(pars));
  console.log('wrote src/pars.json');
  process.exit(0);
}
process.exit(1);
