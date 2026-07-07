// Three.js renderer: procedural retro textures, true-3D edge-pivot rolling.
import * as THREE from 'three';

const TILE_H = 0.24;
const EASE = t => t * t * (1.4 - 0.4 * t); // accelerate into the landing

// ---------- procedural canvas textures ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function speckle(g, s, n, alpha) {
  for (let i = 0; i < n; i++) {
    const v = Math.random() * 255 | 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha})`;
    g.fillRect(Math.random() * s, Math.random() * s, 1.5, 1.5);
  }
}

function tileTexture(base, edge, glow = null) {
  return canvasTex(64, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    speckle(g, s, 300, 0.08);
    // beveled border
    g.strokeStyle = edge;
    g.lineWidth = 6;
    g.strokeRect(3, 3, s - 6, s - 6);
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 2;
    g.strokeRect(6, 6, s - 12, s - 12);
    if (glow) {
      g.fillStyle = glow;
      g.fillRect(10, 10, s - 20, s - 20);
      speckle(g, s, 120, 0.1);
    }
  });
}

function fragileTexture() {
  return canvasTex(64, (g, s) => {
    g.fillStyle = '#b06a28';
    g.fillRect(0, 0, s, s);
    speckle(g, s, 250, 0.1);
    g.strokeStyle = '#7c4515';
    g.lineWidth = 5;
    g.strokeRect(2, 2, s - 4, s - 4);
    // cracks
    g.strokeStyle = 'rgba(60,30,8,0.9)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      let x = Math.random() * s, y = Math.random() * s;
      g.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (Math.random() - 0.5) * 30;
        y += (Math.random() - 0.5) * 30;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

// ---------- block texture themes (selected in Settings) ----------
function woodTexture() {
  return canvasTex(64, (g, s) => {
    g.fillStyle = '#8a6444';
    g.fillRect(0, 0, s, s);
    // grain: wavy horizontal streaks
    for (let i = 0; i < 14; i++) {
      const y = Math.random() * s;
      g.strokeStyle = `rgba(${50 + Math.random() * 30 | 0},${30 + Math.random() * 20 | 0},12,${0.25 + Math.random() * 0.3})`;
      g.lineWidth = 1 + Math.random() * 1.5;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 8; x <= s; x += 8) g.lineTo(x, y + Math.sin(x * 0.3 + i) * 2);
      g.stroke();
    }
    speckle(g, s, 120, 0.06);
    g.strokeStyle = '#4a3018';
    g.lineWidth = 6;
    g.strokeRect(2, 2, s - 4, s - 4);
    g.strokeStyle = 'rgba(240,210,160,0.18)';
    g.lineWidth = 2;
    g.strokeRect(7, 7, s - 14, s - 14);
  });
}

function metalTexture() {
  return canvasTex(64, (g, s) => {
    g.fillStyle = '#9aa4ac';
    g.fillRect(0, 0, s, s);
    // brushed finish
    for (let y = 0; y < s; y += 2) {
      const v = 140 + Math.random() * 50 | 0;
      g.fillStyle = `rgba(${v},${v + 6},${v + 10},0.35)`;
      g.fillRect(0, y, s, 1);
    }
    g.strokeStyle = '#39424a';
    g.lineWidth = 7;
    g.strokeRect(2, 2, s - 4, s - 4);
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 2;
    g.strokeRect(8, 8, s - 16, s - 16);
    // corner rivets
    g.fillStyle = '#2c343a';
    for (const [x, y] of [[12, 12], [s - 12, 12], [12, s - 12], [s - 12, s - 12]]) {
      g.beginPath();
      g.arc(x, y, 2.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#2c343a';
    }
  });
}

function glassTexture() {
  return canvasTex(64, (g, s) => {
    g.fillStyle = '#bfe3e8';
    g.fillRect(0, 0, s, s);
    // diagonal light streaks
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    for (const [off, w] of [[10, 5], [24, 2], [40, 7], [54, 2]]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(off, -4);
      g.lineTo(off - 30, s + 4);
      g.stroke();
    }
    g.strokeStyle = '#6fa8b5';
    g.lineWidth = 5;
    g.strokeRect(2, 2, s - 4, s - 4);
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 1.5;
    g.strokeRect(6, 6, s - 12, s - 12);
  });
}

const BLOCK_THEMES = {
  wood:  { tex: woodTexture,  mat: { roughness: 0.75, metalness: 0.05 } },
  metal: { tex: metalTexture, mat: { roughness: 0.35, metalness: 0.8 } },
  glass: { tex: glassTexture, mat: { roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.6 } },
};

function goalTexture() {
  return canvasTex(64, (g, s) => {
    g.fillStyle = '#20261f';
    g.fillRect(0, 0, s, s);
    g.strokeStyle = '#9fe870';
    g.lineWidth = 4;
    g.strokeRect(4, 4, s - 8, s - 8);
    g.fillStyle = '#05070a';
    g.fillRect(12, 12, s - 24, s - 24);
    g.strokeStyle = 'rgba(159,232,112,0.5)';
    g.lineWidth = 2;
    g.strokeRect(12, 12, s - 24, s - 24);
  });
}

// ---------- renderer ----------
export class Renderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x0a1210, 18, 60);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

    const amb = new THREE.AmbientLight(0xa8c0b8, 1.15);
    this.key = new THREE.DirectionalLight(0xfff2d0, 2.6);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0004;
    const fill = new THREE.DirectionalLight(0x6f95a2, 0.9);
    fill.position.set(-6, 8, -4);
    this.scene.add(amb, this.key, fill, this.key.target);

    // drifting star field for depth
    const starGeo = new THREE.BufferGeometry();
    const pts = new Float32Array(240 * 3);
    for (let i = 0; i < 240; i++) {
      pts[i * 3] = (Math.random() - 0.5) * 90;
      pts[i * 3 + 1] = -18 - Math.random() * 30;
      pts[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x3d5a52, size: 0.16, fog: false }));
    this.scene.add(this.stars);

    // shared assets
    this.tileGeo = new THREE.BoxGeometry(0.96, TILE_H, 0.96);
    this.matFloorA = new THREE.MeshStandardMaterial({ map: tileTexture('#7d8577', '#3f463d'), roughness: 0.85 });
    this.matFloorB = new THREE.MeshStandardMaterial({ map: tileTexture('#6a7265', '#373d35'), roughness: 0.85 });
    this.matFragile = new THREE.MeshStandardMaterial({ map: fragileTexture(), roughness: 0.9 });
    this.matBridge = new THREE.MeshStandardMaterial({ map: tileTexture('#5d6b78', '#2c343c', 'rgba(120,160,200,0.15)'), roughness: 0.7, metalness: 0.3 });
    this.matGoal = new THREE.MeshStandardMaterial({ map: goalTexture(), emissive: 0x1d4020, emissiveIntensity: 1, roughness: 0.6 });
    this._themeCache = {};
    this.applyTheme('metal'); // sets matBlock / matBlockActive

    const cubeGeo = new THREE.BoxGeometry(0.94, 0.94, 0.94);
    this.cubes = [new THREE.Mesh(cubeGeo, this.matBlock), new THREE.Mesh(cubeGeo, this.matBlock)];
    for (const c of this.cubes) { c.castShadow = true; c.receiveShadow = false; }

    this.levelGroup = null;
    this.anim = null;        // active block animation
    this.bridgeAnims = [];
    this.time = 0;
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this.resize();
  }

  // Switch the block's material theme: 'wood' | 'metal' | 'glass'.
  applyTheme(name) {
    const def = BLOCK_THEMES[name] || BLOCK_THEMES.metal;
    if (!this._themeCache[name]) {
      const map = def.tex();
      this._themeCache[name] = {
        mat: new THREE.MeshStandardMaterial({ map, ...def.mat }),
        matActive: new THREE.MeshStandardMaterial({
          map, ...def.mat,
          emissive: 0x8a5f16, emissiveIntensity: 0.9,
        }),
      };
    }
    this.matBlock = this._themeCache[name].mat;
    this.matBlockActive = this._themeCache[name].matActive;
    if (this.cubes) for (const c of this.cubes) c.material = this.matBlock;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.parsed) this.frameCamera();
  }

  // ---------- level construction ----------
  loadLevel(parsed) {
    if (this.levelGroup) {
      this.scene.remove(this.levelGroup);
      this.levelGroup.traverse(o => { if (o.isMesh && o.geometry !== this.tileGeo) o.geometry.dispose?.(); });
    }
    this.parsed = parsed;
    this.bridgeAnims.length = 0;
    const g = new THREE.Group();
    this.levelGroup = g;
    this.bridges = {};   // group id -> [{mesh, hinge}]
    this.fragileMeshes = {}; // "x,z" -> mesh
    this.goalMeshes = [];

    // count plain floor for instancing
    const plain = [];
    for (let z = 0; z < parsed.h; z++) {
      for (let x = 0; x < parsed.w; x++) {
        const c = parsed.grid[z][x];
        if (c === '.') continue;
        if (c >= '1' && c <= '9') {
          // bridge tile: mesh inside a hinge pivot group at the tile edge
          const hinge = new THREE.Group();
          hinge.position.set(x, -TILE_H / 2, z - 0.5); // hinge on the north edge
          const m = new THREE.Mesh(this.tileGeo, this.matBridge);
          m.position.set(0, 0, 0.5);
          m.castShadow = m.receiveShadow = true;
          hinge.add(m);
          g.add(hinge);
          (this.bridges[c] ||= []).push({ hinge, open: null });
          continue;
        }
        let mesh;
        if (c === 'F') {
          mesh = new THREE.Mesh(this.tileGeo, this.matFragile);
          this.fragileMeshes[`${x},${z}`] = mesh;
        } else if (c === 'G') {
          mesh = new THREE.Mesh(this.tileGeo, this.matGoal);
          this.goalMeshes.push(mesh);
        } else {
          plain.push([x, z]);
          continue;
        }
        mesh.position.set(x, -TILE_H / 2, z);
        mesh.receiveShadow = true;
        g.add(mesh);
      }
    }
    // instanced plain floor, checkered
    const inst = new THREE.InstancedMesh(this.tileGeo, this.matFloorA, plain.length || 1);
    const instB = new THREE.InstancedMesh(this.tileGeo, this.matFloorB, plain.length || 1);
    const m4 = new THREE.Matrix4();
    let ia = 0, ib = 0;
    for (const [x, z] of plain) {
      m4.makeTranslation(x, -TILE_H / 2, z);
      if ((x + z) % 2 === 0) inst.setMatrixAt(ia++, m4);
      else instB.setMatrixAt(ib++, m4);
    }
    inst.count = ia; instB.count = ib;
    inst.receiveShadow = instB.receiveShadow = true;
    inst.castShadow = instB.castShadow = true;
    g.add(inst, instB);

    // decorations for special (non-plain) floor under switches: they need a floor tile too
    for (let z = 0; z < parsed.h; z++) {
      for (let x = 0; x < parsed.w; x++) {
        const c = parsed.grid[z][x];
        if ((c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F') || c === 'T' || c === 'U') {
          const mesh = new THREE.Mesh(this.tileGeo, (x + z) % 2 ? this.matFloorB : this.matFloorA);
          mesh.position.set(x, -TILE_H / 2, z);
          mesh.receiveShadow = true;
          g.add(mesh);
          if (c >= 'a' && c <= 'f') this.addSoftPad(g, x, z);
          else if (c >= 'A' && c <= 'F') this.addHeavyPad(g, x, z);
          else this.addTelePad(g, x, z);
        }
      }
    }

    this.scene.add(g);
    this.cubes.forEach(c => g.add(c));
    this.frameCamera();
  }

  addSoftPad(g, x, z) {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.34, 0.09, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8cfa8, roughness: 0.5, metalness: 0.4, emissive: 0x332b10, emissiveIntensity: 0.6 })
    );
    pad.position.set(x, 0.045, z);
    pad.castShadow = true;
    g.add(pad);
  }

  addHeavyPad(g, x, z) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xb4574a, roughness: 0.45, metalness: 0.5, emissive: 0x40100a, emissiveIntensity: 0.7 });
    for (const rot of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.16), mat);
      bar.position.set(x, 0.04, z);
      bar.rotation.y = rot;
      bar.castShadow = true;
      g.add(bar);
    }
  }

  addTelePad(g, x, z) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x7fd4e8, roughness: 0.3, metalness: 0.5, emissive: 0x0d3a46, emissiveIntensity: 1.2 });
    for (const dx of [-0.22, 0.22]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 16), mat);
      ring.position.set(x + dx, 0.05, z);
      ring.rotation.x = Math.PI / 2;
      ring.castShadow = true;
      g.add(ring);
    }
  }

  frameCamera() {
    const p = this.parsed;
    const cx = (p.w - 1) / 2, cz = (p.h - 1) / 2;
    const span = Math.max(p.w / this.camera.aspect * 1.35, p.h * 1.15, 6);
    const dist = span / Math.tan((this.camera.fov * Math.PI) / 360) * 0.62 + 4;
    this.camera.position.set(cx, dist * 0.78, cz + dist * 0.66);
    this.camera.lookAt(cx, 0, cz);
    this.key.position.set(cx - 5, 14, cz + 7);
    this.key.target.position.set(cx, 0, cz);
    const s = Math.max(p.w, p.h) * 0.75 + 2;
    const cam = this.key.shadow.camera;
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s;
    cam.updateProjectionMatrix();
  }

  // ---------- block placement ----------
  // Position the two cube meshes for a logical state, no animation.
  setBlock(state) {
    const [a, b] = [state.a, state.b];
    const c0 = this.cubes[0], c1 = this.cubes[1];
    c0.visible = c1.visible = true;
    c0.rotation.set(0, 0, 0); c1.rotation.set(0, 0, 0);
    c0.scale.setScalar(1); c1.scale.setScalar(1);
    if (!state.split && a[0] === b[0] && a[1] === b[1]) {
      c0.position.set(a[0], 0.47, a[1]);
      c1.position.set(a[0], 1.41, a[1]);
    } else {
      c0.position.set(a[0], 0.47, a[1]);
      c1.position.set(b[0], 0.47, b[1]);
    }
    this.setActiveHighlight(state);
  }

  setActiveHighlight(state) {
    if (state.split) {
      this.cubes[0].material = state.active === 0 ? this.matBlockActive : this.matBlock;
      this.cubes[1].material = state.active === 1 ? this.matBlockActive : this.matBlock;
    } else {
      this.cubes[0].material = this.matBlock;
      this.cubes[1].material = this.matBlock;
    }
  }

  // ---------- roll animation ----------
  // Animate from prev state to next state given a direction; works for whole
  // block and single split cubes. onDone fires exactly when motion completes.
  animateRoll(prev, dir, next, dur, onDone) {
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
    this.setBlock(prev); // snap start
    const moving = [];   // cube meshes taking part
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, topY = 0;
    if (prev.split) {
      const idx = prev.active;
      moving.push(this.cubes[idx]);
      const cell = idx === 0 ? prev.a : prev.b;
      minX = maxX = cell[0]; minZ = maxZ = cell[1]; topY = 0.94;
    } else {
      moving.push(this.cubes[0], this.cubes[1]);
      for (const c of [prev.a, prev.b]) {
        minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
        minZ = Math.min(minZ, c[1]); maxZ = Math.max(maxZ, c[1]);
      }
      topY = prev.a[0] === prev.b[0] && prev.a[1] === prev.b[1] ? 1.88 : 0.94;
    }
    // pivot: bottom edge of footprint on the leading side
    const px = d[0] > 0 ? maxX + 0.5 : d[0] < 0 ? minX - 0.5 : 0;
    const pz = d[1] > 0 ? maxZ + 0.5 : d[1] < 0 ? minZ - 0.5 : 0;
    const pivot = new THREE.Vector3(
      d[0] !== 0 ? px : (minX + maxX) / 2,
      0,
      d[1] !== 0 ? pz : (minZ + maxZ) / 2
    );
    const axis = new THREE.Vector3(d[1], 0, -d[0]); // rolls forward
    const starts = moving.map(m => ({ mesh: m, pos: m.position.clone(), quat: m.quaternion.clone() }));
    this.anim = {
      t: 0, dur, kind: 'roll',
      tick: (t) => {
        const ang = EASE(t) * Math.PI / 2;
        this._q.setFromAxisAngle(axis, ang);
        for (const s of starts) {
          this._v.copy(s.pos).sub(pivot).applyQuaternion(this._q).add(pivot);
          s.mesh.position.copy(this._v);
          s.mesh.quaternion.copy(this._q).multiply(s.quat);
        }
      },
      done: () => {
        this.setBlock(next);
        onDone && onDone();
      },
    };
  }

  // Fall off the edge: keep tumbling around the last pivot while dropping.
  animateFall(dir, onDone) {
    const d = dir ? { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] : [0, 0];
    const axis = new THREE.Vector3(d[1], 0, -d[0]);
    const starts = this.cubes.map(m => ({ mesh: m, pos: m.position.clone(), quat: m.quaternion.clone() }));
    this.anim = {
      t: 0, dur: 700, kind: 'fall',
      tick: (t) => {
        const drop = 14 * t * t;
        const ang = t * 2.2;
        this._q.setFromAxisAngle(axis, ang);
        for (const s of starts) {
          s.mesh.position.set(s.pos.x + d[0] * t * 1.6, s.pos.y - drop, s.pos.z + d[1] * t * 1.6);
          s.mesh.quaternion.copy(this._q).multiply(s.quat);
        }
      },
      done: () => onDone && onDone(),
    };
  }

  // Straight drop through a broken fragile tile.
  animateBreak(cells, onDone) {
    for (const c of cells) {
      const m = this.fragileMeshes[`${c[0]},${c[1]}`];
      if (m) { // tile flies apart: quick sink + spin
        const start = m.position.y;
        const tile = m;
        const anim = { t: 0 };
        const spin = (Math.random() - 0.5) * 6;
        this.bridgeAnims.push({
          t: 0, dur: 500,
          tick: (t) => { tile.position.y = start - 6 * t * t; tile.rotation.z = spin * t; },
          done: () => { tile.visible = false; },
        });
      }
    }
    const starts = this.cubes.map(m => ({ mesh: m, y: m.position.y }));
    this.anim = {
      t: 0, dur: 650, kind: 'fall',
      tick: (t) => {
        const tt = Math.max(0, t - 0.12);
        for (const s of starts) s.mesh.position.y = s.y - 13 * tt * tt;
      },
      done: () => onDone && onDone(),
    };
  }

  // Cube fell (split mode): drop only that cube.
  animateCubeFall(cubeIdx, dir, onDone) {
    const d = dir ? { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] : [0, 0];
    const m = this.cubes[cubeIdx];
    const p = m.position.clone();
    const axis = new THREE.Vector3(d[1], 0, -d[0]);
    this.anim = {
      t: 0, dur: 650, kind: 'fall',
      tick: (t) => {
        this._q.setFromAxisAngle(axis, t * 2.2);
        m.position.set(p.x + d[0] * t * 1.4, p.y - 13 * t * t, p.z + d[1] * t * 1.4);
        m.quaternion.copy(this._q);
      },
      done: () => onDone && onDone(),
    };
  }

  setBridge(group, open, animate = true) {
    const tiles = this.bridges[group];
    if (!tiles) return;
    for (const b of tiles) {
      if (b.open === open) continue;
      b.open = open;
      const from = b.hinge.rotation.x;
      const to = open ? 0 : Math.PI * 0.52;
      if (!animate) { b.hinge.rotation.x = to; continue; }
      const hinge = b.hinge;
      this.bridgeAnims.push({
        t: 0, dur: 260,
        tick: (t) => { hinge.rotation.x = from + (to - from) * EASE(t); },
        done: () => { hinge.rotation.x = to; },
      });
    }
  }

  teleportEffect(state, onDone) {
    // shrink at current spot, then pop up at the split targets
    const c0 = this.cubes[0], c1 = this.cubes[1];
    this.anim = {
      t: 0, dur: 380, kind: 'tp',
      tick: (t) => {
        const s = t < 0.5 ? 1 - EASE(t * 2) : EASE((t - 0.5) * 2);
        if (t >= 0.5 && !this._tpMoved) {
          this._tpMoved = true;
          this.setBlock(state);
        }
        c0.scale.setScalar(Math.max(0.02, s));
        c1.scale.setScalar(Math.max(0.02, s));
      },
      done: () => {
        this._tpMoved = false;
        c0.scale.setScalar(1); c1.scale.setScalar(1);
        this.setBlock(state);
        onDone && onDone();
      },
    };
  }

  get busy() { return !!this.anim; }

  update(dt) {
    this.time += dt;
    // block animation
    if (this.anim) {
      const a = this.anim;
      a.t += dt * 1000;
      const t = Math.min(1, a.t / a.dur);
      a.tick(t);
      if (t >= 1) { this.anim = null; a.done(); }
    }
    // bridge/tile animations (parallel, non-blocking)
    for (let i = this.bridgeAnims.length - 1; i >= 0; i--) {
      const a = this.bridgeAnims[i];
      a.t += dt * 1000;
      const t = Math.min(1, a.t / a.dur);
      a.tick(t);
      if (t >= 1) { this.bridgeAnims.splice(i, 1); a.done(); }
    }
    // goal pulse
    const pulse = 0.8 + Math.sin(this.time * 3.2) * 0.5;
    for (const m of this.goalMeshes) m.material.emissiveIntensity = pulse;
    this.stars.rotation.y = this.time * 0.008;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
