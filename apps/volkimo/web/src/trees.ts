// @ts-nocheck
import * as THREE from 'three';
import { LX } from './lux';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// crown: where the leaves are. dome = round and dense (mango), umbrella = wide and
// flat on top, open below (acacia), oval = tall and airy (ohia). cy: height of
// its middle, R: half width, H: half height
export const KINDS = {
  mango: { bk: [1, 0.15, 0.3], h: 0.085, r: 0.021, bark: [0.47, 0.39, 0.32], crown: 'dome', cy: 0.225, R: 0.165, H: 0.125, tips: 120, split: [5, 4, 3], frac: [0.46, 0.55, 0.6], leaves: 40, L: 0.027, W: 0.27, droop: 0.3, sag: 0.95, wave: 0.1, cols: [[0.138, 0.276, 0.118], [0.192, 0.343, 0.149], [0.112, 0.230, 0.108], [0.277, 0.396, 0.180]], lean: 0.03 },
  acacia: { bk: [0.6, 0.25, 1], h: 0.12, r: 0.02, bark: [0.55, 0.48, 0.4], crown: 'umbrella', cy: 0.3, R: 0.25, H: 0.05, tips: 140, split: [5, 4, 3], frac: [0.55, 0.55, 0.6], leaves: 50, L: 0.0158, W: 0.42, droop: 0.1, sag: 0.7, wave: 0.05, cols: [[0.236, 0.357, 0.170], [0.308, 0.426, 0.210], [0.182, 0.290, 0.139], [0.385, 0.478, 0.255]], lean: 0.05 },
  pine: { bk: [0.8, 0.6, 0.2], h: 0.3, r: 0.0125, bark: [0.4, 0.31, 0.25], crown: 'cone', cy: 0.24, R: 0.115, H: 0.2, tips: 0, leaves: 58, L: 0.0235, W: 0.24, droop: 0.04, sag: 0.2, wave: 0, cols: [[0.12, 0.25, 0.13], [0.16, 0.3, 0.15], [0.09, 0.2, 0.11], [0.2, 0.33, 0.17]], lean: 0.02 },
  ohia: { bk: [0.35, 1, 0.45], h: 0.11, r: 0.0145, bark: [0.56, 0.51, 0.46], crown: 'oval', cy: 0.265, R: 0.105, H: 0.105, tips: 95, split: [4, 4, 3], frac: [0.5, 0.55, 0.6], leaves: 40, L: 0.0155, W: 0.66, droop: 0.05, sag: 0.5, wave: 0.04, cols: [[0.173, 0.281, 0.159], [0.236, 0.350, 0.206], [0.128, 0.224, 0.131], [0.314, 0.367, 0.237]], lean: 0.08, flower: 0.3 },
};
const CACHE = {};
// (made once and shared: making a tree takes a moment)
export function treeGeo(kind, seed, q = 1) {
  const id = kind + seed + '-' + q;
  return CACHE[id] || (CACHE[id] = makeTree(kind, seed, q));
}
function makeTree(kind, seed, q) {
  // far: seen from a distance, few big leaves and no twigs; low: in between
  const far = q < 0.1, low = q < 0.25, K = KINDS[kind], P = [], N = [], C = [], T = [], LP = [], AX = [], AU = [], BK = [], LF = [], AO = [], LI = [], LV = [], NO = [0, 0, 0];
  let run = 0;
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
  const tri = (a, b, c, na, nb, nc, col, t, lf, li = -1) => { for (const [p, n, k] of [[a, na, 0], [b, nb, 1], [c, nc, 2]]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); C.push(...col); T.push(t[k]); LP.push(0, 0, 0); AX.push(0, 1, 0); AU.push(1, 0, 0); BK.push(0, 0, 0, 0); LF.push(...(lf ? lf[k] : [0, 0.5])); AO.push(-1); LI.push(li); } };
  const frame = (d) => { const u = V(0.31, 0.12, 0.94).cross(d).normalize(); return [u, d.clone().cross(u)]; };
  // a limb through several points, as one smooth tube: neighbouring pieces share
  // their rings, so there are no steps at the bends. Each corner also knows its
  // place on the limb (lp: across and along) for the bark's pattern
  const tube = (pts, rad, n, flare) => {
    const dirs = pts.map((p, i) => pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize());
    let u = frame(dirs[0])[0];
    const rings = pts.map((p, i) => {
      u = u.clone().addScaledVector(dirs[i], -u.dot(dirs[i])).normalize();
      const w = dirs[i].clone().cross(u);
      if (i) run += p.distanceTo(pts[i - 1]);
      return Array.from({ length: n + 1 }, (_, k) => {
        const t = ((k % n) / n) * 6.28319, e = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t));
        const R = rad[i] * (flare && i < 2 ? 1 + flare * (i ? 0.25 : 1) * Math.max(0, Math.cos(t * 3 + seed)) : 1);
        return { p: p.clone().addScaledVector(e, R), n: e, lp: [Math.cos(t) * R, Math.sin(t) * R, run], ax: dirs[i], u };
      });
    });
    const bk = [...K.bk, flare ? K.r * 1.5 : K.r * 1.5 * Math.pow(Math.min(1, rad[0] / K.r), 0.35)];
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) {
      const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k], d = rings[i + 1][k + 1];
      for (const q of [a, d, b, a, c, d]) { P.push(q.p.x, q.p.y, q.p.z); N.push(q.n.x, q.n.y, q.n.z); C.push(...K.bark); T.push(0); LP.push(...q.lp); AX.push(q.ax.x, q.ax.y, q.ax.z); AU.push(q.u.x, q.u.y, q.u.z); BK.push(...bk); LF.push(0, 0); AO.push(-1); LI.push(-1); }
    }
    run += 0.7;
  };
  const mid = V(0, K.cy - (K.crown === 'umbrella' ? 0.13 : K.H * 0.25), 0);
  // One leaf. It leaves the twig stiffly, then its own weight bends it over: the
  // midrib curves down more and more toward the tip, some leaves more than
  // others. The blade is cupped along the midrib, with gently wavy edges.
  const DOWN = V(0, -1, 0);
  const leaf = (o, d, L) => {
    const [u0, w0] = frame(d), a = rnd() * 6.28;
    // blades lie mostly flat, turned a little either way
    let side = V(0, 1, 0).cross(d); if (side.lengthSq() < 0.01) side = u0.clone(); side.normalize();
    const roll = (rnd() - 0.5) * 1.3; side.multiplyScalar(Math.cos(roll)).addScaledVector(side.clone().cross(d).normalize(), Math.sin(roll)).normalize();
    const out = o.clone().sub(mid).normalize(), c0 = K.cols[Math.floor(rnd() * K.cols.length)], f = 0.88 + rnd() * 0.26, c = c0.map((v) => v * f);
    const n = low ? 1 : q < 0.5 || K.L < 0.02 ? 2 : 3, sag = K.sag * (0.55 + rnd() * 0.9), wv = rnd() * 6.28, bend = (rnd() - 0.5) * 0.5;
    // midrib points, turning toward the ground step by step
    const sp = [o.clone()], ds = [], at = n === 3 ? [0, 0.32, 0.7, 1] : n === 2 ? [0, 0.45, 1] : [0, 1], dd = d.clone();
    for (let k = 1; k <= n; k++) {
      const st = at[k] - at[k - 1];
      dd.addScaledVector(DOWN, sag * st * (0.45 + 1.5 * at[k])).addScaledVector(side, bend * st).normalize();
      ds.push(dd.clone()); sp.push(sp[k - 1].clone().addScaledVector(dd, L * st));
    }
    const wide = n === 3 ? [0, 1, 0.68, 0] : n === 2 ? [0, 1, 0] : [0, 0], hw = L * K.W * (low ? 0.72 : 0.5);
    const rows = sp.map((p, k) => {
      const t = ds[Math.min(k, n - 1)].clone().add(ds[Math.max(0, k - 1)]).normalize(), sd = side.clone().addScaledVector(t, -side.dot(t)).normalize(), up = t.clone().cross(sd).normalize();
      if (up.y < 0 && k < 2) up.negate(); else if (up.dot(out) < -0.3) up.negate();
      const nm = (x) => up.clone().multiplyScalar(0.85).addScaledVector(out, 0.5).addScaledVector(sd, x).add(V(0, 0.15, 0)).normalize(), w = hw * wide[k];
      const edge = (x) => p.clone().addScaledVector(sd, x * w).addScaledVector(up, w * (0.3 + K.wave * 2 * Math.sin(wv + k * 2.1 + x)));
      return { p, l: edge(1), r: edge(-1), n0: nm(0), nl: nm(-0.3), nr: nm(0.3), t: at[k] };
    });
    LV.push([sp[1].x, sp[1].y, sp[1].z, L * L * K.W]);
    const id = LV.length - 1, c2 = c.map((v) => v * 1.08), T3 = (a, b, e) => [a, b, e].map((v) => 0.3 + 0.7 * v);
    if (n === 1) {
      // far away: two bent triangles
      const m = sp[0].clone().lerp(sp[1], 0.45), g = rows[0], sd = side, up = g.n0, l = m.clone().addScaledVector(sd, hw).addScaledVector(V(0, 1, 0), L * 0.14), rr = m.clone().addScaledVector(sd, -hw).addScaledVector(V(0, 1, 0), L * 0.14), e = sp[1];
      tri(o, l, e, g.nl, g.nl, g.nl, c, [0.3, 0.8, 1], [[0, 0], [1, 0.45], [0, 1]], id); tri(o, e, rr, g.nr, g.nr, g.nr, c2, [0.3, 1, 0.8], [[0, 0], [0, 1], [1, 0.45]], id);
      return;
    }
    for (let k = 0; k < n; k++) {
      const A = rows[k], B = rows[k + 1], first = k === 0, last = k === n - 1;
      if (!last) { tri(A.p, B.l, B.p, A.n0, B.nl, B.n0, c, T3(A.t, B.t, B.t), [[0, A.t], [1, B.t], [0, B.t]], id); tri(A.p, B.p, B.r, A.n0, B.n0, B.nr, c2, T3(A.t, B.t, B.t), [[0, A.t], [0, B.t], [1, B.t]], id); }
      if (!first) {
        const e = last ? B.p : B.l, e2 = last ? B.p : B.r, x = last ? 0 : 1;
        tri(A.p, A.l, e, A.n0, A.nl, last ? B.n0 : B.nl, c, T3(A.t, A.t, B.t), [[0, A.t], [1, A.t], [x, B.t]], id); tri(A.p, e2, A.r, A.n0, last ? B.n0 : B.nr, A.nr, c2, T3(A.t, B.t, A.t), [[0, A.t], [x, B.t], [1, A.t]], id);
      }
    }
  };
  const cluster = (o, dir, n, sp) => {
    for (let i = 0; i < n; i++) {
      const [u, w] = frame(dir), a = i * 2.4 + rnd(), t = 0.35 + 1.15 * ((i + 0.5) / n), d = dir.clone().multiplyScalar(Math.cos(t)).addScaledVector(u, Math.sin(t) * Math.cos(a)).addScaledVector(w, Math.sin(t) * Math.sin(a)).add(V(0, -K.droop, 0)).normalize();
      leaf(o.clone().addScaledVector(dir, -(sp || 0.035) * (i / n)), d, K.L * (far ? 1.05 : 1) * (0.8 + rnd() * 0.45) * (far ? 3 : low ? 1.75 : q < 0.5 ? 1.2 : q < 1 ? 1.12 : 1));
    }
  };
  const flower = (o, dir) => {
    // lehua: a round burst of thin red threads with gold tips
    const fn = far ? 4 : 16;
    for (let i = 0; i < fn; i++) {
      const [u, w] = frame(dir), a = i * 2.4, t = 0.15 + 1.35 * (i / fn), d = dir.clone().multiplyScalar(Math.cos(t)).addScaledVector(u, Math.sin(t) * Math.cos(a)).addScaledVector(w, Math.sin(t) * Math.sin(a)).normalize(), sd = frame(d)[0].multiplyScalar(far ? 0.005 : 0.0016), e = o.clone().addScaledVector(d, 0.0145);
      const c = i % 5 === 4 ? [0.82, 0.58, 0.28] : [0.68, 0.13 + 0.05 * rnd(), 0.1];
      tri(o, e.clone().add(sd), e.clone().sub(sd), d, d, d, c, [0.8, 1, 1]);
    }
  };
  // Branches reach for the crown: first the places for the leafy tips are spread
  // through it, then every limb grows toward the middle of its own share of
  // them, splitting into smaller and smaller branches until each tip has a twig
  const spots = [], NT = Math.round(K.tips * (far ? 0.42 : 1)), lump = seed * 1.7;
  for (let i = 0; i < NT; i++) {
    const a = i * 2.39996 + rnd() * 0.5, t = (i + 0.5) / NT;
    let p;
    if (K.crown === 'umbrella') {
      // an uneven, slightly domed table, thin at the rim
      const q = Math.sqrt(t) * (0.96 + rnd() * 0.08), R = K.R * (1 + 0.13 * Math.sin(a * 3 + lump) + 0.07 * Math.sin(a * 5 - lump));
      p = V(Math.cos(a) * q * R, K.cy + K.H * (1 - q * q * 1.25) + (rnd() - 0.6) * K.H * 0.7 + 0.012 * Math.sin(a * 4 + q * 5 + lump), Math.sin(a) * q * R);
    } else {
      // mostly near the surface of a rounded crown, some inside
      const y = 1 - 1.72 * t, w = Math.sqrt(Math.max(0, 1 - y * y)), R = (i % 4 === 0 ? 0.6 : 0.93 + rnd() * 0.1) * (1 + 0.1 * Math.sin(a * 3 + y * 4 + lump) + (K.crown === 'oval' ? 0.16 * Math.sin(a * 2 - y * 5 + lump) : 0));
      p = V(Math.cos(a) * w * K.R * R, K.cy + y * K.H * R * (y < 0 ? 0.8 : 1), Math.sin(a) * w * K.R * R);
    }
    spots.push(p);
  }
  // share points out among k limbs, near ones together
  const share = (pts, k) => {
    if (pts.length <= k) return pts.map((p) => [p]);
    let cs = Array.from({ length: k }, (_, i) => pts[Math.floor(((i + 0.5) / k) * pts.length)].clone()), out;
    for (let it = 0; it < 7; it++) {
      out = cs.map(() => []);
      for (const p of pts) { let b = 0, bd = 9; cs.forEach((c, i) => { const d = c.distanceTo(p); if (d < bd) { bd = d; b = i; } }); out[b].push(p); }
      cs = cs.map((c, i) => (out[i].length ? out[i].reduce((q, p) => q.add(p), V()).multiplyScalar(1 / out[i].length) : c));
    }
    return out.filter((g) => g.length);
  };
  const outward = (p) => (K.crown === 'umbrella' ? V(p.x * 2.2, 0.55, p.z * 2.2) : p.clone().sub(mid).normalize().add(V(0, 0.25, 0))).normalize();
  const twig = (o, p, r, pd) => {
    const d = p.clone().sub(o), L = d.length() || 0.01, od = outward(p);
    d.normalize();
    // a twig bends toward the light at its end
    if (!low) tube([o.clone().addScaledVector(pd, -r), o.clone().lerp(p, 0.55).add(V(0, L * 0.12, 0)), p.clone().addScaledVector(od, 0.008).add(V(0, -L * 0.1, 0))], [r, r * 0.75, r * 0.35], 3);
    const n = Math.max(far ? 5 : 1, Math.round(K.leaves * q));
    cluster(p.clone().addScaledVector(od, 0.01).add(V(0, -L * 0.1, 0)), od.clone().addScaledVector(d, 0.6).add(V(0, -0.35 * K.sag, 0)).normalize(), n, Math.min(0.045, L * 0.8));
    if (K.flower && od.y > 0.3 && rnd() < K.flower) flower(p.clone().addScaledVector(od, 0.016), od);
  };
  const limbTo = (o, pts, lv, r, pd) => {
    if (pts.length < 2 || lv > 2) { for (const p of pts) twig(o, p, Math.max(0.0014, r * 0.8), pd); return; }
    const c = pts.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / pts.length), e = o.clone().lerp(c, K.frac[lv] * (0.9 + rnd() * 0.2)), L = e.distanceTo(o);
    // main limbs of a round crown rise first and then spread; an umbrella's fan out
    if (K.crown !== 'umbrella') e.y -= L * 0.12 * (lv ? 0 : 1); else e.y += L * (lv ? 0.02 : 0.05);
    const dir = e.clone().sub(o).normalize(), side = V(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(L * 0.24), sag = K.crown === 'umbrella' ? -0.07 : 0.05, r1 = Math.max(0.0016, r * 0.72);
    const pt = (t, k) => o.clone().lerp(e, t).addScaledVector(side, k).add(V(0, L * sag * k, 0));
    if (far) { if (lv < 2) tube([o, e], [r, r1], lv ? 3 : 4); }
    else if (low) tube([o, pt(0.5, 0.9), e], [r * 1.05, r * 0.88, r1], lv < 1 ? 5 : 3);
    else if (lv < 2) tube([o.clone().addScaledVector(pd, -r * 2.2), o.clone().addScaledVector(pd, -r * 0.7).addScaledVector(dir, r * 0.35), o.clone().addScaledVector(dir, r * 1.5), pt(0.45, 1), pt(0.74, 0.7), e], [r * 0.9, r * 1.12, r, r * 0.9, r * 0.82, r1], lv ? 5 : 8);
    else tube([o.clone().addScaledVector(pd, -r), pt(0.5, 0.8), e], [r, r * 0.88, r1], 4);
    const ed = e.clone().sub(pt(0.74, 0.7)).normalize(), gs = share(pts, K.split[lv + 1] || 1);
    if (lv === 2) { for (const p of pts) twig(e, p, Math.max(0.0013, r1 * 0.7), ed); return; }
    // thickness is shared by how much of the crown each branch carries
    for (const g of gs) limbTo(e, g, lv + 1, Math.max(0.0018, r1 * Math.pow(g.length / pts.length, 0.42) * 1.02), ed);
    // small side shoots along the limb, each with its own leaves
    if (!low && lv === 1) for (const t of [0.4, 0.68]) {
      const b = pt(t, 0.9), a = rnd() * 6.283, [u, w] = frame(dir), d = dir.clone().multiplyScalar(0.55).addScaledVector(u, Math.cos(a)).addScaledVector(w, Math.sin(a)).add(V(0, 0.45, 0)).normalize(), z = b.clone().addScaledVector(d, 0.035 + rnd() * 0.02);
      tube([b, z], [0.0019, 0.0009], 3);
      cluster(z, d, Math.round(K.leaves * 0.4 * q), 0.025);
    }
  };
  const l1 = V((rnd() - 0.5) * K.lean * 0.3, K.h * 0.5, (rnd() - 0.5) * K.lean * 0.3), l2 = V((rnd() - 0.5) * K.lean * 0.5, K.h, (rnd() - 0.5) * K.lean * 0.5);
  if (far) tube([V(0, -0.02, 0), l2], [K.r * 1.25, K.r * 0.8], 5);
  else tube([V(0, -0.02, 0), V(0, 0.006, 0), V(0, 0.022, 0).lerp(l1, 0.12), l1, l1.clone().lerp(l2, 0.55), l2.clone().addScaledVector(l2.clone().sub(l1).normalize(), K.r * 0.15), l2.clone().addScaledVector(l2.clone().sub(l1).normalize(), K.r * 0.75)], [K.r * 1.75, K.r * 1.4, K.r * 1.12, K.r * 0.95, K.r * 0.88, K.r * 0.78, K.r * 0.25], 12, 0.35);
  if (K.crown === 'cone') {
    // a conifer: one straight trunk to the tip, with rings of drooping boughs,
    // shorter and shorter toward the top
    const top = V((rnd() - 0.5) * 0.02, 0.43, (rnd() - 0.5) * 0.02), at = (t) => l2.clone().multiplyScalar(0.2).lerp(top, t);
    if (!far) tube([l1, at(0.45), at(0.75), top], [K.r * 0.9, K.r * 0.62, K.r * 0.35, 0.0012], 6);
    const rows = far ? 7 : 11, per = far ? 5 : 6;
    for (let i = 0; i < rows; i++) for (let j = 0; j < per; j++) {
      const t = 0.12 + 0.86 * ((i + rnd() * 0.5) / rows), b = at(t), a = j * (6.283 / per) + i * 1.1 + rnd() * 0.4, len = K.R * Math.pow(1 - t, 0.75) * (0.85 + rnd() * 0.3) + 0.012;
      const dv = V(Math.cos(a), 0.12 - 0.42 * (1 - t), Math.sin(a)).normalize(), e = b.clone().addScaledVector(dv, len), m = b.clone().lerp(e, 0.55).add(V(0, len * 0.09, 0));
      if (!low) tube([b, m, e], [0.0026 * (1.2 - t), 0.0019 * (1.2 - t), 0.0006], 3);
      const cn = Math.max(2, Math.round(K.leaves * q * (0.35 + len / K.R)));
      cluster(e, dv, far ? 3 : Math.round(cn * 0.4), len * 0.4);
      cluster(m, dv, far ? 3 : Math.round(cn * 0.6), len * 0.55);
    }
    cluster(top, V(0, 1, 0), far ? 3 : 8, 0.02);
  } else for (const g of share(spots, K.split[0])) limbTo(l2, g, 0, K.r * 0.78 * Math.pow(g.length / spots.length, 0.42), l2.clone().sub(l1).normalize());
  // How shaded each point is by the leaves around it: every leaf within reach
  // blocks some of the sky, most of all those above it and further out.
  // occ (x): shade from the open sky, thick (y): leaves in every direction
  // (leaves are added up in small cubes of air first, which is much quicker than
  // comparing every leaf with every other)
  const cell = 0.026, off = 24, N3 = 48, sum = new Float32Array(N3 * N3 * N3 * 4), used = [];
  const at3 = (x, y, z) => ((Math.floor(x / cell) + off) * N3 + Math.floor(y / cell) + 4) * N3 + Math.floor(z / cell) + off;
  for (const l of LV) {
    const c = at3(l[0], l[1], l[2]) * 4;
    if (!sum[c + 3]) used.push(c);
    sum[c] += l[0] * l[3]; sum[c + 1] += l[1] * l[3]; sum[c + 2] += l[2] * l[3]; sum[c + 3] += l[3];
  }
  for (const c of used) for (let k = 0; k < 3; k++) sum[c + k] /= sum[c + 3];
  const shade = (x, y, z) => {
    let ox = x - mid.x, oy = (y - mid.y) * 0.8 + 0.09, oz = z - mid.z, a = 0, b = 0;
    const ol = Math.hypot(ox, oy, oz) || 1, c0 = at3(x, y, z);
    ox /= ol; oy /= ol; oz /= ol;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      const q = (c0 + (i * N3 + j) * N3 + k) * 4, ar = sum[q + 3];
      if (!ar) continue;
      const dx = sum[q] - x, dy = sum[q + 1] - y, dz = sum[q + 2] - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > 0.075) continue;
      const w = (ar / (d * d + 0.0004)) * (1 - d / 0.075), c = d > 1e-3 ? (dx * ox + dy * oy + dz * oz) / d : 0;
      a += w * Math.max(0, c * 0.7 + 0.3); b += w;
    }
    // (fewer, bigger leaves in the simpler trees cover about the same)
    return low ? [0.35 + 0.65 * Math.exp(-a * 0.09), 0.3 + 0.7 * Math.exp(-b * 0.05)] : [Math.exp(-a * 0.2), Math.exp(-b * 0.09)];
  };
  const S2 = new Float32Array((P.length / 3) * 2), leafSh = LV.map((l) => shade(l[0], l[1], l[2]));
  for (let i = 0; i < P.length / 3; i += 3) {
    // (once for each leaf; wood and flowers are worked out at every corner)
    const m = LI[i] >= 0 ? leafSh[LI[i]] : null;
    for (let k = 0; k < 3; k++) { const v = i + k, q = m || shade(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); S2[v * 2] = q[0]; S2[v * 2 + 1] = q[1]; }
  }
  const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
  // (small number types where they are enough: a third less memory)
  const u8 = (a, n) => new THREE.BufferAttribute(Uint8Array.from(a, (v) => Math.max(0, Math.min(255, Math.round(v * 255)))), n, true),
    i16 = (a, n) => new THREE.BufferAttribute(Int16Array.from(a, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)), n, true);
  g.setAttribute('position', F(P, 3)); g.setAttribute('normal', i16(N, 3)); g.setAttribute('color', u8(C, 3)); g.setAttribute('aTip', u8(T, 1)); g.setAttribute('aLP', F(LP, 3)); g.setAttribute('aAx', i16(AX, 3)); g.setAttribute('aU', i16(AU, 3)); g.setAttribute('aBk', F(BK, 4)); g.setAttribute('aLf', u8(LF, 2)); g.setAttribute('aSh', u8(S2, 2));
  return g;
}

// Bark. Noise in three dimensions with its exact slope, so there is no seam
// around a limb and the relief is smooth at any zoom. It is stretched along each
// limb and sized to it: thin branches get finer bark than the trunk.
const BARK = `
varying vec3 vLP, vBX, vBU, vBW;
varying vec4 vBk;
varying float vBY;
vec3 bkH(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}
// gradient noise: x value, yzw slope
vec4 bkN(vec3 x) {
  vec3 i = floor(x), f = fract(x), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec3 ga = bkH(i), gb = bkH(i + vec3(1, 0, 0)), gc = bkH(i + vec3(0, 1, 0)), gd = bkH(i + vec3(1, 1, 0)), ge = bkH(i + vec3(0, 0, 1)), gf = bkH(i + vec3(1, 0, 1)), gg = bkH(i + vec3(0, 1, 1)), gh = bkH(i + vec3(1, 1, 1));
  float a = dot(ga, f), b = dot(gb, f - vec3(1, 0, 0)), c = dot(gc, f - vec3(0, 1, 0)), d = dot(gd, f - vec3(1, 1, 0)), e = dot(ge, f - vec3(0, 0, 1)), F = dot(gf, f - vec3(1, 0, 1)), g = dot(gg, f - vec3(0, 1, 1)), h = dot(gh, f - vec3(1, 1, 1));
  float v = a + u.x * (b - a) + u.y * (c - a) + u.z * (e - a) + u.x * u.y * (a - b - c + d) + u.y * u.z * (a - c - e + g) + u.z * u.x * (a - b - e + F) + u.x * u.y * u.z * (-a + b + c - d + e - F - g + h);
  vec3 s = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
    + du * (vec3(b, c, e) - a + u.yzx * vec3(a - b - c + d, a - c - e + g, a - b - e + F) + u.zxy * vec3(a - b - e + F, a - b - c + d, a - c - e + g) + u.yzx * u.zxy * (-a + b + c - d + e - F - g + h));
  return vec4(v, s);
}
vec4 bkS(vec3 p, vec3 k) { vec4 n = bkN(p * k); return vec4(n.x, n.yzw * k); }
`;
const BARK_COL = `
  float bkOn = step(0.0005, vBk.w), bkCav = 1.0, bkRough = 0.55;
  vec3 bkG = vec3(0.0);
  if (bkOn > 0.5) {
    float R = max(vBk.w * 0.4, 0.0022), px = length(fwidth(vLP)) / R;
    vec3 p = vLP / R;
    float f1 = 1.0 - smoothstep(0.4, 1.3, px * 2.6), f2 = 1.0 - smoothstep(0.4, 1.3, px * 6.0), f3 = 1.0 - smoothstep(0.4, 1.3, px * 15.0);
    // bend the pattern, so furrows wander, split and join
    vec4 w = bkS(p + 7.0, vec3(0.9, 0.9, 0.35));
    vec3 q = p + vec3(w.x, -w.x, 0.0) * 0.45;
    // 1. furrows: rounded ridges with narrow, deep valleys between them
    vec4 a = bkS(q, vec3(2.5, 2.5, 0.42)), b = bkS(q + 19.0, vec3(5.2, 5.2, 0.9));
    float va = abs(a.x), ka = smoothstep(0.0, 0.2, va), da = 6.0 * clamp(va / 0.2, 0.0, 1.0) * (1.0 - clamp(va / 0.2, 0.0, 1.0)) / 0.2;
    float h = vBk.x * f1 * ka * 0.62;
    vec3 g = vBk.x * f1 * da * sign(a.x) * a.yzw * 0.62;
    float vb = abs(b.x), kb = smoothstep(0.0, 0.16, vb), db = 6.0 * clamp(vb / 0.16, 0.0, 1.0) * (1.0 - clamp(vb / 0.16, 0.0, 1.0)) / 0.16;
    h += 0.24 * vBk.x * f2 * kb * ka;
    g += 0.24 * vBk.x * f2 * db * sign(b.x) * b.yzw * ka;
    // cross cracks cut the ridges into plates
    vec4 c = bkS(q + 41.0, vec3(1.7, 1.7, 1.5));
    float vc = abs(c.x), kc = smoothstep(0.0, 0.05, vc), dc = 6.0 * clamp(vc / 0.05, 0.0, 1.0) * (1.0 - clamp(vc / 0.05, 0.0, 1.0)) / 0.05;
    h += 0.14 * vBk.x * f2 * kc * ka;
    g += 0.07 * vBk.x * f2 * dc * sign(c.x) * c.yzw * ka;
    // 2. shaggy bark: long strips that overlap, each with one lifted edge
    vec4 s = bkS(q + 63.0, vec3(2.1, 2.1, 0.3));
    float st = s.x * 5.0, fr = fract(st), lift = smoothstep(0.0, 0.8, fr) * (1.0 - smoothstep(0.86, 1.0, fr));
    float dl = fr < 0.8 ? 6.0 * (fr / 0.8) * (1.0 - fr / 0.8) / 0.8 : (fr > 0.86 ? -6.0 * ((fr - 0.86) / 0.14) * (1.0 - (fr - 0.86) / 0.14) / 0.14 : 0.0);
    h += 0.5 * vBk.y * f1 * lift;
    g += 0.085 * vBk.y * f1 * clamp(dl, -4.0, 2.0) * 5.0 * s.yzw;
    // 3. fibres and grit
    vec4 e = bkS(q + 5.0, vec3(9.0, 9.0, 1.6)), m = bkS(p - 11.0, vec3(17.0, 17.0, 9.0));
    h += e.x * 0.42 * f2 + m.x * 0.3 * f3;
    g += e.yzw * 0.16 * f2 + m.yzw * 0.07 * f3;
    bkG = g * 0.2;
    float mx = 0.62 * vBk.x + 0.4 * vBk.x + 0.5 * vBk.y + 0.02, hh = clamp(h / mx, 0.0, 1.2);
    // valleys are dark and warm, worn ridges pale and grey
    float fd = max(f1, 0.0);
    bkCav = mix(0.8, 0.52 + 0.54 * smoothstep(0.0, 0.9, hh), fd);
    vec3 tone = mix(vec3(0.92, 0.78, 0.66), vec3(1.12, 1.1, 1.07), smoothstep(0.3, 1.0, hh));
    diffuseColor.rgb *= mix(vec3(1.03, 0.96, 0.89), tone, fd) * (1.0 + 0.35 * bkS(p + 3.0, vec3(0.55, 0.55, 0.12)).x);
    // pale lichen in patches, and moss near the ground
    float li = vBk.z * smoothstep(0.1, 0.24, bkS(p + 83.0, vec3(0.85, 0.85, 0.5)).x + 0.12 * m.x * f3) * (0.45 + 0.55 * hh);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.62, 0.5), li * 0.55);
    float mo = smoothstep(0.075, 0.0, vBY) * smoothstep(-0.1, 0.25, bkS(p + 29.0, vec3(1.2, 1.2, 0.7)).x + 0.1) * step(0.01, vBk.w);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.31, 0.09), mo * 0.75);
    diffuseColor.rgb *= bkCav;
    bkRough = clamp(1.0 - 0.1 * hh, 0.86, 1.0);
  }`;
// Light in the crown, added after three.js's own lighting.
// 1. Ambient occlusion: deep leaves, leaf bases and wood under the crown get less
//    sky light; what little arrives there has bounced off other leaves, so it is
//    greener.
// 2. Subsurface scattering: sun on the far side of a leaf comes through it,
//    yellower and richer than the light it reflects, with the veins showing dark;
//    strongest looking toward the sun, weaker behind layers of other leaves.
const LEAF_LIGHT = `
  {
    float occ = vSh.x * mix(0.62, 1.0, smoothstep(0.0, 0.5, vLf.y + bkOn));
    vec3 bounce = mix(vec3(0.96, 1.04, 0.72), vec3(1.0), occ);
    reflectedLight.indirectDiffuse *= mix(0.34, 1.45, occ) * bounce;
    reflectedLight.indirectSpecular *= occ * occ;
    reflectedLight.directDiffuse *= mix(0.5, 1.0, smoothstep(0.0, 0.55, vSh.x));
    reflectedLight.directSpecular *= smoothstep(0.1, 0.8, vSh.x);
    if (bkOn < 0.5) {
      float lit = 1.0;
#if NUM_DIR_LIGHT_SHADOWS > 0
      lit = receiveShadow ? getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias - 0.0004, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
#endif
      vec3 V = normalize(vViewPosition), fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
      if (dot(fn, V) < 0.0) fn = -fn;
      float through = clamp(dot(-fn, uSunV) * 0.75 + 0.25, 0.0, 1.0), ahead = pow(clamp(dot(-V, uSunV), 0.0, 1.0), 5.0);
      // midrib and side veins
      float px = fwidth(vLf.y), vis = 1.0 - smoothstep(0.03, 0.12, px);
      float rib = 1.0 - smoothstep(0.03, 0.09, vLf.x), side = smoothstep(0.72, 0.95, abs(fract((vLf.y - vLf.x * 0.28) * 7.0) - 0.5) * 2.0) * step(0.03, vLf.x);
      float vein = 1.0 - vis * max(rib * 0.55, side * 0.28);
      vec3 sap = pow(max(diffuseColor.rgb, 0.0), vec3(0.62)) * vec3(0.86, 0.84, 0.32);
      vec3 sun = directionalLights[0].color;
      float direct = lit * mix(0.35, 1.0, vSh.y) * through * (0.62 + 1.5 * ahead) * vein;
      // and a soft glow of light passed on from leaf to leaf
      float deep = mix(0.1, 0.36, vSh.y) * (0.6 + 0.8 * ahead) * (0.45 + 0.55 * lit);
      reflectedLight.directDiffuse += sap * sun * (direct * 0.62 + deep * 0.42);
    }
  }`;
// (for the home page and slow devices: the same trees, simply lit)
export function plainTreeMat() {
  return new THREE.MeshStandardMaterial({ color: 0xd9dccb, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
}
export function treeMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'uniform float uLxT;\nattribute float aTip;\nattribute vec3 aLP, aAx, aU;\nattribute vec4 aBk;\nattribute vec2 aLf, aSh;\nvarying vec2 vLf, vSh;\nvarying vec3 vLP, vBX, vBU, vBW;\nvarying vec4 vBk;\nvarying float vBY;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    // branches sway slowly in the wind and leaves flutter
    vec3 o = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float ph = o.x * 3.1 + o.z * 2.3, g = 0.5 + 0.5 * sin(uLxT * 0.9 + ph * 0.4);
    transformed.xz += position.y * position.y * (0.012 + 0.03 * g) * vec2(sin(uLxT * 1.3 + ph), cos(uLxT * 1.1 + ph)) * 0.5;
    transformed.y += aTip * aTip * 0.0016 * (0.4 + g) * sin(uLxT * 5.0 + position.x * 90.0 + position.z * 70.0 + ph);
  }
  vLP = aLP;
  vLf = aLf;
  vSh = aSh;
  vBk = aBk;
  vBY = position.y;
  mat3 bm = normalMatrix * mat3(instanceMatrix);
  vBX = normalize(bm * aAx);
  vBU = normalize(bm * aU);
  vBW = cross(vBX, vBU);`);
    sh.uniforms.uSunV = LX.sunV;
    sh.uniforms.uLxT = LX.t;
    sh.fragmentShader = 'uniform vec3 uSunV;\nvarying vec2 vLf, vSh;\n' + BARK + sh.fragmentShader
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + BARK_COL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bkOn > 0.5 ? bkRough : roughness;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (bkOn > 0.5) {
    vec3 gv = bkG.x * vBU + bkG.y * vBW + bkG.z * vBX;
    gv -= normal * dot(gv, normal);
    gv *= 1.0 / (1.0 + 0.45 * length(gv));
    normal = normalize(normal - gv);
  }`)
      .replace('#include <aomap_fragment>', LEAF_LIGHT);
  };
  m.customProgramCacheKey = () => 'tree';
  return m;
}
