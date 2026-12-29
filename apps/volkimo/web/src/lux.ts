// @ts-nocheck
// Rich rendering for the Hawaiian eruption (see volcano.ts): a procedural sky
// that also lights the scene, soft shadows, detailed ground, light shining
// through leaves and smoke, instanced grass, and full-screen effects (ambient
// occlusion, height fog, god rays and the glow of lava).
import * as THREE from 'three';

// ---------------------------------------------------------------- noise ---
// Gradient noise with its exact slope (value, d/dx, d/dy), smooth to the
// second derivative, so bumps made from it have no blocks or creases.
const NOISE = `
vec2 lxH(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}
vec3 lxN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = lxH(i), gb = lxH(i + vec2(1.0, 0.0)), gc = lxH(i + vec2(0.0, 1.0)), gd = lxH(i + vec2(1.0, 1.0));
  float a = dot(ga, f), b = dot(gb, f - vec2(1.0, 0.0)), c = dot(gc, f - vec2(0.0, 1.0)), d = dot(gd, f - vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + u.x * (b - a) + u.y * (c - a) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (vec2(b, c) - a + u.yx * k));
}
const mat2 LXR = mat2(0.8, 0.6, -0.6, 0.8);
// layers of noise, each finer and turned; layers too fine for the screen fade
vec3 lxFbm(vec2 p, float fr, float px, int n) {
  vec3 s = vec3(0.0);
  float a = 0.5;
  mat2 m = mat2(1.0, 0.0, 0.0, 1.0);
  for (int i = 0; i < 5; i++) {
    if (i >= n) break;
    float k = a * (1.0 - smoothstep(0.25, 0.7, px * fr));
    if (k > 0.001) {
      vec3 q = lxN(m * p * fr + float(i) * 7.3);
      s += vec3(q.x, (q.yz * m) * fr) * k;
    }
    fr *= 2.03;
    a *= 0.5;
    m = LXR * m;
  }
  return s;
}
`;

// ------------------------------------------------------------------ sky ---
// The lamp lights the scene from uSun. uHz lowers the horizon, so the sky and
// its clouds show behind the block even though it is seen from above.
const SKY_GLSL =
  NOISE +
  `uniform vec3 uSun;
uniform float uSkyT;
uniform float uHz;
vec3 skyCol(vec3 d, float clouds) {
  float e = asin(clamp(d.y, -1.0, 1.0)) + uHz, az = atan(d.z, d.x);
  float h = clamp(e, 0.0, 1.5);
  vec3 c = mix(vec3(0.80, 0.90, 0.95), vec3(0.13, 0.42, 0.84), 1.0 - exp(-h * 4.2));
  c = mix(c, vec3(1.0, 0.91, 0.78), 0.4 * exp(-abs(e) * 9.0));
  vec3 q = normalize(vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e)));
  float mu = max(dot(q, uSun), 0.0);
  c += vec3(1.0, 0.86, 0.62) * (0.16 * pow(mu, 6.0) + 0.35 * pow(mu, 60.0) + 2.5 * smoothstep(0.9990, 0.9996, mu));
  if (clouds > 0.0 && e > 0.0) {
    // fair-weather clouds on a high flat layer, lit from the lamp's side
    vec2 p = q.xz / (q.y + 0.16) * 1.1 + vec2(uSkyT * 0.006, uSkyT * 0.002);
    vec3 w = lxFbm(p + 3.0, 0.9, 0.0, 2);
    float n0 = lxFbm(p + w.yz * 0.25, 1.5, 0.0, 5).x, n1 = lxFbm(p + w.yz * 0.25 + uSun.xz * 0.14, 1.5, 0.0, 3).x;
    float k = smoothstep(0.02, 0.26, n0 + 0.03) * smoothstep(0.02, 0.14, e);
    float lit = clamp(0.62 + (n0 - n1) * 2.4, 0.0, 1.0);
    vec3 cc = mix(vec3(0.66, 0.73, 0.82), vec3(1.0, 0.985, 0.95), lit) + vec3(0.5, 0.42, 0.3) * pow(mu, 8.0) * (1.0 - k * 0.6);
    c = mix(c, cc, k * 0.92 * clouds);
  }
  return mix(c, vec3(0.86, 0.92, 0.94), 1.0 - smoothstep(-0.12, 0.05, e));
}
`;

export const LX = {
  sun: { value: new THREE.Vector3(0, 1, 0) }, // to the lamp, in the world
  sunV: { value: new THREE.Vector3(0, 1, 0) }, // and as the camera sees it
  t: { value: 0 },
  sss: { value: 0 },
};

function skyMat(hz, clouds) {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: LX.sun, uSkyT: LX.t, uHz: { value: hz } },
    vertexShader: 'varying vec3 vD;\nvoid main() {\n  vD = position;\n  vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);\n  gl_Position = p.xyww;\n}',
    fragmentShader:
      SKY_GLSL +
      `varying vec3 vD;
void main() {
  gl_FragColor = vec4(skyCol(normalize(vD), ${clouds.toFixed(1)}), 1.0);
  #include <encodings_fragment>
}`,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  });
}
export function makeSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), skyMat(0.5, 1));
  m.frustumCulled = false;
  m.renderOrder = -4;
  return m;
}
// The table the block sits on: pure white, meeting the sky far behind it
export const mistFloor = () =>
  new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vP;\nvoid main() {\n  vP = (modelMatrix * vec4(position, 1.0)).xz;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
    fragmentShader: 'varying vec2 vP;\nvoid main() {\n  float r = length(vP);\n  gl_FragColor = vec4(vec3(1.0), 1.0 - smoothstep(50.0, 105.0, r));\n}',
    transparent: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
  });
// The sky as light: reflections and soft daylight from every side
export function skyLight(R) {
  const pm = new THREE.PMREMGenerator(R),
    s = new THREE.Scene(),
    m = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), skyMat(0, 0.8));
  m.material.fragmentShader = m.material.fragmentShader.replace(
    '  #include <encodings_fragment>',
    `  // green and sand light bounced up from the ground, and a little less light
  // over all, because the lamps already fill the scene
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.26, 0.29, 0.21), 1.0 - smoothstep(-0.12, 0.04, normalize(vD).y)) * 0.62;
  #include <encodings_fragment>`
  );
  s.add(m);
  const rt = pm.fromScene(s, 0.02, 0.1, 100);
  pm.dispose();
  m.geometry.dispose();
  m.material.dispose();
  return rt;
}

// -------------------------------------------------------- soft shadows ---
// Shadows that are sharp where things touch and softer with distance, like a
// real lamp's (PCSS). It takes the place of three.js's plain PCF kind, which
// nothing else in the app uses.
let PCSS = false;
export function softShadows() {
  if (PCSS) return;
  const c = THREE.ShaderChunk.shadowmap_pars_fragment,
    a = c.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'),
    b = c.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  if (a < 0 || b < 0) return;
  PCSS = true;
  THREE.ShaderChunk.shadowmap_pars_fragment =
    c.slice(0, a) +
    `#if defined( SHADOWMAP_TYPE_PCF )
      // (the lamp's map covers 42 units across and 79 in depth)
      float ssA = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float ssZ = shadowCoord.z, ssB = 0.0, ssN = 0.0;
      int ssM = shadowRadius > 1.5 ? 16 : 8;
      for (int i = 0; i < 8; i++) {
        float r = sqrt((float(i) + 0.5) / 8.0), t = float(i) * 2.39996 + ssA;
        float z = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + vec2(cos(t), sin(t)) * r * 0.007));
        if (z < ssZ - 0.0005) { ssB += z; ssN += 1.0; }
      }
      float ssR = 0.0006;
      if (ssN > 0.0) ssR = clamp((ssZ - ssB / ssN) * 79.0 * 0.075 / 42.0, 0.0006, 0.008);
      shadow = 0.0;
      for (int i = 0; i < 16; i++) {
        if (i >= ssM) break;
        float r = sqrt((float(i) + 0.5) / float(ssM)), t = float(i) * 2.39996 + ssA;
        shadow += texture2DCompare(shadowMap, shadowCoord.xy + vec2(cos(t), sin(t)) * r * ssR, ssZ - ssR * r * 0.12);
      }
      shadow /= float(ssM);
      ` +
    c.slice(b);
}

// --------------------------------------------------------------- ground ---
// crack: the shader pieces for cracks (volcano.ts). The vertex colours say
// what each place is made of (rock, grass or sand).
export function groundMat(CR) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0 });
  mat.extensions = { derivatives: true };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute float glow;\nvarying float vGlow;\nattribute vec2 crack;\nvarying vec2 vCrack;\nvarying vec2 vCrP;\nvarying float vGY;\nvarying vec3 vGN;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = glow;\n  vCrack = crack;\n  vCrP = position.xz;\n  vGY = position.y;\n  vGN = normal;');
    sh.fragmentShader =
      'varying float vGlow;\nvarying float vGY;\nvarying vec3 vGN;\n' +
      CR.glsl +
      NOISE +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  float gPx = length(fwidth(vCrP));
  vec3 gC = diffuseColor.rgb;
  float gLava = smoothstep(0.02, 0.2, vGlow);
  float gGrass = smoothstep(1.12, 1.4, gC.g / max(max(gC.r, gC.b), 0.01));
  float gSand = (1.0 - gGrass) * smoothstep(1.35, 1.8, gC.r / max(gC.b, 0.01)) * (1.0 - gLava) * step(gC.r, 1.6) * smoothstep(0.3, 0.5, gC.r);
  float gRock = (1.0 - gGrass) * (1.0 - gSand) * (1.0 - gLava);
  vec3 gBig = lxFbm(vCrP, 0.9, gPx, 3), gFine = lxFbm(vCrP + 11.0, 26.0, gPx, 4);
  vec2 gS = vec2(0.0);
  float gCav = 1.0;
  // rock: lumps and grit, and in places the wrinkled "ropes" of runny lava,
  // curving across the way it flowed
  {
    vec3 m = lxFbm(vCrP * 1.0 + 5.0, 6.5, gPx, 4);
    float rr = length(vCrP) + 0.001;
    vec2 rd = vCrP / rr;
    vec3 wv = lxFbm(vCrP + 31.0, 2.6, gPx, 3);
    float ph = rr * 95.0 + wv.x * 90.0, rope = smoothstep(0.1, 0.3, gBig.x + 0.02) * smoothstep(-0.05, 0.25, m.x) * (1.0 - smoothstep(0.12, 0.4, gPx * 15.0));
    gS += gRock * (m.yz * 0.055 + gFine.yz * 0.02 + (rd * 95.0 + wv.yz * 90.0) * cos(ph) * 0.0024 * rope);
    gCav *= mix(1.0, clamp(0.95 + m.x * 0.75 + gFine.x * 0.5 + 0.1 * sin(ph) * rope, 0.5, 1.35), gRock);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.75, 0.74) + vec3(0.12, 0.02, -0.06) * gBig.x * 2.0, gRock);
  }
  // sand: wind ripples and grains; wet and dark at the water's edge
  float gWet = gSand * (1.0 - smoothstep(0.015, 0.075, vGY + 0.03 * gBig.x));
  {
    float ph = dot(vCrP, vec2(37.0, 61.0)) + gBig.x * 30.0, f = 1.0 - smoothstep(0.15, 0.5, gPx * 11.0);
    gS += gSand * (1.0 - gWet) * (vec2(37.0, 61.0) + gBig.yz * 30.0) * cos(ph) * 0.0026 * f + gSand * gFine.yz * 0.012;
    gCav *= mix(1.0, 0.92 + 0.35 * gFine.x + 0.06 * gBig.x, gSand);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.62, 0.6), gWet);
  }
  // meadow: soft tufts in several greens
  gS += gGrass * (gFine.yz * 0.03);
  gCav *= mix(1.0, 0.84 + 0.6 * gFine.x + 0.3 * gBig.x, gGrass);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (vec3(0.82, 0.86, 0.72) + vec3(0.5, 0.16, 0.05) * max(gBig.x, 0.0)), gGrass);
  // lava: streaks of thin dark skin on the bright flow
  vec3 gFl = lxFbm(vec2(atan(vCrP.y, vCrP.x) * 9.0, length(vCrP) * 1.4 - uLxT * 0.16), 3.0, gPx * 2.0, 4);
  float gSkin = gLava * smoothstep(0.0, 0.28, gFl.x + 0.06);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.36, 0.2, 0.16), gSkin * 0.85);
  diffuseColor.rgb *= gCav;
` + CR.col
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `// bare lava rock has a faint glassy sheen, sand is dull unless wet
  float roughnessFactor = mix(0.93, clamp(0.68 - 0.5 * gBig.x - 0.25 * gFine.x, 0.4, 0.92), gRock);
  roughnessFactor = mix(roughnessFactor, 0.22, gWet);
  roughnessFactor = mix(roughnessFactor, 0.45, gLava);`
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  {\n    vec3 wn = normalize(vGN), g = vec3(gS.x, 0.0, gS.y);\n    wn = normalize(wn - (g - wn * dot(g, wn)));\n    normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);\n  }')
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
            CR.lit +
            `
  float gHeat = vGlow * (1.0 - 0.8 * gSkin);
  totalEmissiveRadiance += gHeat * vec3(1.0, 0.3, 0.03) * 0.95 + pow(clamp(gHeat, 0.0, 1.0), 3.0) * vec3(0.5, 0.36, 0.08);`
        )
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  // alpha tells the glow effect how much of this is light given off\n  gl_FragColor.a = 1.0 - clamp(gHeat * 1.1 + crLine * vCrack.y * 0.5, 0.0, 1.0);');
    sh.uniforms.uLxT = LX.t;
    sh.fragmentShader = 'uniform float uLxT;\n' + sh.fragmentShader;
  };
  mat.customProgramCacheKey = () => 'lux-ground';
  return mat;
}

// The lava lake: slow churning flow, white-hot in the seams
export function lavaMat() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: LX.t },
    vertexShader: '#include <clipping_planes_pars_vertex>\nvarying vec2 vP;\nvoid main() {\n  vP = position.xy;\n  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);\n  gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}',
    fragmentShader:
      '#include <clipping_planes_pars_fragment>\n' +
      NOISE +
      `uniform float uT;
varying vec2 vP;
void main() {
#include <clipping_planes_fragment>
  vec2 p = vP * 2.2;
  vec3 a = lxFbm(p + vec2(uT * 0.05, 0.0), 1.2, 0.0, 3);
  vec3 b = lxFbm(p + a.yz * 0.35 - vec2(0.0, uT * 0.07), 1.9, 0.0, 5);
  float h = clamp(0.62 + b.x * 1.7 + 0.5 * exp(-dot(vP, vP) * 7.0), 0.0, 1.3);
  vec3 c = mix(vec3(0.45, 0.05, 0.01), vec3(1.0, 0.33, 0.03), smoothstep(0.0, 0.5, h));
  c = mix(c, vec3(1.25, 0.78, 0.22), smoothstep(0.5, 1.1, h));
  gl_FragColor = vec4(c * 0.95, 1.0 - clamp(0.1 + 0.6 * h, 0.0, 0.8));
}`,
    clipping: true,
  });
  m.color = new THREE.Color();
  return m;
}

// -------------------------------------------- light through leaves, smoke ---
// Adds light that enters from behind and scatters out through thin things
// (subsurface scattering). k: how much gets through; tint: its colour.
export function translucent(mat, k, tint) {
  const prev = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uSunV = LX.sunV;
    sh.uniforms.uSSS = LX.sss;
    sh.fragmentShader =
      'uniform vec3 uSunV;\nuniform float uSSS;\n' +
      sh.fragmentShader.replace(
        '#include <lights_fragment_begin>',
        `if (uSSS > 0.0) {
    vec3 sV = normalize(vViewPosition);
    float back = pow(clamp(dot(sV, -normalize(uSunV + normal * 0.45)), 0.0, 1.0), 2.5),
      thru = clamp(0.35 - dot(normal, uSunV) * 0.65, 0.0, 1.0) * 0.4,
      rim = pow(1.0 - clamp(dot(sV, normal), 0.0, 1.0), 3.0) * 0.25;
    totalEmissiveRadiance += uSSS * ${k.toFixed(3)} * (back + thru + rim) * diffuseColor.rgb * vec3(${tint.map((v) => v.toFixed(3)).join(', ')});
  }
  #include <lights_fragment_begin>`
      );
  };
  mat.customProgramCacheKey = () => key.call(mat) + '-sss' + k;
  mat.needsUpdate = true;
  return mat;
}

// ---------------------------------------------------------------- grass ---
export function grassMesh(n) {
  const P = [],
    N = [],
    C = [],
    T = [];
  // a tuft of six bent blades, each three triangles
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + 0.4,
      d = 0.012 + 0.016 * ((i * 0.37) % 1),
      cx = Math.cos(a) * d,
      cz = Math.sin(a) * d,
      h = 0.034 + 0.02 * ((i * 0.61) % 1),
      w = 0.0036,
      lx = Math.cos(a + 0.5) * 0.013,
      lz = Math.sin(a + 0.5) * 0.013,
      sx = -Math.sin(a) * w,
      sz = Math.cos(a) * w;
    const v = [
      [cx - sx, 0, cz - sz],
      [cx + sx, 0, cz + sz],
      [cx - sx * 0.75 + lx * 0.3, h * 0.55, cz - sz * 0.75 + lz * 0.3],
      [cx + sx * 0.75 + lx * 0.3, h * 0.55, cz + sz * 0.75 + lz * 0.3],
      [cx + lx, h, cz + lz],
    ];
    for (const k of [0, 1, 2, 1, 3, 2, 2, 3, 4]) {
      P.push(...v[k]);
      // (mostly upward normals: a meadow is lit as one soft surface)
      N.push(Math.cos(a) * 0.35, 0.9, Math.sin(a) * 0.35);
      const t = v[k][1] / h;
      C.push(0.62 + 0.62 * t, 0.66 + 0.5 * t, 0.6 + 0.2 * t);
      T.push(t);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(T, 1));
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLxT = LX.t;
    sh.vertexShader =
      'uniform float uLxT;\nattribute float aTip;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  {
    // gusts of wind run over the meadow; far away the tufts sink into the
    // ground, which has the same colour
    vec3 o = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float gust = 0.5 + 0.5 * sin(o.x * 1.3 + o.z * 0.9 - uLxT * 1.7 + sin(o.z * 1.7 + uLxT * 0.6));
    float sw = aTip * aTip * (0.004 + 0.016 * gust) * (0.7 + 0.3 * sin(uLxT * 6.0 + o.x * 31.0 + o.z * 17.0));
    transformed.xz += vec2(sw, sw * 0.4);
    transformed *= 1.0 - smoothstep(30.0, 42.0, distance(cameraPosition, o));
  }`
      )
      // both sides of a blade are lit alike
      ;
    sh.fragmentShader = sh.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;').replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  mat.customProgramCacheKey = () => 'lux-grass';
  const m = new THREE.InstancedMesh(g, translucent(mat, 0.9, [0.95, 1.1, 0.4]), n);
  m.setColorAt(0, new THREE.Color(1, 1, 1));
  m.count = 0;
  m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

// ----------------------------------------------------- full-screen effects ---
const QV = 'varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}';
const IGN = 'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';
// Ambient occlusion (r) and light shafts (g), at half size
const AO_FRAG =
  `#include <packing>
uniform sampler2D uD, uMap;
uniform mat4 uIP, uCam, uSM;
uniform vec2 uPx;
uniform vec3 uSun, uEye;
uniform float uOn, uT, uScale, uTaps;
varying vec2 vUv;
` +
  IGN +
  `vec3 vp(vec2 uv) {
  vec4 p = uIP * vec4(vec3(uv, texture2D(uD, uv).x) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float wn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(dot(i, vec2(12.99, 78.23)), dot(i + vec2(1.0, 0.0), vec2(12.99, 78.23)), dot(i + vec2(0.0, 1.0), vec2(12.99, 78.23)), dot(i + 1.0, vec2(12.99, 78.23)))) * 437.585);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
void main() {
  float z = texture2D(uD, vUv).x, dn = ign(gl_FragCoord.xy), ao = 1.0, ray = 0.0;
  vec3 P = vp(vUv);
  if (z < 0.99999) {
    // the surface's direction, from whichever neighbour lies closer in depth
    vec3 r = vp(vUv + vec2(uPx.x, 0.0)) - P, l = P - vp(vUv - vec2(uPx.x, 0.0)), u = vp(vUv + vec2(0.0, uPx.y)) - P, d = P - vp(vUv - vec2(0.0, uPx.y));
    vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
    // wider hollows are found from far away, finer ones close up
    float R = clamp(-P.z * 0.022, 0.1, 0.8), rs = R * uScale / -P.z, o = 0.0;
    for (int i = 0; i < 12; i++) {
      if (float(i) >= uTaps) break;
      float t = (float(i) + 0.5) / uTaps, a = float(i) * 2.39996 + dn * 6.2831853;
      vec3 v = vp(vUv + vec2(cos(a) * uPx.x / uPx.y, sin(a)) * rs * t) - P;
      float q = dot(v, v), k = max(0.0, 1.0 - q / (R * R));
      o += k * max(0.0, (dot(v, N) - 0.012 * R - 0.0008 * -P.z) / sqrt(q + 1e-5));
    }
    ao = clamp(1.0 - 2.5 * o / uTaps, 0.0, 1.0);
  }
  if (uOn > 0.5) {
    vec3 W = (uCam * vec4(P, 1.0)).xyz, dir = normalize(W - uEye);
    // march through the air over the block only
    float far = z < 0.99999 ? distance(W, uEye) : 400.0;
    vec3 iv = 1.0 / (dir + vec3(1e-5)), a = (vec3(-19.5, -0.2, -19.5) - uEye) * iv, b = (vec3(19.5, 7.0, 19.5) - uEye) * iv;
    vec3 lo = min(a, b), hi = max(a, b);
    float t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)), t1 = min(min(hi.x, min(hi.y, hi.z)), far);
    if (t1 > t0) {
      vec3 sx = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), sy = cross(sx, uSun);
      float st = (t1 - t0) / 14.0;
      for (int i = 0; i < 14; i++) {
        vec3 q = uEye + dir * (t0 + (float(i) + dn) * st);
        vec4 s = uSM * vec4(q, 1.0);
        float lit = step(s.z - 0.0008, unpackRGBAToDepth(texture2D(uMap, s.xy)));
        // gaps between clouds overhead split the light into beams
        vec2 g = vec2(dot(q, sx), dot(q, sy));
        float beam = smoothstep(0.5, 0.74, wn(g * 0.42 + uT * 0.03) * 0.65 + wn(g * 1.15 - uT * 0.02) * 0.35);
        vec2 e = smoothstep(19.5, 11.0, abs(q.xz));
        ray += lit * beam * e.x * e.y * smoothstep(7.0, 2.5, q.y) * st;
      }
      ray = 1.0 - exp(-ray * 0.13);
    }
  }
  gl_FragColor = vec4(ao, ray, 0.0, 1.0);
}`;
// smooths the above without crossing edges in depth
const AOBLUR = `uniform sampler2D uT, uD;
uniform vec2 uDir;
uniform vec2 uNF;
varying vec2 vUv;
float ld(vec2 u) { float z = texture2D(uD, u).x; return uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); }
void main() {
  float c = ld(vUv), w = 1.0, ws = 1.0;
  vec2 s = texture2D(uT, vUv).rg, a = vec2(s.x, s.y);
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 u = vUv + uDir * float(i);
    vec2 q = texture2D(uT, u).rg;
    float g = exp(-float(i * i) * 0.16), k = g * exp(-abs(ld(u) - c) * 60.0 / c);
    a.x += q.x * k; w += k;
    a.y += q.y * g; ws += g;
  }
  gl_FragColor = vec4(a.x / w, a.y / ws, 0.0, 1.0);
}`;
const PICK = `uniform sampler2D uT;
varying vec2 vUv;
void main() {
  // only light given off: the scene keeps it in alpha
  vec4 c = texture2D(uT, vUv);
  if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
  gl_FragColor = vec4(min(c.rgb, vec3(3.0)) * clamp(1.0 - c.a, 0.0, 1.0), 1.0);
}`;
const DOWN = `uniform sampler2D uT;
uniform vec2 uPx;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uT, vUv).rgb * 4.0;
  c += texture2D(uT, vUv + uPx).rgb + texture2D(uT, vUv - uPx).rgb + texture2D(uT, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(uT, vUv + vec2(-uPx.x, uPx.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;
const UP = `uniform sampler2D uT, uB;
uniform vec2 uPx;
uniform float uK;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uT, vUv).rgb * 4.0;
  c += (texture2D(uT, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(uT, vUv - vec2(uPx.x, 0.0)).rgb + texture2D(uT, vUv + vec2(0.0, uPx.y)).rgb + texture2D(uT, vUv - vec2(0.0, uPx.y)).rgb) * 2.0;
  c += texture2D(uT, vUv + uPx).rgb + texture2D(uT, vUv - uPx).rgb + texture2D(uT, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(uT, vUv + vec2(-uPx.x, uPx.y)).rgb;
  gl_FragColor = vec4(texture2D(uB, vUv).rgb + c / 16.0 * uK, 1.0);
}`;
const JOIN =
  NOISE +
  IGN +
  `uniform sampler2D uS, uD, uA, uB;
uniform mat4 uIP, uCam;
uniform vec3 uSun, uEye;
uniform float uT, uAO, uFog, uMid;
varying vec2 vUv;
void main() {
  vec4 s = texture2D(uS, vUv);
  // slivers thinner than a pixel can give an unusable colour: take the
  // colour beside them instead
  if (any(isnan(s)) || any(isinf(s)) || s.r + s.g + s.b <= 0.004) {
    vec2 px = 2.0 / vec2(textureSize(uS, 0));
    s = vec4(0.0);
    float n = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 q = texture2D(uS, vUv + px * (i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0)));
      if (any(isnan(q)) || any(isinf(q)) || q.r + q.g + q.b <= 0.004) continue;
      s += q;
      n += 1.0;
    }
    s = n > 0.0 ? s / n : vec4(0.4, 0.4, 0.4, 1.0);
  }
  // (the white table and the sky keep their own colours)
  bool back = texture2D(uD, vUv).x >= 0.99999;
  vec3 c = s.rgb * (uAO > 0.5 && !back ? 0.94 : 1.0);
  float z = texture2D(uD, vUv).x, em = clamp(1.0 - s.a, 0.0, 1.0);
  vec2 a = uAO > 0.5 ? texture2D(uA, vUv).rg : vec2(1.0, 0.0);
  // hollows get darker and slightly warmer, but not where lava glows
  c *= mix(mix(vec3(0.24, 0.21, 0.24), vec3(1.0), a.x), vec3(1.0), em);
  if (z < 0.99999) {
    vec4 q = uIP * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0);
    vec3 W = (uCam * vec4(q.xyz / q.w, 1.0)).xyz, v = W - uEye;
    float L = length(v), dy = max(-v.y / L, 0.24);
    // height fog: thick at sea level and thinner upward, in drifting banks,
    // and thicker further from the viewer
    float y = max(W.y, 0.0), bank = lxFbm(W.xz + vec2(uT * 0.12, uT * 0.05), 0.16, 0.0, 3).x;
    vec2 e = smoothstep(20.0, 15.0, abs(W.xz));
    float f = uFog * exp(-y * 1.7) / (1.7 * dy) * (0.55 + 1.5 * smoothstep(-0.12, 0.3, bank)) * (0.35 + 1.1 * smoothstep(-9.0, 16.0, L - uMid));
    f = (1.0 - exp(-f)) * e.x * e.y * smoothstep(-0.35, 0.0, W.y) * (1.0 - 0.8 * em);
    float mu = max(dot(v / L, uSun), 0.0);
    c = mix(c, vec3(0.83, 0.89, 0.93) + vec3(0.3, 0.2, 0.08) * mu * mu, f);
  }
  c += vec3(1.0, 0.84, 0.55) * a.y * 0.4;
  c += texture2D(uB, vUv).rgb * vec3(0.30, 0.21, 0.13);
  // very bright colours ease toward white instead of clipping
  if (!back) {
    vec3 k = max(c - 0.8, 0.0);
    c = min(c, 0.8) + 0.2 * (1.0 - exp(-k / 0.26));
  }
  float g = dot(c, vec3(0.3, 0.59, 0.11));
  c = clamp(mix(vec3(g), c, 1.06), 0.0, 1.0);
  gl_FragColor = vec4(c + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

// Quality steps: a slow device moves down one at a time (see frame)
export const STEPS = [
  { pr: 2, fx: 1, ao: 12, grass: 1, soft: 2 },
  { pr: 1.5, fx: 1, ao: 8, grass: 0.7, soft: 2 },
  { pr: 1.25, fx: 1, ao: 6, grass: 0.45, soft: 1 },
  { pr: 1, fx: 1, ao: 0, grass: 0.25, soft: 1 },
  { pr: 1, fx: 0, ao: 0, grass: 0, soft: 1 },
];
export class LuxFx {
  constructor(R) {
    this.R = R;
    const gl2 = R.capabilities.isWebGL2,
      hf = gl2 && (R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float'));
    this.type = hf ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const U = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }])),
      mk = (f, u) => new THREE.ShaderMaterial({ uniforms: U(u), vertexShader: QV, fragmentShader: f, depthTest: false, depthWrite: false });
    const M4 = () => new THREE.Matrix4(),
      V2 = () => new THREE.Vector2(),
      V3 = () => new THREE.Vector3();
    this.ip = M4();
    this.mAO = mk(AO_FRAG, { uD: null, uMap: null, uIP: this.ip, uCam: M4(), uSM: M4(), uPx: V2(), uSun: V3(), uEye: V3(), uOn: 1, uT: 0, uScale: 1, uTaps: 12 });
    this.mBl = mk(AOBLUR, { uT: null, uD: null, uDir: V2(), uNF: V2() });
    this.mPick = mk(PICK, { uT: null });
    this.mDn = mk(DOWN, { uT: null, uPx: V2() });
    this.mUp = mk(UP, { uT: null, uB: null, uPx: V2(), uK: 1 });
    this.mJoin = mk(JOIN, { uS: null, uD: null, uA: null, uB: null, uIP: this.ip, uCam: M4(), uSun: V3(), uEye: V3(), uT: 0, uAO: 1, uFog: 0.16, uMid: 40 });
    this.mats = [this.mAO, this.mBl, this.mPick, this.mDn, this.mUp, this.mJoin];
    this.size = new THREE.Vector2();
    this.w = this.h = 0;
  }
  _rt(w, h, type) {
    const r = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false });
    r.texture.generateMipmaps = false;
    return r;
  }
  _free() {
    for (const r of this.all || []) {
      if (r.depthTexture) r.depthTexture.dispose();
      r.dispose();
    }
    this.all = [];
    this.w = this.h = 0;
  }
  _fit(w, h) {
    if (w === this.w && h === this.h) return;
    this._free();
    this.w = w;
    this.h = h;
    const m = new THREE.WebGLMultisampleRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: this.type, format: THREE.RGBAFormat, stencilBuffer: false });
    m.samples = 4;
    m.texture.generateMipmaps = false;
    m.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.main = m;
    const hw = Math.max(1, w >> 1),
      hh = Math.max(1, h >> 1);
    this.a = this._rt(hw, hh, THREE.UnsignedByteType);
    this.b = this._rt(hw, hh, THREE.UnsignedByteType);
    this.dn = [];
    this.up = [];
    for (let i = 0; i < 6; i++) this.dn.push(this._rt(Math.max(1, hw >> i), Math.max(1, hh >> i), this.type));
    for (let i = 0; i < 5; i++) this.up.push(this._rt(Math.max(1, hw >> i), Math.max(1, hh >> i), this.type));
    this.all = [m, this.a, this.b, ...this.dn, ...this.up];
  }
  _go(mat, to) {
    this.quad.material = mat;
    this.R.setRenderTarget(to);
    this.R.render(this.scene, this.cam);
  }
  // o: taps of ambient occlusion (0: none), rays, fog, mid (distance to the
  // middle of the scene)
  render(S, C, dl, o) {
    const R = this.R;
    R.getDrawingBufferSize(this.size);
    this._fit(this.size.x, this.size.y);
    R.setRenderTarget(this.main);
    R.render(S, C);
    // the lamp's shadows do not need drawing again for the passes below
    const au = R.shadowMap.autoUpdate;
    R.shadowMap.autoUpdate = false;
    const D = this.main.depthTexture;
    this.ip.copy(C.projectionMatrixInverse);
    if (o.taps > 0) {
      const u = this.mAO.uniforms,
        map = dl.shadow.map;
      u.uD.value = D;
      u.uMap.value = map ? map.texture : null;
      u.uOn.value = o.rays && map ? 1 : 0;
      u.uCam.value.copy(C.matrixWorld);
      u.uSM.value.copy(dl.shadow.matrix);
      u.uPx.value.set(1 / this.w, 1 / this.h);
      u.uSun.value.copy(LX.sun.value);
      u.uEye.value.setFromMatrixPosition(C.matrixWorld);
      u.uT.value = LX.t.value;
      u.uScale.value = C.projectionMatrix.elements[5] * 0.5;
      u.uTaps.value = o.taps;
      this._go(this.mAO, this.a);
      const b = this.mBl.uniforms;
      b.uD.value = D;
      b.uNF.value.set(C.near, C.far);
      b.uT.value = this.a.texture;
      b.uDir.value.set(1 / this.a.width, 0);
      this._go(this.mBl, this.b);
      b.uT.value = this.b.texture;
      b.uDir.value.set(0, 1 / this.a.height);
      this._go(this.mBl, this.a);
    }
    this.mPick.uniforms.uT.value = this.main.texture;
    this._go(this.mPick, this.dn[0]);
    for (let i = 1; i < 6; i++) {
      const s = this.dn[i - 1];
      this.mDn.uniforms.uT.value = s.texture;
      this.mDn.uniforms.uPx.value.set(1 / s.width, 1 / s.height);
      this._go(this.mDn, this.dn[i]);
    }
    let src = this.dn[5];
    for (let i = 4; i >= 0; i--) {
      const u = this.mUp.uniforms;
      u.uT.value = src.texture;
      u.uB.value = this.dn[i].texture;
      u.uPx.value.set(1 / src.width, 1 / src.height);
      u.uK.value = 0.85;
      this._go(this.mUp, this.up[i]);
      src = this.up[i];
    }
    const j = this.mJoin.uniforms;
    j.uS.value = this.main.texture;
    j.uD.value = D;
    j.uA.value = this.a.texture;
    j.uB.value = this.up[0].texture;
    j.uCam.value.copy(C.matrixWorld);
    j.uSun.value.copy(LX.sun.value);
    j.uEye.value.setFromMatrixPosition(C.matrixWorld);
    j.uT.value = LX.t.value;
    j.uAO.value = o.taps > 0 ? 1 : 0;
    j.uFog.value = o.fog;
    j.uMid.value = o.mid;
    this._go(this.mJoin, null);
    R.shadowMap.autoUpdate = au;
  }
  dispose() {
    this._free();
    this.quad.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}
