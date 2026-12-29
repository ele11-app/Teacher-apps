// @ts-nocheck
import * as THREE from 'three';
import { LX } from './lux';

// Shared realistic-miniature look for the volcano scenes: sculpted rock
// texture on the terrain, studio lighting and crisper shadows.

const ROCK_GLSL = `uniform float uRock;
varying vec3 vRockP;
float rockHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.11369, 0.13787));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}
const mat3 ROCK_M = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float rockNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rockHash(i), rockHash(i + vec3(1.0, 0.0, 0.0)), f.x),
                 mix(rockHash(i + vec3(0.0, 1.0, 0.0)), rockHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(rockHash(i + vec3(0.0, 0.0, 1.0)), rockHash(i + vec3(1.0, 0.0, 1.0)), f.x),
                 mix(rockHash(i + vec3(0.0, 1.0, 1.0)), rockHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// derivatives one component at a time (some mobile GPUs mishandle vec3)
vec3 rockDx(vec3 v) {
  return vec3(dFdx(v.x), dFdx(v.y), dFdx(v.z));
}
vec3 rockDy(vec3 v) {
  return vec3(dFdy(v.x), dFdy(v.y), dFdy(v.z));
}
float rockFade(float px, float f) {
  return 1.0 - smoothstep(0.2, 0.55, px * f);
}
// Sculpted stone like a painted model: fine streaks running down the slopes,
// knobbly lumps of several sizes and fine grit (no sharp line networks),
// strongest on steep slopes and gentle on flat ground
float rockHeight(vec3 p, float px, float steep) {
  float r = length(p.xz) + 0.001;
  vec2 dir = p.xz / r;
  float h = (rockNoise(vec3(dir * 45.0, r * 1.6 + p.y * 0.6)) - 0.5) * 0.16 * rockFade(px, 45.0 / r) * steep;
  vec3 q = ROCK_M * p;
  float k1 = rockNoise(q * 9.0 + 1.3), k2 = rockNoise(q * 21.0 - 3.7);
  h += (1.0 - (2.0 * k1 - 1.0) * (2.0 * k1 - 1.0) - 0.5) * 0.3 * steep;
  h += (1.0 - (2.0 * k2 - 1.0) * (2.0 * k2 - 1.0) - 0.5) * 0.2 * rockFade(px, 21.0);
  h += (rockNoise(ROCK_M * q * 55.0 + 5.3) - 0.5) * 0.12 * rockFade(px, 55.0);
  return h;
}
float rockSteep(vec3 p) {
  vec3 n = cross(rockDx(p), rockDy(p));
  float l = length(n);
  float ny = l > 0.0 ? abs(n.y) / l : 1.0;
  return mix(0.12, 1.0, smoothstep(0.1, 0.45, 1.0 - ny));
}
// Darker in hollows, lighter on ridges (like a wash and dry-brushing)
vec3 rockTint(vec3 p, float h, float px) {
  float g = clamp(h * 1.6 + 0.5, 0.0, 1.0);
  float hue = rockNoise(p * 0.7 + 19.0) - 0.5;
  // fine grit: tiny light and dark specks
  float grit = (rockNoise(p * 90.0 + 3.1) - 0.5) * rockFade(px, 90.0) + (rockNoise(ROCK_M * p * 37.0 - 8.3) - 0.5) * 0.6 * rockFade(px, 37.0);
  return vec3(mix(0.8, 1.15, g) * (1.0 + 0.3 * grit)) * (1.0 + vec3(0.05, 0.02, -0.04) * hue);
}
vec3 rockBump(vec3 pos, vec3 n, float h) {
  vec3 dpx = rockDx(pos), dpy = rockDy(pos);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 v = abs(det) * n - sign(det) * (dhx * r1 + dhy * r2);
  float L = length(v);
  // keep the plain normal if the result is not usable (zero or NaN)
  return L > 0.0 ? v / L : n;
}
float rockPixel(vec3 p) {
  return length(abs(rockDx(p)) + abs(rockDy(p)));
}`;

// The same detail from the ready-made picture of noise (see noiseTile in lux.ts):
// much quicker, and smooth in the distance
const TILE_ROCK = (() => {
  const a = ROCK_GLSL.indexOf('float rockNoise('),
    b = ROCK_GLSL.indexOf('\n}', a) + 2;
  return (
    ROCK_GLSL.slice(0, a) +
    'uniform sampler2D uTile;\nfloat rockNoise(vec3 p) {\n  return clamp((texture2D(uTile, (p.xy + p.z * vec2(0.41, 0.73)) * 0.125).r - 0.5) * 1.9 + 0.5, 0.0, 1.0);\n}' +
    ROCK_GLSL.slice(b)
  );
})();

// Adds fine rock detail to a terrain material: craggy ridges and grit that
// catch the light (bump) and darker hollows / lighter ridges (colour), like a
// painted miniature. Devices that cannot run it get the texture backup below.
const ROCK_MATS = [];
let ROCK_BROKEN = false;
export function applyRockDetail(mat, R, amp, geo) {
  if (geo) addPlanarUV(geo);
  if (!R.capabilities.isWebGL2 || ROCK_BROKEN) return useRockTextures(mat, R);
  const prev = mat.onBeforeCompile,
    prevKey = mat.customProgramCacheKey;
  const custom = mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey;
  const base = custom ? mat.customProgramCacheKey() : 'std';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms.uRock = { value: amp };
    sh.uniforms.uTile = LX.tile;
    sh.vertexShader =
      'varying vec3 vRockP;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRockP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader =
      (LX.tile.value ? TILE_ROCK : ROCK_GLSL) +
      '\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n  float rockPx = rockPixel(vRockP);\n  float rockH = rockHeight(vRockP, rockPx, rockSteep(vRockP));\n  diffuseColor.rgb *= rockTint(vRockP, rockH, rockPx);'
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = rockBump(-vViewPosition, normal, rockH * uRock);');
  };
  mat.customProgramCacheKey = () => base + '-rock';
  mat.userData.rockUndo = () => {
    mat.onBeforeCompile = prev;
    mat.customProgramCacheKey = prevKey;
    useRockTextures(mat, R);
  };
  ROCK_MATS.push(mat);
  return mat;
}

// Backup for devices that cannot run the custom shader: rock grain and bumps
// from a large random texture (new every visit) laid on gently warped
// coordinates, so no repeating pattern shows. Uses three.js's own bump map.
let TEX = null;
function rockTextures(R) {
  if (TEX) return TEX;
  const N = 1024;
  // tileable value noise with L cells across the texture (bilinear)
  const layer = (L, ridged, w, H) => {
    const a = new Float32Array(L * L);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    const s = L / N;
    for (let y = 0; y < N; y++) {
      const fy = y * s,
        iy = Math.floor(fy),
        ty = fy - iy,
        r0 = (iy % L) * L,
        r1 = ((iy + 1) % L) * L;
      for (let x = 0; x < N; x++) {
        const fx = x * s,
          ix = Math.floor(fx),
          tx = fx - ix,
          c0 = ix % L,
          c1 = (ix + 1) % L;
        const top = a[r0 + c0] + (a[r0 + c1] - a[r0 + c0]) * tx,
          bot = a[r1 + c0] + (a[r1 + c1] - a[r1 + c0]) * tx;
        let v = top + (bot - top) * ty;
        if (ridged) {
          v = 1 - Math.abs(2 * v - 1);
          v *= v;
        }
        H[y * N + x] += v * w;
      }
    }
  };
  const H = new Float32Array(N * N);
  // mostly fine grain (like sand and grit) with only faint larger shapes,
  // so nothing recognisable can repeat
  layer(16, true, 0.1, H);
  layer(40, false, 0.12, H);
  layer(96, true, 0.16, H);
  layer(220, false, 0.26, H);
  layer(512, false, 0.36, H);
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < H.length; i++) {
    lo = Math.min(lo, H[i]);
    hi = Math.max(hi, H[i]);
  }
  const mk = (f) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const x = cv.getContext('2d');
    const img = x.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const c = Math.round(255 * f((H[i] - lo) / (hi - lo)));
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = c;
      img.data[i * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = R ? R.capabilities.getMaxAnisotropy() : 1;
    return t;
  };
  TEX = { bump: mk((t) => t), map: mk((t) => 0.7 + 0.3 * t) };
  return TEX;
}
function useRockTextures(mat, R) {
  const t = rockTextures(R);
  mat.map = t.map;
  mat.bumpMap = t.bump;
  mat.bumpScale = 0.03;
  mat.color.setScalar(1.15);
  mat.needsUpdate = true;
  return mat;
}
// Top-down texture coordinates for a terrain (one texture per 8 units),
// turned at an angle and gently warped so the texture never lines up
const vh = (x, y) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const vn2 = (x, y) => {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi,
    u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = vh(xi, yi),
    b = vh(xi + 1, yi),
    c = vh(xi, yi + 1),
    d = vh(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
function addPlanarUV(geo) {
  const p = geo.attributes.position,
    uv = new Float32Array(p.count * 2),
    ca = Math.cos(0.41),
    sa = Math.sin(0.41);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i);
    const wx = x + (vn2(x * 0.11 + 3.1, z * 0.11) - 0.5) * 1.6,
      wz = z + (vn2(x * 0.11 - 7.3, z * 0.11 + 11.7) - 0.5) * 1.6;
    uv[i * 2] = (wx * ca - wz * sa) / 8;
    uv[i * 2 + 1] = (wx * sa + wz * ca) / 8;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Safety switch: if a device's graphics driver cannot build the rock shader,
// switch to the texture backup so the ground never disappears. Call after each
// render; it only checks during the first few seconds.
export function rockWatch(R) {
  if (!ROCK_MATS.length) return;
  R.__rockChecks = (R.__rockChecks || 0) + 1;
  if (R.__rockChecks > 300) return;
  for (const p of R.info.programs || []) {
    if (p.cacheKey && p.cacheKey.indexOf('-rock') >= 0 && p.diagnostics && p.diagnostics.runnable === false) {
      const log = (p.diagnostics.fragmentShader && p.diagnostics.fragmentShader.log) || p.diagnostics.programLog || '';
      console.warn('Rock shader not supported on this device; using rock textures instead.', log);
      if (/debug/.test(location.search)) {
        const pre = document.createElement('pre');
        pre.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;max-height:40vh;overflow:auto;z-index:2000;background:#111;color:#fdd;font-size:11px;padding:8px;border-radius:8px;white-space:pre-wrap';
        pre.textContent = 'Rock shader error: ' + log + ' | ' + (p.diagnostics.programLog || '');
        document.body.appendChild(pre);
      }
      ROCK_BROKEN = true;
      ROCK_MATS.splice(0).forEach((m) => m.userData.rockUndo && m.userData.rockUndo());
      return;
    }
  }
}

// Darken hollows and lighten ridges of a polar-grid terrain (vertex colours),
// like the shading in the crevices of a painted model.
export function cavity(tp, tc, cR, NR, NS, amt) {
  for (let i = 1; i < NR; i++) {
    const s = Math.max(0.02, ((cR[(i + 1) * NS] - cR[(i - 1) * NS]) * 0.5 + (cR[i * NS] * 2 * Math.PI) / NS) * 0.5);
    for (let j = 0; j < NS; j++) {
      const k = i * NS + j;
      const hn =
        (tp[((i + 1) * NS + j) * 3 + 1] +
          tp[((i - 1) * NS + j) * 3 + 1] +
          tp[(i * NS + ((j + 1) % NS)) * 3 + 1] +
          tp[(i * NS + ((j + NS - 1) % NS)) * 3 + 1]) *
        0.25;
      const f = Math.min(1.2, Math.max(0.6, 1 - (amt * (hn - tp[k * 3 + 1])) / s));
      tc[k * 3] *= f;
      tc[k * 3 + 1] *= f;
      tc[k * 3 + 2] *= f;
    }
  }
}

// A cool fill light from the opposite side and a rim light from behind,
// to go with the warm key light (sun) that casts the shadows
export function addStudioLights(S, rot) {
  const Y = new THREE.Vector3(0, 1, 0);
  const fill = new THREE.DirectionalLight(0xa9c8ff, 0.28);
  fill.userData.base = new THREE.Vector3(-9, 6, -4);
  const rim = new THREE.DirectionalLight(0xfff4e0, 0.45);
  rim.userData.base = new THREE.Vector3(-3, 8, -14);
  for (const l of [fill, rim]) {
    l.position.copy(l.userData.base).applyAxisAngle(Y, rot || 0);
    S.add(l);
  }
  return [fill, rim];
}

// Erosion pattern around a volcano at angle a and distance r from its centre:
// 0 in a gully, up to 1 on a sharp ridge crest. Ridges run down the slopes,
// wander, branch and merge toward the summit (fs: more or fewer ridges).
export function erosion(a, r, fs) {
  const c = Math.cos(a),
    s = Math.sin(a),
    k = fs || 1,
    wq = (vn2(c * 2.5 + r * 0.35 + 11, s * 2.5 - r * 0.3 + 5) - 0.5) * 1.6;
  let e = 0;
  for (const [F, wt, rf, off] of [
    [6, 0.55, 0.6, 0],
    [13, 0.3, 1.1, 7.3],
    [27, 0.15, 1.9, 3.1],
  ]) {
    const Fr = F * k * (0.45 + 0.55 * Math.min(1, r / 3.2));
    const n = vn2(c * Fr + r * rf * 0.7 + off + wq, s * Fr - r * rf * 0.5 + off * 1.7 - wq);
    const rg = 1 - Math.abs(2 * n - 1);
    e += rg * rg * rg * wt;
  }
  return e;
}

// Carve erosion ridges and gullies into the steep slopes of a polar-grid
// terrain (used for the real-volcano scenes)
let ERO_TMP = null;
export function erodeSlopes(tp, cR, cA, NR, NS, amp) {
  const NV = (NR + 1) * NS;
  if (!ERO_TMP || ERO_TMP.length !== NV) ERO_TMP = new Float32Array(NV);
  const d = ERO_TMP;
  d.fill(0);
  for (let i = 1; i < NR; i++) {
    const dr = Math.max(1e-3, cR[(i + 1) * NS] - cR[(i - 1) * NS]);
    for (let j = 0; j < NS; j++) {
      const k = i * NS + j,
        h = tp[k * 3 + 1];
      if (h < 0.15) continue;
      const g = Math.abs(tp[((i + 1) * NS + j) * 3 + 1] - tp[((i - 1) * NS + j) * 3 + 1]) / dr;
      let st = Math.min(1, Math.max(0, (g - 0.25) / 0.5));
      st = st * st * (3 - 2 * st);
      if (st <= 0) continue;
      d[k] = (erosion(cA[k], cR[k]) - 0.33) * amp * st * Math.min(1, h / 1.5);
    }
  }
  for (let k = 0; k < NV; k++) tp[k * 3 + 1] += d[k];
}

// ---------------------------------------------------------------------------
// 3D smoke: instanced puffs shaped like cauliflower (rounded lobes with dark
// creases), lit by the sun and casting shadows. They rise, drift with the
// wind, grow, roll slowly and dissolve. Used for steam, volcanic gas and ash.
// ---------------------------------------------------------------------------
export function puffGeometry(ws, hs) {
  let sd = 11;
  const rr = () => {
    sd = (sd * 16807) % 2147483647;
    return sd / 2147483647;
  };
  const lobes = (n, a0, a1, h0, h1, off) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996 + off + rr() * 0.6;
      out.push([Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a0 + (a1 - a0) * rr()), h0 + (h1 - h0) * rr()]);
    }
    return out;
  };
  const BIG = lobes(13, 0.5, 0.78, 0.15, 0.28, 0),
    SMALL = lobes(34, 0.26, 0.38, 0.035, 0.07, 1.3);
  const cap = (x, y, z, b) => {
    const c = x * b[0] + y * b[1] + z * b[2];
    if (c <= b[3]) return 0;
    const t = (c - b[3]) / (1 - b[3]);
    return b[4] * Math.sqrt(t * (2 - t));
  };
  const g = new THREE.SphereGeometry(1, ws, hs),
    p = g.attributes.position,
    col = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    let big = 0,
      small = 0;
    for (const b of BIG) big = Math.max(big, cap(x, y, z, b));
    for (const b of SMALL) small += cap(x, y, z, b);
    const d = 0.8 + big + small;
    p.setXYZ(i, x * d, y * d, z * d);
    const sh = 0.6 + 0.4 * Math.min(1, (big + small * 0.6) / 0.24);
    col.push(sh, sh, sh);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // smooth shading across the seam and at the poles
  const nA = g.attributes.normal,
    groups = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    let x = 0,
      y = 0,
      z = 0;
    for (const i of ids) {
      x += nA.getX(i);
      y += nA.getY(i);
      z += nA.getZ(i);
    }
    const l = Math.hypot(x, y, z) || 1;
    for (const i of ids) nA.setXYZ(i, x / l, y / l, z / l);
  }
  return g;
}
const PUFF_ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// n puffs in one instanced mesh added to parent. Each puff fades out on its
// own (dissolving like a dust cloud) and can glow when hot.
export function createPuffs(R, parent, n, o) {
  o = o || {};
  const geo = puffGeometry(o.ws || 30, o.hs || 20);
  const fade = new Float32Array(n),
    hot = new Float32Array(n);
  geo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
  geo.setAttribute('aHot', new THREE.InstancedBufferAttribute(hot, 1));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute float aFade;\nattribute float aHot;\nvarying float vFade;\nvarying float vHot;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  // (old puffs shrink away smoothly)\n  transformed *= sqrt(clamp(aFade, 0.0, 1.0));\n  vFade = aFade;\n  vHot = aHot;');
    sh.fragmentShader =
      'varying float vFade;\nvarying float vHot;\n' +
      sh.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\n  if (vFade < 0.01) discard;'
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vHot * vec3(1.0, 0.42, 0.1);');
  };
  mat.customProgramCacheKey = () => 'puff3d';
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  mesh.castShadow = o.shadow !== false;
  mesh.receiveShadow = true;
  const WC = new THREE.Color(1, 1, 1);
  const P = [];
  for (let i = 0; i < n; i++) {
    mesh.setColorAt(i, WC);
    mesh.setMatrixAt(i, PUFF_ZERO);
    P.push({ on: false });
  }
  parent.add(mesh);
  const D = new THREE.Object3D(),
    CC = new THREE.Color();
  let k = 0,
    dirty = true,
    checks = 0;
  // q: x, y, z, vx, vy, vz, s (size), gr (growth per second), L (life),
  // c [r, g, b], lighten (how much paler it gets), rise (buoyant rising
  // speed) and kd (how fast it gets there), hot (glow), flat (squash),
  // um (umbrella height) with ox, oz (column centre), gnd (0: hugs the ground)
  function spawn(q) {
    let p = null;
    for (let t = 0; t < n; t++) {
      const c = P[k];
      k = (k + 1) % n;
      if (!c.on) {
        p = c;
        break;
      }
    }
    if (!p) {
      p = P[k];
      k = (k + 1) % n;
    }
    p.on = true;
    p.t = 0;
    p.x = q.x;
    p.y = q.y;
    p.z = q.z;
    p.vx = q.vx || 0;
    p.vy = q.vy || 0;
    p.vz = q.vz || 0;
    p.s = q.s;
    p.gr = q.gr ?? 0.3;
    p.L = q.L;
    p.r = q.c[0];
    p.g = q.c[1];
    p.b = q.c[2];
    p.lt = q.lighten ?? 0.2;
    p.rise = q.rise ?? 0.5;
    p.kd = q.kd ?? 0.8;
    p.hot = q.hot || 0;
    p.fl = q.flat || 0.9;
    p.um = q.um || 0;
    p.ox = q.ox ?? q.x;
    p.oz = q.oz ?? q.z;
    p.gnd = q.gnd ?? -1;
    p.rx = Math.random() * 6.28;
    p.ry = Math.random() * 6.28;
    p.sp = (Math.random() - 0.5) * 0.8;
    p.ph = Math.random() * 6.28;
    return p;
  }
  function clear() {
    for (let i = 0; i < n; i++) {
      P[i].on = false;
      mesh.setMatrixAt(i, PUFF_ZERO);
    }
    dirty = true;
  }
  // wx, wz: the wind; ground(x, z): ground height for puffs that hug it
  function update(dt, wx, wz, ground) {
    let any = false;
    for (let i = 0; i < n; i++) {
      const p = P[i];
      if (!p.on) continue;
      p.t += dt;
      const u = p.t / p.L;
      if (u >= 1) {
        p.on = false;
        mesh.setMatrixAt(i, PUFF_ZERO);
        continue;
      }
      any = true;
      if (p.gnd >= 0) {
        // a cloud racing over the ground (pyroclastic flow, base surge); it
        // slows down and its ash slowly lifts off
        const dm = Math.max(0, 1 - 0.4 * dt);
        p.vx *= dm;
        p.vz *= dm;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.gnd += (0.08 + 0.2 * Math.max(0, 1 - Math.hypot(p.vx, p.vz))) * dt;
        const gy = ground ? Math.max(0, ground(p.x, p.z)) : 0;
        p.y += (gy + p.s * 0.55 + p.gnd - p.y) * Math.min(1, dt * 6);
      } else {
        // rising: slows to its buoyant speed and drifts with the wind
        p.vy += (p.rise - p.vy) * p.kd * dt;
        p.vx += (wx - p.vx) * 0.35 * dt;
        p.vz += (wz - p.vz) * 0.35 * dt;
        if (p.um && p.y > p.um) {
          // the top of an eruption column spreads out into an umbrella cloud
          const dx = p.x - p.ox,
            dz = p.z - p.oz,
            dl = Math.hypot(dx, dz) + 0.01;
          p.vx += (dx / dl) * 2.2 * dt;
          p.vz += (dz / dl) * 2.2 * dt;
          p.vy *= 1 - 1.6 * dt;
          p.fl += (0.55 - p.fl) * Math.min(1, dt);
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
      p.rx += p.sp * dt;
      p.ry += p.sp * 0.7 * dt;
      // grows out of the vent, swells as it mixes with air, then shrinks a
      // little and thins out at the end
      const e = Math.max(0, (u - 0.6) / 0.4),
        sc = p.s * (1 + p.gr * p.t) * (0.45 + 0.55 * Math.min(1, p.t / 0.35)) * (1 - 0.35 * e) * (1 + 0.05 * Math.sin(p.t * 2.1 + p.ph));
      fade[i] = 1 - e * e * (3 - 2 * e);
      hot[i] = p.hot * Math.max(0, 1 - p.t / 1.2);
      D.position.set(p.x, p.y, p.z);
      // (only a gentle wobble out of level, so flattened puffs, like those of
      // an umbrella cloud or a ground-hugging flow, stay level instead of
      // tumbling like grains)
      D.rotation.set(0.25 * Math.sin(p.rx), p.ry, 0);
      D.scale.set(sc, sc * p.fl, sc);
      D.updateMatrix();
      mesh.setMatrixAt(i, D.matrix);
      const f = 1 + p.lt * u;
      CC.setRGB(Math.min(1, p.r * f), Math.min(1, p.g * f), Math.min(1, p.b * f));
      mesh.setColorAt(i, CC);
    }
    if (any || dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      geo.attributes.aFade.needsUpdate = true;
      geo.attributes.aHot.needsUpdate = true;
      dirty = any;
    }
    // if this device cannot build the puff shader, use plain puffs instead
    if (any && checks < 300) {
      checks++;
      for (const pr of R.info.programs || []) {
        if (pr.cacheKey && pr.cacheKey.indexOf('puff3d') >= 0 && pr.diagnostics && pr.diagnostics.runnable === false) {
          mat.onBeforeCompile = () => {};
          mat.customProgramCacheKey = () => 'puff3d-plain';
          mat.needsUpdate = true;
          checks = 999;
        }
      }
    }
  }
  return { spawn, update, clear, mesh };
}

// ---------------------------------------------------------------------------
// Plinian eruption column (like Pinatubo in 1991), the same as the Plinian
// eruption of the Eruption types island: a jet of hot gas and ash roars out
// of the vent, rises as a billowing column that widens as it mixes with air,
// and high up spreads sideways into a huge umbrella cloud that the wind
// carries away (+x) while curtains of fine ash fall out of it.
// o.n: puffs; o.bound: half width of the ground (the ash curtains stay over it)
// update(dt, e, cam): e: { x, z, y: vent height, h: column height above the
// vent, k: size of everything across } while erupting, or null to stop it;
// cam: the camera's position (the ash curtains face it)
// ---------------------------------------------------------------------------
export function createPlinian(R, parent, o) {
  o = o || {};
  const PLN = o.n || 360,
    bound = o.bound || 20;
  const cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t),
    sm = (t) => t * t * (3 - 2 * t),
    rnd = (a, b) => a + Math.random() * (b - a);
  const geo = puffGeometry(32, 22),
    fade = new Float32Array(PLN),
    hot = new Float32Array(PLN);
  geo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
  geo.setAttribute('aHot', new THREE.InstancedBufferAttribute(hot, 1));
  // (the same look as the other smoke puffs, see createPuffs)
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute float aFade;\nattribute float aHot;\nvarying float vFade;\nvarying float vHot;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  // (old puffs shrink away smoothly)\n  transformed *= sqrt(clamp(aFade, 0.0, 1.0));\n  vFade = aFade;\n  vHot = aHot;');
    sh.fragmentShader =
      'varying float vFade;\nvarying float vHot;\n' +
      sh.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\n  if (vFade < 0.01) discard;'
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vHot * vec3(1.0, 0.42, 0.1);');
  };
  mat.customProgramCacheKey = () => 'puff3d';
  const mesh = new THREE.InstancedMesh(geo, mat, PLN);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const WC = new THREE.Color(1, 1, 1),
    PU = [];
  for (let i = 0; i < PLN; i++) {
    mesh.setColorAt(i, WC);
    mesh.setMatrixAt(i, PUFF_ZERO);
    PU.push({ on: false });
  }
  parent.add(mesh);
  // curtains of fine ash falling out of the umbrella cloud: soft streaks that
  // thin out toward the ground
  const fallTex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 256;
    const x = cv.getContext('2d');
    for (let i = 0; i < 90; i++) {
      const px = 6 + Math.random() * 52,
        w = 1 + Math.random() * 3,
        a = 0.05 + Math.random() * 0.12,
        y1 = Math.random() * 50,
        y2 = 150 + Math.random() * 106;
      const gr = x.createLinearGradient(0, y1, 0, y2);
      gr.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr;
      x.fillRect(px, y1, w, y2 - y1);
    }
    x.globalCompositeOperation = 'destination-in';
    const sg = x.createLinearGradient(0, 0, 64, 0);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(0.3, 'rgba(0,0,0,1)');
    sg.addColorStop(0.7, 'rgba(0,0,0,1)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = sg;
    x.fillRect(0, 0, 64, 256);
    return new THREE.CanvasTexture(cv);
  })();
  const fallGeo = new THREE.PlaneGeometry(1, 1);
  fallGeo.translate(0, -0.5, 0);
  const FALLS = [];
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(
      fallGeo,
      new THREE.MeshBasicMaterial({ map: fallTex, color: 0x8a837a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    );
    m.visible = false;
    parent.add(m);
    FALLS.push({ m, p: null, t: 0, w: 1 });
  }
  const D = new THREE.Object3D(),
    CC = new THREE.Color();
  let K = 0,
    acc = 0,
    dirty = true,
    fallT = 0,
    checks = 0;
  // where the column is (kept while it dies away)
  let ex = 0,
    ez = 0,
    y0 = 0,
    HN = 7.4,
    kk = 1;
  function clear() {
    for (let i = 0; i < PLN; i++) {
      PU[i].on = false;
      mesh.setMatrixAt(i, PUFF_ZERO);
    }
    for (const f of FALLS) {
      f.p = null;
      f.m.visible = false;
    }
    dirty = true;
    acc = 0;
  }
  function update(dt, e, cam) {
    const on = !!e;
    if (!on && !dirty) return;
    if (on) {
      ex = e.x || 0;
      ez = e.z || 0;
      y0 = e.y;
      HN = y0 + (e.h || 7.4);
      kk = e.k || 1;
    }
    const lean = 0.018 * kk;
    // a steady stream of new puffs leaves the vent
    if (on) {
      acc += 32 * dt;
      while (acc >= 1) {
        acc--;
        for (let n = 0; n < PLN; n++) {
          const p = PU[K];
          K = (K + 1) % PLN;
          if (p.on) continue;
          Object.assign(p, {
            on: true,
            um: false,
            t: 0,
            ut: 0,
            UL: 9,
            a: Math.random() * 6.283,
            q: Math.sqrt(Math.random()),
            vy: rnd(6, 7.5),
            s0: rnd(0.45, 0.58) * kk,
            s: 0.4 * kk,
            fl: 0.9,
            x: ex,
            y: y0 + rnd(-0.1, 0.1),
            z: ez,
            r: 0,
            sd: Math.random() * 6.28,
            c: rnd(0.27, 0.32),
            rx: Math.random() * 6.28,
            ry: Math.random() * 6.28,
            spin: rnd(-0.5, 0.5),
          });
          break;
        }
      }
    }
    let any = false;
    for (let i = 0; i < PLN; i++) {
      const p = PU[i];
      if (!p.on) continue;
      if (!on) {
        p.on = false;
        mesh.setMatrixAt(i, PUFF_ZERO);
        continue;
      }
      p.t += dt;
      if (!p.um) {
        // the column: a fast jet first, then a slower buoyant rise. Puffs in
        // the middle rise fastest and overshoot the umbrella as a dome; the
        // column widens with height as it pulls in air and slowly churns
        const h = p.y - y0,
          top = HN + 0.9 * (1 - p.q) - 0.2;
        const vt = (1.5 + 4.8 * Math.exp(-h / 1.3)) * (1.15 - 0.3 * p.q) * sm(cl((top - p.y) / 1.6));
        p.vy += (vt - p.vy) * 2.4 * dt;
        p.y += p.vy * dt;
        p.a += 0.15 * dt;
        p.q = cl(p.q + Math.sin(p.t * 1.4 + p.sd) * 0.12 * dt);
        p.r = p.q * (0.6 + 0.34 * h) * kk;
        p.x = ex + Math.cos(p.a) * p.r + lean * h * h;
        p.z = ez + Math.sin(p.a) * p.r;
        p.s = p.s0 * (1 + 0.3 * h);
        hot[i] = 0.5 * cl(1 - h / 1.4);
        if (p.vy < 0.3 && h > HN - y0 - 2) {
          // it stops rising and joins the umbrella cloud
          p.um = true;
          p.ur = rnd(1.5, 2.4) * (0.55 + 0.6 * p.q) * kk;
          p.su = p.s;
          p.wx = 0;
          p.ud = rnd(-0.25, 0.35) + 0.6 * (1 - p.q);
          p.c += 0.1;
          // about a third of the puffs merge into their neighbours; the rest
          // grow into the big billows of the umbrella
          if (Math.random() < 0.3) p.UL = rnd(1, 1.8);
          else {
            p.UL = rnd(7.5, 9.5);
            p.su = Math.min(p.su, 1.5 * kk);
          }
        }
      } else {
        // the umbrella: spreads out sideways, slows down, sags a little at its
        // edges and drifts downwind (+x)
        p.ut += dt;
        p.ur = Math.max(0.12 * kk, p.ur * Math.exp(-0.25 * dt));
        p.r += p.ur * dt;
        p.wx += 0.3 * kk * dt;
        p.x = ex + Math.cos(p.a) * p.r + lean * (HN - y0) * (HN - y0) + p.wx;
        p.z = ez + Math.sin(p.a) * p.r;
        p.y += (HN + 0.3 + p.ud * (1 - 0.5 * cl(p.r / (6 * kk))) - 0.08 * Math.max(0, p.r - 2.5 * kk) - p.y) * 1.4 * dt;
        p.s = Math.min(2.1 * kk, p.su * (1 + 0.06 * p.ut));
        hot[i] = 0;
        if (p.ut > p.UL) {
          p.on = false;
          mesh.setMatrixAt(i, PUFF_ZERO);
          continue;
        }
      }
      any = true;
      p.rx += p.spin * dt;
      p.ry += p.spin * 0.6 * dt;
      p.fl += ((p.um ? 0.5 : 0.9) - p.fl) * Math.min(1, 1.5 * dt);
      // grows out of the vent; at the end shrinks into its neighbours while
      // thinning out
      const fo = Math.min(3, p.UL * 0.6),
        ee = p.um ? sm(cl((p.ut - (p.UL - fo)) / fo)) : 0,
        mg = p.UL < 3;
      const sc = p.s * (0.6 + 0.4 * sm(cl(p.t / 0.3))) * (1 - (mg ? 0.85 : 0.45) * ee) * (1 + 0.05 * Math.sin(p.t * 2.3 + p.sd));
      fade[i] = mg ? 1 : 1 - sm(cl((ee - 0.35) / 0.65));
      D.position.set(p.x, p.y, p.z);
      D.rotation.set(p.rx * 0.3, p.ry, 0);
      D.scale.set(sc, sc * p.fl, sc);
      D.updateMatrix();
      mesh.setMatrixAt(i, D.matrix);
      // dark ash low down, paler higher up
      const c = Math.min(1, p.c + 0.02 * (p.y - y0));
      CC.setRGB(c * 1.02, c, c * 0.95);
      mesh.setColorAt(i, CC);
    }
    if (any || dirty) {
      mesh.instanceMatrix.needsUpdate = true;
      geo.attributes.aFade.needsUpdate = true;
      geo.attributes.aHot.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      dirty = any;
    }
    // hang a curtain of falling ash under one of the big umbrella billows
    fallT -= dt;
    if (on && fallT <= 0) {
      fallT = rnd(0.5, 0.9);
      const f = FALLS.find((q) => !q.p);
      if (f) {
        for (let tries = 0; tries < 16; tries++) {
          const p = PU[(Math.random() * PLN) | 0];
          if (p.on && p.um && p.UL > 5 && p.r > 2 * kk && Math.abs(p.x) < bound - 2 * kk && Math.abs(p.z) < bound - 2 * kk && p.ut > 0.8 && p.ut < p.UL - 3.5 && !FALLS.some((q) => q.p === p)) {
            f.p = p;
            f.t = 0;
            f.w = rnd(1.1, 1.6);
            f.m.visible = true;
            break;
          }
        }
      }
    }
    for (const f of FALLS) {
      const p = f.p;
      if (!p) continue;
      if (!on || !p.on || !p.um) {
        f.p = null;
        f.m.visible = false;
        continue;
      }
      f.t += dt;
      const fo = Math.min(3, p.UL * 0.6),
        ee = sm(cl((p.ut - (p.UL - fo)) / fo)),
        top = p.y - p.s * 0.3;
      f.m.position.set(p.x, top, p.z);
      if (cam) f.m.rotation.y = Math.atan2(cam.x - p.x, cam.z - p.z);
      f.m.scale.set(f.w * p.s * 1.6, top + 0.2, 1);
      f.m.material.opacity = 0.55 * sm(cl(f.t / 1.5)) * (1 - ee);
    }
    // if this device cannot build the puff shader, use plain puffs instead
    if (any && checks < 300) {
      checks++;
      for (const pr of R.info.programs || []) {
        if (pr.cacheKey && pr.cacheKey.indexOf('puff3d') >= 0 && pr.diagnostics && pr.diagnostics.runnable === false) {
          mat.onBeforeCompile = () => {};
          mat.customProgramCacheKey = () => 'puff3d-plain';
          mat.needsUpdate = true;
          checks = 999;
        }
      }
    }
  }
  return { update, clear, mesh };
}

// Non-repeating mottled colour across a terrain: light and dark patches of
// several sizes, so the ground never shows a repeating pattern
export function mottle(tp, tc, amt) {
  const n = tc.length / 3;
  for (let k = 0; k < n; k++) {
    const x = tp[k * 3],
      z = tp[k * 3 + 2];
    const v =
      (vn2(x * 0.9 + 13.1, z * 0.9 - 4.7) - 0.5) * 0.6 +
      (vn2(x * 2.7 - 2.3, z * 2.7 + 9.1) - 0.5) * 0.4 +
      (vn2(x * 7.9 + 5.5, z * 7.9 + 1.3) - 0.5) * 0.3;
    const f = 1 + amt * v;
    tc[k * 3] *= f;
    tc[k * 3 + 1] *= f;
    tc[k * 3 + 2] *= f;
  }
}

// Size of the shadow picture: finer on tablets and computers
export function shadowSize(R) {
  // (softer edges and half the work compared with sharper maps)
  const big = R.capabilities.maxTextureSize >= 8192 && Math.min(window.screen.width, window.screen.height) >= 700;
  return big ? 2048 : 1024;
}

// ---------------------------------------------------------------------------
// Diorama look: the scene sits on a square block of the Earth resting on a
// white table, lit by a fixed lamp from the upper right of the starting view.
// Its soft shadow falls on the table to the left and back of the block.

// Direction to the key light, for a starting view from azimuth az
export function dioramaLight(az) {
  const lr = 0.92,
    lf = 0.1,
    le = 0.7;
  const hx = lr * Math.cos(az) + lf * Math.sin(az),
    hz = -lr * Math.sin(az) + lf * Math.cos(az),
    hl = Math.hypot(hx, hz);
  return new THREE.Vector3((hx / hl) * Math.cos(le), Math.sin(le), (hz / hl) * Math.cos(le));
}

// Starting camera that shows the whole block (half width hw, from bot up to
// the top of the block at 0, with room up to top for eruption clouds) from a
// corner (azimuth az, elevation el) for this screen shape
export function fitDiorama(aspect, fov, hw, bot, top, az, el, L) {
  const tv = Math.tan((fov * Math.PI) / 360),
    th = tv * aspect,
    ty = (bot + top) / 2;
  const f = [-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)],
    r = [Math.cos(az), 0, -Math.sin(az)],
    u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  // a little of the shadow on the table is kept in view too
  const sx = (L.x / L.y) * bot * 0.35,
    sz = (L.z / L.y) * bot * 0.35;
  const pts = [[0, top, 0]];
  for (const x of [-hw, hw])
    for (const z of [-hw, hw]) {
      pts.push([x, bot, z], [x, 0, z], [x + sx, bot, z + sz]);
    }
  let D = 0;
  for (const P of pts) {
    const q = [P[0], P[1] - ty, P[2]],
      px = q[0] * r[0] + q[1] * r[1] + q[2] * r[2],
      py = q[0] * u[0] + q[1] * u[1] + q[2] * u[2],
      pz = q[0] * f[0] + q[1] * f[1] + q[2] * f[2];
    D = Math.max(D, Math.abs(px) / th - pz, Math.abs(py) / tv - pz);
  }
  D *= 1.05;
  return { D, target: new THREE.Vector3(0, ty, 0), pos: new THREE.Vector3(-f[0] * D, ty - f[1] * D, -f[2] * D) };
}

// Sides of the block: layers of the Earth with wavy, uneven boundaries
// (seabed sand, mud, bands of sediment, old lava flows and bedrock), with
// grain, pebbles, stones and cracks. vW: the point's position in the world.
export const EARTH_VERT = `varying vec3 vW;
void main() {
  vW = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const EARTH_FRAG = `uniform float uShade;
uniform float uBot;
varying vec3 vW;
float wh(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float wn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1.0, 0.0)), f.x), mix(wh(i + vec2(0.0, 1.0)), wh(i + vec2(1.0, 1.0)), f.x), f.y);
}
float wf(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * wn(p);
    p = p * 2.03 + vec2(17.1, 9.3);
    a *= 0.5;
  }
  return s;
}
// pebbles and stones scattered through a layer
float stones(vec2 q, float cell, float rmin, float rmax, float dens, out float rim) {
  vec2 g = floor(q / cell);
  float m = 0.0;
  rim = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = g + vec2(float(i), float(j));
      if (wh(c + 3.1) > dens) continue;
      vec2 ctr = (c + vec2(wh(c + 7.7), wh(c + 1.9))) * cell;
      float r = mix(rmin, rmax, wh(c + 5.3));
      vec2 d = (q - ctr) / vec2(r * (0.8 + 0.5 * wh(c + 9.1)), r);
      float l = length(d) + 0.25 * (wn(q * 18.0 + c) - 0.5);
      m = max(m, 1.0 - smoothstep(0.85, 1.0, l));
      rim = max(rim, smoothstep(0.55, 1.0, l) * (1.0 - smoothstep(1.0, 1.25, l)) * step(0.0, d.y));
    }
  return m;
}
void main() {
  float y = vW.y;
  // position along the side, the same on both faces at each corner
  float u = vW.x + vW.z;
  vec2 q = vec2(u, y);
  // wavy, uneven boundaries between the layers
  float b1 = -1.22 + 0.16 * (wf(vec2(u * 0.35, 1.3)) - 0.5);
  float b2 = -1.95 + 0.4 * (wf(vec2(u * 0.21, 4.1)) - 0.5);
  float b3 = -4.3 + 1.1 * (wf(vec2(u * 0.11, 7.7)) - 0.5) + 0.25 * (wf(vec2(u * 0.6, 2.2)) - 0.5);
  float b4 = -7.3 + 1.4 * (wf(vec2(u * 0.08, 2.9)) - 0.5) + 0.3 * (wf(vec2(u * 0.5, 6.6)) - 0.5);
  float grain = 0.86 + 0.18 * wn(q * vec2(40.0, 52.0)) + 0.1 * (wn(q * vec2(9.0, 14.0)) - 0.5);
  float mott = wf(q * vec2(0.9, 1.6) + 3.0);
  vec3 col;
  float rim = 0.0;
  if (y > b1) {
    // sand and shell grit on the seabed
    col = mix(vec3(0.6, 0.53, 0.4), vec3(0.7, 0.63, 0.49), mott);
    float st = stones(q, 0.22, 0.02, 0.045, 0.35, rim);
    col = mix(col, vec3(0.82, 0.78, 0.7), st * 0.7);
  } else if (y > b2) {
    // dark mud and silt
    col = mix(vec3(0.33, 0.27, 0.21), vec3(0.44, 0.36, 0.27), mott);
    col *= 0.9 + 0.2 * wn(vec2(u * 2.0, y * 30.0));
  } else if (y > b3) {
    // layers of sediment, pressed into thin bands that bend and pinch out
    float bw = (y - b2) * 3.4 + 0.9 * (wf(vec2(u * 0.3, y * 0.5 + 9.0)) - 0.5) + 0.25 * (wn(vec2(u * 2.5, y)) - 0.5);
    float id = floor(bw), fb = fract(bw), r = wh(vec2(id, 4.0));
    col = r < 0.33 ? vec3(0.58, 0.47, 0.34) : (r < 0.66 ? vec3(0.45, 0.36, 0.27) : vec3(0.66, 0.57, 0.43));
    col *= 0.85 + 0.25 * mott;
    col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.06, fb)) - 0.15 * (1.0 - smoothstep(0.0, 0.18, fb));
    float st = stones(q + vec2(5.0, 0.0), 0.35, 0.03, 0.09, 0.3, rim);
    col = mix(col, vec3(0.5, 0.47, 0.43) * (0.8 + 0.4 * wn(q * 30.0)), st);
  } else if (y > b4) {
    // old lava flows: dark rock with gas holes and cracks
    col = mix(vec3(0.31, 0.27, 0.23), vec3(0.42, 0.36, 0.3), mott);
    float vs = wn(q * vec2(26.0, 30.0));
    col *= 1.0 - 0.35 * smoothstep(0.78, 0.86, vs);
    float fl = (y - b4) / max(0.5, b3 - b4);
    float sub = fract(fl * 3.0 + 0.4 * (wf(vec2(u * 0.4, 1.0)) - 0.5));
    col *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.05, sub));
    float st = stones(q + vec2(11.0, 3.0), 0.6, 0.08, 0.2, 0.35, rim);
    col = mix(col, vec3(0.46, 0.41, 0.36) * (0.8 + 0.4 * wn(q * 20.0)), st * 0.8);
  } else {
    // deep bedrock: dark, blocky and fractured
    col = mix(vec3(0.27, 0.22, 0.18), vec3(0.37, 0.3, 0.24), mott);
    col *= 1.0 - 0.18 * (1.0 - smoothstep(uBot + 0.3, b4 - 0.5, y));
    float st = stones(q + vec2(2.0, 8.0), 0.9, 0.15, 0.35, 0.45, rim);
    col = mix(col, vec3(0.4, 0.34, 0.28) * (0.8 + 0.4 * wn(q * 12.0)), st * 0.7);
  }
  col *= grain;
  // dark seams along the boundaries
  float seam = min(min(abs(y - b1), abs(y - b2)), min(abs(y - b3), abs(y - b4)));
  col *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.05, seam));
  // fine cracks running down through the rock
  float ck = abs(wf(vec2(u * 1.3, y * 0.35)) - 0.5);
  col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.012, ck)) * smoothstep(b3 + 0.5, b3 - 0.5, y);
  // small shadow under each stone
  col *= 1.0 - 0.3 * rim;
  // a little darker toward the bottom of the block
  col *= 1.0 - 0.2 * (1.0 - smoothstep(uBot, uBot + 1.2, y));
  gl_FragColor = vec4(col * uShade, 1.0);
}
`;

// The block's soft shadow on the table, worked out for every point from
// where the lamp is (uL: direction to the lamp), so it can move with it
// Land blocks: grass and soil follow the ground along the edge (vG: ground
// height there), then the same rock layers as the island block below
export const LAND_VERT = `attribute float aG;
varying vec3 vW;
varying float vG;
void main() {
  vW = position;
  vG = aG;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const LAND_FRAG = EARTH_FRAG.slice(0, EARTH_FRAG.indexOf('void main() {')) + `varying float vG;
void main() {
  float y = vW.y, g = vG, d = g - y;
  // position along the side, the same on both faces at each corner
  float u = vW.x + vW.z;
  vec2 q = vec2(u, y);
  float land = step(0.03, g);
  float grain = 0.86 + 0.18 * wn(q * vec2(40.0, 52.0)) + 0.1 * (wn(q * vec2(9.0, 14.0)) - 0.5);
  float mott = wf(q * vec2(0.9, 1.6) + 3.0);
  // soil follows the ground; the rock layers below are roughly level but
  // wavy and uneven
  float s1 = 0.1 + 0.035 * (wn(vec2(u * 9.0, 2.0)) - 0.5);
  float s2 = 0.42 + 0.14 * (wf(vec2(u * 0.5, 1.7)) - 0.5);
  float s3 = 1.3 + 0.4 * (wf(vec2(u * 0.25, 5.3)) - 0.5);
  float b3 = -2.9 + 0.9 * (wf(vec2(u * 0.11, 7.7)) - 0.5) + 0.25 * (wf(vec2(u * 0.6, 2.2)) - 0.5);
  float b4 = -4.8 + 1.1 * (wf(vec2(u * 0.08, 2.9)) - 0.5) + 0.3 * (wf(vec2(u * 0.5, 6.6)) - 0.5);
  vec3 col;
  float rim = 0.0, seam = 9.0;
  if (land > 0.5 && d < s1) {
    // grass, overhanging the edge a little
    col = mix(vec3(0.22, 0.4, 0.15), vec3(0.36, 0.56, 0.22), wn(vec2(u * 45.0, y * 70.0)));
    col *= 0.85 + 0.3 * smoothstep(0.0, s1, s1 - d);
  } else if (land > 0.5 && d < s2) {
    // dark topsoil with roots
    col = mix(vec3(0.19, 0.13, 0.09), vec3(0.29, 0.2, 0.13), mott);
    float root = 1.0 - smoothstep(0.0, 0.035, abs(wf(vec2(u * 3.0 + y * 2.0, y * 1.2)) - 0.5));
    col = mix(col, vec3(0.46, 0.36, 0.25), root * 0.55 * (1.0 - smoothstep(s1, s2, d)));
    seam = abs(d - s2);
  } else if (land < 0.5 && d < 0.32) {
    // sand and mud under the water
    col = mix(vec3(0.6, 0.53, 0.4), vec3(0.7, 0.63, 0.49), mott);
    float st = stones(q, 0.22, 0.02, 0.045, 0.35, rim);
    col = mix(col, vec3(0.82, 0.78, 0.7), st * 0.7);
    seam = abs(d - 0.32);
  } else if (d < s3) {
    // subsoil: lighter, reddish-brown clay with pebbles
    col = mix(vec3(0.44, 0.3, 0.19), vec3(0.56, 0.41, 0.26), mott);
    float st = stones(q + vec2(3.0, 1.0), 0.3, 0.03, 0.08, 0.4, rim);
    col = mix(col, vec3(0.55, 0.5, 0.45) * (0.8 + 0.4 * wn(q * 30.0)), st);
    seam = abs(d - s3);
  } else if (y > b3) {
    // layers of sediment, pressed into thin bands that bend and pinch out
    float bw = (y - b3) * 3.4 + 0.9 * (wf(vec2(u * 0.3, y * 0.5 + 9.0)) - 0.5) + 0.25 * (wn(vec2(u * 2.5, y)) - 0.5);
    float id = floor(bw), fb = fract(bw), r = wh(vec2(id, 4.0));
    col = r < 0.33 ? vec3(0.58, 0.47, 0.34) : (r < 0.66 ? vec3(0.45, 0.36, 0.27) : vec3(0.66, 0.57, 0.43));
    col *= 0.85 + 0.25 * mott;
    col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.06, fb)) - 0.15 * (1.0 - smoothstep(0.0, 0.18, fb));
    float st = stones(q + vec2(5.0, 0.0), 0.35, 0.03, 0.09, 0.3, rim);
    col = mix(col, vec3(0.5, 0.47, 0.43) * (0.8 + 0.4 * wn(q * 30.0)), st);
    seam = abs(y - b3);
  } else if (y > b4) {
    // old lava flows: dark rock with gas holes and cracks
    col = mix(vec3(0.31, 0.27, 0.23), vec3(0.42, 0.36, 0.3), mott);
    float vs = wn(q * vec2(26.0, 30.0));
    col *= 1.0 - 0.35 * smoothstep(0.78, 0.86, vs);
    float fl = (y - b4) / max(0.5, b3 - b4);
    float sub = fract(fl * 3.0 + 0.4 * (wf(vec2(u * 0.4, 1.0)) - 0.5));
    col *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.05, sub));
    float st = stones(q + vec2(11.0, 3.0), 0.6, 0.08, 0.2, 0.35, rim);
    col = mix(col, vec3(0.46, 0.41, 0.36) * (0.8 + 0.4 * wn(q * 20.0)), st * 0.8);
    seam = abs(y - b4);
  } else {
    // deep bedrock: dark, blocky and fractured
    col = mix(vec3(0.27, 0.22, 0.18), vec3(0.37, 0.3, 0.24), mott);
    col *= 1.0 - 0.18 * (1.0 - smoothstep(uBot + 0.3, b4 - 0.5, y));
    float st = stones(q + vec2(2.0, 8.0), 0.9, 0.15, 0.35, 0.45, rim);
    col = mix(col, vec3(0.4, 0.34, 0.28) * (0.8 + 0.4 * wn(q * 12.0)), st * 0.7);
  }
  col *= grain;
  // dark seams along the boundaries
  col *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.05, seam));
  // fine cracks running down through the rock
  float ck = abs(wf(vec2(u * 1.3, y * 0.35)) - 0.5);
  col *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.012, ck)) * step(s3, d);
  col *= 1.0 - 0.3 * rim;
  // a little darker toward the bottom of the block
  col *= 1.0 - 0.2 * (1.0 - smoothstep(uBot, uBot + 1.2, y));
  gl_FragColor = vec4(col * uShade, 1.0);
}
`;

// Shadow of everything on top of the block, read from the lamp's shadow map
// and turned into a soft shape on the table. Each frame the depth map is
// boiled down to "how much is covered here" and "how far above the table
// the cover is", then blurred twice, so the table can pick a soft or sharp
// edge depending on how high the thing casting it stands.
const OCC_FRAG = `uniform sampler2D uMap;
uniform vec2 uTx;
uniform vec3 uPl;
uniform float uDR;
uniform float uTop;
uniform float uLy;
uniform float uBot;
uniform float uK;
varying vec2 vUv;
#include <packing>
void main() {
  // 8 x 8 depth samples: covered by something standing above the top of
  // the block (the block itself is drawn by the shader below), how far above
  // the table it is (measured along the light), and the highest of them
  float o = 0.0, g = 0.0, hm = -1.0;
  for (int j = 0; j < 8; j++) {
    for (int i = 0; i < 8; i++) {
      vec2 p = vUv + (vec2(float(i), float(j)) - 3.5) * uTx;
      float md = unpackRGBAToDepth(texture2D(uMap, p));
      float d = (dot(uPl, vec3(p, 1.0)) - md) * uDR;
      if (md < 0.999 && d > uTop) {
        o += 1.0;
        g += min(d, 99.0);
        hm = max(hm, d * uLy + uBot);
      }
    }
  }
  // how far down (in texels) the curtain under it reaches: its height above
  // the top of the block; 55 means nothing here
  float m = hm >= 0.0 ? -min(floor(hm * uK + 0.5), 200.0) : 55.0;
  gl_FragColor = vec4(o / 64.0, g / 6400.0, (m + 200.0) / 255.0, 1.0);
}
`;

// Hang a curtain under everything on top of the block, down to the block's
// top, so all their shadows join the block's shadow as one: straight down
// in the world is straight down in the lamp's picture, so each pass lets the
// curtains reach twice as far down the picture as the one before.
const SPREAD_FRAG = `uniform sampler2D uT;
uniform float uS;
uniform float uN;
varying vec2 vUv;
float dec(float b) {
  return floor(b * 255.0 + 0.5) - 200.0;
}
void main() {
  vec4 a = texture2D(uT, vUv);
  float m = dec(a.b);
  vec2 q = vUv + vec2(0.0, uS / uN);
  if (q.y < 1.0) m = min(m, min(dec(texture2D(uT, q).b) + uS, 55.0));
  gl_FragColor = vec4(a.rg, (m + 200.0) / 255.0, 1.0);
}
`;

const JOIN_FRAG = `uniform sampler2D uT;
uniform float uK;
uniform float uLy;
uniform float uBot;
varying vec2 vUv;
void main() {
  vec4 a = texture2D(uT, vUv);
  float m = floor(a.b * 255.0 + 0.5) - 200.0;
  if (m <= 0.0) {
    // under something on top: covered by its curtain, which stands this
    // high above the table here
    float d = min((-m / uK - uBot) / max(uLy, 0.2), 99.0);
    a.g += (1.0 - a.r) * d / 100.0;
    a.r = 1.0;
  }
  gl_FragColor = vec4(a.rg, 0.0, 1.0);
}
`;

const DOWN_FRAG = `uniform sampler2D uT;
uniform vec2 uD;
varying vec2 vUv;
void main() {
  gl_FragColor = 0.25 * (texture2D(uT, vUv - uD) + texture2D(uT, vUv + uD) + texture2D(uT, vUv + vec2(uD.x, -uD.y)) + texture2D(uT, vUv + vec2(-uD.x, uD.y)));
}
`;

const BLUR_FRAG = `uniform sampler2D uT;
uniform vec2 uD;
varying vec2 vUv;
void main() {
  vec4 s = texture2D(uT, vUv) * 0.2270270270;
  s += (texture2D(uT, vUv + uD * 1.3846153846) + texture2D(uT, vUv - uD * 1.3846153846)) * 0.3162162162;
  s += (texture2D(uT, vUv + uD * 3.2307692308) + texture2D(uT, vUv - uD * 3.2307692308)) * 0.0702702703;
  gl_FragColor = s;
}
`;

const QUAD_VERT = 'varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}\n';

const TABLE_VERT = 'varying vec2 vXZ;\nvarying vec3 vP;\nvoid main() {\n  vXZ = position.xz;\n  vec4 w = modelMatrix * vec4(position, 1.0);\n  vP = w.xyz;\n  gl_Position = projectionMatrix * viewMatrix * w;\n}\n';

const SHADOW_FRAG = `uniform vec3 uL;
uniform vec2 uC;
uniform vec2 uB;
uniform float uHB;
uniform sampler2D uO1;
uniform sampler2D uO2;
uniform mat4 uSM;
uniform vec2 uS;
uniform vec2 uR;
uniform float uOn;
varying vec2 vXZ;
varying vec3 vP;
float sdBox(vec2 p, vec2 b) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
// smooth (cubic B-spline) lookup, so the soft shadows have no creases
vec4 cubicW(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x;
  return vec4(x, y, z, 6.0 - x - y - z) / 6.0;
}
vec4 smoothTex(sampler2D t, vec2 uv, float res) {
  vec2 st = uv * res - 0.5, f = fract(st);
  st -= f;
  vec4 xc = cubicW(f.x), yc = cubicW(f.y);
  vec4 c = st.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = (c + vec4(xc.yw, yc.yw) / s) / res;
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(texture2D(t, o.yw), texture2D(t, o.xw), sx), mix(texture2D(t, o.yz), texture2D(t, o.xz), sx), sy);
}
void main() {
  // The block's shadow on the table: the outline of its base swept toward
  // the side away from the lamp. Find the nearest point of that sweep
  // (t: 0 at the base of the block .. 1 at its top edge).
  vec2 p = vXZ - uC, o = uL.xz / max(0.2, uL.y) * uHB;
  float lo = 0.0, hi = 1.0;
  for (int i = 0; i < 16; i++) {
    float m1 = lo + (hi - lo) / 3.0, m2 = hi - (hi - lo) / 3.0;
    if (sdBox(p + o * m1, uB) < sdBox(p + o * m2, uB)) hi = m2;
    else lo = m1;
  }
  float t = 0.5 * (lo + hi), d = sdBox(p + o * t, uB);
  // the edge is crisp near the block and softer further out (judged by the
  // distance from the block, which stays steady while the block is turned)
  float c = max(0.0, sdBox(p, uB));
  float s = 0.15 + 2.6 * clamp(c / max(1.0, length(o)), 0.0, 1.0);
  float cover = 1.0 - smoothstep(-s, s, d);
  // Shadows of what stands on top of the block (volcano, trees, smoke),
  // from the lamp's shadow map. Their edge softens with the height of the
  // thing casting them, the same way the block's own edge does.
  if (uOn > 0.5) {
    vec2 uv = (uSM * vec4(vP, 1.0)).xy, e = min(uv, 1.0 - uv);
    float edge = smoothstep(0.0, 0.04, min(e.x, e.y));
    if (edge > 0.0) {
      vec4 t1 = smoothTex(uO1, uv, uR.x), t2 = smoothTex(uO2, uv, uR.y);
      // how far above the table the thing casting it stands (never less
      // than the top of the block, which everything stands on)
      float top = uHB / max(0.2, uL.y);
      float h = max(top, 100.0 * mix(t2.g / max(t2.r, 1e-3), t1.g / max(t1.r, 1e-3), smoothstep(0.1, 0.5, t1.r)));
      float m = mix(t1.r, t2.r, clamp((0.05 + 0.04 * h - uS.x) / (uS.y - uS.x), 0.0, 1.0));
      // smoke and ash high above the block are see-through: lighter shadow
      m *= 1.0 - 0.35 * smoothstep(14.0, 36.0, h - top);
      // one shadow: where the block's shadow fades out at its edge and a
      // shadow from the top carries on, the two add up, so there is no gap
      // between them (inside the block's shadow nothing changes)
      cover = min(1.0, cover + m * edge);
    }
  }
  // darkest close to the block, lighter further away
  float v = (0.42 + 0.45 * exp(-c * 0.28)) * cover;
  // a dark contact line where the block meets the table
  v = 1.0 - (1.0 - v) * (1.0 - 0.55 * exp(-c * 4.0));
  // a touch of grain so the soft gradient shows no steps
  v += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(0.2, 0.17, 0.14, clamp(v, 0.0, 1.0));
}
`;

// Waves on the water. One clock for all of them (WAVE_T, in seconds).
export const WAVE_T = { value: 0 };
// Noise with its slope, and the slow swell that lifts and lowers the whole
// sea surface (also used by the sides of the block and the cut face, whose
// top edge rises and falls with it)
export const SWELL_GLSL = `// gradient noise with its slope, for the waves
float wvh(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
vec2 wvg(vec2 i) {
  float a = 6.2831853 * wvh(i);
  return vec2(cos(a), sin(a));
}
vec3 wvn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = wvg(i), gb = wvg(i + vec2(1.0, 0.0)), gc = wvg(i + vec2(0.0, 1.0)), gd = wvg(i + vec2(1.0, 1.0));
  float va = dot(ga, f), vb = dot(gb, f - vec2(1.0, 0.0)), vc = dot(gc, f - vec2(0.0, 1.0)), vd = dot(gd, f - vec2(1.0, 1.0));
  float k = va - vb - vc + vd;
  return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va));
}
// The slow swell that lifts and lowers the whole sea surface (so it is seen
// rising and falling at the edges of the block too): calmer near the middle,
// bigger out toward the edges. Returns the slope (xy) and the height (z).
vec3 swell(vec2 p, float t) {
  float A = mix(0.05, 0.2, smoothstep(11.0, 19.0, length(p)));
  vec3 a = wvn(p * 0.3 + vec2(t * 0.12, t * 0.05));
  vec2 q = vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) * 0.55;
  vec3 b = wvn(q + vec2(-t * 0.15, t * 0.1) + 7.3);
  vec2 gb = vec2(0.8 * b.y + 0.6 * b.z, -0.6 * b.y + 0.8 * b.z) * 0.55;
  return A * vec3(a.yz * 0.3 + 0.5 * gb, a.x + 0.5 * b.x);
}
`;
// Colour of the sea by how deep it is: light, clear blue-green in the
// shallows, a deeper blue further down, and dark navy in the deep sea, where
// little sunlight gets through (k: 0 at the surface .. 1 very deep; from the
// depth d, k = 1 - exp(-d / E), see seaDepth and swellSide)
export const SEA_GLSL = `vec3 seaTint(float k) {
  vec3 c = mix(vec3(0.36, 0.82, 0.78), vec3(0.08, 0.52, 0.66), smoothstep(0.0, 0.5, k));
  return mix(c, vec3(0.02, 0.14, 0.3), smoothstep(0.4, 1.0, k));
}
// how see-through the water is: clear in the shallows, hardly at all where deep
float seaAlpha(float k) {
  return mix(0.3, 0.92, smoothstep(0.0, 0.95, k));
}
`;
// Random waves and ripples: layers of noise of different sizes, each turned
// and drifting its own way, rougher in some patches than others, so no two
// places look the same and nothing repeats
const WAVE_GLSL = `// Random waves: several layers of noise of different sizes, each turned a
// different way and drifting in its own direction, rougher in some patches
// of the sea than in others. Returns the slope (xy) and the height (z).
vec3 waves(vec2 p, float t) {
  vec2 pw = p + 1.6 * vec2(wvn(p * 0.12 + vec2(3.1, 7.7) + t * 0.02).x, wvn(p * 0.12 + vec2(11.3, 1.9) - t * 0.02).x);
  vec2 g = vec2(0.0);
  float h = 0.0, amp = 1.0, fr = 0.55;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.93 + 0.4;
    vec2 cs = vec2(cos(a), sin(a));
    vec2 r = vec2(cs.x * pw.x - cs.y * pw.y, cs.y * pw.x + cs.x * pw.y);
    vec2 drift = vec2(cos(a * 1.7 + 1.0), sin(a * 1.7 + 1.0)) * t * (0.25 + 0.1 * float(i));
    vec2 sc = vec2(fr, fr * 1.5);
    vec3 n = wvn(r * sc + drift + float(i) * 17.3);
    vec2 dq = n.yz * sc;
    g += amp * vec2(cs.x * dq.x + cs.y * dq.y, -cs.y * dq.x + cs.x * dq.y);
    h += amp * n.x;
    amp *= 0.5;
    fr *= 1.95;
  }
  // calmer and choppier patches
  float m = 0.35 + 0.95 * smoothstep(-0.3, 0.3, wvn(p * 0.07 + vec2(5.0, 2.0) + t * 0.015).x);
  return vec3(g * m, h * m);
}
`;
// The same waves from a ready-made picture of noise (see noiseTile in lux.ts):
// quicker, and far waves blur together smoothly instead of sparkling
const TILE_WAVES = `uniform sampler2D uTile;
vec3 wvTile(vec2 p) {
  vec4 t = texture2D(uTile, p * 0.125);
  return vec3((t.r - 0.5) * 2.0, (t.gb - 0.5) * 6.0);
}
vec3 waves(vec2 p, float t) {
  vec2 pw = p + 1.6 * (texture2D(uTile, p * 0.012 + t * 0.002).rb - 0.5);
  const vec2 ca = vec2(0.92, 0.39), cb = vec2(-0.69, 0.72);
  vec2 sa = vec2(0.5, 0.8), sb = vec2(1.15, 1.5);
  vec3 a = wvTile(vec2(ca.x * pw.x - ca.y * pw.y, ca.y * pw.x + ca.x * pw.y) * sa + vec2(0.23, 0.1) * t);
  vec3 b = wvTile(vec2(cb.x * pw.x - cb.y * pw.y, cb.y * pw.x + cb.x * pw.y) * sb + vec2(-0.16, 0.3) * t + 3.7);
  vec2 da = a.yz * sa, db = b.yz * sb;
  vec2 g = vec2(ca.x * da.x + ca.y * da.y, -ca.y * da.x + ca.x * da.y) + 0.42 * vec2(cb.x * db.x + cb.y * db.y, -cb.y * db.x + cb.x * db.y);
  float m = 0.35 + 0.95 * smoothstep(0.35, 0.65, texture2D(uTile, p * 0.009 + t * 0.0015 + 0.4).r);
  return vec3(g * m * 0.9, (a.x + 0.4 * b.x) * m);
}
`;
// The island's shore, for waves breaking on it (see waterWaves)
const SHORE_GLSL = `uniform sampler2D uShore;
// Waves rolling in to the island's shore. The shore is split into stretches,
// each with its own short waves arriving at random times, so the waves come
// in one by one, here and there, never as one long line around the island.
// Each wave is a short crescent that steepens near the shore and breaks into
// white foam. Returns x: foam (0..1), y: slope across the shore, z: swell.
vec3 shoreWaves(vec2 p, float t) {
  float r = length(p);
  float a01 = atan(p.y, p.x) / 6.2831853 + 0.5;
  float d = r - (8.0 + 5.0 * texture2D(uShore, vec2(a01, 0.5)).r - 0.26);
  if (d > 5.0 || d < -0.4) return vec3(0.0);
  float N = 14.0, P = 3.4, v = 0.75, D0 = 4.3;
  float u = a01 * N;
  float foam = 0.0, sl = 0.0, sw = 0.0;
  for (int li = -1; li <= 1; li++) {
    float l = floor(u) + float(li), lid = mod(l, N);
    // each stretch of shore keeps its own time
    float lt = t + 41.0 * wvh(vec2(lid, 1.3));
    float k0 = floor((lt - (D0 - d) / v) / P);
    for (int j = -2; j <= 1; j++) {
      float k = k0 + float(j);
      vec2 kk = vec2(k, lid);
      float r1 = wvh(kk + 3.7), r2 = wvh(kk + 8.1), r3 = wvh(kk + 5.9), r4 = wvh(kk + 2.3);
      float age = lt - (k + 0.1 + 0.8 * r1) * P;
      if (age < 0.0) continue;
      // where along the shore it comes in, and how long it is
      float du = u - (l + 0.5 + 0.6 * (r3 - 0.5)), hw = 0.24 + 0.2 * r4;
      float m = 1.0 - smoothstep(hw * 0.35, hw, abs(du));
      if (m <= 0.0) continue;
      float str = (0.45 + 0.55 * r2) * m;
      // a short crescent: its ends trail behind the middle
      float e = du / hw;
      float pos = D0 - v * age + 0.5 * e * e;
      if (pos < -2.4) continue;
      float x = d - pos;
      float grow = smoothstep(D0, D0 - 1.4, pos) * (1.0 - smoothstep(0.3, -0.5, pos));
      float front = exp(-x * x / 0.03), back = exp(-x / 0.45);
      float c = x < 0.0 ? front : back;
      float dc = x < 0.0 ? -2.0 * x / 0.03 * front : -back / 0.45;
      sw += c * str * grow;
      sl += dc * str * grow;
      // breaking: white water on the crest and a fading trail of foam behind it
      float brk = smoothstep(2.4, 0.9, pos);
      float trail = x < 0.0 ? exp(-x * x / 0.006) : exp(-x / (0.2 + 0.6 * brk));
      float fade = 1.0 - smoothstep(0.0, 2.4, -pos);
      foam += 1.8 * str * brk * trail * fade;
    }
  }
  // patches of foam left at the water's edge, here and there
  float ang = a01 * 6.2831853;
  float patchy = smoothstep(0.05, 0.35, wvn(vec2(cos(ang), sin(ang)) * 4.0 + vec2(t * 0.06, -t * 0.04)).x);
  foam += 0.55 * patchy * exp(-max(d, 0.0) / 0.22);
  return vec3(foam, sl, sw);
}
// bubbly look of the foam
float foamBubbles(vec2 p, float t) {
  float n = wvn(p * 6.0 + vec2(t * 0.25, -t * 0.18)).x + 0.55 * wvn(p * 15.0 - vec2(t * 0.4, t * 0.35)).x;
  return smoothstep(-0.25, 0.35, n);
}
`;
// How deep the sea is all over the block (half width hw), for its colour:
// a texture of k = 1 - exp(-depth / E) (see SEA_GLSL) from the height of the
// ground under the surface (y = 0). floorAt(x, z): the height of the sea
// floor; update(tp, nr, ns, rmax, pw) adds the land and the ground around it
// from a polar terrain grid (nr + 1 rings of ns points, ring i at radius
// rmax * (i / nr) ^ pw), and is called again whenever the ground changes.
export function seaDepth(hw, E, floorAt, n = 160) {
  const data = new Uint8Array(n * n * 4),
    tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat),
    fl = new Float32Array(n * n),
    at = (i) => -hw + (2 * hw * (i + 0.5)) / n;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) fl[j * n + i] = floorAt(at(i), at(j));
  // where each point of the texture falls on the terrain grid: ring, point
  // round it, and how far toward the next of each (-1: off the grid)
  let look = null,
    lookKey = '';
  function fill(tp, ns) {
    for (let t = 0; t < n * n; t++) {
      let g = fl[t];
      const o = t * 4;
      if (look && look[o] >= 0) {
        const j0 = look[o + 1],
          j1 = (j0 + 1) % ns,
          ti = look[o + 2],
          tj = look[o + 3],
          a = look[o] * ns,
          b = a + ns,
          h0 = tp[(a + j0) * 3 + 1] * (1 - tj) + tp[(a + j1) * 3 + 1] * tj,
          h1 = tp[(b + j0) * 3 + 1] * (1 - tj) + tp[(b + j1) * 3 + 1] * tj;
        g = Math.max(g, h0 + (h1 - h0) * ti);
      }
      data[o] = Math.round((1 - Math.exp(-Math.max(0, -g) / E)) * 255);
    }
    tex.needsUpdate = true;
  }
  fill(null, 0);
  function update(tp, nr, ns, rmax, pw) {
    const key = nr + ',' + ns + ',' + rmax + ',' + pw;
    if (key !== lookKey) {
      lookKey = key;
      look = new Float32Array(n * n * 4);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = at(i),
            z = at(j),
            r = Math.hypot(x, z),
            o = (j * n + i) * 4;
          if (r >= rmax) {
            look[o] = -1;
            continue;
          }
          const fi = nr * Math.pow(r / rmax, 1 / pw),
            i0 = Math.min(nr - 1, Math.floor(fi));
          let a = Math.atan2(z, x);
          if (a < 0) a += Math.PI * 2;
          const fj = (a / (Math.PI * 2)) * ns,
            j0 = Math.floor(fj);
          look[o] = i0;
          look[o + 1] = j0 % ns;
          look[o + 2] = Math.min(1, fi - i0);
          look[o + 3] = fj - j0;
        }
    }
    fill(tp, ns);
  }
  return { tex, hw, update };
}
// The water surface: it rises and falls with the swell, and ripples and
// small waves move over it. shore (optional): a texture with the island's
// coastline all the way round (its distance from the centre is 8 + 5 * red,
// by angle), for waves that roll in and break on the shore. depth
// (optional, from seaDepth): the sea is coloured by how deep it is, clear
// and light in the shallows, darker and darker where it is deeper.
export function waterWaves(mesh, shore, depth) {
  const mat = mesh.material,
    prev = mat.onBeforeCompile,
    gp = mesh.geometry.parameters;
  // enough points across the surface for the swell to bend it
  if (gp && gp.width && gp.height) {
    const old = mesh.geometry;
    mesh.geometry = new THREE.PlaneGeometry(gp.width, gp.height, Math.ceil(gp.width / 0.25), Math.ceil(gp.height / 0.25));
    old.dispose();
  }
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms.uWT = WAVE_T;
    sh.uniforms.uTile = LX.tile;
    if (shore) sh.uniforms.uShore = { value: shore };
    if (depth) {
      sh.uniforms.uDepth = { value: depth.tex };
      sh.uniforms.uDepthS = { value: 0.5 / depth.hw };
    }
    // (the surface lies flat after its turn, so its own z is up in the world)
    sh.vertexShader =
      'uniform float uWT;\nvarying vec3 vWaterP;\n' +
      SWELL_GLSL +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vWaterP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  transformed.z += swell(vWaterP.xz, uWT).z;'
      );
    // its colour and how see-through it is, by how deep it is here
    const deep = depth ? '  float wK = texture2D(uDepth, vWaterP.xz * uDepthS + 0.5).r;\n  diffuseColor = vec4(seaTint(wK), seaAlpha(wK));\n' : '';
    const surf = shore
      ? [
          '  vec3 shW = shoreWaves(vWaterP.xz, uWT);',
          '  diffuseColor.rgb *= 1.0 + 0.25 * shW.z;',
          '  wvG += normalize(vWaterP.xz + vec2(1e-4)) * shW.y * 0.04;',
          '  float fmW = smoothstep(0.15, 0.85, clamp(shW.x, 0.0, 1.0) * (0.45 + 0.9 * foamBubbles(vWaterP.xz, uWT)));',
          '  diffuseColor = mix(diffuseColor, vec4(0.96, 0.98, 0.99, 0.97), fmW);',
        ].join('\n')
      : '';
    sh.fragmentShader =
      'uniform float uWT;\nvarying vec3 vWaterP;\n' +
      (depth ? 'uniform sampler2D uDepth;\nuniform float uDepthS;\n' + SEA_GLSL : '') +
      SWELL_GLSL +
      (LX.tile.value ? TILE_WAVES : WAVE_GLSL) +
      (shore ? SHORE_GLSL : '') +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' + deep + '  vec3 wvW = waves(vWaterP.xz, uWT);\n  diffuseColor.rgb *= 1.0 + 0.08 * wvW.z;\n  vec2 wvG = wvW.xy * 0.07 + swell(vWaterP.xz, uWT).xy;\n' + surf
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize((viewMatrix * vec4(normalize(vec3(-wvG.x, 1.0, -wvG.y)), 0.0)).xyz);');
  };
  mat.customProgramCacheKey = () => 'water-waves' + (shore ? '-shore' : '') + (depth ? '-deep' : '');
  mat.needsUpdate = true;
  mesh.onBeforeRender = () => {
    WAVE_T.value = (performance.now() / 1000) % 3000;
  };
  return mesh;
}
// The see-through water on the sides of the block: its top edge rises and
// falls with the swell, like the surface it meets. E, off (optional): it is
// coloured by depth, lighter near the top and darker and darker toward the
// bottom, where less light gets down (k = 1 - exp(-(depth + off) / E), see
// SEA_GLSL)
export function swellSide(mat, E, off) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms.uWT = WAVE_T;
    sh.vertexShader =
      'uniform float uWT;\nvarying float vSeaD;\n' +
      SWELL_GLSL +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vSeaD = -transformed.y;\n  if (transformed.y > -0.001) transformed.y += swell(transformed.xz, uWT).z;'
      );
    if (E)
      sh.fragmentShader =
        'varying float vSeaD;\n' +
        SEA_GLSL +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n  float sdK = 1.0 - exp(-(max(vSeaD, 0.0) + ' + (off || 0).toFixed(3) + ') / ' + E.toFixed(3) + ');\n  diffuseColor = vec4(seaTint(sdK), max(0.6, seaAlpha(sdK)));'
        );
  };
  mat.customProgramCacheKey = () => 'water-side' + (E ? '-' + E + '-' + (off || 0) : '');
  mat.needsUpdate = true;
  return mat;
}

// The white table under the block, fading to a light grey far away, and the
// block's soft shadow on it (darkest where the block touches the table).
// The shadows of what stands on top of the block (volcano, trees, smoke)
// join it there, in their own shape. Returns its uniforms: lamp direction,
// and the centre and half sizes of the block's footprint (which can change,
// as in the cross-section view); and prep(renderer, lamp), to be called each
// frame just before the scene is drawn.
export function dioramaTable(S, hw, bot, L) {
  const fc = document.createElement('canvas');
  fc.width = fc.height = 256;
  const fx = fc.getContext('2d'),
    gr = fx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.18, '#ffffff');
  gr.addColorStop(1, '#f3f2ef');
  fx.fillStyle = gr;
  fx.fillRect(0, 0, 256, 256);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = bot;
  floor.renderOrder = -2;
  S.add(floor);

  const uL = { value: new THREE.Vector3().copy(L) },
    uC = { value: new THREE.Vector2(0, 0) },
    uB = { value: new THREE.Vector2(hw, hw) },
    sr = hw + 34,
    sg = new THREE.PlaneGeometry(sr * 2, sr * 2);
  sg.rotateX(-Math.PI / 2);
  // small pictures of the shadows of what stands on top of the block, as
  // seen from the lamp: sharp (256), soft (128) and very soft (32)
  const rt = (n) => {
    const r = new THREE.WebGLRenderTarget(n, n, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    });
    r.texture.generateMipmaps = false;
    return r;
  };
  const rA = rt(256),
    rB = rt(256),
    r1 = rt(128),
    r1b = rt(128),
    r2 = rt(32),
    r2b = rt(32),
    uOn = { value: 0 },
    uSM = { value: new THREE.Matrix4() },
    uS = { value: new THREE.Vector2(0.5, 2) };
  const shadow = new THREE.Mesh(
    sg,
    new THREE.ShaderMaterial({
      uniforms: { uL, uC, uB, uHB: { value: -bot }, uO1: { value: r1.texture }, uO2: { value: r2.texture }, uSM, uS, uR: { value: new THREE.Vector2(128, 32) }, uOn },
      vertexShader: TABLE_VERT,
      fragmentShader: SHADOW_FRAG,
      // drawn on the table first, before the block and everything on it,
      // without a depth test, so it never flickers against the block
      transparent: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
    })
  );
  shadow.position.y = bot + 0.02;
  shadow.renderOrder = -1;
  shadow.frustumCulled = false;
  S.add(shadow);

  // Each frame, before the scene is drawn: turn the lamp's shadow map (made
  // in the frame before, with the matrix kept from then) into the small
  // shadow pictures above, which the table's shader reads
  const qs = new THREE.Scene(),
    qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  qs.add(quad);
  const pm = (frag, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
  const uLy = { value: 0.6 },
    uK = { value: 1 },
    uBot = { value: bot },
    occU = { uMap: { value: null }, uTx: { value: new THREE.Vector2(1 / 2048, 1 / 2048) }, uPl: { value: new THREE.Vector3() }, uDR: { value: 1 }, uTop: { value: 0 }, uLy, uBot, uK },
    occM = pm(OCC_FRAG, occU),
    spM = pm(SPREAD_FRAG, { uT: { value: null }, uS: { value: 1 }, uN: { value: 256 } }),
    joM = pm(JOIN_FRAG, { uT: { value: null }, uLy, uBot, uK }),
    dnM = pm(DOWN_FRAG, { uT: { value: null }, uD: { value: new THREE.Vector2() } }),
    blM = pm(BLUR_FRAG, { uT: { value: null }, uD: { value: new THREE.Vector2() } });
  const pass = (R, mat, src, dx, dy, dst) => {
    if (src) {
      mat.uniforms.uT.value = src.texture;
      mat.uniforms.uD.value.set(dx, dy);
    }
    quad.material = mat;
    R.setRenderTarget(dst);
    R.render(qs, qc);
  };
  function prep(R, dl) {
    const map = dl.castShadow && R.shadowMap.enabled && dl.shadow.map;
    if (!map) {
      uOn.value = 0;
      return;
    }
    // the table's depth seen from the lamp, as a function of the map position
    const M = dl.shadow.matrix.elements,
      m = (r, c) => M[c * 4 + r],
      u0 = m(0, 1) * bot + m(0, 3),
      v0 = m(1, 1) * bot + m(1, 3),
      d0 = m(2, 1) * bot + m(2, 3),
      det = m(0, 0) * m(1, 2) - m(0, 2) * m(1, 0);
    if (Math.abs(det) < 1e-9) {
      uOn.value = 0;
      return;
    }
    const A = (m(2, 0) * m(1, 2) - m(2, 2) * m(1, 0)) / det,
      B = (m(2, 2) * m(0, 0) - m(2, 0) * m(0, 2)) / det,
      cam = dl.shadow.camera,
      ext = cam.right - cam.left;
    occU.uMap.value = map.texture;
    occU.uPl.value.set(A, B, d0 - A * u0 - B * v0);
    occU.uDR.value = cam.far - cam.near;
    // only what stands above the top of the block counts here
    const ly = Math.max(0.2, uL.value.y);
    occU.uTop.value = -bot / ly + 0.25;
    uLy.value = ly;
    // texels of the lamp's picture per unit of height (straight down)
    uK.value = (Math.sqrt(Math.max(0, 1 - ly * ly)) * 256) / (cam.top - cam.bottom);
    const prev = R.getRenderTarget();
    pass(R, occM, null, 0, 0, rA);
    let src = rA,
      dst = rB;
    for (let s = 1; s < 256; s *= 2) {
      spM.uniforms.uT.value = src.texture;
      spM.uniforms.uS.value = s;
      pass(R, spM, null, 0, 0, dst);
      [src, dst] = [dst, src];
    }
    joM.uniforms.uT.value = src.texture;
    pass(R, joM, null, 0, 0, dst);
    pass(R, dnM, dst, 0, 0, r1);
    pass(R, blM, r1, 1 / 128, 0, r1b);
    pass(R, blM, r1b, 0, 1 / 128, r1);
    pass(R, dnM, r1, 1 / 128, 1 / 128, r2);
    pass(R, blM, r2, 1 / 32, 0, r2b);
    pass(R, blM, r2b, 0, 1 / 32, r2);
    R.setRenderTarget(prev);
    uSM.value.copy(dl.shadow.matrix);
    // how soft the soft and the very soft pictures are, in world units
    const s1 = Math.hypot(ext / 1024, (ext / 128) * 1.55);
    uS.value.set(s1, Math.hypot(s1, (ext / 32) * 1.55));
    uOn.value = 1;
  }
  // the pictures go with the page
  shadow.material.addEventListener('dispose', () => {
    for (const r of [rA, rB, r1, r1b, r2, r2b]) r.dispose();
    quad.geometry.dispose();
    occM.dispose();
    spM.dispose();
    joM.dispose();
    dnM.dispose();
    blM.dispose();
  });
  return { uL, uC, uB, prep };
}

// Leaves out the unused copies at the end of a smoke cloud's list (and the whole
// cloud when none is in use): they cannot be seen, but cost as much to draw
export function trimPuffs(m) {
  const e = m.instanceMatrix.array;
  let n = e.length / 16;
  while (n > 0 && e[(n - 1) * 16 + 5] === 0 && e[(n - 1) * 16] === 0) n--;
  m.count = n;
  m.visible = n > 0;
}

// Pace of the home page's volcano. Gives the seconds to move on by, or 0 to skip
// this moment. 30 pictures a second are plenty for a slow turn. On a slow phone
// the picture gets less sharp, and if that is not enough it nearly stands still,
// so the page itself always answers at once.
export function heroPace(R) {
  const t0 = performance.now();
  let last = t0,
    wait = 30,
    n = 0,
    sum = 0;
  return (now) => {
    const gap = now - last;
    if (gap < wait) return 0;
    last = now;
    // (the first moments, a hidden page and long breaks do not count)
    if (now - t0 > 1500 && gap < 3000 && wait < 100) {
      n++;
      sum += gap;
      if (n >= 6 && sum > 600) {
        const slow = sum / n > 70;
        n = sum = 0;
        if (slow && R.getPixelRatio() > 1) R.setPixelRatio(1);
        else if (slow) wait = 2000;
      }
    }
    return Math.min(0.05, gap / 1000);
  };
}
