// @ts-nocheck
// Forests of real-looking trees (see trees.ts), drawn many at a time. Each tree
// uses one of four models by its distance from the viewer, from very detailed for
// the nearest few to a light one for all those far away.
import * as THREE from 'three';
import { treeGeo, treeMat, plainTreeMat } from './trees';

const LEVELS = [
  { q: 0.6, seeds: 1, cap: 6 },
  { q: 0.32, seeds: 1, cap: 30 },
  { q: 0.12, seeds: 2, cap: 120 },
  { q: 0.058, seeds: 3, cap: 0 },
];
const FAR = 3;
const D = new THREE.Object3D(),
  M = new THREE.Matrix4(),
  WHITE = new THREE.Color(1, 1, 1);

export class Forest {
  // cap: the most trees; clip: a function that readies materials for clipping
  constructor(parent, cap, clip, plain) {
    this.parent = parent;
    this.cap = cap;
    this.rich = treeMat();
    this.plain = plainTreeMat();
    this.mat = plain ? this.plain : this.rich;
    if (clip) {
      clip(this.rich);
      clip(this.plain);
    }
    this.mesh = {};
    this.trees = [];
    this.near = this.mid = this.low = 0;
    this.part = 1; // how many of the trees are shown
    this.shadow = true;
    this.dirty = true;
    this.wait = 0;
  }
  _mesh(kind, lv, seed) {
    const id = kind + lv + seed;
    if (this.mesh[id]) return this.mesh[id];
    const n = LEVELS[lv].cap || this.cap,
      m = new THREE.InstancedMesh(treeGeo(kind, seed, LEVELS[lv].q), this.mat, n);
    m.setColorAt(0, WHITE);
    m.count = 0;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    this.parent.add(m);
    return (this.mesh[id] = m);
  }
  // list: [{ kind, x, y, z, s }]
  set(list) {
    this.trees = list.slice(0, this.cap).map((t, i) => {
      D.position.set(t.x, t.y - 0.004, t.z);
      D.rotation.set(0, Math.random() * 6.283, 0);
      D.scale.set(t.s, t.s * (0.92 + Math.random() * 0.16), t.s);
      D.updateMatrix();
      const v = 0.88 + Math.random() * 0.24;
      return { kind: t.kind, x: t.x, y: t.y, z: t.z, seed: 1 + (i % 6), m: D.matrix.clone(), c: [v * (0.95 + Math.random() * 0.1), v, v], k: 1, r: 1, g: 1, b: 1, lv: FAR };
    });
    this.dirty = true;
  }
  // quality step (see lux.ts)
  level(q) {
    this.near = q.near;
    this.mid = q.mid;
    this.low = q.low;
    this.part = q.trees;
    const old = this.mat;
    this.mat = q.fx ? this.rich : this.plain;
    this.mat.clippingPlanes = old.clippingPlanes;
    this.mat.clipShadows = old.clipShadows;
    for (const id in this.mesh) this.mesh[id].material = this.mat;
    this.dirty = true;
  }
  // colour of a tree (multiplied) and its size, for ash and fire
  tint(i, r, g, b, k = 1) {
    const t = this.trees[i];
    t.r = r;
    t.g = g;
    t.b = b;
    t.k = k;
    this.dirty = true;
  }
  update(eye) {
    // choose the models a few times a second, not in every frame
    const now = performance.now();
    if (now < this.wait && !this.dirty) return;
    this.wait = now + 250;
    let changed = this.dirty;
    this.dirty = false;
    const T = this.trees,
      show = Math.ceil(T.length * this.part);
    if (this.near + this.mid + this.low > 0) {
      const c = [];
      for (const t of T) {
        t.d = Math.hypot(t.x - eye.x, t.y + 0.2 - eye.y, t.z - eye.z);
        if (t.d < 10) c.push(t);
        else if (t.lv !== FAR) {
          t.lv = FAR;
          changed = true;
        }
      }
      c.sort((a, b) => a.d - b.d);
      // (one new model is made at a time, so the view never stalls for long)
      let made = 0;
      c.forEach((t, i) => {
        let lv = i < this.near && t.d < 3.2 ? 0 : i < this.near + this.mid && t.d < 5.5 ? 1 : i < this.near + this.mid + this.low ? 2 : FAR;
        while (lv < FAR && !this.mesh[t.kind + lv + (1 + (t.seed % LEVELS[lv].seeds))]) {
          if (made++) lv++;
          else this._mesh(t.kind, lv, 1 + (t.seed % LEVELS[lv].seeds));
        }
        if (lv !== t.lv) {
          t.lv = lv;
          changed = true;
        }
      });
    } else for (const t of T) if (t.lv !== FAR) ((t.lv = FAR), (changed = true));
    if (!changed) return;
    for (const id in this.mesh) this.mesh[id].count = 0;
    for (let j = 0; j < show; j++) {
      const t = T[j],
        m = this._mesh(t.kind, t.lv, 1 + (t.seed % LEVELS[t.lv].seeds));
      if (m.count >= m.instanceMatrix.count) continue;
      const i = m.count++;
      if (t.k !== 1) m.setMatrixAt(i, M.copy(t.m).scale(D.scale.setScalar(t.k)));
      else m.setMatrixAt(i, t.m);
      const a = m.instanceColor.array;
      a[i * 3] = t.c[0] * t.r;
      a[i * 3 + 1] = t.c[1] * t.g;
      a[i * 3 + 2] = t.c[2] * t.b;
    }
    for (const id in this.mesh) {
      const m = this.mesh[id];
      m.visible = m.count > 0;
      if (!m.count) continue;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }
}
