// @ts-nocheck
// Hard-surface modelling: crisp, machined-looking models with chamfered
// (bevelled) edges that catch the light, panel seams, insets and separate
// built parts. Used by the Hawaiian eruption scene (see volcano.ts).
import * as THREE from 'three';
import { LX } from './lux';

const V3 = THREE.Vector3;
const rgb = (c) => (Array.isArray(c) ? c : [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]);
// how much lighter worn edges are than the faces beside them
const WEAR = [1, 1.2, 1.28];

// A chamfered box as a list of triangle corners. Each: s = which corner of the
// box (signs), i = the axes it is moved in along by the chamfer, n = normal,
// e = 0 face, 1 edge, 2 corner
const CBOX = (() => {
  const out = [];
  const vert = (s, ax) => ({ s, i: s.map((v, k) => (k === ax ? 0 : v)) });
  const at = (v) => new V3(...v.s.map((q, k) => q * 0.5 - v.i[k] * 0.1));
  const tri = (a, b, c, n, e) => {
    const A = at(a),
      nn = at(b).sub(A).cross(at(c).sub(A));
    if (nn.dot(new V3(...n)) < 0) [b, c] = [c, b];
    for (const v of [a, b, c]) out.push({ s: v.s, i: v.i, n, e });
  };
  const sg = [-1, 1];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3,
      c = (a + 2) % 3;
    const mk = (o) => [0, 1, 2].map((k) => o[k]);
    for (const s of sg) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => vert(mk({ [a]: s, [b]: u, [c]: v }), a));
      const n = mk({ [a]: s, [b]: 0, [c]: 0 });
      tri(q[0], q[1], q[2], n, 0);
      tri(q[0], q[2], q[3], n, 0);
    }
    // the four edges that run along axis c
    for (const s of sg)
      for (const t of sg) {
        const n = mk({ [a]: s * Math.SQRT1_2, [b]: t * Math.SQRT1_2, [c]: 0 }),
          lo = mk({ [a]: s, [b]: t, [c]: -1 }),
          hi = mk({ [a]: s, [b]: t, [c]: 1 });
        tri(vert(lo, a), vert(hi, a), vert(hi, b), n, 1);
        tri(vert(lo, a), vert(hi, b), vert(lo, b), n, 1);
      }
  }
  for (const x of sg)
    for (const y of sg)
      for (const z of sg) {
        const s = [x, y, z];
        tri(vert(s, 0), vert(s, 1), vert(s, 2), s.map((v) => v / Math.sqrt(3)), 2);
      }
  // (faces first, so the chamfers can be left out from far away)
  return out.sort((a, b) => a.e - b.e);
})();

// Unit box for instancing. The shader (see hardMat) works the chamfer out in
// real size for each copy, so a long thin box gets the same neat edge all round.
export function bevelBox(rough = 0.55) {
  const g = new THREE.BufferGeometry(),
    P = [],
    N = [],
    C = [],
    I = [],
    M = [];
  for (const v of CBOX) {
    P.push(...v.s.map((q) => q * 0.5));
    N.push(...v.n);
    I.push(...v.i);
    const w = WEAR[v.e];
    C.push(w, w, w);
    M.push(1, rough, 0, 0);
  }
  const f = (a, n) => new THREE.Float32BufferAttribute(a, n);
  g.setAttribute('position', f(P, 3));
  g.setAttribute('normal', f(N, 3));
  g.setAttribute('color', f(C, 3));
  g.setAttribute('aIn', f(I, 3));
  g.setAttribute('aMat', f(M, 4));
  return g;
}

// Builds one model out of many parts. Options of each part: b chamfer, r
// rotation, paint 1 = takes the colour of the copy, rough, metal, glow
export class Kit {
  constructor() {
    this.P = [];
    this.N = [];
    this.C = [];
    this.M = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Matrix3();
  }
  _set(at, col, o = {}) {
    const r = o.r || [0, 0, 0];
    this.m.makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2]));
    this.q.setFromMatrix4(this.m);
    this.m.setPosition(at[0], at[1], at[2]);
    this.c = rgb(col);
    this.o = [o.paint ? 1 : 0, o.rough === undefined ? 0.55 : o.rough, o.metal || 0, o.glow || 0];
  }
  _v(p, n, w) {
    const a = new V3(...p).applyMatrix4(this.m),
      b = new V3(...n).applyMatrix3(this.q).normalize();
    this.P.push(a.x, a.y, a.z);
    this.N.push(b.x, b.y, b.z);
    this.C.push(this.c[0] * w, this.c[1] * w, this.c[2] * w);
    this.M.push(...this.o);
  }
  // flat polygon (fan), turned to face away from the point "from"
  _flat(pts, from, w = 1) {
    const a = new V3(...pts[0]),
      n = new V3();
    for (let i = 1; i < pts.length - 1; i++) n.add(new V3(...pts[i]).sub(a).cross(new V3(...pts[i + 1]).sub(a)));
    if (n.lengthSq() < 1e-18) return;
    n.normalize();
    const mid = pts.reduce((s, p) => s.add(new V3(...p)), new V3()).multiplyScalar(1 / pts.length);
    const flip = from && mid.sub(new V3(...from)).dot(n) < 0;
    if (flip) n.negate();
    const nn = [n.x, n.y, n.z];
    for (let i = 1; i < pts.length - 1; i++)
      for (const p of flip ? [pts[0], pts[i + 1], pts[i]] : [pts[0], pts[i], pts[i + 1]]) this._v(p, nn, w);
  }
  box(size, at, col, o = {}) {
    this._set(at, col, o);
    const b = o.b === undefined ? Math.min(...size) * 0.2 : o.b;
    for (const v of CBOX) {
      if (!b && v.e) continue;
      this._v(v.s.map((q, k) => q * size[k] * 0.5 - v.i[k] * b), v.n, WEAR[v.e]);
    }
    return this;
  }
  // turned part: [radius, height] steps from bottom to top, n sides
  lathe(prof, n, at, col, o = {}) {
    this._set(at, col, o);
    const A = (i) => ((i + (o.ph || 0)) / n) * Math.PI * 2;
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k],
        [r1, y1] = prof[k + 1],
        l = Math.hypot(r1 - r0, y1 - y0) || 1,
        nr = (y1 - y0) / l,
        ny = (r0 - r1) / l;
      for (let i = 0; i < n; i++) {
        if (o.seg) this.c = rgb(o.seg(i));
        const am = A(i + 0.5),
          p = (r, y, a) => [Math.cos(a) * r, y, Math.sin(a) * r],
          nm = (a) => (o.smooth ? [Math.cos(a) * nr, ny, Math.sin(a) * nr] : [Math.cos(am) * nr, ny, Math.sin(am) * nr]),
          a = A(i),
          b = A(i + 1),
          w = o.wear && o.wear[k] ? o.wear[k] : 1;
        if (r0 > 1e-6) for (const [r, y, t] of [[r0, y0, a], [r1, y1, b], [r0, y0, b]]) this._v(p(r, y, t), nm(t), w);
        if (r1 > 1e-6) for (const [r, y, t] of [[r0, y0, a], [r1, y1, a], [r1, y1, b]]) this._v(p(r, y, t), nm(t), w);
      }
    }
    return this;
  }
  // rod with chamfered ends, from the bottom centre up
  rod(r, h, at, col, o = {}) {
    const b = o.b === undefined ? r * 0.25 : o.b;
    return this.lathe([[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]], o.n || 10, at, col, Object.assign({ smooth: 1, wear: [1, 1.2, 1, 1.2, 1] }, o));
  }
  // side profile (counter-clockwise x, y points) pushed out to width w along z
  prism(pts, w, at, col, o = {}) {
    this._set(at, col, o);
    const b = o.b === undefined ? 0.004 : o.b,
      n = pts.length,
      off = pts.map((p, i) => {
        const a = pts[(i + n - 1) % n],
          c = pts[(i + 1) % n],
          d0 = [p[0] - a[0], p[1] - a[1]],
          d1 = [c[0] - p[0], c[1] - p[1]],
          l0 = Math.hypot(...d0) || 1,
          l1 = Math.hypot(...d1) || 1,
          n0 = [-d0[1] / l0, d0[0] / l0],
          n1 = [-d1[1] / l1, d1[0] / l1],
          k = b / Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
        return [p[0] + (n0[0] + n1[0]) * k, p[1] + (n0[1] + n1[1]) * k];
      });
    const h = w / 2,
      faces = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
    const quad = (A, B, C, D, nn, wr) => {
      for (const p of [A, B, C, A, C, D]) this._v(p, nn, wr);
    };
    for (const f of faces) {
      for (const i of f) this._v([off[i][0], off[i][1], h], [0, 0, 1], 1);
      for (const i of [f[0], f[2], f[1]]) this._v([off[i][0], off[i][1], -h], [0, 0, -1], 1);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        p = pts[i],
        q = pts[j],
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        nx = (q[1] - p[1]) / l,
        ny = -(q[0] - p[0]) / l,
        z = h - b;
      quad([p[0], p[1], -z], [q[0], q[1], -z], [q[0], q[1], z], [p[0], p[1], z], [nx, ny, 0], 1);
      quad([p[0], p[1], z], [q[0], q[1], z], [off[j][0], off[j][1], h], [off[i][0], off[i][1], h], [nx, ny, 1], WEAR[1]);
      quad([off[i][0], off[i][1], -h], [off[j][0], off[j][1], -h], [q[0], q[1], -z], [p[0], p[1], -z], [nx, ny, -1], WEAR[1]);
    }
    return this;
  }
  // skin over cross-sections (each a list of x, y, z points, same length)
  loft(rows, at, col, o = {}) {
    this._set(at, col, o);
    const from = o.from || [0, 0, 0];
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < rows[i].length - 1; j++) {
        if (o.band) this.o[0] = o.band(j) ? 0 : 1;
        if (o.band) this.c = rgb(o.band(j) || 0xffffff);
        this._flat([rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]], from);
      }
    return this;
  }
  // scale: the size the copies are stretched to (the model is made in real
  // size, then divided by it)
  geo(scale) {
    if (scale)
      for (let i = 0; i < this.P.length; i++) {
        this.P[i] /= scale[i % 3];
        this.N[i] *= scale[i % 3];
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.M, 4));
    g.normalizeNormals();
    return g;
  }
}

// A chiselled solid: a rough 20-sided shape whose every edge and corner is cut
// back to a chamfer. Used for boulders, tree crowns and lava bombs.
export function chiselGeo(radius, jitter, cut, seed, squash = 1, rough = 0.8) {
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position,
    vs = [],
    faces = [];
  const h = (i) => {
    const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let i = 0; i < ico.count; i += 3) {
    const f = [];
    for (let k = 0; k < 3; k++) {
      const p = new V3().fromBufferAttribute(ico, i + k);
      let j = vs.findIndex((q) => q.d.distanceTo(p) < 1e-3);
      if (j < 0) {
        j = vs.length;
        const r = radius * (1 + jitter * (h(j) - 0.5) * 2);
        vs.push({ d: p.clone(), p: new V3(p.x * r, p.y * r * (p.y < 0 ? squash : 1), p.z * r) });
      }
      f.push(j);
    }
    faces.push(f);
  }
  const K = new Kit(),
    corner = {},
    edges = {};
  K._set([0, 0, 0], 0xffffff, { paint: 1, rough });
  faces.forEach((f, fi) => {
    const c = new V3();
    f.forEach((j) => c.add(vs[j].p));
    c.multiplyScalar(1 / 3);
    const q = f.map((j) => vs[j].p.clone().lerp(c, cut).toArray());
    f.forEach((j, k) => {
      (corner[j] || (corner[j] = [])).push(q[k]);
      const a = f[k],
        b = f[(k + 1) % 3],
        key = Math.min(a, b) + '-' + Math.max(a, b);
      (edges[key] || (edges[key] = [])).push(a < b ? [q[k], q[(k + 1) % 3]] : [q[(k + 1) % 3], q[k]]);
    });
    K._flat(q, [0, 0, 0], 0.86 + 0.2 * h(fi + 40));
  });
  for (const k in edges) {
    const [a, b] = edges[k];
    K._flat([a[0], a[1], b[1], b[0]], [0, 0, 0], 1.12);
  }
  for (const j in corner) {
    const d = vs[j].d,
      u = new V3(0.3, 0.8, 0.5).cross(d).normalize(),
      w = d.clone().cross(u);
    const pts = corner[j]
      .map((p) => {
        const o = new V3(...p).sub(vs[j].p);
        return [Math.atan2(o.dot(w), o.dot(u)), p];
      })
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1]);
    K._flat(pts, [0, 0, 0], 1.18);
  }
  return K.geo();
}

// Material for these models. bevel > 0: for bevelBox copies, the chamfer's
// largest size. seams: draw panel seams (buildings' walls).
export function hardMat(o = {}) {
  const { bevel = 0, seams = false } = o,
    mat = new THREE.MeshStandardMaterial({ color: o.color === undefined ? 0xffffff : o.color, vertexColors: true, roughness: 0.6, metalness: 0, side: o.side || THREE.FrontSide });
  mat.extensions = { derivatives: true };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLux = LX.sss;
    let v = sh.vertexShader.replace(
      '#include <color_vertex>',
      `vMat = aMat;
  vColor = color;
#ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(1.0), instanceColor, aMat.x);
  // blue and dark blue parts of buildings are glass: smooth and shiny
  ${bevel ? 'if (instanceColor.b > instanceColor.r + 0.05 && instanceColor.r < 0.75) vMat.y = 0.12;' : ''}
#endif`
    );
    let head = 'attribute vec4 aMat;\nvarying vec4 vMat;\n';
    if (bevel) {
      head += 'attribute vec3 aIn;\nvarying vec3 vHL;\nvarying vec3 vHS;\nvarying vec3 vHN;\n';
      v = v
        .replace(
          '#include <beginnormal_vertex>',
          `vec3 hsS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  float hsB = min(${bevel.toFixed(4)}, 0.26 * min(hsS.x, min(hsS.y, hsS.z)));
  vec3 objectNormal = normal * hsS;`
        )
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = position - aIn * hsB / hsS;
  vHL = transformed * hsS;
  vHS = hsS;
  vHN = normal;`
        );
    }
    sh.vertexShader = head + v;
    let f = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.z;')
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance += diffuseColor.rgb * vMat.w;
#ifndef USE_ENVMAP
  {
    // simple studio reflection: a pale sky, a dark floor and a bright softbox
    vec3 hv = normalize(vViewPosition), hr = reflect(-hv, normal);
    float hu = dot(hr, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
    vec3 he = mix(vec3(0.16, 0.15, 0.14), vec3(0.62, 0.76, 0.88), smoothstep(-0.15, 0.35, hu)) + 0.7 * smoothstep(0.72, 0.8, hu);
    float hg = (1.0 - vMat.y) * (1.0 - vMat.y);
    totalEmissiveRadiance += he * hg * mix(vec3(0.1 + 0.6 * pow(1.0 - max(dot(hv, normal), 0.0), 4.0)), diffuseColor.rgb, vMat.z);
  }
#endif`
      )
      // (lamps glow: see lux.ts)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (uLux > 0.0) gl_FragColor.a = 1.0 - 0.6 * vMat.w;');
    let fh = 'uniform float uLux;\nvarying vec4 vMat;\n';
    if (bevel) fh += 'varying vec3 vHL;\nvarying vec3 vHS;\nvarying vec3 vHN;\n';
    if (seams)
      f = f.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    // houses: lapped boards; towers: large wall panels. The seams fade out
    // when they are too small to see
    float tall = step(0.42, vHS.y), px = length(fwidth(vHL)),
      y = vHL.y + 0.5 * vHS.y, st = mix(0.024, 0.075, tall),
      fy = fract(y / st), sideY = step(abs(vHN.y), 0.5);
    float w = max(0.0022, px) / st, k = clamp(1.4 - 4.0 * px / st, 0.0, 1.0) * sideY;
    float g = 1.0 - smoothstep(0.0, w * 1.4, fy);
    float hi = smoothstep(1.0 - w * 2.0, 1.0, fy);
    float u = abs(vHN.x) > 0.5 ? vHL.z : vHL.x, fu = abs(fract(u / 0.09) - 0.5) * 0.09;
    float gv = tall * (1.0 - smoothstep(0.0, max(0.0022, px) * 1.4, fu));
    diffuseColor.rgb *= 1.0 - k * (0.42 * max(g, gv) - 0.1 * hi * (1.0 - tall)) - 0.08 * (1.0 - tall) * (1.0 - fy) * k;
    // darker near the ground, where it meets the plinth
    diffuseColor.rgb *= mix(1.0, 0.72 + 0.28 * smoothstep(0.06, 0.16, y), sideY);
  }`
      );
    sh.fragmentShader = fh + f;
  };
  mat.customProgramCacheKey = () => 'hard-' + bevel + '-' + seams;
  return mat;
}

// ---------------------------------------------------------------- models ---
const DARK = 0x1c1e21,
  STEEL = 0x9aa1a6,
  GLASS = 0x1f3442;

function wheel(K, x, z, r, w) {
  const s = Math.sign(z);
  const o = { r: [Math.PI / 2, 0, 0], rough: 0.85 };
  K.rod(r, w, [x, r, z - w / 2], DARK, Object.assign({ n: 12, b: r * 0.18 }, o));
  K.rod(r * 0.58, 0.002, [x, r, z + (s > 0 ? w / 2 - 0.001 : -w / 2 - 0.001)], STEEL, { n: 8, r: [Math.PI / 2, 0, 0], rough: 0.3, metal: 0.4 });
}
const lights = (K, xf, xb, y, z, w = 0.014, h = 0.008) => {
  for (const s of [-1, 1]) {
    K.box([0.004, h, w], [xf, y, s * z], 0xfff3cf, { rough: 0.15, glow: 0.5 });
    K.box([0.004, h, w * 0.9], [xb, y, s * z], 0xd01818, { rough: 0.2, glow: 0.35 });
  }
};

export const VEHICLES = {
  car() {
    const K = new Kit();
    K.prism([[-0.07, 0.014], [0.07, 0.014], [0.072, 0.03], [0.064, 0.041], [0.03, 0.046], [-0.058, 0.047], [-0.07, 0.042]], 0.068, [0, 0, 0], 0xffffff, { paint: 1, b: 0.005, rough: 0.28 });
    K.prism([[-0.05, 0.045], [0.034, 0.045], [0.014, 0.071], [-0.036, 0.071]], 0.058, [0, 0, 0], GLASS, { b: 0.006, rough: 0.1 });
    K.box([0.05, 0.005, 0.052], [-0.011, 0.073, 0], 0xffffff, { paint: 1, b: 0.002, rough: 0.28 });
    for (const s of [-1, 1]) {
      K.box([0.004, 0.026, 0.004], [-0.012, 0.058, s * 0.0285], 0xffffff, { paint: 1, b: 0 });
      K.box([0.001, 0.02, 0.001], [0.005, 0.031, s * 0.0342], DARK, { b: 0 });
      K.box([0.009, 0.002, 0.002], [-0.006, 0.038, s * 0.0346], STEEL, { b: 0, metal: 0.5, rough: 0.3 });
      K.box([0.005, 0.006, 0.008], [0.026, 0.049, s * 0.036], 0xffffff, { paint: 1 });
      K.box([0.06, 0.005, 0.004], [0, 0.0165, s * 0.0345], DARK, {});
      for (const x of [-0.042, 0.044]) wheel(K, x, s * 0.031, 0.0145, 0.012);
    }
    K.box([0.006, 0.009, 0.066], [0.071, 0.018, 0], DARK, {});
    K.box([0.006, 0.009, 0.066], [-0.071, 0.018, 0], DARK, {});
    K.box([0.003, 0.008, 0.028], [0.0715, 0.029, 0], STEEL, { rough: 0.3, metal: 0.4 });
    lights(K, 0.0695, -0.0705, 0.034, 0.024);
    return K.geo();
  },
  truck() {
    const K = new Kit();
    K.box([0.2, 0.01, 0.05], [0, 0.021, 0], DARK, {});
    K.box([0.125, 0.078, 0.076], [-0.045, 0.066, 0], 0xffffff, { paint: 1, b: 0.004, rough: 0.45 });
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) K.box([0.003, 0.066, 0.003], [-0.097 + i * 0.021, 0.066, s * 0.0385], 0xffffff, { paint: 1, b: 0 });
    K.box([0.003, 0.068, 0.002], [-0.1085, 0.066, 0], DARK, { b: 0 });
    K.prism([[0.024, 0.022], [0.083, 0.022], [0.086, 0.045], [0.07, 0.084], [0.024, 0.084]], 0.068, [0, 0, 0], 0xc0462f, { b: 0.005, rough: 0.3 });
    K.box([0.003, 0.026, 0.056], [0.0785, 0.066, 0], GLASS, { r: [0, 0, 0.39], rough: 0.1 });
    for (const s of [-1, 1]) {
      K.box([0.026, 0.022, 0.003], [0.05, 0.065, s * 0.0335], GLASS, { rough: 0.1 });
      K.box([0.004, 0.018, 0.007], [0.076, 0.062, s * 0.04], DARK, {});
      for (const x of [-0.078, -0.048, 0.058]) wheel(K, x, s * 0.032, 0.017, 0.013);
    }
    K.box([0.007, 0.011, 0.07], [0.087, 0.022, 0], STEEL, { rough: 0.35, metal: 0.4 });
    lights(K, 0.0865, -0.1075, 0.034, 0.025);
    return K.geo();
  },
  bus() {
    const K = new Kit();
    K.prism([[-0.135, 0.018], [0.134, 0.018], [0.137, 0.045], [0.13, 0.09], [-0.135, 0.09]], 0.078, [0, 0, 0], 0xffffff, { paint: 1, b: 0.007, rough: 0.3 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) K.box([0.03, 0.024, 0.003], [-0.112 + i * 0.034, 0.068, s * 0.039], GLASS, { rough: 0.1, b: 0.0012 });
      K.box([0.25, 0.004, 0.002], [0, 0.049, s * 0.0395], DARK, { b: 0 });
      K.box([0.25, 0.004, 0.002], [0, 0.034, s * 0.0395], 0xffffff, { b: 0 });
      for (const x of [-0.085, 0.088]) wheel(K, x, s * 0.034, 0.018, 0.014);
      K.box([0.004, 0.018, 0.007], [0.137, 0.066, s * 0.044], DARK, {});
    }
    K.box([0.003, 0.034, 0.066], [0.1335, 0.066, 0], GLASS, { r: [0, 0, 0.15], rough: 0.1 });
    K.box([0.06, 0.009, 0.045], [-0.05, 0.094, 0], 0xd9dde0, {});
    K.box([0.03, 0.007, 0.036], [0.06, 0.093, 0], 0xd9dde0, {});
    K.box([0.007, 0.01, 0.076], [0.136, 0.022, 0], DARK, {});
    lights(K, 0.1365, -0.1355, 0.034, 0.028);
    return K.geo();
  },
  jeepney() {
    const K = new Kit();
    K.box([0.2, 0.026, 0.066], [0, 0.03, 0], 0xffffff, { paint: 1, b: 0.004, rough: 0.3 });
    K.prism([[0.05, 0.042], [0.098, 0.042], [0.1, 0.05], [0.094, 0.056], [0.05, 0.059]], 0.05, [0, 0, 0], 0xd9dde0, { b: 0.004, rough: 0.22, metal: 0.4 });
    K.box([0.15, 0.028, 0.056], [-0.024, 0.058, 0], GLASS, { b: 0.002, rough: 0.15 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) K.box([0.004, 0.03, 0.004], [-0.097 + i * 0.03, 0.058, s * 0.03], 0xd9dde0, { b: 0, rough: 0.3, metal: 0.4 });
      K.box([0.19, 0.005, 0.002], [0, 0.036, s * 0.0335], 0xffd23f, { b: 0 });
      K.box([0.19, 0.003, 0.002], [0, 0.026, s * 0.0335], 0xffffff, { b: 0 });
      K.box([0.034, 0.005, 0.012], [0.072, 0.034, s * 0.033], 0xd9dde0, { rough: 0.25, metal: 0.4 });
      for (const x of [-0.06, 0.072]) wheel(K, x, s * 0.03, 0.0155, 0.012);
    }
    K.box([0.19, 0.008, 0.074], [-0.012, 0.076, 0], 0xffffff, { paint: 1, b: 0.003, rough: 0.3 });
    K.box([0.13, 0.003, 0.05], [-0.03, 0.084, 0], STEEL, { metal: 0.4, rough: 0.35 });
    K.box([0.006, 0.014, 0.056], [0.08, 0.084, 0], 0xffd23f, {});
    for (let i = -2; i <= 2; i++) K.box([0.003, 0.018, 0.005], [0.101, 0.041, i * 0.009], 0xf2f4f5, { b: 0, rough: 0.2, metal: 0.4 });
    K.box([0.007, 0.007, 0.07], [0.103, 0.022, 0], 0xf2f4f5, { rough: 0.2, metal: 0.4 });
    lights(K, 0.1015, -0.1005, 0.038, 0.027, 0.009, 0.009);
    return K.geo();
  },
  moto() {
    const K = new Kit();
    for (const x of [-0.024, 0.026]) wheel(K, x, 0.0001, 0.0135, 0.006);
    K.prism([[-0.032, 0.024], [0.012, 0.018], [0.024, 0.034], [0.006, 0.041], [-0.03, 0.036]], 0.011, [0, 0, 0], 0xffffff, { paint: 1, b: 0.003, rough: 0.25 });
    K.box([0.004, 0.032, 0.004], [0.027, 0.03, 0], STEEL, { r: [0, 0, 0.3], metal: 0.4 });
    K.box([0.004, 0.004, 0.034], [0.021, 0.047, 0], DARK, {});
    K.box([0.018, 0.026, 0.02], [-0.006, 0.056, 0], 0x3a5f8a, { b: 0.004, r: [0, 0, -0.15] });
    for (const s of [-1, 1]) {
      K.box([0.026, 0.007, 0.006], [0.008, 0.055, s * 0.012], 0x3a5f8a, { r: [0, 0, -0.3] });
      K.box([0.02, 0.008, 0.008], [0.0, 0.039, s * 0.01], 0x2b2b30, { r: [0, 0, -0.4] });
    }
    K.box([0.016, 0.016, 0.016], [-0.004, 0.078, 0], 0xffffff, { paint: 1, b: 0.005, rough: 0.15 });
    K.box([0.003, 0.007, 0.013], [0.0045, 0.078, 0], GLASS, { rough: 0.1 });
    K.box([0.004, 0.007, 0.008], [0.03, 0.038, 0], 0xfff3cf, { glow: 0.5 });
    return K.geo();
  },
};

// Boats, +x is the bow. A plated hull with a hard chine, a rail and a cabin.
function hull(K, L, H, W, low) {
  const rows = [];
  for (const [t, w, up] of [[-0.5, 0.86, 0], [-0.2, 1, 0], [0.12, 0.98, 0.02], [0.3, 0.72, 0.1], [0.42, 0.36, 0.22], [0.5, 0.03, 0.36]]) {
    const x = t * L,
      h = (W / 2) * w,
      y1 = H * (1 + up),
      cut = t > 0.4 ? 0.8 : 1;
    rows.push([
      [x * cut, H * 0.06 * (t > 0.3 ? 3 : 1), 0],
      [x * cut, H * 0.22, h * 0.62],
      [x * (cut + 1) * 0.5, H * 0.45, h * 0.86],
      [x, y1, h],
      [x, y1, h * 0.86],
      [x, y1 - H * 0.16, h * 0.84],
      [x, y1 - H * 0.16, 0],
    ]);
  }
  const mir = rows.map((r) => r.map((p) => [p[0], p[1], -p[2]]));
  const band = (j) => (j < 1 ? low : j === 1 ? low : j === 2 ? 0 : j === 3 ? 0xf1ebdc : j === 4 ? 0xd8c7a4 : 0xb98f5e);
  for (const r of [rows, mir]) {
    // outside plates, then the deck (which faces up)
    K.loft(r.map((q) => q.slice(0, 4)), [0, 0, 0], 0, { band, from: [0, H * 0.5, 0], rough: 0.35 });
    K.loft(r.map((q) => q.slice(3)), [0, 0, 0], 0, { band: (j) => band(j + 3), from: [0, -9, 0], rough: 0.7 });
    K._set([0, 0, 0], 0xffffff, { paint: 1, rough: 0.35 });
    K._flat(r[0].slice(0, 5).concat([[r[0][0][0], r[0][3][1], 0]]), [0, H * 0.5, 0]);
  }
}
export const BOATS = {
  boat() {
    const K = new Kit();
    hull(K, 0.34, 0.07, 0.12, 0x7a2b22);
    K.box([0.1, 0.05, 0.072], [-0.05, 0.086, 0], 0xf3ead8, { b: 0.006 });
    K.box([0.118, 0.007, 0.086], [-0.048, 0.1135, 0], 0xffffff, { paint: 1, b: 0.0025 });
    for (const s of [-1, 1]) for (const x of [-0.075, -0.04]) K.box([0.024, 0.02, 0.003], [x, 0.092, s * 0.0365], GLASS, { rough: 0.1 });
    for (const s of [-1, 1]) K.box([0.003, 0.022, 0.026], [0.001, 0.092, s * 0.016], GLASS, { rough: 0.1 });
    K.rod(0.0045, 0.16, [0.02, 0.055, 0], 0x7a5a3a, { n: 8 });
    K.box([0.1, 0.004, 0.004], [-0.028, 0.15, 0], 0x7a5a3a, {});
    K.box([0.004, 0.018, 0.03], [0.02, 0.2, 0], STEEL, {});
    K.box([0.03, 0.018, 0.03], [0.085, 0.066, 0], 0x8a6a48, {});
    K.box([0.022, 0.034, 0.02], [-0.176, 0.045, 0], 0x2b2f33, { b: 0.004 });
    for (const s of [-1, 1]) for (const x of [-0.1, 0, 0.07]) K.lathe([[0.006, -0.003], [0.01, -0.003], [0.01, 0.003], [0.006, 0.003]], 8, [x, 0.036, s * (x > 0.05 ? 0.056 : 0.062)], DARK, { r: [Math.PI / 2, 0, 0], rough: 0.9 });
    return K.geo();
  },
  ferry() {
    const K = new Kit();
    hull(K, 0.34, 0.07, 0.12, 0x1f3442);
    K.box([0.2, 0.034, 0.09], [-0.045, 0.08, 0], 0xf6f4ee, { b: 0.004 });
    K.box([0.215, 0.005, 0.1], [-0.045, 0.099, 0], 0x2f8a8a, { b: 0.0015 });
    K.box([0.14, 0.028, 0.074], [-0.03, 0.115, 0], 0xf6f4ee, { b: 0.004 });
    K.box([0.15, 0.005, 0.084], [-0.028, 0.131, 0], 0x2f8a8a, { b: 0.0015 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) K.box([0.016, 0.014, 0.003], [-0.13 + i * 0.024, 0.083, s * 0.0455], GLASS, { b: 0, rough: 0.1 });
      for (let i = 0; i < 5; i++) K.box([0.016, 0.012, 0.003], [-0.082 + i * 0.024, 0.117, s * 0.0375], GLASS, { b: 0, rough: 0.1 });
      K.box([0.2, 0.0025, 0.0025], [-0.045, 0.113, s * 0.049], 0xffffff, { b: 0 });
      for (let i = 0; i < 6; i++) K.box([0.002, 0.014, 0.002], [-0.14 + i * 0.038, 0.106, s * 0.049], 0xffffff, { b: 0 });
      K.box([0.034, 0.01, 0.012], [-0.05, 0.14, s * 0.028], 0xe8641b, {});
    }
    K.box([0.003, 0.016, 0.06], [0.041, 0.118, 0], GLASS, { rough: 0.1 });
    K.lathe([[0.016, 0], [0.013, 0.03], [0.015, 0.031], [0.015, 0.037], [0.01, 0.038], [0.01, 0.034], [0, 0.034]], 10, [-0.075, 0.133, 0], 0xd8392b, { smooth: 1 });
    K.rod(0.0025, 0.04, [0.02, 0.133, 0], STEEL, { n: 6 });
    return K.geo();
  },
};

// Gable roof with overhang, ribbed metal sheets, ridge cap and gutters
export const ROOF_SIZE = [0.405, 0.15, 0.335];
export function roofModel() {
  const K = new Kit(),
    [L, H, D] = ROOF_SIZE,
    h = D / 2,
    t = 0.018,
    turn = [0, Math.PI / 2, 0];
  K.prism([[-h, -0.004], [-h + 0.012, -0.012], [0, H - t], [h - 0.012, -0.012], [h, -0.004], [0, H]], L, [0, 0, 0], 0xffffff, { paint: 1, b: 0.004, r: turn, rough: 0.4 });
  K.prism([[-h + 0.042, -0.004], [h - 0.042, -0.004], [0, H - t - 0.002]], L - 0.07, [0, 0, 0], 0xf3ead8, { b: 0.001, r: turn });
  const an = Math.atan2(H, h),
    sl = Math.hypot(H, h);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) K.box([0.007, 0.006, sl - 0.02], [-L / 2 + 0.012 + (i * (L - 0.024)) / 7, H / 2 - 0.0015, (s * h) / 2], 0xffffff, { paint: 1, b: 0, r: [s * an, 0, 0], rough: 0.35 });
    K.box([L - 0.004, 0.01, 0.01], [0, -0.007, s * (h + 0.002)], 0xe9e6de, { b: 0.002 });
    K.box([0.005, 0.03, 0.03], [s * (L / 2 - 0.036), H * 0.4, 0], 0x4a4f55, { b: 0.001 });
  }
  K.box([L + 0.004, 0.012, 0.024], [0, H + 0.002, 0], 0xffffff, { paint: 1, b: 0.004, rough: 0.35 });
  return K.geo(ROOF_SIZE);
}

// People: body parts with square shoulders (scaled 0.02, 0.06, 0.02)
export function personModel() {
  const K = new Kit();
  K.box([0.013, 0.027, 0.02], [0, 0.0145, 0], 0xffffff, { paint: 1, b: 0.003 });
  K.box([0.0134, 0.004, 0.0204], [0, 0.001, 0], 0x2a2420, { b: 0.001 });
  for (const s of [-1, 1]) {
    K.box([0.0095, 0.028, 0.0085], [0, -0.014, s * 0.0052], 0x2f3b52, { b: 0.0018 });
    K.box([0.014, 0.005, 0.009], [0.002, -0.0278, s * 0.0052], 0xf1ebdc, { b: 0.0015 });
    K.box([0.007, 0.012, 0.0065], [0, 0.0215, s * 0.013], 0xffffff, { paint: 1, b: 0.0018 });
    K.box([0.006, 0.014, 0.0055], [0.001, 0.009, s * 0.0132], 0xc9986e, { b: 0.0015 });
  }
  return K.geo([0.02, 0.06, 0.02]);
}
export function headModel() {
  const K = new Kit();
  K.box([1.5, 1.7, 1.45], [0, 0, 0], 0xffffff, { paint: 1, b: 0.36 });
  K.box([1.7, 0.65, 1.65], [-0.08, 0.68, 0], 0x2a1c14, { b: 0.24 });
  K.box([0.5, 1.2, 1.6], [-0.65, 0.25, 0], 0x2a1c14, { b: 0.16 });
  return K.geo();
}
export function umbrellaModel() {
  const K = new Kit();
  const seg = (i) => (i % 2 ? 0xfdf8ec : 0);
  // coloured panels take the umbrella's colour, the ones between are cream
  for (let i = 0; i < 8; i++) {
    const a = (k) => (k / 8) * Math.PI * 2,
      p = (r, y, k) => [Math.cos(a(k)) * r, y, Math.sin(a(k)) * r];
    K._set([0, 0, 0], seg(i) || 0xffffff, { paint: seg(i) ? 0 : 1, rough: 0.7 });
    K._flat([p(0.02, 0.2, i), p(0.6, 0.02, i), p(0.6, 0.02, i + 1), p(0.02, 0.2, i + 1)], [0, -2, 0]);
    K._flat([p(0.6, 0.02, i), p(1, -0.18, i), p(1, -0.18, i + 1), p(0.6, 0.02, i + 1)], [0, -2, 0]);
    K._flat([p(1, -0.18, i), p(0.97, -0.3, i), p(0.97, -0.3, i + 1), p(1, -0.18, i + 1)], [0, -0.2, 0], 0.9);
  }
  K.rod(0.06, 0.14, [0, 0.18, 0], STEEL, { n: 8 });
  return K.geo();
}
export function frondModel() {
  // a palm frond cut into separate folded blades along a stiff rib
  const K = new Kit(),
    N = 7,
    P = (x) => -0.38 * (x / 0.8) * (x / 0.8) + 0.08 * (x / 0.8);
  K._set([0, 0, 0], 0xffffff, { paint: 1, rough: 0.6 });
  for (const s of [-1, 1])
    for (let i = 0; i < N; i++) {
      const x0 = 0.05 + (i / N) * 0.7,
        x1 = x0 + 0.085,
        w = 0.17 * Math.sin(Math.PI * Math.min(1, 0.2 + (i / N) * 0.75)),
        tip = x0 + 0.17;
      K._flat([[x0, P(x0), 0], [x1, P(x1), 0], [tip, P(tip) - 0.05, s * w]], [0.3, -9, 0], 0.88 + 0.12 * (i % 2) + (s > 0 ? 0.1 : 0));
    }
  for (let i = 0; i < 5; i++) {
    const a = i * 0.16,
      b = a + 0.16;
    for (const s of [-1, 1]) K._flat([[a, P(a) + 0.012, 0], [b, P(b) + 0.012, 0], [b, P(b), s * 0.012], [a, P(a), s * 0.012]], [0.3, -9, 0], 1.25);
  }
  return K.geo();
}
export function trunkModel() {
  // stepped rings, like a palm's
  return new Kit().lathe([[0.075, -0.5], [0.058, -0.17], [0.068, -0.16], [0.05, 0.17], [0.058, 0.18], [0.04, 0.5]], 6, [0, 0, 0], 0x6e4526, { rough: 0.85, wear: [1, 1.3, 1.05, 1.3, 1.1] }).geo();
}
export function pineModel() {
  return new Kit().lathe([[0, -0.36], [0.27, -0.45], [0.31, -0.38], [0.12, 0.2], [0, 0.45]], 7, [0, 0, 0], 0xffffff, { paint: 1, rough: 0.8, wear: [0.6, 1.15, 0.92, 1.06] }).geo();
}

// Steelwork of the billboard (made to fit the sign in volcano.ts)
export function billboardModel(W, H, POLE) {
  const K = new Kit(),
    TEAL = 0x155a60,
    o = { rough: 0.4, metal: 0.3 };
  for (const sx of [-0.5, 0.5]) {
    K.box([0.24, 0.05, 0.24], [sx, 0.03, 0], 0xb9b2a5, { b: 0.012, rough: 0.9 });
    K.box([0.15, 0.02, 0.15], [sx, 0.065, 0], 0x5d6266, Object.assign({ b: 0.004 }, o));
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      K.rod(0.009, 0.018, [sx + a * 0.055, 0.072, b * 0.055], STEEL, Object.assign({ n: 6 }, o));
      // four-legged lattice mast
      K.box([0.018, POLE - 0.05, 0.018], [sx + a * 0.036, POLE / 2 + 0.045, b * 0.036], 0x70777c, Object.assign({ b: 0.003 }, o));
    }
    for (let i = 0; i < 7; i++) {
      const y = 0.17 + i * 0.19,
        r = i % 2 ? 0.37 : -0.37;
      for (const s of [-1, 1]) {
        K.box([0.009, 0.2, 0.009], [sx, y, s * 0.036], 0x70777c, Object.assign({ b: 0, r: [0, 0, r] }, o));
        K.box([0.009, 0.2, 0.009], [sx + s * 0.036, y, 0], 0x70777c, Object.assign({ b: 0, r: [r, 0, 0] }, o));
      }
      K.box([0.09, 0.01, 0.09], [sx, y + 0.095, 0], 0x5d6266, Object.assign({ b: 0.002 }, o));
    }
  }
  K.box([0.93, 0.03, 0.03], [0, POLE * 0.55, 0], 0x70777c, o);
  const y = POLE + H / 2;
  K.box([W + 0.02, H + 0.02, 0.046], [0, y, 0], 0x23373a, { b: 0.004 });
  for (const s of [-1, 1]) {
    K.box([W + 0.12, 0.05, 0.085], [0, y + (s * (H + 0.05)) / 2, 0], TEAL, { b: 0.01, rough: 0.35 });
    K.box([0.05, H + 0.1, 0.085], [(s * (W + 0.07)) / 2, y, 0], TEAL, { b: 0.01, rough: 0.35 });
    for (const t of [-1, 1]) K.box([0.07, 0.07, 0.095], [(s * (W + 0.07)) / 2, y + (t * (H + 0.05)) / 2, 0], 0xe8641b, { b: 0.012 });
  }
  // walkway with a railing
  K.box([W, 0.018, 0.17], [0, POLE - 0.055, 0.09], 0x5d6266, Object.assign({ b: 0.004 }, o));
  K.box([W, 0.01, 0.01], [0, POLE + 0.045, 0.168], 0xe0b33a, { b: 0.002 });
  for (let i = 0; i < 9; i++) K.box([0.008, 0.1, 0.008], [-W / 2 + 0.01 + (i * (W - 0.02)) / 8, POLE - 0.005, 0.168], 0xe0b33a, { b: 0 });
  for (let i = 0; i < 14; i++) K.box([0.045, 0.007, 0.007], [0.58, 0.14 + i * 0.095, 0.04], 0xe0b33a, { b: 0 });
  return K.geo();
}

// Plates of cooled crust floating on the lava lake (radius 1): cracked slabs
// with chamfered edges; the glowing lava shows in the gaps
export function crustModel() {
  const K = new Kit(),
    pts = [],
    h = (i) => {
      const s = Math.sin(i * 91.7 + 4.2) * 43758.5453;
      return s - Math.floor(s);
    };
  for (const [n, r] of [0.17, 0.27, 0.37, 0.47, 0.57, 0.67, 0.77, 0.87, 0.96].map((q) => [Math.round(q * 58), q])) for (let i = 0; i < n; i++) {
    const a = ((i + 0.75 * (h(pts.length) - 0.5)) / n) * Math.PI * 2 + r * 3,
      q = r + 0.075 * (h(pts.length + 70) - 0.5);
    pts.push([Math.cos(a) * q, Math.sin(a) * q]);
  }
  const edge = [];
  for (let i = 0; i < 20; i++) edge.push([Math.cos((i / 20) * Math.PI * 2), Math.sin((i / 20) * Math.PI * 2)]);
  const cut = (poly, nx, ny, d) => {
    const out = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length],
        a = p[0] * nx + p[1] * ny - d,
        b = q[0] * nx + q[1] * ny - d;
      if (a <= 0) out.push(p);
      if (a * b < 0) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
    });
    return out;
  };
  pts.forEach((p, i) => {
    let poly = edge.slice();
    const gap = 0.0035 + 0.006 * h(i + 9);
    pts.concat([[0.02, 0]]).forEach((q, j) => {
      if (j === i || !poly.length) return;
      const dx = q[0] - p[0],
        dy = q[1] - p[1],
        l = Math.hypot(dx, dy);
      poly = cut(poly, dx / l, dy / l, (p[0] * dx + p[1] * dy) / l + l / 2 - gap);
    });
    // drop near-double points, which would make spikes
    poly = poly.filter((q, k) => Math.hypot(q[0] - poly[(k + 1) % poly.length][0], q[1] - poly[(k + 1) % poly.length][1]) > 0.01);
    if (poly.length < 3 || h(i + 31) < 0.18) return;
    const g = 0.13 + 0.09 * h(i + 50),
      t = 0.018 + 0.01 * h(i + 60);
    // (turned to lie flat, tipped a little)
    K.prism(poly, t, [0, t / 2 - 0.012, 0], [g * 1.05, g, g * 1.02], { b: 0.0035, r: [-Math.PI / 2 + 0.02 * (h(i) - 0.5), 0.02 * (h(i + 5) - 0.5), 0], rough: 0.5 });
  });
  return K.geo();
}
