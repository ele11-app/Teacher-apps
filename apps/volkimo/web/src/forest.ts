// @ts-nocheck
// Forests of real-looking trees (see trees.ts), drawn many at a time. Each tree
// uses one of four models by its distance from the viewer, from very detailed for
// the nearest few to a picture that always faces the viewer for all those far
// away. (The lamp turns with the view, so one picture is lit right from every
// side; there are three, for seeing trees from the side or more from above.)
import * as THREE from 'three';
import { treeGeo, treeMat, plainTreeMat } from './trees';
import { LX } from './lux';
import ATLAS from './tree-atlas.webp';

const LEVELS = [
  { q: 0.6, seeds: 1, cap: 6 },
  { q: 0.32, seeds: 1, cap: 30 },
  { q: 0.12, seeds: 2, cap: 120 },
];
const FAR = 3,
  KINDS = ['mango', 'acacia', 'ohia', 'pine'],
  // half width and half height of each crown, and its middle, for its shadow
  CROWN = { mango: [0.15, 0.12, 0.235], acacia: [0.21, 0.045, 0.32], ohia: [0.1, 0.1, 0.27], pine: [0.085, 0.17, 0.24] };
let TEX = null;
function atlas() {
  if (TEX) return TEX;
  TEX = new THREE.TextureLoader().load(ATLAS);
  TEX.flipY = false;
  TEX.premultiplyAlpha = false;
  TEX.generateMipmaps = true;
  TEX.minFilter = THREE.LinearMipmapLinearFilter;
  TEX.anisotropy = 2;
  return TEX;
}
function pictureMat() {
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, { uTex: { value: null } }]);
  u.uTex.value = atlas();
  u.uSun = LX.sun;
  u.uLxT = LX.t;
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    lights: true,
    clipping: true,
    vertexShader: `#include <common>
#include <shadowmap_pars_vertex>
#include <clipping_planes_pars_vertex>
attribute vec4 iPos, iCol;
uniform vec3 uSun;
uniform float uLxT;
varying vec2 vT;
varying float vRow, vCell;
varying vec3 vTint;
void main() {
  vec3 mid = iPos.xyz + vec3(0.0, 0.215 * iPos.w, 0.0), V = normalize(cameraPosition - mid);
  vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), V)), up = cross(V, rt);
  vec2 p = position.xy;
  vec3 w = mid + (rt * p.x + up * p.y) * 0.62 * iPos.w;
  // a slow sway in the wind
  w += rt * sin(uLxT * 1.3 + iPos.x * 3.1 + iPos.z * 2.3) * 0.006 * (p.y + 0.4) * iPos.w;
  float e = degrees(asin(clamp(V.y, -1.0, 1.0)));
  vRow = e < 35.0 ? clamp((e - 12.0) / 23.0, 0.0, 1.0) : 1.0 + clamp((e - 35.0) / 30.0, 0.0, 1.0);
  vT = vec2(p.x + 0.5, 0.5 - p.y);
  vCell = iCol.w;
  vTint = iCol.rgb;
  vec4 mvPosition = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mvPosition;
#include <clipping_planes_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  // (looks for shade a little toward the lamp, clear of the tree's own shadow)
  vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(mid + uSun * 0.34 * iPos.w, 1.0);
#endif
}`,
    fragmentShader: `#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <clipping_planes_pars_fragment>
uniform sampler2D uTex;
varying vec2 vT;
varying float vRow, vCell;
varying vec3 vTint;
vec4 cell(float r) {
  vec2 q = clamp(vT, 0.012, 0.988);
  return texture2D(uTex, vec2((vCell + q.x) / 8.0, (r + q.y) / 3.0));
}
void main() {
#include <clipping_planes_fragment>
  float r0 = min(floor(vRow), 1.0);
  vec4 c = mix(cell(r0), cell(r0 + 1.0), smoothstep(0.25, 0.75, vRow - r0));
  // edges as smooth as the screen allows (see alphaToCoverage)
  float a = clamp((c.a * 1.25 - 0.42) / max(fwidth(c.a) * 1.4, 0.02) + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;
  float lit = 1.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  lit = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
#endif
  gl_FragColor = vec4(c.rgb * vTint * mix(vec3(0.85, 0.92, 0.95), vec3(1.4, 1.38, 1.3), lit), a);
}`,
  });
  m.extensions = { derivatives: true };
  m.alphaToCoverage = true;
  // colour as it is; alpha is only for the edges (elsewhere it marks light)
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.ZeroFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return m;
}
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
    // the pictures of far trees, and simple shapes that only cast their shadows
    const q = new THREE.PlaneGeometry(1, 1),
      g = new THREE.InstancedBufferGeometry();
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    g.setAttribute('iPos', this.iPos);
    g.setAttribute('iCol', this.iCol);
    g.instanceCount = 0;
    const pm = pictureMat(),
      sm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    if (clip) {
      clip(pm);
      clip(sm);
    }
    this.pic = new THREE.Mesh(g, pm);
    this.pic.receiveShadow = true;
    this.shade = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), sm, cap);
    this.shade.castShadow = true;
    for (const m of [this.pic, this.shade]) {
      m.frustumCulled = false;
      parent.add(m);
    }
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
      return { kind: t.kind, x: t.x, y: t.y, z: t.z, sc: t.s, seed: 1 + (i % 6), m: D.matrix.clone(), c: [v * (0.95 + Math.random() * 0.1), v, v], k: 1, r: 1, g: 1, b: 1, lv: FAR };
    });
    this.dirty = true;
  }
  // quality step (see lux.ts)
  level(q) {
    this.near = q.near;
    this.mid = q.mid;
    this.low = q.low;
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
    const T = this.trees;
    if (this.near + this.mid + this.low > 0) {
      const c = [];
      for (const t of T) {
        t.d = Math.hypot(t.x - eye.x, t.y + 0.2 - eye.y, t.z - eye.z);
        if (t.d < 5) c.push(t);
        else if (t.lv !== FAR) {
          t.lv = FAR;
          changed = true;
        }
      }
      c.sort((a, b) => a.d - b.d);
      // (one new model is made at a time, so the view never stalls for long)
      let made = 0;
      c.forEach((t, i) => {
        let lv = i < this.near && t.d < 2.2 ? 0 : i < this.near + this.mid && t.d < 3.6 ? 1 : i < this.near + this.mid + this.low ? 2 : FAR;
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
    let np = 0;
    for (const t of T) {
      const s = t.sc * t.k;
      if (t.lv === FAR) {
        const o = np++ * 4,
          w = CROWN[t.kind];
        this.iPos.array.set([t.x, t.y - 0.004, t.z, s], o);
        this.iCol.array.set([t.c[0] * t.r, t.c[1] * t.g, t.c[2] * t.b, KINDS.indexOf(t.kind) * 2 + (t.seed & 1)], o);
        M.makeScale(w[0] * s, w[1] * s, w[0] * s).setPosition(t.x, t.y + w[2] * s, t.z);
        this.shade.setMatrixAt(np - 1, M);
        continue;
      }
      const m = this._mesh(t.kind, t.lv, 1 + (t.seed % LEVELS[t.lv].seeds));
      if (m.count >= m.instanceMatrix.count) continue;
      const i = m.count++;
      if (t.k !== 1) m.setMatrixAt(i, M.copy(t.m).scale(D.scale.setScalar(t.k)));
      else m.setMatrixAt(i, t.m);
      const a = m.instanceColor.array;
      a[i * 3] = t.c[0] * t.r;
      a[i * 3 + 1] = t.c[1] * t.g;
      a[i * 3 + 2] = t.c[2] * t.b;
    }
    this.pic.geometry.instanceCount = np;
    this.shade.count = np;
    this.pic.visible = this.shade.visible = np > 0;
    this.iPos.needsUpdate = this.iCol.needsUpdate = this.shade.instanceMatrix.needsUpdate = true;
    for (const id in this.mesh) {
      const m = this.mesh[id];
      m.visible = m.count > 0;
      if (!m.count) continue;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }
}
