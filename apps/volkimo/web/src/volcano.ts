// @ts-nocheck
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { heroPace, trimPuffs, applyRockDetail, cavity, addStudioLights, shadowSize, rockWatch, mottle, erosion, createPuffs, dioramaLight, fitDiorama, dioramaTable, LAND_VERT, waterWaves, swellSide, SWELL_GLSL, WAVE_T, seaDepth, SEA_GLSL } from './look';
import { LX, useTile, groundMat, lavaMat, translucent, grassMesh, glowing } from './lux';
import { canRich, createRich, goldenLight, goldenLamps } from './rich';
import { Forest } from './forest';
import { bevelBox, hardMat, chiselGeo, VEHICLES, BOATS, roofModel, personModel, headModel, umbrellaModel, frondModel, trunkModel, pineModel, billboardModel, crustModel } from './hardsurface';

// Merge non-indexed geometries that share position/normal/color attributes.
function mergeBufferGeometries(list) {
  const names = ['position', 'normal', 'color'];
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    let len = 0;
    for (const g of list) len += g.attributes[n].array.length;
    const arr = new Float32Array(len);
    let off = 0;
    for (const g of list) {
      arr.set(g.attributes[n].array, off);
      off += g.attributes[n].array.length;
    }
    out.setAttribute(n, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}

// Classification of volcanic eruptions in terms of cause (from the lesson,
// reworded): phreatic, phreatomagmatic and magmatic (with five kinds).
const CAUSES = {
  phreatic: {
    name: 'Phreatic eruption',
    color: '#3f8fb0',
    desc: 'A steam-driven eruption. Magma and hot rocks heat water underground until it suddenly flashes to steam, causing explosions of steam, ash and rock. No new magma comes out.',
    ex: 'Taal Volcano, 2020 eruption',
  },
  phreatomagmatic: {
    name: 'Phreatomagmatic eruption',
    color: '#4f6f9a',
    desc: 'An eruption caused when rising magma meets water, such as the sea, a lake or groundwater. The water flashes to steam and shatters the magma, producing violent explosions of fine ash and steam.',
    ex: 'Surtsey eruption in Iceland',
  },
  magmatic: {
    name: 'Magmatic eruptions',
    color: '#e8641b',
    desc: 'Driven by gas escaping from rising magma. As magma rises the pressure on it drops (decompression), so its gas forms bubbles and expands, a bit like opening a shaken bottle of soda. Depending on the type of magma, this makes gentle lava flows or violent explosions.',
    ex: 'Mount Etna in Italy',
    sub: ['hawaiian', 'strombolian', 'vulcanian', 'pelean', 'plinian'],
  },
};

const INFO = {
  hawaiian: {
    name: 'Hawaiian',
    vei: 'VEI 0–1',
    shape: 'Shield volcano: wide and gently sloped',
    cause: 'Continuous release of magma from hotspots',
    ex: 'Kīlauea Volcano in Hawaii',
    desc: 'A type of effusive magmatic eruption characterized by lava fountains and steady lava flows.',
  },
  strombolian: {
    name: 'Strombolian',
    vei: 'VEI 1–2',
    shape: 'Cinder cone: small, steep and straight-sided',
    cause: 'Bursting of lava bubbles',
    ex: 'Stromboli Volcano in Italy',
    desc: 'Moderate eruptions involving bursts of lava blobs ejected into the air, usually at regular intervals.',
  },
  vulcanian: {
    name: 'Vulcanian',
    vei: 'VEI 2–3',
    shape: 'Stratovolcano: tall with steep, curved sides',
    cause: 'High pressure due to build-up of gas',
    ex: 'Sakurajima Volcano in Japan',
    desc: 'Short but violent eruptions that release dense clouds of ash, gas, and volcanic bombs.',
  },
  pelean: {
    name: 'Pelean',
    vei: 'VEI 3–4',
    shape: 'Stratovolcano with a lava dome in the crater',
    cause: 'Collapse of a lava dome',
    ex: 'Mount Pelée in Martinique',
    desc: 'Explosive eruptions that produce pyroclastic flows, which are fast-moving currents of hot gas and volcanic matter.',
  },
  plinian: {
    name: 'Plinian',
    vei: 'VEI 4–6+',
    shape: 'Large stratovolcano: tallest and steepest',
    cause: 'Long-time build-up of gas and magma',
    ex: 'Mount Pinatubo in 1991',
    desc: 'The most explosive type of eruption, characterized by columns of gas and ash rising high into the atmosphere.',
  },
  phreatic: {
    name: 'Phreatic',
    vei: 'VEI 0–2',
    shape: 'Crater lake with a low rim (maar)',
    cause: 'Water heated by magma and hot rocks flashes to steam',
    ex: 'Taal Volcano, 2020 eruption',
    desc: 'Hot rock below the crater lake boils the water: white steam and pieces of old rock blast out, but no new magma.',
  },
  phreatomagmatic: {
    name: 'Phreatomagmatic',
    vei: 'VEI 3 (Surtsey)',
    shape: 'Tuff cone: low, wide crater flooded by seawater',
    cause: 'Magma meeting water',
    ex: 'Surtsey eruption in Iceland (1963–1967)',
    desc: 'Seawater floods the crater and hits the magma: black jets of wet ash shoot out like rooster tails, white steam billows up, and rings of ash and steam (base surges) race out across the ground.',
  },
};

// rg: how rugged/rocky the slopes are (1 = the Vulcanian diorama look)
// hs: how much of the volcano is modelled as hard, sharp-edged slabs of rock
const SHAPES = {
  hawaiian: { R: 6.5, H: 2.1, cr: 0.9, fl: 1.9, a: 1.6, b: 1, rg: 0, hs: 1 },
  strombolian: { R: 3.2, H: 3, cr: 0.7, fl: 2.55, a: 1, b: 1, rg: 0, hs: 0 },
  vulcanian: { R: 5.2, H: 4.6, cr: 0.55, fl: 4.3, a: 1, b: 1.8, rg: 1, hs: 0 },
  pelean: { R: 5.2, H: 4.4, cr: 0.6, fl: 4.1, a: 1, b: 1.7, rg: 0, hs: 0 },
  plinian: { R: 6.2, H: 5.4, cr: 0.8, fl: 4.9, a: 1, b: 1.9, rg: 0, hs: 0 },
  phreatic: { R: 4.8, H: 1.3, cr: 2, fl: 0.3, a: 1, b: 1.3, rg: 0, hs: 0 },
  phreatomagmatic: { R: 3.8, H: 1.7, cr: 1.25, fl: 0.02, a: 1, b: 1.25, rg: 0, hs: 0 },
};

const LOOK = {
  hawaiian: { L: 0.97, gr: 2, ph: 0 },
  strombolian: { L: 0.75, gr: 0.88, ph: 0 },
  vulcanian: { L: 0.3, gr: 0.98, ph: 0 },
  pelean: { L: 0.4, gr: 0.7, ph: 0 },
  plinian: { L: 0.42, gr: 0.74, ph: 0 },
  phreatic: { L: 0, gr: 0.5, ph: 1 },
  phreatomagmatic: { L: 0, gr: 0.62, ph: 1 },
};

const cl = t => (t < 0 ? 0 : t > 1 ? 1 : t);
const sm = t => t * t * (3 - 2 * t);
const h2 = (x, y) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
function vn(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi),
    b = h2(xi + 1, yi),
    c = h2(xi, yi + 1),
    d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) =>
  vn(x, y) * 0.55 +
  vn(x * 2.03 + 5.2, y * 2.03 + 1.3) * 0.3 +
  vn(x * 4.1 + 9.7, y * 4.1 + 3.1) * 0.15;
// Unevenness of the ground, so no surface is flat and plain: broad swells
// and hollows, low mounds and sand ripples on the sea floor (added to its
// level, SEA_Y), and gentle rolls and hummocks on the island's lowland
const SEA_Y = -0.85;
const seaRel = (x, z) => {
  // the sea gets deeper away from the island, over broad hollows and rises,
  // hills, bumps, a few knolls and sand ripples
  const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - 13) / 7));
  let e = -0.9 * t * t * (3 - 2 * t);
  e += 1.4 * (fbm(x * 0.1 + 41, z * 0.1 - 17) - 0.5);
  e += 1.1 * (fbm(x * 0.26 - 9, z * 0.26 + 33) - 0.5);
  e += 0.35 * (fbm(x * 0.7 + 3, z * 0.7 - 5) - 0.5);
  e += 1.1 * Math.pow(Math.max(0, fbm(x * 0.17 + 5, z * 0.17 + 71) - 0.56) / 0.44, 1.3);
  e += 0.05 * Math.sin((x * 0.83 + z * 0.55) * 2.6 + 5 * fbm(x * 0.15 + 3, z * 0.15));
  return Math.max(-2.2, Math.min(0.45, e));
};
// colour of the sea floor (seen through the water): darker and bluer where
// it is deep, lighter and sandier on rises and knolls, with darker patches
// of weed and rock
const SCOL = [0, 0, 0];
const seaCol = (x, z, h) => {
  const d = Math.min(1, Math.max(0, (-h - 0.4) / 1.6)),
    n = vn(x * 0.9 + 7, z * 0.9 - 3) - 0.5,
    w = fbm(x * 0.35 - 2, z * 0.35 + 9),
    k = (0.9 + 0.3 * n) * (1 - 0.3 * Math.min(1, Math.max(0, (w - 0.6) / 0.12)));
  SCOL[0] = (0.22 - 0.18 * d) * k;
  SCOL[1] = (0.55 - 0.32 * d) * k;
  SCOL[2] = (0.55 - 0.24 * d) * k;
  return SCOL;
};
const seaFloor = (x, z) => SEA_Y + seaRel(x, z);
const landRel = (x, z) => 0.24 * (fbm(x * 0.33 + 13, z * 0.33 - 21) - 0.5) + 0.06 * (vn(x * 1.4 - 4, z * 1.4 + 8) - 0.5);

// Cross-section of each eruption: plate setting (0 subduction, 1 hot spot,
// 2 spreading ridge), magma chamber [x, y, half-width, half-height], a second
// deeper store (Hawaiian), conduit half-width, labels [text, x, y, side] and
// a short explanation of how the magma, gas, steam and water move.
const XS_MODES = ['hawaiian', 'strombolian', 'vulcanian', 'pelean', 'plinian', 'phreatic', 'phreatomagmatic'];
const XSC = {
  hawaiian: {
    set: 1,
    ch: [0, 0.35, 0.85, 0.3],
    ch2: [0, -2.5, 1.3, 0.38],
    w: 0.17,
    labels: [
      ['Lava lake', 0.45, 1.82, 'r'],
      ['Runny basalt, little gas', 0.0, 1.15, 'l'],
      ['Magma store', 0.7, 0.35, 'r'],
      ['Deeper magma store', 1.15, -2.5, 'r'],
      ['Plate moving over the hot spot', -6.5, -3.1, 'r'],
      ['Mantle plume (hot spot)', 0.7, -8.0, 'r'],
    ],
    cap: 'A hot spot (a plume of very hot mantle) melts rock under the middle of the plate. Runny basalt magma with little gas rises steadily into stores under the summit and up the conduit, then sprays out as lava fountains and flows away as lava.',
  },
  strombolian: {
    set: 0,
    ch: [0, -2.6, 1.1, 0.48],
    w: 0.16,
    labels: [
      ['Gas bubbles burst at the top', 0.0, 1.9, 'r'],
      ['Magma chamber', 1.05, -2.6, 'r'],
      ['Crust', -7.4, -2.4, 'r'],
      ['Sinking oceanic plate', -6.0, -4.3, 'r'],
      ['Water from the plate', -3.0, -5.0, 'l'],
      ['Mantle melts here', 0.9, -6.25, 'r'],
    ],
    cap: 'Where one plate sinks under another, water from it melts the mantle above, and the magma rises into a chamber. Gas collects into big bubbles that rise up the conduit and burst at the top every few seconds, throwing out glowing lava.',
  },
  vulcanian: {
    set: 0,
    ch: [0, -3.0, 1.4, 0.6],
    w: 0.15,
    labels: [
      ['Solid plug', 0.12, 4.15, 'r'],
      ['Trapped gas', 0.0, 3.45, 'l'],
      ['Thick, sticky magma', 0.0, 1.5, 'r'],
      ['Magma chamber', 1.35, -3.0, 'r'],
      ['Sinking oceanic plate', -6.0, -4.3, 'r'],
      ['Mantle melts here', 0.9, -6.25, 'r'],
    ],
    cap: 'Thick, sticky magma cools into a solid plug at the top of the conduit. Gas trapped under the plug builds up pressure until it shatters the plug in a short, violent blast; then a new plug forms.',
  },
  pelean: {
    set: 0,
    ch: [0, -3.0, 1.4, 0.6],
    w: 0.16,
    labels: [
      ['Lava dome', 0.3, 4.3, 'r'],
      ['Very thick magma', 0.0, 2.0, 'l'],
      ['Magma chamber', 1.35, -3.0, 'r'],
      ['Sinking oceanic plate', -6.0, -4.3, 'r'],
      ['Mantle melts here', 0.9, -6.25, 'r'],
    ],
    cap: 'Very thick magma oozes up and piles over the vent as a lava dome. When part of the dome collapses, hot gas and broken rock race down the slope as a pyroclastic flow.',
  },
  plinian: {
    set: 0,
    ch: [0, -3.3, 2.3, 0.85],
    w: 0.2,
    labels: [
      ['Jet of ash and gas', 0.0, 4.5, 'r'],
      ['Magma bursts into ash', 0.0, 3.6, 'l'],
      ['Gas bubbles grow', 0.0, 2.0, 'r'],
      ['Large magma chamber', 2.2, -3.3, 'r'],
      ['Sinking oceanic plate', -6.0, -4.3, 'r'],
      ['Mantle melts here', 0.9, -6.25, 'r'],
    ],
    cap: 'Gas-rich, sticky magma has built up in a large chamber for a long time. As it rises the gas bubbles grow, until the magma bursts into ash and gas that roars out of the vent in one continuous jet.',
  },
  phreatic: {
    set: 0,
    ch: [0, -3.4, 2.0, 0.65],
    w: 0.0,
    labels: [
      ['Crater lake', 1.2, 0.12, 'r'],
      ['Clay layer traps the steam', -1.6, -0.31, 'l'],
      ['Groundwater', -5.5, -1.3, 'r'],
      ['Hot water and steam', 1.1, -1.2, 'r'],
      ['Magma heats rock and water', 1.6, -3.4, 'r'],
      ['Sinking oceanic plate', -6.0, -4.3, 'r'],
    ],
    cap: 'Magma stays deep underground and heats the rock and groundwater above it. Steam builds up under a clay layer until it blasts out through the crater lake, throwing out old rock. No new magma reaches the surface.',
  },
  phreatomagmatic: {
    set: 2,
    ch: [0, -1.75, 0.9, 0.3],
    w: 0.17,
    labels: [
      ['Seawater in the crater', 0.7, -0.12, 'r'],
      ['Magma meets water', 0.0, -0.65, 'l'],
      ['Magma chamber', 0.85, -1.75, 'r'],
      ['Plates pulling apart', -6.5, -1.6, 'r'],
      ['Hot mantle rising', 0.3, -5.5, 'r'],
    ],
    cap: 'Rising basalt magma meets the seawater that floods the vent. The water flashes into steam at once, shattering the magma into black ash and blasting it out with the steam.',
  },
};
// The Earth under the sea floor (crust, plates and mantle) as real-looking
// rock. Shared by the cut face and the sides of the block, so their layers
// are the same and run on round each corner.
const GEO_GLSL = `// ---- The Earth under the sea floor, the same on the cut face and on the
// sides of the block. p: (x, height) in the world (the plates run along z);
// u: position along the surface, the same on both faces at a corner;
// g: height of the ground or sea floor here;
// pileH: how high the island stands above the sea floor here; t: time.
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
// top of the sinking oceanic plate (the trench is far off to the west, at x = -17)
float slabTop(float x) {
  float u = max(0.0, x + 17.0);
  return -1.15 - 0.022 * u * u;
}
// The ocean crust, from the top down (f: 0 at its top .. 1 at its bottom):
// pillow-shaped lumps of lava that cooled in the sea, then a zone of
// upright sheets of rock (old feeder cracks), then coarse-grained gabbro
vec3 oceanCrust(vec3 c, vec2 q, float u, float mott, float f, inout float rim) {
  float y = q.y;
  float fz = f + 0.08 * (wf(vec2(u * 0.6, 3.3)) - 0.5);
  vec3 col;
  float r2 = 0.0;
  if (fz < 0.38) {
    col = c * vec3(0.92, 0.95, 1.1) * (0.8 + 0.4 * mott);
    col *= 1.0 - 0.3 * smoothstep(0.78, 0.86, wn(q * vec2(26.0, 30.0)));
    float pw = stones(q + vec2(4.0, 1.0), 0.36, 0.11, 0.2, 0.8, r2);
    col = mix(col, c * (1.18 + 0.2 * wn(q * 9.0)), pw * 0.55);
    rim = max(rim, r2);
  } else if (fz < 0.66) {
    float s = wn(vec2(u * 7.0 + 2.5 * wn(vec2(u * 0.7, y * 1.3)), y * 0.35));
    col = c * vec3(1.45, 1.38, 1.3) * (0.92 + 0.3 * mott) * (0.78 + 0.36 * smoothstep(0.35, 0.65, s));
    col *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.05, abs(s - 0.5)));
  } else {
    col = c * vec3(0.95, 1.12, 1.0) * (0.78 + 0.34 * mott);
    float sp = wn(q * vec2(48.0, 48.0)), sp2 = wn(q * vec2(31.0, 37.0) + 7.0);
    col = mix(col, c * 1.65, 0.6 * smoothstep(0.7, 0.8, sp));
    col *= 1.0 - 0.3 * smoothstep(0.72, 0.82, sp2);
  }
  return col;
}
// rock of the plate below the crust (mantle rock that moves with the
// plate): blocky and fractured
vec3 blocky(vec3 c, vec2 q, float mott, inout float rim) {
  vec3 col = c * (0.82 + 0.36 * mott);
  float r2;
  float st = stones(q + vec2(2.0, 8.0), 0.8, 0.14, 0.32, 0.5, r2);
  col = mix(col, c * (1.12 + 0.25 * wn(q * 12.0)), st * 0.7);
  rim = max(rim, r2);
  return col;
}
// the hot mantle, slowly churning, with paler streaks of rising hot rock
vec3 mantle(vec2 q, float k, vec3 c1, vec3 c2, float t) {
  vec3 col = mix(c1, c2, k);
  float w = wf(vec2(q.x * 0.22 + t * 0.015, q.y * 0.3 - t * 0.01));
  col *= 0.8 + 0.32 * wf(vec2(q.x * 0.5 + 2.0 * w, q.y * 0.6 - t * 0.01));
  float st = wf(vec2(q.x * 0.35 + 3.0 * w, q.y * 1.1 - t * 0.03));
  col = mix(col, col * vec3(1.4, 1.18, 0.88), 0.7 * smoothstep(0.55, 0.72, st));
  // and darker, cooler rock sinking back down
  col *= 1.0 - 0.22 * smoothstep(0.6, 0.78, wf(vec2(q.x * 0.3 - 2.0 * w + 9.0, q.y * 0.8 + t * 0.02)));
  col *= 0.94 + 0.1 * wn(q * vec2(7.0, 3.0) + vec2(0.0, -t * 0.05));
  return col;
}
vec3 rockAt(vec2 p, float u, float g, float pileH, float t) {
  float y = p.y;
  vec2 q = vec2(u, y);
  float mott = wf(q * vec2(0.9, 1.6) + 3.0);
  float grain = 0.88 + 0.16 * wn(q * vec2(40.0, 52.0)) + 0.08 * (wn(q * vec2(9.0, 14.0)) - 0.5);
  // the boundaries between the layers are wavy, and the layers below the
  // sea floor bend with it (deeper under its hollows)
  float wa = 0.45 * (wf(vec2(u * 0.17, 4.1)) - 0.5) + 0.3 * (wf(vec2(u * 0.42, 1.3)) - 0.5);
  float wb = 0.75 * (wf(vec2(u * 0.09, 7.7)) - 0.5) + 0.4 * (wf(vec2(u * 0.3, 2.2)) - 0.5);
  float fl = min(g, -0.85), dr = fl + 0.85;
  float rim = 0.0, seam = 9.0, crack = 0.0;
  vec3 col;
  // sand and mud on the sea floor, in thin layers that follow it; thinning
  // out under the island
  float sedT = fl - 0.2 + 0.2 * smoothstep(0.0, 0.3, pileH) + 0.05 * (wn(vec2(u * 1.7, 3.0)) - 0.5);
  if (y > sedT) {
    float bw = (max(g, fl) - y) * 13.0 + 0.6 * (wf(vec2(u * 0.5, y * 2.0)) - 0.5);
    float r = wh(vec2(floor(bw), 7.0));
    col = mix(vec3(0.5, 0.44, 0.34), vec3(0.64, 0.57, 0.44), mott) * (0.86 + 0.22 * r);
    col *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 0.12, fract(bw)));
    float st = stones(q, 0.2, 0.015, 0.04, 0.35, rim);
    col = mix(col, vec3(0.76, 0.72, 0.64), st * 0.6);
    seam = y - sedT;
  } else if (uSet < 0.5) {
    // ---- subduction zone ----
    float st0 = slabTop(p.x), sl = 0.044 * max(0.0, p.x + 17.0);
    float dp = (st0 - y) / sqrt(1.0 + sl * sl) + 0.6 * wa;
    float cb = -4.0 + wb + 0.6 * dr, lb = -5.0 + wb + 0.4 * dr;
    if (dp > 0.0 && dp < 0.5) {
      // the crust of the sinking plate
      col = oceanCrust(vec3(0.21, 0.24, 0.3), q, u, mott, dp / 0.5, rim);
      seam = min(dp, 0.5 - dp);
    } else if (dp >= 0.5 && dp < 1.8) {
      col = blocky(vec3(0.27, 0.31, 0.26), q, mott, rim);
      seam = min(dp - 0.5, 1.8 - dp);
    } else if (dp < 0.0 && p.x < -14.0 && y > -1.15) {
      // mud and sand scraped off into the trench, in squeezed bands
      float bw = (y + 1.15) * 5.0 + 0.8 * (wf(vec2(u * 0.4, y * 0.6 + 9.0)) - 0.5);
      float r = wh(vec2(floor(bw), 4.0)), fb = fract(bw);
      col = (r < 0.5 ? vec3(0.46, 0.4, 0.31) : vec3(0.54, 0.47, 0.36)) * (0.85 + 0.25 * mott);
      col *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.08, fb));
      seam = -dp;
    } else if (dp < 0.0 && y > cb) {
      // crust of the overriding plate: speckled, granite-like rock in
      // thick, slightly tilted beds
      col = vec3(0.5, 0.43, 0.36) * (0.8 + 0.36 * mott);
      float sp = wn(q * vec2(70.0, 70.0));
      col *= 1.0 - 0.35 * smoothstep(0.72, 0.8, sp);
      col = mix(col, vec3(0.7, 0.64, 0.56), 0.5 * smoothstep(0.08, 0.02, sp));
      float bd = fract((y - cb) * 1.4 + 0.12 * u * 0.2 + 0.5 * (wf(vec2(u * 0.2, 5.0)) - 0.5));
      col *= 1.0 - 0.15 * (1.0 - smoothstep(0.0, 0.06, bd));
      crack = 1.0;
      seam = min(abs(y - cb), -dp);
    } else if (dp < 0.0 && y > lb) {
      col = blocky(vec3(0.33, 0.35, 0.26), q, mott, rim);
      seam = min(abs(y - cb), abs(y - lb));
    } else {
      col = mantle(q, clamp((-y - 4.0) / 9.0, 0.0, 1.0), vec3(0.48, 0.34, 0.22), vec3(0.62, 0.27, 0.12), t);
      seam = min(abs(y - lb), abs(dp - 1.8));
    }
  } else if (uSet < 1.5) {
    // ---- hot spot under an oceanic plate ----
    float c1 = -2.0 + wa + 0.85 * dr, c2 = -4.2 + wb + 0.45 * dr;
    if (y > c1) {
      col = oceanCrust(vec3(0.24, 0.23, 0.24), q, u, mott, (sedT - y) / max(0.2, sedT - c1), rim);
      crack = 1.0;
      seam = min(y - c1, sedT - y);
    } else if (y > c2) {
      col = blocky(vec3(0.29, 0.32, 0.26), q, mott, rim);
      seam = min(c1 - y, y - c2);
    } else {
      col = mantle(q, clamp((-y - 4.2) / 9.0, 0.0, 1.0), vec3(0.48, 0.34, 0.22), vec3(0.6, 0.28, 0.13), t);
      seam = c2 - y;
    }
  } else {
    // ---- spreading ridge: the plates pull apart ----
    float c1 = -2.3 + wa + 0.85 * dr, lb = -2.9 - min(2.0, 0.3 * abs(p.x)) + wb + 0.45 * dr;
    if (y > c1) {
      col = oceanCrust(vec3(0.24, 0.23, 0.24), q, u, mott, (sedT - y) / max(0.2, sedT - c1), rim);
      crack = 1.0;
      seam = min(y - c1, sedT - y);
    } else if (y > lb) {
      col = blocky(vec3(0.3, 0.32, 0.26), q, mott, rim);
      seam = min(c1 - y, y - lb);
    } else {
      float up = exp(-p.x * p.x / 6.0);
      col = mantle(q, max(clamp((-y - 3.0) / 9.0, 0.0, 1.0), up * 0.7), vec3(0.5, 0.34, 0.21), vec3(0.64, 0.28, 0.12), t);
      seam = lb - y;
    }
  }
  col *= grain;
  // dark seams along the boundaries
  col *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.05, seam));
  // fine cracks running down through the crust
  float ck = abs(wf(vec2(u * 1.3, y * 0.35)) - 0.5);
  col *= 1.0 - 0.3 * crack * (1.0 - smoothstep(0.0, 0.012, ck));
  // small shadow under each stone
  col *= 1.0 - 0.3 * rim;
  // a little darker toward the bottom of the block
  col *= 1.0 - 0.2 * (1.0 - smoothstep(-11.0, -9.8, y));
  return col;
}
`;
// the sides of the block: the same rock as the cut face (the plates run
// along z, so each side shows the layers found at its place on the cut)
const WALL_FRAG = `uniform float uShade;
uniform float uSet;
uniform float uT;
varying vec3 vW;
varying float vG;
${GEO_GLSL}void main() {
  vec3 col = rockAt(vW.xy, vW.x + vW.z, vG, 0.0, uT);
  gl_FragColor = vec4(col * uShade, 1.0);
}
`;
const XS_VERT = `attribute float aG;
uniform float uWT;
varying vec2 vP;
varying float vG;
${SWELL_GLSL}void main() {
  vec3 pp = position;
  // over the sea, the top of the cut rises and falls with the swell
  if (aG < 0.0 && pp.y > -0.001) pp.y += swell(pp.xz, uWT).z;
  vP = pp.xy;
  vG = aG;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pp, 1.0);
}
`;
const XS_FRAG = `uniform float uT;
uniform float uMode;
uniform float uSet;
uniform float uPh;
uniform float uPress;
uniform float uPlug;
uniform vec4 uCh;
uniform vec4 uCh2;
uniform vec4 uV;
uniform float uW;
varying vec2 vP;
varying float vG;
${GEO_GLSL}
${SEA_GLSL}
float xh(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float xh1(float n) { return xh(vec2(n, n * 0.371 + 1.7)); }
float xn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(xh(i), xh(i + vec2(1.0, 0.0)), f.x), mix(xh(i + vec2(0.0, 1.0)), xh(i + vec2(1.0, 1.0)), f.x), f.y);
}
float xf(vec2 p) { return xn(p) * 0.55 + xn(p * 2.03 + 5.2) * 0.3 + xn(p * 4.1 + 9.7) * 0.15; }
// colour of molten rock by heat (0: cooling crust .. 1: hottest)
vec3 heat(float k) {
  vec3 c = mix(vec3(0.22, 0.04, 0.02), vec3(0.78, 0.15, 0.03), smoothstep(0.0, 0.35, k));
  c = mix(c, vec3(1.0, 0.48, 0.08), smoothstep(0.3, 0.7, k));
  return mix(c, vec3(1.0, 0.86, 0.42), smoothstep(0.72, 1.0, k));
}
// centre line of the conduit
float cxAt(float y) { return 0.05 * sin(y * 1.9 + 0.7) + 0.03 * sin(y * 4.3); }
// bubbles rising in a narrow channel; q.x: offset from its centre
float bubbles(vec2 q, float w, float speed, float cell, float rmax, float dens) {
  float yy = q.y - uT * speed;
  float id = floor(yy / cell);
  float m = 0.0;
  for (int k = -1; k <= 1; k++) {
    float i = id + float(k);
    if (xh1(i) > dens) continue;
    float rr = rmax * (0.45 + 0.55 * xh1(i + 5.1));
    vec2 c = vec2((xh1(i + 17.3) - 0.5) * 2.0 * max(0.0, w - rr), (i + 0.5) * cell + uT * speed);
    float d = length(vec2(q.x, q.y) - c) / rr;
    m = max(m, 1.0 - smoothstep(0.75, 1.0, d));
  }
  return m;
}
// chevrons showing which way a plate moves: a along the motion, b across
float chev(float a, float b, float hw) {
  if (abs(b) > hw) return 0.0;
  float f = fract(a * 0.7 + abs(b) * 0.45);
  return smoothstep(0.0, 0.03, f) * (1.0 - smoothstep(0.07, 0.12, f));
}

void main() {
  vec2 p = vP;
  float g = vG, t = uT, fl = uV.x, H = uV.y, cr = uV.z, VR = uV.w;
  float yb = -0.85;
  vec3 col;
  // ---------------- water above the ground (the sea) ----------------
  if (p.y > g + 0.002) {
    // darker the deeper it is, as less and less light gets down there (the
    // same colours as the water on the sides of the block)
    col = seaTint(1.0 - exp(-(max(-p.y, 0.0) + 0.25) / 1.0));
    col *= 0.92 + 0.08 * xn(vec2(p.x * 3.0 + t * 0.3, p.y * 9.0));
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  float d = g - p.y;
  // The volcano and its island are built on top of the crust and are part
  // of it: their base sinks into the crust under the volcano (the crust
  // bends under the weight), and the boundary is ragged, with the lava
  // layers and the crust rock grading and fingering into each other.
  // (only on the island: mounds on the open sea floor are just sea floor)
  float isl = 1.0 - smoothstep(12.5, 14.0, abs(p.x));
  float pileH = max(0.0, g - yb) * isl;
  float root = (0.2 + 0.75 * (1.0 - smoothstep(0.0, 1.3 * VR, abs(p.x)))) * smoothstep(0.0, 0.45, pileH);
  float base = yb - root + 0.12 * (xn(vec2(p.x * 1.3, 2.0)) - 0.5) + (1.0 - isl) * 40.0;
  float wv = smoothstep(-0.09, 0.09, p.y - base + 0.26 * (xf(p * vec2(1.7, 4.5) + 7.0) - 0.5));
  vec3 vcol = vec3(0.0), ccol = vec3(0.0);
  // ---------------- rock: volcano and island layers ----------------
  if (wv > 0.0) {
    float th = uMode < 0.5 ? 0.1 : (uMode < 1.5 ? 0.12 : (uMode > 4.5 ? 0.11 : 0.16));
    float l = d / th + 0.7 * xn(vec2(p.x * 1.1, d * 1.7));
    float idx = floor(l), band = fract(l), r = xh1(idx + 3.0);
    vec3 a1, a2;
    if (uMode < 0.5) { a1 = vec3(0.19, 0.18, 0.19); a2 = vec3(0.36, 0.21, 0.16); }
    else if (uMode < 1.5) { a1 = vec3(0.34, 0.17, 0.13); a2 = vec3(0.16, 0.14, 0.14); }
    else if (uMode < 4.5) { a1 = vec3(0.29, 0.28, 0.29); a2 = vec3(0.55, 0.48, 0.39); }
    else if (uMode < 5.5) { a1 = vec3(0.33, 0.31, 0.3); a2 = vec3(0.56, 0.49, 0.36); }
    else { a1 = vec3(0.57, 0.44, 0.25); a2 = vec3(0.41, 0.32, 0.2); }
    col = mix(a1, a2, step(0.5, r));
    if (uMode > 3.5 && uMode < 4.5 && r > 0.82) col = vec3(0.74, 0.7, 0.62); // pale pumice layers
    col *= mix(0.72, 1.0, smoothstep(0.0, 0.07, band));
    col *= 0.86 + 0.24 * xn(p * vec2(11.0, 34.0));
    // soil on dry land, beach sand along the coast
    if (p.y > 0.04 && d < 0.05 && abs(p.x) > VR) col = mix(vec3(0.3, 0.24, 0.14), vec3(0.75, 0.62, 0.38), 1.0 - smoothstep(0.05, 0.35, g));
    // the lowest lava layers are older, more broken and darker
    col *= 1.0 - 0.18 * (1.0 - smoothstep(base, base + 0.7, p.y));
    vcol = col;
  }
  if (wv < 1.0) {
  // the crust bends down under the volcano, less and less deeper down
  vec2 p0 = p;
  p.y += root * smoothstep(-6.0, yb, p.y);
  // the rock layers: the same as on the sides of the block
  col = rockAt(p, p.x, g, pileH, t);
  if (uSet < 0.5) {
    // ---------------- subduction zone ----------------
    float st = slabTop(p.x), sl = 0.044 * max(0.0, p.x + 17.0);
    float dp = (st - p.y) / sqrt(1.0 + sl * sl);
    // which way the sinking plate moves
    if (dp > 0.0 && dp < 0.5) col = mix(col, vec3(0.75, 0.8, 0.85), 0.3 * chev(p.x - t * 0.15, dp - 0.25, 0.2));
    else if (dp >= 0.5 && dp < 1.8) col = mix(col, vec3(0.7, 0.75, 0.68), 0.25 * chev(p.x - t * 0.15, dp - 1.15, 0.45));
    // water squeezed out of the sinking plate rises into the mantle above it
    if (dp < -0.05 && dp > -1.2 && p.x > -4.5 && p.x < 1.5) {
      vec2 q = p * 3.5 + vec2(0.0, -t * 0.45);
      vec2 cell = floor(q), fq = fract(q) - 0.5;
      vec2 o = vec2(xh(cell) - 0.5, xh(cell + 3.7) - 0.5) * 0.6;
      if (xh(cell + 9.1) > 0.5 && length(fq - o) < 0.2) col = mix(col, vec3(0.42, 0.7, 0.95), 0.9);
    }
    // the mantle above the plate partly melts
    vec2 mz = (p - vec2(-0.6, -6.25)) / vec2(2.2, 0.65);
    float mm = 1.0 - length(mz) + 0.25 * (xf(p * 3.0 + t * 0.1) - 0.5);
    if (mm > 0.0 && dp < -0.1) col = mix(col, heat(0.45 + 0.35 * xn(p * 6.0 - t * 0.3)), smoothstep(0.0, 0.25, mm) * smoothstep(0.4, 0.5, xn(p * 3.5 + vec2(0.0, -t * 0.2))));
  } else if (uSet < 1.5) {
    // ---------------- hot spot under an oceanic plate ----------------
    if (p.y < -2.0 && p.y > -4.2) col = mix(col, vec3(0.7, 0.74, 0.66), 0.22 * chev(-p.x - t * 0.15, p.y + 3.1, 0.6));
    // the mantle plume: a column of hot rock rising from deep below, spreading
    // out in a mushroom head under the plate
    float pw = 1.0 + 0.2 * sin(p.y * 0.9 + t * 0.5);
    float head = length((p - vec2(0.0, -4.85)) / vec2(4.4, 0.75));
    float pl = max(1.0 - abs(p.x) / pw, 0.0) * step(p.y, -4.5) + max(0.0, 1.0 - head);
    pl += 0.2 * (xf(vec2(p.x * 1.4, p.y * 0.8 - t * 0.5)) - 0.5);
    if (pl > 0.0 && p.y < -4.15) col = mix(col, heat(0.4 + 0.45 * xf(vec2(p.x * 1.6, p.y * 0.9 - t * 0.55))), smoothstep(0.0, 0.3, pl));
  } else {
    // ---------------- spreading ridge: the plates pull apart ----------------
    if (p.y > -2.3) col = mix(col, vec3(0.75, 0.75, 0.75), 0.25 * chev(abs(p.x) - t * 0.15, p.y + 1.6, 0.35) * step(1.6, abs(p.x)));
    float mz = 1.0 - length((p - vec2(0.0, -3.4)) / vec2(1.4, 0.6)) + 0.25 * (xf(p * 3.0 - t * 0.1) - 0.5);
    if (mz > 0.0) col = mix(col, heat(0.5 + 0.3 * xn(p * 6.0 - t * 0.3)), smoothstep(0.0, 0.25, mz) * step(0.45, xn(p * 5.0 + vec2(0.0, -t * 0.25))));
  }
  ccol = col;
  p = p0;
  }
  col = mix(ccol, vcol, wv);

  // ---------------- magma: chamber, feeders and conduit ----------------
  float mag = 0.0, mk = 0.0, halo = 0.0;
  // the magma chamber: an irregular body of slowly churning magma with a
  // mushy, crystal-rich rim (and gas bubbles collecting near its roof)
  vec2 cq = (p - uCh.xy) / uCh.zw;
  float ce = 1.0 - length(cq) + 0.22 * (xf(p * 1.4 + 3.0) - 0.5) + 0.1 * (xn(p * 5.0) - 0.5);
  halo = max(halo, exp(-max(0.0, -ce) * 3.0) * 0.6);
  if (ce > 0.0) {
    float cv = xf(vec2(p.x * 1.3 + 0.4 * sin(t * 0.15 + p.y * 2.0), p.y * 2.4 - t * 0.12));
    mk = mix(0.42, 0.95, cv);
    mk = mix(0.22 + 0.25 * xn(p * 26.0), mk, smoothstep(0.0, 0.16, ce));
    if (uMode > 0.5 && uMode < 4.5) {
      vec2 bq = p * vec2(7.0, 7.0) + vec2(0.0, -t * 0.25);
      vec2 bc = floor(bq), bf = fract(bq) - 0.5;
      float gas = smoothstep(-0.2, 0.7, cq.y) * (uMode > 3.5 ? 0.75 : 0.45);
      if (xh(bc + 4.4) < gas && length(bf - (vec2(xh(bc), xh(bc + 1.3)) - 0.5) * 0.4) < 0.18) mk = 0.1;
    }
    mag = 1.0;
  }
  // a second, deeper store (Hawaiian)
  if (uCh2.z > 0.0) {
    vec2 c2 = (p - uCh2.xy) / uCh2.zw;
    float e2 = 1.0 - length(c2) + 0.12 * (xf(p * 2.5 + 7.0) - 0.5);
    halo = max(halo, exp(-max(0.0, -e2) * 3.0) * 0.5);
    if (e2 > 0.0) { mk = max(mk, mix(0.4, 0.9, xf(p * 2.0 + vec2(0.0, t * 0.1)))); mag = 1.0; }
  }
  // feeder channels that carry magma up from the source to the chambers
  float src = uSet < 0.5 ? -6.0 : (uSet < 1.5 ? -4.2 : -3.0);
  float lowTop = uCh2.z > 0.0 ? uCh2.y : uCh.y;
  if (p.y > src && p.y < lowTop) {
    float fx = (uSet < 0.5 ? mix(-0.6, 0.0, smoothstep(src, lowTop, p.y)) : 0.0) + 0.08 * sin(p.y * 2.3 + 1.0);
    float fw = 0.07 + 0.04 * xn(vec2(1.0, p.y * 2.0));
    float fd = abs(p.x - fx);
    halo = max(halo, exp(-fd * 4.0) * 0.35);
    if (fd < fw) { mag = 1.0; mk = max(mk, 0.55 + 0.3 * xn(vec2(fd * 20.0, p.y * 3.0 - t * 1.2))); }
    // blobs of magma rising through the mantle and crust
    for (int k = 0; k < 3; k++) {
      float ph = fract(t * 0.05 + float(k) / 3.0);
      float by = mix(src, lowTop - 0.2, ph);
      float bx = (uSet < 0.5 ? mix(-0.6, 0.0, ph) : 0.0) + 0.08 * sin(by * 2.3 + 1.0);
      float bd = length((p - vec2(bx, by)) / vec2(0.2, 0.3));
      if (bd < 1.0) { mag = 1.0; mk = max(mk, 0.65 - 0.25 * bd); }
    }
  }
  if (uCh2.z > 0.0 && p.y > uCh2.y && p.y < uCh.y) {
    float fd = abs(p.x - 0.06 * sin(p.y * 3.0));
    halo = max(halo, exp(-fd * 4.0) * 0.35);
    if (fd < 0.08) { mag = 1.0; mk = max(mk, 0.7 + 0.25 * xn(vec2(fd * 20.0, p.y * 3.0 - t * 1.5))); }
  }
  // the conduit (not for a phreatic eruption, where magma stays deep)
  float ctop = uCh.y + uCh.w * 0.7;
  if (uMode < 4.5 || uMode > 5.5) {
    float cx = cxAt(p.y);
    float w = uW * (0.85 + 0.3 * xn(vec2(3.0, p.y * 1.5)));
    if (uMode > 3.5 && uMode < 4.5) w *= 1.0 + 0.9 * smoothstep(fl - 1.4, fl, p.y);
    else if (uMode > 1.5 && uMode < 3.5) w *= 1.0 + 0.7 * smoothstep(fl - 1.0, fl, p.y);
    float cdist = abs(p.x - cx);
    if (p.y > ctop - 0.2 && p.y < fl + 0.02) {
      halo = max(halo, exp(-max(0.0, cdist - w) * 3.5) * 0.5);
      if (cdist < w) {
        vec2 q = vec2(p.x - cx, p.y);
        float speed = uMode < 0.5 ? 1.1 : (uMode < 1.5 ? 0.6 : (uMode < 3.5 ? 0.15 : (uMode < 4.5 ? 0.9 : 1.0)));
        float flow = xn(vec2(q.x * 9.0, q.y * 3.0 - t * speed * 3.0));
        float edge = 1.0 - smoothstep(w * 0.4, w, cdist);
        float hot = uMode < 0.5 ? 0.92 : (uMode < 1.5 ? 0.75 : (uMode < 3.5 ? 0.5 : (uMode < 4.5 ? 0.62 : 0.85)));
        mk = max(mk, (hot - 0.25 + 0.25 * flow) * mix(0.55, 1.0, edge));
        mag = 1.0;
        // gas bubbles in the rising magma
        float bub = 0.0;
        if (uMode < 0.5) bub = bubbles(q, w, 1.1, 0.22, 0.045, 0.35);
        else if (uMode < 1.5) {
          bub = bubbles(q, w, 0.6, 0.18, 0.05, 0.5);
          // a big gas slug rises up the conduit and bursts at the top
          float sy = mix(ctop + 0.2, fl - 0.1, uPh), sh = mix(0.12, 0.42, uPh);
          float sd = length(vec2(q.x / (w * 0.82), (p.y - sy) / sh));
          bub = max(bub, 1.0 - smoothstep(0.85, 1.0, sd));
        } else if (uMode < 2.5) {
          float gz = smoothstep(fl - 1.6, fl - 0.6, p.y);
          bub = bubbles(q, w, 0.15, 0.08, mix(0.025, 0.07, uPress), mix(0.3, 1.0, uPress) * gz);
        } else if (uMode < 3.5) bub = bubbles(q, w, 0.15, 0.2, 0.03, 0.3);
        else if (uMode < 4.5) {
          float v = smoothstep(ctop, fl - 1.3, p.y);
          bub = bubbles(q, w, 0.9, mix(0.2, 0.08, v), mix(0.02, 0.07, v), mix(0.25, 1.0, v));
        } else bub = bubbles(q, w, 1.0, 0.25, 0.04, 0.3);
        mk = mix(mk, 0.08, bub * 0.85);
      }
    }
  }
  // lava pond in the crater (Hawaiian, Strombolian)
  if (uMode < 1.5 && abs(p.x) < cr * 0.85 && p.y > fl - 0.24 * (1.0 - (p.x / (cr * 0.85)) * (p.x / (cr * 0.85)))) {
    mag = 1.0;
    float crust = step(0.62, xn(vec2(p.x * 5.0 - t * 0.2 * sign(p.x), p.y * 18.0)));
    mk = max(mk, mix(0.9, 0.3, crust * smoothstep(fl - 0.08, fl, p.y)));
  }
  // rock near hot magma is baked reddish
  col = mix(col, col * vec3(1.28, 0.82, 0.66) + vec3(0.06, 0.0, 0.0), clamp(halo, 0.0, 1.0) * (1.0 - mag));
  if (mag > 0.5) col = heat(clamp(mk, 0.0, 1.0));

  // ---------------- what happens near the top, by eruption type ----------------
  float cx = cxAt(p.y), cdist = abs(p.x - cx);
  if (uMode > 1.5 && uMode < 2.5) {
    // Vulcanian: a solid plug of cooled magma caps the conduit and gas
    // trapped below builds pressure until the plug shatters. Fresh magma
    // then rises to refill the open vent, and its top cools and hardens
    // into a new plug
    float wv = uW * (1.0 + 0.7 * smoothstep(fl - 1.0, fl, p.y));
    if (cdist < wv && p.y > fl - 0.5 && p.y < fl + 0.02) {
      float tv = uPh * 9.0;
      float mt = fl - 0.5 + 0.54 * smoothstep(0.15, 1.3, tv);
      float pb = fl - 0.5 * uPlug;
      vec3 melt = heat((0.33 + 0.22 * xn(vec2((p.x - cx) * 9.0, p.y * 3.0 - t * 0.6))) * mix(0.6, 1.0, 1.0 - smoothstep(wv * 0.4, wv, cdist)));
      if (uPlug > 0.001 && p.y > pb) {
        // the new plug hardens from the top down; its cracks glow brighter
        // as the gas pressure under it builds
        float crk = 1.0 - smoothstep(0.0, 0.06, abs(xn(p * vec2(14.0, 9.0)) - 0.5));
        vec3 rock = mix(vec3(0.3, 0.27, 0.26) * (0.85 + 0.3 * xn(p * 30.0)), heat(0.7), crk * (0.2 + 0.8 * uPress));
        float k = clamp(uPlug * 1.6 - (fl - p.y) / 0.5 * 0.6, 0.0, 1.0);
        col = mix(melt, rock, k);
      } else if (p.y < mt) {
        // fresh magma rising into the empty vent, brightest at its surface
        col = mix(melt, heat(0.78), smoothstep(mt - 0.04, mt, p.y));
      } else {
        // just after the blast: ash and gas rush out of the open vent
        float s = xn(vec2((p.x - cx) * 12.0, p.y * 6.0 - t * 9.0));
        col = mix(vec3(0.36, 0.33, 0.3), vec3(0.66, 0.6, 0.54), s);
      }
    }
  } else if (uMode > 3.5 && uMode < 4.5) {
    // Plinian: above the fragmentation level the bubbly magma has burst
    // into a roaring jet of ash, pumice and gas
    float fy = fl - 1.3 + 0.08 * sin(p.x * 30.0 + t * 3.0);
    float w = uW * (0.85 + 0.3 * xn(vec2(3.0, p.y * 1.5))) * (1.0 + 0.9 * smoothstep(fl - 1.4, fl, p.y));
    if (cdist < w && p.y > fy && p.y < fl + 0.02) {
      float s = xn(vec2((p.x - cx) * 16.0, p.y * 4.0 - t * 9.0));
      col = mix(vec3(0.26, 0.23, 0.21), vec3(0.55, 0.49, 0.43), s);
      float sp = xn(vec2((p.x - cx) * 40.0, p.y * 12.0 - t * 14.0));
      col = mix(col, heat(0.85), smoothstep(0.82, 0.9, sp));
    }
  } else if (uMode > 4.5 && uMode < 5.5) {
    // Phreatic: magma stays deep and heats the groundwater; steam builds up
    // under a sealing clay layer until it blasts out through the crater lake
    float lakeB = fl - 0.35;
    float u = p.x / 2.8;
    // the clay cap: an umbrella of altered, clay-rich rock over the hot zone
    float capMid = lakeB - 0.16 - 0.32 * u * u + 0.03 * (xn(vec2(p.x * 2.0, 3.0)) - 0.5);
    float capH = 0.15 * sqrt(max(0.0, 1.0 - u * u));
    float capTop = capMid + capH, capBot = capMid - capH;
    // the water table: groundwater fills the pores and cracks of the rock
    // below it; it rises under high ground and meets the lake and the sea
    float wt = abs(p.x) < cr * 0.85 ? fl : min(g - 0.12, 0.08 + 0.45 * max(0.0, g - 0.08)) + 0.05 * (xn(vec2(p.x * 1.5, 7.0)) - 0.5);
    float wb = -2.8 + 0.35 * (xn(vec2(p.x * 0.8, 2.0)) - 0.5);
    // the hot zone: groundwater heated by the magma rises above it in a
    // plume that widens upward; cooler water sinks back at its sides
    float hw = 0.9 + 1.7 * smoothstep(-2.9, -0.5, p.y) + 0.3 * (xn(vec2(p.y * 2.0, t * 0.1)) - 0.5);
    float hot = (1.0 - smoothstep(hw * 0.7, hw, abs(p.x))) * step(-2.85, p.y);
    if (abs(p.x) < cr * 0.85 && p.y > lakeB && p.y <= g + 0.002) {
      col = mix(vec3(0.26, 0.55, 0.47), vec3(0.14, 0.36, 0.33), (fl - p.y) / 0.35);
      col *= 0.92 + 0.08 * xn(vec2(p.x * 4.0 + t * 0.2, p.y * 12.0));
    } else if (capH > 0.0 && p.y < capTop && p.y > capBot) {
      col = vec3(0.64, 0.6, 0.46) * (0.85 + 0.25 * xn(p * vec2(20.0, 40.0)));
    } else if (p.y < wt && p.y > wb) {
      float deep = smoothstep(wb, wb + 1.4, p.y);
      float rise = 1.0 - 2.0 * smoothstep(0.35, 0.8, abs(p.x) / hw);
      float flow = xn(vec2(p.x * 5.0, p.y * 3.0 - t * 0.7 * rise));
      float pore = xf(p * vec2(5.0, 7.0) + vec2(t * 0.05, 0.0));
      vec3 wtr = mix(vec3(0.15, 0.43, 0.62), vec3(0.68, 0.4, 0.25), hot * (0.65 + 0.35 * flow));
      vec3 wet = mix(col * 0.8, wtr, 0.45 + 0.4 * smoothstep(0.35, 0.65, pore));
      col = mix(col, wet, 0.4 + 0.6 * deep);
      col *= 0.9 + 0.2 * xn(p * 30.0);
      // steam collecting under the clay cap as the pressure builds
      vec2 q = p * vec2(9.0, 9.0) + vec2(0.0, -t * 0.6);
      vec2 cel = floor(q), fq = fract(q) - 0.5;
      float near = hot * smoothstep(capBot - 1.0, capBot, p.y) * step(p.y, capBot) * step(abs(u), 1.0);
      if (xh(cel + 2.3) < uPh * near * 0.9 && length(fq) < 0.3 + 0.1 * uPh) col = mix(col, vec3(0.93, 0.95, 0.96), 0.9);
    }
    // cracks through the clay and rock; steam shoots up them in each blast
    for (int k = 0; k < 3; k++) {
      float fx = -0.9 + float(k) * 0.95 + 0.1 * sin(p.y * 6.0 + float(k) * 2.0);
      if (abs(p.x - fx) < 0.035 && p.y > capBot - 0.8 && p.y < lakeB + 0.02) {
        float jet = 1.0 - smoothstep(0.0, 0.35, uPh);
        float s = xn(vec2(p.x * 40.0, p.y * 6.0 - t * 8.0));
        col = mix(vec3(0.12, 0.11, 0.1), vec3(0.95, 0.96, 0.97), max(jet * (0.6 + 0.4 * s), 0.25 * s));
      }
    }
    // steam bubbling up through the lake after each blast
    if (abs(p.x) < cr * 0.85 && p.y > lakeB && p.y <= g + 0.002) {
      float b = bubbles(vec2(p.x * 0.35, p.y), 0.5, 1.6, 0.06, 0.03, (1.0 - smoothstep(0.0, 0.5, uPh)) * 0.9);
      col = mix(col, vec3(0.95, 0.97, 0.98), b);
    }
  } else if (uMode > 5.5) {
    // Phreatomagmatic: seawater floods the vent and seeps through the
    // porous tuff; where it meets the magma it flashes to steam and
    // shatters the magma into black ash
    float lakeB = fl - 0.3;
    if (abs(p.x) < cr * 0.85 && p.y > lakeB && p.y <= g + 0.002) {
      col = mix(vec3(0.2, 0.52, 0.6), vec3(0.08, 0.3, 0.42), (fl - p.y) / 0.3);
    }
    float zone = smoothstep(fl - 1.2, fl - 0.7, p.y);
    float w = uW * (0.85 + 0.3 * xn(vec2(3.0, p.y * 1.5)));
    if (p.y < fl + 0.02 && p.y > fl - 1.3 && cdist > w && cdist < w + 1.2) {
      // water seeping in toward the vent through the wet rock
      float s = xn(vec2((cdist + t * 0.35) * 6.0, p.y * 10.0));
      col = mix(col, vec3(0.2, 0.46, 0.62), smoothstep(0.55, 0.75, s) * zone * (1.0 - smoothstep(w, w + 1.2, cdist)) * 0.8);
    }
    if (cdist < w && p.y > fl - 1.2 && p.y < fl + 0.02) {
      float s = xn(vec2((p.x - cx) * 18.0, p.y * 5.0 - t * 7.0));
      vec3 mixc = mix(vec3(0.08, 0.08, 0.09), vec3(0.92, 0.94, 0.95), smoothstep(0.35, 0.7, s));
      float b = bubbles(vec2(p.x - cx, p.y), w, 3.0, 0.07, 0.05, 0.9);
      mixc = mix(mixc, vec3(0.97, 0.98, 0.99), b);
      col = mix(col, mixc, zone);
    }
  }
  gl_FragColor = vec4(col, 1.0);
}
`;
// ---------------------------------------------------------------------
// The diorama block: half width, bottom, and the starting view's corner
const BHW = 20,
  BOT = -11,
  DIO_AZ = 0.7,
  DIO_EL = 0.52;
const XS_DOME_VERT = `varying vec2 vQ;
void main() {
  vQ = position.xy / 0.55;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const XS_DOME_FRAG = `uniform float uT;
varying vec2 vQ;
float dh(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float dn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dh(i), dh(i + vec2(1.0, 0.0)), f.x), mix(dh(i + vec2(0.0, 1.0)), dh(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float r = length(vQ);
  float n = dn(vQ * 6.0 + vec2(0.0, -uT * 0.1));
  float k = (1.0 - smoothstep(0.45, 0.95, r)) * (0.5 + 0.4 * n);
  vec3 hot = mix(vec3(0.42, 0.07, 0.03), vec3(0.95, 0.38, 0.07), k);
  vec3 crust = vec3(0.24, 0.21, 0.22) * (0.8 + 0.4 * dn(vQ * 18.0));
  float sh = smoothstep(0.62, 0.8, r + 0.15 * (dn(vQ * 9.0) - 0.5));
  float crack = (1.0 - smoothstep(0.0, 0.05, abs(dn(vQ * vec2(10.0, 7.0)) - 0.5))) * sh;
  gl_FragColor = vec4(mix(mix(hot, crust, sh), vec3(0.9, 0.3, 0.06), crack * 0.7), 1.0);
}
`;

export function mountVolcano(root) {
  const wrap = root.querySelector('#viewer');
  const typeBox = root.querySelector('#types');
  const causeBox = root.querySelector('#causes');
  const subHead = root.querySelector('#subhead');
  const elCName = root.querySelector('#cname');
  const elCDesc = root.querySelector('#cdesc');
  const elCEx = root.querySelector('#cex');
  const elName = root.querySelector('#nm');
  const elVei = root.querySelector('#vei');
  const elCause = root.querySelector('#cause');
  const elEx = root.querySelector('#exm');
  const elShape = root.querySelector('#sh');
  const elDesc = root.querySelector('#ds');
  let mode = 'hawaiian';
  let cause = 'magmatic';
  let lastMagmatic = 'hawaiian';
  let alive = true;
  let raf = 0;
  let scene3d = null;

  function showInfo(m) {
    const d = INFO[m];
    elName.textContent = d.name;
    elVei.textContent = d.vei;
    elCause.innerHTML = '<b>Cause:</b> ' + d.cause;
    elEx.innerHTML = '<b>Example:</b> ' + d.ex;
    elShape.textContent = 'Shape: ' + d.shape;
    elDesc.textContent = d.desc;
    typeBox
      .querySelectorAll('.type-btn')
      .forEach(b => b.classList.toggle('on', b.dataset.m === m));
  }
  function selectMode(m) {
    mode = m;
    if (CAUSES.magmatic.sub.includes(m)) lastMagmatic = m;
    showInfo(m);
    if (scene3d) scene3d.setMode(m);
  }
  function selectCause(c) {
    cause = c;
    const k = CAUSES[c];
    causeBox
      .querySelectorAll('.cat-btn')
      .forEach(b => b.classList.toggle('on', b.dataset.c === c));
    elCName.textContent = k.name;
    elCName.style.color = k.color;
    elCDesc.textContent = k.desc;
    elCEx.innerHTML = '<b>Example:</b> ' + k.ex;
    const sub = c === 'magmatic';
    typeBox.style.display = sub ? '' : 'none';
    subHead.style.display = sub ? '' : 'none';
    selectMode(sub ? lastMagmatic : c);
  }
  function onTypeClick(e) {
    const b = e.target.closest('.type-btn');
    if (!b || b.dataset.m === mode) return;
    selectMode(b.dataset.m);
  }
  function onCauseClick(e) {
    const b = e.target.closest('.cat-btn');
    if (!b || b.dataset.c === cause) return;
    selectCause(b.dataset.c);
  }
  typeBox.addEventListener('click', onTypeClick);
  causeBox.addEventListener('click', onCauseClick);

  const stop = e => e.preventDefault();
  const blocked = [
    'touchstart',
    'touchmove',
    'touchend',
    'gesturestart',
    'gesturechange',
    'wheel',
    'contextmenu',
  ];
  blocked.forEach(ev => wrap.addEventListener(ev, stop, { passive: false }));

  selectCause('magmatic');
  try {
    scene3d = createScene(wrap, () => mode);
    scene3d.setMode(mode);
    let last = performance.now();
    const loop = n => {
      if (!alive) return;
      const dt = Math.min(0.05, (n - last) / 1000);
      last = n;
      scene3d.frame(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  } catch (err) {
    console.warn('3D view unavailable', err);
    scene3d = null;
    wrap.innerHTML =
      '<div class="viewer-msg">The 3D view needs WebGL, which is not available on this device or browser.</div>';
  }

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    typeBox.removeEventListener('click', onTypeClick);
    causeBox.removeEventListener('click', onCauseClick);
    blocked.forEach(ev => wrap.removeEventListener(ev, stop));
    if (scene3d) scene3d.dispose();
  };
}

// The island on the home page: the same 3D island, floating on the page
// without its table, turning slowly by itself and erupting (it can also be
// turned with a finger). Returns a function that removes it.
// focus (optional): how much of the left of the view is taken by text beside
// it, in pixels (see createScene's heroView)
export function mountHero(wrap, m, focus) {
  const mode = m || 'strombolian';
  let alive = true,
    raf = 0,
    sc = null;
  try {
    sc = createScene(wrap, () => mode, { focus });
    sc.setMode(mode);
    const pace = heroPace(sc.R);
    const loop = (n) => {
      if (!alive) return;
      const dt = pace(n);
      if (!dt) {
        raf = requestAnimationFrame(loop);
        return;
      }
      sc.frame(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  } catch (err) {
    console.warn('3D view unavailable', err);
    sc = null;
  }
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    if (sc) sc.dispose();
  };
}

// hero: the home page's island (see mountHero)
// Thin cracks in cooled lava, to the scale of the island: the plates are
// smaller than a car's length across and the cracks are hairlines. Some areas
// are smooth, others broken up. Far away the cracks fade instead of getting
// thicker.
const CRACK_GLSL = `varying vec2 vCrack;
varying vec2 vCrP;
vec2 crH(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// xy: direction to the nearest crack, z: distance to it, w: the plate's number
vec4 crackAt(vec2 x) {
  vec2 n = floor(x), f = fract(x), mg = vec2(0.0), mr = vec2(0.0), dir = vec2(1.0, 0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + 0.1 + 0.8 * crH(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = mg + vec2(float(i), float(j)), r = g + 0.1 + 0.8 * crH(n + g) - f, e = r - mr;
    if (dot(e, e) > 0.0001) {
      e = normalize(e);
      float d = dot(0.5 * (mr + r), e);
      if (d < md) { md = d; dir = e; }
    }
  }
  return vec4(dir, md, crH(n + mg + 5.0).x);
}
`;
const CRACK_COL = `  float crLine = 0.0, crSide = 0.0;
  vec2 crDir = vec2(0.0);
  if (vCrack.x > 0.01) {
    const float SZ = 0.075;
    vec2 cq = vCrP + 0.012 * vec2(sin(vCrP.y * 43.0 + vCrP.x * 19.0), sin(vCrP.x * 41.0 - vCrP.y * 17.0));
    // patches: 0 smooth lava .. 1 broken up
    float cpt = 0.5 + 0.5 * sin(vCrP.x * 2.9 + 1.7 * sin(vCrP.y * 2.3)) * sin(vCrP.y * 3.3 + 1.3 * sin(vCrP.x * 1.9 + 2.0));
    cpt = 0.12 + 0.88 * smoothstep(0.3, 0.7, cpt);
    float cpx = length(fwidth(vCrP)) * 0.7;
    vec4 ck = crackAt(cq / SZ);
    float cd = ck.z * SZ, see = min(1.0, 0.006 / max(cpx, 0.0001)) * vCrack.x * cpt, cw = max(0.0018, cpx * 0.6);
    crLine = (1.0 - smoothstep(cw * 0.5, cw * 1.5, cd)) * see;
    crSide = (1.0 - smoothstep(cw, cw + 0.007, cd)) * see;
    crDir = ck.xy;
    diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * ck.w, vCrack.x * cpt);
    diffuseColor.rgb *= (1.0 + 0.18 * crSide) * (1.0 - 0.75 * crLine);
  }`;
const CRACK_LIT = `  // bevelled plate edges, and a glow in the cracks near the crater
  normal = normalize(normal + 0.55 * crSide * (viewMatrix * vec4(crDir.x, 0.0, crDir.y, 0.0)).xyz);
  totalEmissiveRadiance += crLine * vCrack.y * vec3(1.0, 0.36, 0.06) * 0.6;`;

function createScene(wrap, getMode, hero) {
  const V = Object.assign({}, SHAPES[getMode()] || SHAPES.hawaiian);
  let T = SHAPES[getMode()] || SHAPES.hawaiian;
  let mode = getMode();
  let so = 0;
  let tm = 0;
  let W = wrap.clientWidth;
  let CH = wrap.clientHeight;

  // (on the home page the page shows through around the island)
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: !!hero });
  R.setPixelRatio(Math.min(window.devicePixelRatio, hero ? 1.5 : 2));
  const freeTile = useTile(R);
  R.setSize(W, CH);
  // the rich rendering (see rich.ts; not on the home page, which stays light),
  // and the real-looking trees
  let lux = canRich(R, hero),
    leafy = R.capabilities.isWebGL2;
  if (hero) R.domElement.style.filter = 'saturate(0.84)';
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.domElement.style.touchAction = 'none';
  wrap.appendChild(R.domElement);

  // Diorama look: the island sits on a block of the Earth on a white table,
  // seen from a corner through a narrow lens (almost isometric)
  const SKY = 0xf3f2ef;
  const S = new THREE.Scene();
  S.background = hero ? null : new THREE.Color(SKY);
  const LD = goldenLight(DIO_AZ);
  // (the home page's island is seen close up and a little higher, so the
  // island fills most of the width of the panel; the edges of the block go
  // past the edges of the panel)
  const HERO_EL = 0.68;
  // When text sits beside the view (the home page in landscape), the island
  // is centred in the space to the right of it (hero.focus: the text's width
  // in pixels), and seen even closer
  const heroLeft = () => (hero && hero.focus && W && CH ? Math.max(0, Math.min(W * 0.6, hero.focus() || 0)) : 0);
  const heroView = (az) => {
    const L = heroLeft(),
      v = fitDiorama(W && CH ? (W - L) / CH : 0.7, 30, BHW, BOT, 3, az, HERO_EL, LD);
    v.D *= L > 0 ? 0.34 : 0.5;
    v.target.set(0, -1.3, 0);
    v.pos
      .set(Math.sin(az) * Math.cos(HERO_EL), Math.sin(HERO_EL), Math.cos(az) * Math.cos(HERO_EL))
      .multiplyScalar(v.D)
      .add(v.target);
    v.L = L;
    return v;
  };
  const VIEW = hero ? heroView(DIO_AZ) : fitDiorama(W && CH ? W / CH : 0.7, 30, BHW, BOT, 7, DIO_AZ, DIO_EL, LD);
  const C = new THREE.PerspectiveCamera(30, W / CH, 0.3, Math.max(900, VIEW.D * 4));
  C.position.copy(VIEW.pos);
  // the picture is moved right by half the text's width (see heroView)
  const heroOffset = (L) => {
    C.aspect = (W + L) / CH;
    if (L > 0) C.setViewOffset(W + L, CH, 0, 0, W, CH);
    else C.clearViewOffset();
    C.updateProjectionMatrix();
  };
  if (hero) heroOffset(VIEW.L);
  // zooming in moves the view up to the island; zooming out shows the block
  let lastD = 0;
  const tyAt = (d) => {
    const k = Math.min(1, Math.max(0, (d - 12) / Math.max(1, VIEW.D - 12)));
    return 2 + (VIEW.target.y - 2) * k * k * (3 - 2 * k);
  };

  let idle = 99;
  const CT = new OrbitControls(C, R.domElement);
  CT.target.copy(VIEW.target);
  CT.enableDamping = true;
  CT.dampingFactor = 0.08;
  CT.minDistance = 4;
  CT.maxDistance = VIEW.D * 1.6;
  CT.maxPolarAngle = Math.PI / 2 - 0.03;
  CT.autoRotateSpeed = 0.6;
  CT.rotateSpeed = 0.8;
  CT.zoomSpeed = 1.1;
  CT.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  if (hero) {
    // on the home page it only turns, by itself or with a finger sideways
    CT.enableZoom = false;
    CT.enablePan = false;
    CT.autoRotateSpeed = 1.2;
    // (always seen from the same height: a finger moving up or down does
    // not tip it)
    CT.minPolarAngle = CT.maxPolarAngle = Math.PI / 2 - HERO_EL;
    R.domElement.style.touchAction = 'pan-y';
  }
  CT.addEventListener('start', () => {
    idle = -1e9;
    // a touch takes over from any camera glide (also in the cross-section)
    xsTw = null;
  });
  CT.addEventListener('end', () => {
    idle = 0;
  });
  CT.update();
  // Sideways one-finger swipes on the page spin the model (see main.ts)
  const spinAxis = new THREE.Vector3(0, 1, 0);
  wrap.__spin = (dx) => {
    const off = C.position.clone().sub(CT.target);
    off.applyAxisAngle(spinAxis, (-2 * Math.PI * dx * CT.rotateSpeed) / (R.domElement.clientHeight || 400));
    C.position.copy(CT.target).add(off);
    idle = 0;
    xsTw = null;
  };

  // Studio lighting for a miniature-model look: soft sky light, a warm key
  // light with crisp shadows, plus a cool fill and a rim light
  const hemi = new THREE.HemisphereLight(0xd6ecf0, 0x3a4a2c, 0.58);
  S.add(hemi);
  const studio = addStudioLights(S, DIO_AZ);
  // the lamp: at the right of the screen (it turns with the view, see relight)
  const dl = new THREE.DirectionalLight(0xffe8c8, 1.35);
  dl.position.copy(LD).multiplyScalar(19);
  dl.castShadow = true;
  dl.shadow.mapSize.set(shadowSize(R), shadowSize(R));
  Object.assign(dl.shadow.camera, {
    left: -21,
    right: 21,
    top: 21,
    bottom: -21,
    near: 1,
    // far enough to reach the table, where the shadows of the volcano and
    // the smoke fall
    far: 80,
  });
  dl.shadow.bias = -0.0006;
  dl.shadow.normalBias = 0.02;
  S.add(dl);
  goldenLamps(dl, hemi, studio);
  const PL = new THREE.PointLight(0xff7a20, 2, 12);
  S.add(PL);
  const G = new THREE.Group();
  S.add(G);

  const std = (c, o) =>
    new THREE.MeshStandardMaterial(
      Object.assign({ color: c, roughness: 0.9, metalness: 0 }, o || {})
    );

  // The sea floor around the island: uneven (swells, hollows, low mounds and
  // ripples) and lit, a little lighter on the mounds and darker in the
  // hollows; seen through the sea
  const dg = new THREE.PlaneGeometry(BHW * 2, BHW * 2, 128, 128);
  dg.rotateX(-Math.PI / 2);
  {
    const p = dg.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        e = seaRel(x, z);
      p.setY(i, SEA_Y + e);
      const c = seaCol(x, z, SEA_Y + e);
      col.push(c[0], c[1], c[2]);
    }
    dg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    dg.computeVertexNormals();
  }
  const deep = new THREE.Mesh(dg, std(0xffffff, { vertexColors: true, roughness: 1 }));
  deep.receiveShadow = true;
  G.add(deep);
  // the island's coastline all the way round, for the waves breaking on its
  // shore (updated with each new island, see scatter)
  const SHN = 512,
    shoreData = new Uint8Array(SHN * 4),
    shoreTex = new THREE.DataTexture(shoreData, SHN, 1, THREE.RGBAFormat);
  shoreTex.wrapS = THREE.RepeatWrapping;
  shoreTex.magFilter = shoreTex.minFilter = THREE.LinearFilter;
  function shoreUpdate() {
    for (let i = 0; i < SHN; i++) {
      const a = ((i + 0.5) / SHN) * Math.PI * 2 - Math.PI;
      shoreData[i * 4] = Math.round(Math.min(1, Math.max(0, (coastR(a) - 8) / 5)) * 255);
    }
    shoreTex.needsUpdate = true;
  }
  // how deep the sea is all over the block, for its colour (the island
  // and the ground around it are added with each new island, see build)
  const seaD = seaDepth(BHW, 1.0, seaFloor);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(BHW * 2, BHW * 2),
    std(0x1fa2b4, {
      transparent: true,
      opacity: 0.55,
      roughness: 0.25,
      metalness: 0.1,
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = true;
  waterWaves(water, shoreTex, seaD);
  G.add(water);

  // Terrain: polar grid, dense near the crater
  const NR = 240,
    NS = 380,
    NV = (NR + 1) * NS;
  const tp = new Float32Array(NV * 3),
    tc = new Float32Array(NV * 3);
  // terrain colours without ash, and how much pyroclastic ash lies on each point
  const tcBase = new Float32Array(NV * 3),
    ashA = new Float32Array(NV);
  const cR = new Float32Array(NV),
    cA = new Float32Array(NV),
    c1 = new Float32Array(NV),
    cH = new Float32Array(NV);
  const cG = new Float32Array(NV),
    cC = new Float32Array(NV),
    cD = new Float32Array(NV),
    cE = new Float32Array(NV),
    crF = new Float32Array(NV),
    crH = new Float32Array(NV);
  for (let i = 0; i <= NR; i++) {
    const r = 14.5 * Math.pow(i / NR, 1.5);
    for (let j = 0; j < NS; j++) {
      const k = i * NS + j,
        a = (j / NS) * Math.PI * 2;
      cR[k] = r;
      cA[k] = a;
      tp[k * 3] = Math.cos(a) * r;
      tp[k * 3 + 2] = Math.sin(a) * r;
    }
  }
  // unevenness of the ground at each point (see terr)
  const cS = new Float32Array(NV),
    cL = new Float32Array(NV);
  for (let k = 0; k < NV; k++) {
    cS[k] = seaRel(tp[k * 3], tp[k * 3 + 2]);
    cL[k] = landRel(tp[k * 3], tp[k * 3 + 2]);
  }
  const index = new Uint32Array(NR * NS * 6);
  let qi = 0;
  for (let i = 0; i < NR; i++) {
    for (let j = 0; j < NS; j++) {
      const a = i * NS + j,
        b = i * NS + ((j + 1) % NS),
        c = (i + 1) * NS + j,
        d = (i + 1) * NS + ((j + 1) % NS);
      index[qi++] = a;
      index[qi++] = b;
      index[qi++] = c;
      index[qi++] = b;
      index[qi++] = d;
      index[qi++] = c;
    }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  tg.setIndex(new THREE.BufferAttribute(index, 1));
  // Per-vertex glow so lava rivers shine (emissive) instead of just being orange
  const tglow = new Float32Array(NV);
  tg.setAttribute('glow', new THREE.BufferAttribute(tglow, 1));
  // where cooled lava is cracked (Hawaiian), and how hot the cracks are
  const tcrack = new Float32Array(NV * 2);
  tg.setAttribute('crack', new THREE.BufferAttribute(tcrack, 2));
  const terrainMat = std(0xffffff, { vertexColors: true, roughness: 0.95 });
  terrainMat.extensions = { derivatives: true };
  terrainMat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute float glow;\nvarying float vGlow;\nattribute vec2 crack;\nvarying vec2 vCrack;\nvarying vec2 vCrP;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = glow;\n  vCrack = crack;\n  vCrP = position.xz;');
    sh.fragmentShader =
      'varying float vGlow;\n' +
      CRACK_GLSL +
      sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + CRACK_COL).replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' + CRACK_LIT + '\n  totalEmissiveRadiance += vGlow * vec3(1.0, 0.45, 0.08) * 1.1;'
      );
  };
  terrainMat.customProgramCacheKey = () => 'terrain-glow';
  applyRockDetail(terrainMat, R, 0.045, tg);
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.castShadow = true;
  terrain.receiveShadow = true;
  terrain.frustumCulled = false;
  G.add(terrain);

  const O = {};
  // Island outline: noise plus a few random lobes, so every island has its
  // own shape (oval, peanut, bays and headlands) instead of a circle.
  let ISL = [];
  const coastFrom = (a, cn) => {
    let rr = 10.6 + 3.2 * (cn - 0.5);
    for (const hh of ISL) rr += hh[1] * Math.sin(hh[0] * a + hh[2]);
    return Math.min(12.8, Math.max(8.6, rr));
  };
  const coastR = (a) =>
    coastFrom(a, fbm(Math.cos(a) * 1.6 + so + 50, Math.sin(a) * 1.6 + 11));

  // Irregular crater: its outline bulges in and out and its rim rises to a
  // few high points and dips into a low notch on one side, so no crater is a
  // perfect circle. Every island gets a new shape (seed so).
  const CRS = [1, 0];
  function crShape(a) {
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const w1 = fbm(ca * 0.9 + so + 21, sa * 0.9 + 4) - 0.5,
      w2 = fbm(ca * 2.4 + so + 33, sa * 2.4 - 7) - 0.5,
      w3 = vn(ca * 6 + so, sa * 6 + 3) - 0.5,
      na = so * 7.3,
      da = Math.atan2(Math.sin(a - na), Math.cos(a - na));
    CRS[0] = 1 + 0.55 * w1 + 0.25 * w2;
    CRS[1] = 1.1 * w1 + 0.8 * w2 + 0.3 * w3 - 0.9 * Math.exp(-(da * da) / 0.2);
    return CRS;
  }

  // cf: crater size in this direction, ch: how high or low the rim is here
  // sr, lr: unevenness of the sea floor and of the lowland here
  function terr(r, a, n1, hn, gn, cn, rd, en, cf, ch, sr, lr) {
    const Rr = V.R * (1 + 0.14 * (cn - 0.5)),
      c = V.cr * cf,
      // (the Hawaiian crater has a wider, stepped wall)
      c2 = c * (0.85 - 0.17 * V.hs),
      // uneven rim: a few high points and a low notch (never down to the floor)
      top = Math.max(V.fl + 0.08, V.H + ch * (0.05 * V.H + 0.25 * (V.H - V.fl))),
      dTop = top - V.H;
    let hv,
      x = 0;
    // gullies and sharp ridges running down the slopes, branching and merging
    // toward the summit like real erosion (en: 0 in a gully .. 1 on a crest)
    const gul = sm(cl((0.42 - en) / 0.32));
    if (r < c2) hv = V.fl;
    else if (r < c) {
      const t = (r - c2) / (c - c2);
      let w = sm(t);
      if (V.hs > 0) {
        // straight cliffs with a flat ledge between them, like a caldera
        const step = t < 0.3 ? t * 1.6 : t < 0.62 ? 0.48 + (t - 0.3) * 0.1 : 0.512 + (t - 0.62) * 1.284;
        w += (step - w) * V.hs;
      }
      hv = V.fl + (top - V.fl) * w;
    }
    else {
      x = (r - c) / (Rr - c);
      if (x < 1) {
        const base = V.H * Math.pow(Math.max(0, 1 - Math.pow(x, V.a)), V.b) + dTop * Math.exp(-x / 0.12),
          s = Math.sin(Math.PI * x);
        const ss = sm(cl(x / 0.06)) * sm(cl((1 - x) / 0.3));
        hv = base + (n1 - 0.5) * 0.18 * s + (en - 0.33) * (0.15 + 0.08 * V.rg - 0.095 * V.hs) * V.H * ss * (0.5 + (0.5 * base) / V.H);
        if (V.hs > 0.001) {
          // lava channels cut between raised banks (the fine cracks in the
          // cooled lava are drawn by the shader, see terrainMat)
          const g2 = gul * gul,
            ch = sm(cl((g2 - 0.5) / 0.2)),
            bank = Math.exp(-Math.pow((g2 - 0.4) / 0.14, 2)),
            k = V.hs * sm(cl((r - c) / 1.1)) * sm(cl((1 - x) / 0.12));
          hv += k * (0.05 * bank - 0.08 * ch * (0.6 + 0.4 * s));
        }
        if (V.rg > 0.001) {
          // rugged rocky ridges and deep gullies (Vulcanian diorama look)
          const rock = 1 - Math.abs(Math.sin(gn * 17 + n1 * 11 + a * 3));
          hv += V.rg * ((rock - 0.5) * 0.22 + (1 - gul) * 0.12) * s * (0.4 + (0.6 * base) / V.H);
        }
      } else hv = -2;
    }
    hv += 0.07 * V.H * Math.exp(-Math.pow((r - c) / 0.22, 2));
    const Rc = coastFrom(a, cn);
    let hl, hb;
    if (r < Rc) {
      hb = -0.05 + 0.45 * sm(cl((Rc - r) / 1.3));
      const hm = sm(cl((r - T.R - 0.4) / 1.6)) * sm(cl((Rc - 1.2 - r) / 2));
      hl = hb + Math.max(0, hn - 0.42) * 3.4 * hm + (n1 - 0.5) * 0.06;
    } else {
      hl = -0.05 - 0.78 * sm(cl((r - Rc) / 1.7));
      hb = hl;
    }
    // swells, hollows and mounds on the sea floor, gentle rolls on the
    // lowland (never pushing land under the sea, or sea floor out of it)
    if (hl < -0.12) hl = Math.min(-0.08, hl + (sr || 0) * sm(cl((-0.12 - hl) / 0.35)));
    else if (hl > 0.14) hl = Math.max(0.08, hl + (lr || 0) * sm(cl((hl - 0.14) / 0.2)));
    if (rd < 1.7 && r < Rc + 0.6) {
      const k = sm(cl(1 - (rd - 0.3) / 1.3));
      hl = hl * (1 - k) + (Math.min(hb, hl) - 0.06) * k;
    }
    // Inside the crater rim the volcano always wins, so surrounding land
    // never fills a low crater (the phreatic maar sits below land level).
    if (r < c) hl = Math.min(hl, hv - 0.3);
    const kk = 0.35,
      hh = cl(0.5 + (0.5 * (hv - hl)) / kk);
    O.h = hl + (hv - hl) * hh + kk * hh * (1 - hh) * 0.5;
    O.hv = hv;
    O.hl = hl;
    O.x = x;
    O.Rc = Rc;
    O.gul = gul;
    return O.h;
  }

  let cr_ = 0,
    cg_ = 0,
    cb_ = 0;
  const bl = (c, t) => {
    cr_ += (c[0] - cr_) * t;
    cg_ += (c[1] - cg_) * t;
    cb_ += (c[2] - cb_) * t;
  };
  const RK1 = [0.16, 0.16, 0.19],
    RK2 = [0.31, 0.3, 0.33],
    TN1 = [0.6, 0.5, 0.35],
    TN2 = [0.47, 0.4, 0.3];
  const DK = [0.1, 0.09, 0.11],
    GA = [0.25, 0.52, 0.2],
    GB = [0.14, 0.37, 0.16],
    DRY = [0.48, 0.56, 0.24];
  const BANK = [0.12, 0.33, 0.15],
    SAND = [0.93, 0.72, 0.33],
    SH = [0.5, 0.8, 0.72],
    DP = [0.05, 0.36, 0.45];
  const FOAM = [0.95, 0.95, 0.88],
    GLOW = [0.75, 0.18, 0.04],
    LO = [0.95, 0.34, 0.07],
    LY = [1, 0.72, 0.2];
  const VC = [0, 0, 0];

  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64),
    new THREE.MeshBasicMaterial({ color: 0xffa62b })
  );
  lake.rotation.x = -Math.PI / 2;
  G.add(lake);
  // slabs of cooled crust floating on the Hawaiian lava lake
  const crust = new THREE.Mesh(crustModel(), hardMat());
  crust.receiveShadow = true;
  crust.visible = false;
  G.add(crust);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    std(0x3a3238, { emissive: 0x7a2200, roughness: 1 })
  );
  glowing(dome.material, 0.5);
  dome.castShadow = true;
  G.add(dome);

  // Vulcanian eruption (diorama look). Thick, sticky magma forms a solid
  // plug in the crater; gas pressure builds under it until it shatters in a
  // short, violent blast: a fireball and shock wave, blocks and glowing bombs,
  // and a dense ash cloud that lifts off, drifts and fades away.
  const vulc = new THREE.Group();
  vulc.visible = false;
  G.add(vulc);
  const plugTex = (() => {
    const W = 256,
      H = 128;
    const mk = () => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      return c;
    };
    const cc = mk(),
      gc = mk(),
      x = cc.getContext('2d'),
      g = gc.getContext('2d');
    x.fillStyle = '#2e2a29';
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      const v = (30 + Math.random() * 40) | 0;
      x.fillStyle = `rgb(${v},${v - 3},${v - 5})`;
      x.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 5, 2 + Math.random() * 4);
    }
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    const crack = (pts, w) => {
      for (const [ctx, col, lw] of [
        [x, '#4a1606', w + 1.5],
        [g, '#ffb24a', w],
      ]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.stroke();
      }
    };
    // cracks from the top of the plug out to its rim, a few ring cracks and
    // a glowing seam where the plug meets the crater wall
    for (let i = 0; i < 9; i++) {
      let px = (i / 9) * W + Math.random() * 12,
        py = 4 + Math.random() * 18;
      const pts = [[px, py]];
      while (py < H) {
        py += 10 + Math.random() * 10;
        px += (Math.random() - 0.5) * 16;
        pts.push([px, py]);
      }
      crack(pts, 2 + Math.random() * 1.5);
    }
    for (const yy of [42, 80]) {
      const x0 = Math.random() * W * 0.5,
        len = W * (0.35 + Math.random() * 0.4),
        pts = [];
      for (let s = 0; s <= len; s += 12) pts.push([x0 + s, yy + (Math.random() - 0.5) * 10]);
      crack(pts, 1.6);
    }
    crack(
      [
        [0, H - 3],
        [W, H - 3],
      ],
      5
    );
    const t1 = new THREE.CanvasTexture(cc),
      t2 = new THREE.CanvasTexture(gc);
    t1.wrapS = t2.wrapS = THREE.RepeatWrapping;
    return [t1, t2];
  })();
  const plugGeo = (() => {
    const TH = 0.62,
      g = new THREE.SphereGeometry(1, 48, 10, 0, Math.PI * 2, 0, TH),
      p = g.attributes.position,
      s = Math.sin(TH),
      c = Math.cos(TH);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / s,
        z = p.getZ(i) / s,
        y = (p.getY(i) - c) / (1 - c);
      p.setXYZ(i, x, y * (1 + 0.14 * Math.sin(x * 9 + 1) * Math.sin(z * 8 + 2)), z);
    }
    g.computeVertexNormals();
    return g;
  })();
  const plugMat = new THREE.MeshStandardMaterial({
    map: plugTex[0],
    emissiveMap: plugTex[1],
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
    roughness: 0.95,
    flatShading: true,
  });
  const plug = new THREE.Mesh(plugGeo, plugMat);
  plug.castShadow = true;
  vulc.add(plug);
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flash.visible = false;
  vulc.add(flash);
  const shockMat = new THREE.ShaderMaterial({
    uniforms: { op: { value: 0 } },
    vertexShader:
      '#include <clipping_planes_pars_vertex>\nvarying float vF; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec4 mvPosition = mv;\n#include <clipping_planes_vertex>\n vec3 n = normalize(normalMatrix * normal); vF = 1.0 - abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: '#include <clipping_planes_pars_fragment>\nuniform float op; varying float vF; void main(){\n#include <clipping_planes_fragment>\n gl_FragColor = vec4(1.0, 0.96, 0.9, pow(vF, 2.5) * op); }',
    // can be cut in the cross-section view
    clipping: true,
    transparent: true,
    depthWrite: false,
  });
  const shock = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), shockMat);
  shock.position.y = 0.35;
  shock.visible = false;
  vulc.add(shock);
  const puffGeo = (() => {
    // smooth, finely divided billows (more polygons than before)
    const g = new THREE.SphereGeometry(1, 30, 22);
    const p = g.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const n =
        Math.sin(x * 7 + 1.3) * Math.sin(y * 6 + 2.1) * Math.sin(z * 7 + 0.4) +
        0.5 * Math.sin(x * 13 + y * 11) * Math.sin(z * 12 - y * 5) +
        0.25 * Math.sin(x * 23 + 0.7) * Math.sin(y * 21 + 1.9) * Math.sin(z * 22 + 2.6);
      const d = 1 + 0.15 * n;
      p.setXYZ(i, x * d, y * d, z * d);
      const shade = 0.68 + 0.32 * cl((n + 1) / 2);
      col.push(shade, shade, shade);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  })();
  const puffMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false, transparent: true, emissive: 0xff6a1a, emissiveIntensity: 0 });
  const puffs = new THREE.InstancedMesh(puffGeo, puffMat, 96);
  puffs.castShadow = true;
  puffs.frustumCulled = false;
  vulc.add(puffs);
  // The ash cloud: a short-lived jet (stem) under a cauliflower head
  const PUFFS = [];
  {
    for (let i = 0; i < 24; i++) {
      const u = (i + 0.5) / 24,
        c = 0.3 + 0.06 * u + Math.random() * 0.04;
      PUFFS.push({
        st: 1,
        u,
        an: i * 2.4 + Math.random() * 0.6,
        rr: 0.06 + 0.2 * u * Math.random(),
        s: 0.2 + 0.2 * u + Math.random() * 0.06,
        ph: Math.random() * 6.28,
        rot: Math.random() * 6.28,
        col: new THREE.Color(c * 1.04, c * 0.96, c * 0.9),
      });
    }
    const NH = 62;
    for (let i = 0; i < NH; i++) {
      const y = 1 - (2 * (i + 0.5)) / NH,
        rr = Math.sqrt(1 - y * y),
        an = i * 2.39996,
        dy = y < -0.35 ? -0.35 + (y + 0.35) * 0.35 : y,
        inner = i % 4 === 0 ? 0.55 : 0.9 + Math.random() * 0.15,
        c = 0.36 + 0.24 * cl((dy + 0.4) / 1.4) + Math.random() * 0.05;
      PUFFS.push({
        st: 0,
        dx: Math.cos(an) * rr * inner,
        dy: dy * inner,
        dz: Math.sin(an) * rr * inner,
        s: 0.3 + Math.random() * 0.16,
        ph: Math.random() * 6.28,
        rot: Math.random() * 6.28,
        col: new THREE.Color(c * 1.04, c * 0.97, c * 0.9),
      });
    }
    puffs.count = PUFFS.length;
    PUFFS.forEach((p, i) => puffs.setColorAt(i, p.col));
  }
  const PD = new THREE.Object3D();
  let vT = 0,
    vCloud = false,
    vGas = 0,
    vFall = 0;
  const vHead = { x: 0, y: 0, r: 1 };
  const VPERIOD = 9;
  // gas pressure under the plug in the last few seconds before each blast
  const vPress = t => sm(cl((t - (VPERIOD - 2.8)) / 2.8));
  // tm = seconds since the last blast (one blast every VPERIOD seconds)
  function animVulc(dt) {
    if (!vulc.visible) return;
    vT += dt;
    const t = tm;
    vulc.position.y = V.fl - 0.05;
    // The plug: gone right after a blast (open, glowing vent), then a new
    // crust of magma rises and cools, then it swells, shakes and its cracks
    // glow brighter as gas pressure builds underneath
    const form = sm(cl((t - 2.6) / 1.4)),
      pr = vPress(t);
    plug.visible = form > 0.01;
    if (plug.visible) {
      const a = 0.014 * pr * pr,
        w = V.cr * 0.9 * (1 + 0.06 * pr);
      plug.position.set(a * Math.sin(vT * 53), 0.09 - 0.1 * (1 - form), a * Math.cos(vT * 41));
      plug.scale.set(w, Math.max(0.01, 0.15 * form * (1 + 0.9 * pr * pr)), w);
      plugMat.emissiveIntensity = 0.22 + 1.1 * (1 - sm(cl((t - 3.2) / 2))) + 1.8 * pr * pr;
    }
    // Blast: a fireball at the vent and a shock wave racing outwards
    flash.visible = vCloud && t < 0.45;
    if (flash.visible) {
      const f = t / 0.45,
        s = 0.3 + 0.9 * sm(f);
      flash.scale.set(s * 0.7, s * 1.1, s * 0.7);
      flash.position.y = 0.3 + 0.4 * f;
      flash.material.opacity = 0.95 * (1 - f);
    }
    shock.visible = vCloud && t < 0.8;
    if (shock.visible) {
      const f = t / 0.8;
      shock.scale.setScalar(0.4 + 7 * (1 - (1 - f) * (1 - f)));
      shockMat.uniforms.op.value = 0.6 * (1 - f) * (1 - f);
    }
    // Ash cloud: the jet shoots up for about a second and stops; its base
    // lifts off the vent and joins the cauliflower head, which keeps rising,
    // drifts with the wind and fades away. Nothing sinks back.
    const show = vCloud && t < 6.8;
    puffs.visible = show;
    if (!show) return;
    const hc = 0.35 + 2.3 * (1 - Math.exp(-t / 0.45)) + 0.42 * t,
      Rh = 0.2 + 0.85 * (1 - Math.exp(-t / 0.55)) + 0.14 * t,
      dx = 0.3 * Math.max(0, t - 0.6),
      pop = sm(cl(t / 0.4)),
      lift = sm(cl((t - 0.9) / 1.8)),
      fade = 1 - sm(cl((t - 4.4) / 2.2));
    puffMat.opacity = fade;
    puffMat.depthWrite = fade > 0.95;
    puffMat.emissiveIntensity = 1.1 * Math.exp(-t / 0.35);
    puffs.castShadow = fade > 0.5;
    vHead.x = dx;
    vHead.y = vulc.position.y + hc;
    vHead.r = Rh;
    const yb = lift * (hc - Rh * 0.5),
      yt = hc - Rh * 0.45;
    for (let i = 0; i < PUFFS.length; i++) {
      const p = PUFFS[i],
        k = 1 + 0.07 * Math.sin(vT * 1.7 + p.ph);
      let x, y, z, sc;
      if (p.st) {
        const u = p.u,
          r = p.rr * (0.5 + 0.5 * pop) * (1 + 0.6 * u),
          an = p.an + vT * 0.6;
        x = dx * Math.pow(u, 1.6) + Math.cos(an) * r;
        y = yb + (yt - yb) * u;
        z = Math.sin(an) * r;
        sc = p.s * pop * (1 - lift * (0.85 - 0.45 * u)) * k;
      } else {
        const ch = 1 + 0.07 * Math.sin(vT * 1.9 + p.ph);
        x = dx + p.dx * Rh * ch;
        y = hc + p.dy * Rh * 0.82 * ch;
        z = p.dz * Rh * ch;
        sc = p.s * pop * (0.45 + (0.55 * Rh) / 1.1) * k;
      }
      PD.position.set(x, y, z);
      PD.rotation.set(0.3 * Math.sin(p.ph), p.rot + vT * 0.12, 0);
      PD.scale.set(sc, sc * 0.9, sc);
      PD.updateMatrix();
      puffs.setMatrixAt(i, PD.matrix);
    }
    puffs.instanceMatrix.needsUpdate = true;
  }

  function build() {
    const lk = LOOK[mode],
      lava = mode !== 'phreatic' && mode !== 'phreatomagmatic';
    for (let k = 0; k < NV; k++) {
      const r = cR[k],
        n1 = c1[k];
      const h = terr(r, cA[k], n1, cH[k], cG[k], cC[k], cD[k], cE[k], crF[k], crH[k], cS[k], cL[k]);
      tp[k * 3 + 1] = h;
      if (lk.ph) {
        cr_ = TN1[0];
        cg_ = TN1[1];
        cb_ = TN1[2];
        bl(TN2, n1);
      } else {
        cr_ = RK1[0];
        cg_ = RK1[1];
        cb_ = RK1[2];
        bl(RK2, n1);
      }
      const x = O.x,
        s = Math.sin(Math.PI * cl(x));
      bl(DK, O.gul * O.gul * O.gul * 0.4 * s);
      bl(GA, sm(cl((x - lk.gr + (n1 - 0.5) * 0.3) / 0.12)));
      let gw = 0;
      if (lava && r < V.cr * crF[k] * 1.08) gw = 0.45 * sm(cl((V.cr * crF[k] * 1.02 - r) / 0.3));
      if (lava && r < V.cr * crF[k] * 1.08) bl(GLOW, sm(cl((V.cr * crF[k] * 1.08 - r) / 0.25)));
      if (lava && x > 0) {
        const st =
          sm(cl((O.gul * O.gul - 0.55) / 0.3)) *
          sm(cl((lk.L - x + (n1 - 0.5) * 0.15) / 0.1));
        bl(x < 0.3 ? LY : LO, st);
        gw = Math.max(gw, st * (0.85 - 0.35 * x));
      }
      tcrack[k * 2] = 0;
      if (mode === 'hawaiian') {
        gw = 0;
        // slate-grey cooled lava, with lava glowing in the channels
        const g2 = O.gul * O.gul,
          on = x > 0 && x < 1 ? 1 : 0,
          v = 0.2 + 0.13 * n1;
        cr_ = v * 1.02;
        cg_ = v;
        cb_ = v * 1.07;
        const ch = on * sm(cl((g2 - 0.5) / 0.14)) * sm(cl((lk.L - x + (n1 - 0.5) * 0.15) / 0.1)),
          core = sm(cl((g2 - 0.68) / 0.22));
        bl([0.62, 0.1, 0.03], ch);
        bl(x < 0.3 ? LY : LO, ch * core);
        // where the shader draws cracks, and how hot they are
        tcrack[k * 2] = on * (1 - ch) * sm(cl((O.hv - O.hl) / 0.3)) * sm(cl((r - V.cr * crF[k]) / 0.12));
        tcrack[k * 2 + 1] = sm(cl((0.22 - x) / 0.2)) * sm(cl((n1 - 0.4) / 0.25));
        gw = Math.max(gw, ch * (0.18 + 0.6 * core) * (1 - 0.45 * x));
        // the crater wall is lit by the lava lake
        const c0 = V.cr * crF[k],
          t = sm(cl((c0 * 0.9 - r) / (c0 * 0.22)));
        if (r < c0) {
          bl([0.85, 0.26, 0.06], t * 0.85);
          gw = Math.max(gw, 0.5 * t * t);
        }
      }
      if (mode === 'vulcanian') {
        // Diorama look: dark slate rock, pale ridge crests, deep crevices,
        // glowing lava rivers down the gullies and moss creeping up the base
        const g3 = O.gul * O.gul * O.gul,
          crest = Math.pow(1 - O.gul, 4),
          grit = h2(Math.floor(tp[k * 3] * 9), Math.floor(tp[k * 3 + 2] * 9));
        gw = 0;
        cr_ = 0.26;
        cg_ = 0.27;
        cb_ = 0.29;
        bl([0.4, 0.41, 0.43], n1);
        bl([0.57, 0.58, 0.59], crest * 0.7);
        bl([0.12, 0.12, 0.14], g3 * 0.7 * s);
        bl([0.2, 0.2, 0.22], grit * 0.25);
        bl([0.4, 0.45, 0.22], sm(cl((x - 0.62 + (n1 - 0.5) * 0.35) / 0.18)) * 0.85);
        if (r < V.cr * crF[k] * 1.5) {
          const t = sm(cl((V.cr * crF[k] * 1.5 - r) / 0.5));
          bl([1, 0.62, 0.18], t);
          gw = Math.max(gw, t);
        }
        if (x > 0) {
          const sel = Math.sin(cA[k] * 3 + cG[k] * 2);
          const st = sm(cl((O.gul * O.gul - 0.6) / 0.2)) * sm(cl((sel + 0.2) / 0.4)) * sm(cl((0.97 - x) / 0.08));
          if (st > 0) {
            bl(x < 0.25 ? [1, 0.85, 0.35] : x < 0.6 ? [1, 0.55, 0.12] : [0.9, 0.32, 0.06], st);
            gw = Math.max(gw, st * (1 - 0.35 * x));
          }
        }
      }
      tglow[k] = gw;
      VC[0] = cr_;
      VC[1] = cg_;
      VC[2] = cb_;
      cr_ = GA[0];
      cg_ = GA[1];
      cb_ = GA[2];
      bl(GB, n1);
      bl(DRY, Math.max(0, cH[k] - 0.55) * 2.2);
      if (cD[k] < 1.2) bl(BANK, sm(1 - cD[k] / 1.2) * 0.35);
      bl(SAND, sm(cl((r - (O.Rc - 1.5)) / 0.6)));
      if (h < 0.02) {
        bl(SH, sm(cl((0.02 - h) / 0.1)));
        bl(seaCol(tp[k * 3], tp[k * 3 + 2], h), sm(cl(-h / 0.75)));
      }
      bl(
        FOAM,
        0.55 *
          Math.exp(-Math.pow((h + 0.03) / 0.05, 2)) *
          (r > O.Rc - 0.6 ? 1 : 0)
      );
      bl(VC, cl((O.hv - O.hl) / 0.3 + 0.5));
      tc[k * 3] = cr_;
      tc[k * 3 + 1] = cg_;
      tc[k * 3 + 2] = cb_;
    }
    cavity(tp, tc, cR, NR, NS, 0.9);
    mottle(tp, tc, 0.35);
    tcBase.set(tc);
    tg.attributes.position.needsUpdate = true;
    tg.attributes.color.needsUpdate = true;
    tg.attributes.glow.needsUpdate = true;
    tg.attributes.crack.needsUpdate = true;
    tg.computeVertexNormals();
    // the sea is darker where it is deeper
    seaD.update(tp, NR, NS, 14.5, 1.5);
    lake.scale.setScalar(V.cr * 0.98);
    lake.position.y = V.fl + 0.03;
    crust.scale.setScalar(V.cr * 0.98);
    crust.position.y = V.fl + 0.03;
    dome.scale.setScalar(V.cr * 1.25);
    dome.position.y = V.fl;
    PL.position.set(0, V.fl + 0.8, 0);
    xsDirty = true;
  }

  let rp = [];
  // distance to the river (up to 3): its points are sorted into squares of
  // 3 x 3, so only those in the squares around a place are checked
  let rpG = [],
    rpOf = null,
    rpN = 0;
  const rdist = (x, z) => {
    if (rpOf !== rp || rpN !== rp.length) {
      rpOf = rp;
      rpN = rp.length;
      rpG = [];
      for (const p of rp) {
        const c = (Math.floor(p[0] / 3) + 9) * 19 + Math.floor(p[1] / 3) + 9;
        (rpG[c] || (rpG[c] = [])).push(p);
      }
    }
    let m = 9;
    const cx = Math.floor(x / 3) + 9,
      cz = Math.floor(z / 3) + 9;
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++) {
        const b = i >= 0 && i < 19 && j >= 0 && j < 19 ? rpG[i * 19 + j] : null;
        if (b)
          for (const p of b) {
            const d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
            if (d < m) m = d;
          }
      }
    return Math.sqrt(m);
  };
  const nz = (x, z, a) => [
    fbm(x * 0.6 + so, z * 0.6 + so * 0.3),
    fbm(x * 0.28 + so + 30, z * 0.28 + 7),
    fbm(x * 1.3 + so, z * 1.3 - so),
    fbm(Math.cos(a) * 1.6 + so + 50, Math.sin(a) * 1.6 + 11),
  ];
  function caches() {
    for (let k = 0; k < NV; k++) {
      const x = tp[k * 3],
        z = tp[k * 3 + 2],
        n = nz(x, z, cA[k]);
      c1[k] = n[0];
      cH[k] = n[1];
      cG[k] = n[2];
      cC[k] = n[3];
      cD[k] = cR[k] > T.R * 0.75 ? rdist(x, z) : 9;
      cE[k] = erosion(cA[k], cR[k]);
    }
    // the crater shape only depends on the direction around the volcano
    for (let j = 0; j < NS; j++) {
      crShape(cA[j]);
      for (let i = 0; i <= NR; i++) {
        crF[i * NS + j] = CRS[0];
        crH[i * NS + j] = CRS[1];
      }
    }
  }
  const SV = {};
  function hgtT(x, z) {
    Object.assign(SV, V);
    Object.assign(V, T);
    const a = Math.atan2(z, x),
      n = nz(x, z, a < 0 ? a + Math.PI * 2 : a);
    const h = terr(Math.hypot(x, z), a, n[0], n[1], n[2], n[3], rdist(x, z), erosion(a, Math.hypot(x, z)), crShape(a)[0], CRS[1], seaRel(x, z), landRel(x, z));
    Object.assign(V, SV);
    return h;
  }

  // Hard-surface models (see hardsurface.ts): the plain shapes are swapped for
  // detailed ones with crisp edges, except on the home page and old devices
  let hard = false;
  const HARD = [];
  const hardFor = (m, geo, mat) => {
    HARD.push({ m, g: [m.geometry, geo], t: [m.material, mat] });
    return m;
  };
  const hardKit = hardMat(),
    hardKit2 = hardMat({ side: THREE.DoubleSide });
  function setHard(on) {
    if (on === hard) return;
    hard = on;
    for (const h of HARD) {
      const old = h.m.material;
      h.m.geometry = h.g[+on];
      h.m.material = h.t[+on];
      // (keep the cut of the cross-section view)
      h.m.material.clippingPlanes = old.clippingPlanes;
      h.m.material.clipShadows = old.clipShadows;
    }
    bbHard.visible = on;
    for (const m of bbSoft) m.visible = !on;
    for (const m of [vehBody, vehTop, hullM, cabM, mastM]) m.visible = !on;
    for (const k in vehH) vehH[k].visible = on;
    for (const k in boatH) boatH[k].visible = on;
  }

  // Instanced scenery
  const WHITE = new THREE.Color(1, 1, 1);
  const instanced = [];
  const im = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) m.setColorAt(i, WHITE);
    m.count = 0;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    G.add(m);
    instanced.push(m);
    return m;
  };
  function leafGeo() {
    const g = new THREE.PlaneGeometry(0.8, 0.22, 10, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 0.4,
        y = p.getY(i),
        t = x / 0.8;
      const w =
        Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.05)) * (1 - t * 0.25);
      p.setXYZ(i, x, -0.38 * t * t + 0.08 * t, y * w);
    }
    g.computeVertexNormals();
    return g;
  }
  function roofGeo() {
    const A = [-0.5, 0, -0.5],
      B = [0.5, 0, -0.5],
      Cc = [0.5, 0, 0.5],
      Dd = [-0.5, 0, 0.5],
      E = [-0.5, 1, 0],
      F = [0.5, 1, 0];
    const t = [
      A,
      E,
      F,
      A,
      F,
      B,
      Dd,
      Cc,
      F,
      Dd,
      F,
      E,
      A,
      Dd,
      E,
      B,
      F,
      Cc,
    ].flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t, 3));
    g.computeVertexNormals();
    return g;
  }
  function canopyGeo(sd) {
    const g = new THREE.IcosahedronGeometry(0.36, 2);
    const p = g.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const n =
        Math.sin(x * 15 + sd) *
          Math.sin(y * 13 + sd * 2.1) *
          Math.sin(z * 16 + sd * 3.3) +
        0.55 * Math.sin(x * 31 + y * 27 + sd) * Math.sin(z * 29 - y * 7 - sd);
      const d = 1 + 0.24 * n;
      p.setXYZ(i, x * d, y * d * (y < 0 ? 0.72 : 1), z * d);
      let sh = 0.62 + 0.38 * cl((n + 1) / 2);
      if (y < 0) sh *= 0.8;
      col.push(sh, sh * 1.02, sh * 0.95);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  function pineGeo() {
    const g = new THREE.ConeGeometry(0.3, 0.9, 16, 3);
    const p = g.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        r = Math.hypot(x, z);
      let sh = 0.75;
      if (r > 0.001) {
        const a = Math.atan2(z, x),
          k = 1 + 0.28 * Math.pow(Math.abs(Math.cos(a * 4.5)), 3) - 0.08;
        p.setX(i, x * k);
        p.setZ(i, z * k);
        p.setY(i, y - (y < -0.4 ? 0.06 * (k - 0.9) : 0));
        sh = 0.6 + 0.45 * (k - 0.92);
      }
      col.push(sh, sh, sh);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  const trunkM = im(
    new THREE.CylinderGeometry(0.04, 0.07, 1, 8, 2),
    std(0x6e4526),
    1400
  );
  const leafM = im(
    leafGeo(),
    std(0xffffff, { side: THREE.DoubleSide, roughness: 0.8 }),
    360
  );
  const canMat = std(0xffffff, {
    vertexColors: true,
    flatShading: true,
    roughness: 0.85,
  });
  const blobA = im(canopyGeo(1.3), canMat, 1500);
  const blobB = im(canopyGeo(4.7), canMat, 1500);
  const pineM = im(
    pineGeo(),
    std(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.85 }),
    1500
  );
  const wallM = im(
    new THREE.BoxGeometry(1, 1, 1),
    std(0xffffff, { roughness: 0.8 }),
    90
  );
  const roofM = im(
    roofGeo(),
    std(0xffffff, { roughness: 0.7, side: THREE.DoubleSide }),
    90
  );
  const detM = im(
    new THREE.BoxGeometry(1, 1, 1),
    std(0xffffff, { roughness: 0.5 }),
    5600
  );
  const rockM = im(
    new THREE.DodecahedronGeometry(0.18, 1),
    std(0x45444b, { roughness: 1 }),
    170
  );
  // leaves let some light through
  const leafKit = translucent(hardMat(), 0.55, [0.95, 1.05, 0.35]),
    leafKit2 = translucent(hardMat({ side: THREE.DoubleSide }), 0.7, [0.95, 1.05, 0.35]);
  hardFor(trunkM, trunkModel(), hardKit);
  hardFor(leafM, frondModel(), leafKit2);
  hardFor(blobA, chiselGeo(0.37, 0.16, 0.2, 1.3, 0.72), leafKit);
  hardFor(blobB, chiselGeo(0.37, 0.2, 0.17, 4.7, 0.72), leafKit);
  hardFor(pineM, pineModel(), leafKit);
  hardFor(wallM, bevelBox(0.7), hardMat({ bevel: 0.008, seams: true }));
  hardFor(roofM, roofModel(), hardKit);
  hardFor(detM, bevelBox(0.5), hardMat({ bevel: 0.007 }));
  hardFor(rockM, chiselGeo(0.19, 0.3, 0.14, 8.1, 0.8, 0.7), hardMat({ color: 0x47464e }));

  const GRN = 32000,
    grass = lux ? grassMesh(GRN) : null;
  let grassN = 0,
    taken = () => false;
  if (lux) {
    hardFor(terrain, tg, groundMat({ glsl: CRACK_GLSL, col: CRACK_COL, lit: CRACK_LIT }));
    G.add(grass);
  }
  // the lake in the crater: churning lava, or water that mirrors the sky
  const lakeLava = lux ? lavaMat() : null,
    lakeWater = std(0x3fb8c4, { roughness: 0.12, metalness: 0.1 }),
    lakePlain = lake.material;
  const forest = leafy ? new Forest(G, hero ? 260 : 640, null, hero) : null;
  // tufts of grass all over the meadows, standing on the finished ground and
  // taking its colour; none on roads, houses, rock or sand (y, c: heights and
  // colours of the ground)
  function growGrass(y, c) {
    grassN = 0;
    if (!hard) return;
    for (let t = 0; t < GRN * 4 && grassN < GRN; t++) {
      const r0 = Math.sqrt(12 + Math.random() * 170),
        fi = NR * Math.pow(r0 / 14.5, 2 / 3),
        i = Math.floor(fi),
        fj = Math.random() * NS,
        j = Math.floor(fj),
        u = fi - i,
        v = fj - j,
        k = [i * NS + j, i * NS + ((j + 1) % NS), (i + 1) * NS + j, (i + 1) * NS + ((j + 1) % NS)],
        w = [(1 - u) * (1 - v), (1 - u) * v, u * (1 - v), u * v],
        mix = (f) => f(k[0]) * w[0] + f(k[1]) * w[1] + f(k[2]) * w[2] + f(k[3]) * w[3];
      const cr = mix((q) => c[q * 3]),
        cg = mix((q) => c[q * 3 + 1]),
        cb = mix((q) => c[q * 3 + 2]),
        h = mix((q) => y(q));
      if (h < 0.13 || cg < 1.3 * cr || cg < 1.3 * cb) continue;
      const x = mix((q) => tp[q * 3]),
        z = mix((q) => tp[q * 3 + 2]);
      // thicker in patches
      if (fbm(x * 1.7 + 9, z * 1.7 - 4) < 0.27 + Math.random() * 0.14 || taken(x, z)) continue;
      const s = 1 + Math.random() * 0.8,
        q = 0.8 + Math.random() * 0.4,
        dry = Math.random() < 0.08 ? 0.18 : 0;
      put(grass, grassN, x, h - 0.004, z, Math.random() * 6.283, s, s * (0.75 + Math.random() * 0.6), s);
      CL.setRGB(cr * q * (1 + dry * 2), cg * q * (1 + dry * 0.4), cb * q);
      grass.setColorAt(grassN++, CL);
    }
    grass.instanceMatrix.needsUpdate = true;
    grass.instanceColor.needsUpdate = true;
  }

  // Signature billboard reading AMOR (about as tall as a 30-storey building)
  const billboard = new THREE.Group(),
    bbSoft = [];
  let bbHard = null;
  {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 480;
    const g2 = cv.getContext('2d');
    g2.fillStyle = '#f6ecd6';
    g2.fillRect(0, 0, 1024, 480);
    g2.fillStyle = '#1f7f86';
    g2.fillRect(0, 0, 1024, 26);
    g2.fillRect(0, 454, 1024, 26);
    g2.fillStyle = '#e8641b';
    g2.fillRect(0, 26, 1024, 10);
    g2.fillRect(0, 444, 1024, 10);
    g2.font = '900 300px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    g2.textAlign = 'center';
    g2.textBaseline = 'middle';
    g2.lineJoin = 'round';
    g2.lineWidth = 22;
    g2.strokeStyle = '#2b2b30';
    g2.strokeText('AMOR', 512, 252);
    g2.fillStyle = '#e8641b';
    g2.fillText('AMOR', 512, 252);
    g2.fillStyle = '#ffb02e';
    g2.save();
    g2.beginPath();
    g2.rect(0, 140, 1024, 60);
    g2.clip();
    g2.fillText('AMOR', 512, 252);
    g2.restore();
    const btex = new THREE.CanvasTexture(cv);
    btex.anisotropy = 4;
    const W2 = 1.6,
      H2 = 0.75,
      POLE = 1.5;
    const frameMat = std(0x155a60, { roughness: 0.6 });
    const steelMat = std(0x5d6266, { roughness: 0.5, metalness: 0.3 });
    const faceMat = new THREE.MeshStandardMaterial({
      map: btex,
      emissive: 0xffffff,
      emissiveMap: btex,
      emissiveIntensity: 0.25,
      roughness: 0.7,
    });
    const add = (geo, mat, x, y, z, ry) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (ry) m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      billboard.add(m);
      if (mat === steelMat || mat === frameMat) bbSoft.push(m);
      return m;
    };
    for (const sx of [-0.5, 0.5]) {
      add(new THREE.CylinderGeometry(0.035, 0.05, POLE, 12), steelMat, sx, POLE / 2, 0);
      add(new THREE.CylinderGeometry(0.09, 0.11, 0.06, 12), steelMat, sx, 0.03, 0);
    }
    add(new THREE.BoxGeometry(1.1, 0.03, 0.03), steelMat, 0, POLE * 0.55, 0);
    add(new THREE.BoxGeometry(W2 + 0.06, H2 + 0.06, 0.05), frameMat, 0, POLE + H2 / 2, 0);
    add(new THREE.PlaneGeometry(W2, H2), faceMat, 0, POLE + H2 / 2, 0.027);
    add(new THREE.PlaneGeometry(W2, H2), faceMat, 0, POLE + H2 / 2, -0.027, Math.PI);
    add(new THREE.BoxGeometry(W2, 0.02, 0.16), steelMat, 0, POLE - 0.02, 0.06);
    for (const lx of [-0.55, 0, 0.55]) {
      add(new THREE.BoxGeometry(0.012, 0.012, 0.12), steelMat, lx, POLE + H2 + 0.05, 0.05);
      add(new THREE.BoxGeometry(0.06, 0.03, 0.04), std(0xfff2c8, { emissive: 0xffe9a8, emissiveIntensity: 0.6 }), lx, POLE + H2 + 0.05, 0.12);
    }
    bbHard = new THREE.Mesh(billboardModel(W2, H2, POLE), hardKit);
    bbHard.castShadow = bbHard.receiveShadow = true;
    bbHard.visible = false;
    billboard.add(bbHard);
  }
  G.add(billboard);

  let river = null;
  let roads = null;
  const D = new THREE.Object3D(),
    CL = new THREE.Color(),
    TM = new THREE.Matrix4(),
    MH = new THREE.Matrix4();
  function setC(m, i, c) {
    if (c === undefined) return;
    if (c.isColor) CL.copy(c);
    else CL.set(c);
    m.setColorAt(i, CL);
  }
  function put(m, i, x, y, z, ry, sx, sy, sz, rx, rz, c) {
    D.position.set(x, y, z);
    D.rotation.set(rx || 0, ry || 0, rz || 0);
    D.scale.set(sx, sy, sz);
    D.updateMatrix();
    m.setMatrixAt(i, D.matrix);
    setC(m, i, c);
  }
  function part(m, i, lx, ly, lz, sx, sy, sz, c) {
    D.position.set(lx, ly, lz);
    D.rotation.set(0, 0, 0);
    D.scale.set(sx, sy, sz);
    D.updateMatrix();
    TM.multiplyMatrices(MH, D.matrix);
    m.setMatrixAt(i, TM);
    setC(m, i, c);
  }
  const WALLS = [
    0xf3e6c8, 0xffffff, 0xf5d78e, 0xbfe0e8, 0xf2c4b0, 0xd9e8c4, 0xe8d2b0,
  ];
  const ROOFS = [
    0xc0462f, 0xd8692f, 0x2f8a8a, 0x8a4a2a, 0x3b5f8a, 0xa83a3a, 0x5a6b3a,
  ];
  const GLASS = [0x2e4a63, 0x3b6a8a, 0xffd27a, 0x9fd0e0, 0xffc860];
  const DOORS = [0x6b3e22, 0x2f5a7a, 0x8a2a2a, 0x3a5a2a];
  const LEAF = [
    0x2d6e30, 0x3a8a3a, 0x245e2c, 0x4d9a40, 0x356f2a, 0x5aa548, 0x1f5528,
  ];

  function scatter() {
    const rnd = Math.random,
      Rv = T.R,
      ri = a => a[Math.floor(rnd() * a.length)];
    so = rnd() * 50;
    ISL = [
      [2, 0.4 + rnd() * 0.9, rnd() * 6.283],
      [3, 0.3 + rnd() * 0.7, rnd() * 6.283],
      [4, 0.1 + rnd() * 0.5, rnd() * 6.283],
      [5, 0.1 + rnd() * 0.4, rnd() * 6.283],
      [7, rnd() * 0.3, rnd() * 6.283],
    ];
    const ra = rnd() * 6.283,
      ww = rnd() * 6;
    rp = [];
    for (let i = 0; i <= 220; i++) {
      const t = i / 220,
        r = Rv * 1.02 + t * (14.5 - Rv * 1.02),
        a = ra + 0.32 * Math.sin(t * 5 + ww) * (1 - t * 0.3);
      rp.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    caches();

    // River ribbon
    if (river) {
      G.remove(river);
      river.geometry.dispose();
    }
    // Smooth river surface: 9 vertices across, soft faded banks,
    // and a colour/alpha blend into the ocean at the river mouth.
    const v = [],
      col = [],
      ix = [];
    const M = 9;
    const RIV = [0.36, 0.8, 0.86],
      SEA = [0.12, 0.63, 0.71];
    let prevY = 9;
    for (let i = 0; i < rp.length; i++) {
      const p = rp[i];
      const n = rp[Math.min(i + 1, rp.length - 1)],
        o = rp[Math.max(i - 1, 0)];
      const dx = n[0] - o[0],
        dz = n[1] - o[1],
        l = Math.hypot(dx, dz) || 1;
      const w = (0.15 + (0.16 * i) / rp.length) * sm(cl(i / 14));
      const nx = -dz / l,
        nzv = dx / l;
      const hc = hgtT(p[0], p[1]);
      const rc = O.Rc,
        r = Math.hypot(p[0], p[1]);
      let y =
        Math.max(
          0.012,
          hc,
          hgtT(p[0] + nx * w, p[1] + nzv * w),
          hgtT(p[0] - nx * w, p[1] - nzv * w)
        ) + 0.025;
      y = Math.min(y, prevY);
      prevY = y;
      const mouth = sm(cl((r - (rc - 0.7)) / 1.9));
      const fade = (1 - mouth) * sm(cl(i / 10));
      const ww = w * 1.8;
      for (let j = 0; j < M; j++) {
        const s = (j / (M - 1)) * 2 - 1;
        v.push(p[0] + nx * s * ww, y, p[1] + nzv * s * ww);
        const edge = sm(cl((1 - Math.abs(s)) / 0.5));
        const lt = 0.05 * (1 - Math.abs(s)) * (1 - mouth);
        col.push(
          RIV[0] + (SEA[0] - RIV[0]) * mouth + lt,
          RIV[1] + (SEA[1] - RIV[1]) * mouth + lt,
          RIV[2] + (SEA[2] - RIV[2]) * mouth + lt,
          edge * fade
        );
      }
      if (i < rp.length - 1) {
        const b = i * M;
        for (let j = 0; j < M - 1; j++) {
          ix.push(b + j, b + j + 1, b + j + M, b + j + 1, b + j + M + 1, b + j + M);
        }
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    rg.setIndex(ix);
    rg.computeVertexNormals();
    river = new THREE.Mesh(
      rg,
      std(0xffffff, {
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        roughness: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    river.renderOrder = 2;
    river.receiveShadow = true;
    G.add(river);

    const CS = 0.17,
      occ = new Set(),
      key = (x, z) => Math.round(x / CS) + ',' + Math.round(z / CS);
    const mark = (x, z, rad) => {
      for (let a = -rad; a <= rad; a += CS)
        for (let b = -rad; b <= rad; b += CS) occ.add(key(x + a, z + b));
    };

    // Rocks at the volcano base
    let nr = 0;
    if (mode !== 'phreatic' && mode !== 'phreatomagmatic') {
      for (let i = 0; i < 32; i++) {
        const a = rnd() * 6.283,
          r = Rv * (0.88 + rnd() * 0.2),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          s = hard ? 0.18 + rnd() * 0.28 : 0.5 + rnd() * 0.8;
        put(
          rockM,
          nr++,
          x,
          hgtT(x, z) - (hard ? 0.01 : 0.05),
          z,
          rnd() * 3,
          s * (1 + rnd() * 0.5),
          s * (0.6 + rnd() * 0.4),
          s * (1 + rnd() * 0.5)
        );
      }
    }
    // boulders lying on the slopes of the Hawaiian volcano, clear of the lava
    if (hard && mode === 'hawaiian') {
      for (let t = 0; t < 900 && nr < 165; t++) {
        const a = rnd() * 6.283,
          r = V.cr * 1.35 + rnd() * (Rv * 0.92 - V.cr * 1.35),
          x = Math.cos(a) * r,
          z = Math.sin(a) * r,
          h = hgtT(x, z);
        if (O.gul > 0.45) continue;
        const s = 0.08 + Math.pow(rnd(), 3) * 0.22;
        put(rockM, nr++, x, h + 0.02 * s, z, rnd() * 6.283, s * (0.9 + rnd() * 0.5), s * (0.6 + rnd() * 0.5), s * (0.9 + rnd() * 0.4), (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5);
      }
    }
    rockM.count = nr;

    // Settlements: village centres joined by roads (with bridges over the
    // river), houses lining the streets and a town of 5-10 storey buildings.
    let nw = 0,
      nd = 0;
    const DCAP = hard ? 5560 : 2560,
      WCAP = 88,
      RW = 0.11,
      // across the road: [how far from the middle, height]. The Hawaiian
      // island's roads have raised kerbs with sharp edges
      RP = hard
        ? [[-1.16, -0.03], [-1.13, 0.012], [-0.9, 0.012], [-0.87, 0], [-0.08, 0], [-0.06, 0], [0.06, 0], [0.08, 0], [0.87, 0], [0.9, 0.012], [1.13, 0.012], [1.16, -0.03]]
        : [[-1, 0], [-0.5, 0], [0, 0], [0.5, 0], [1, 0]],
      RM = RP.length;
    const centers = [];
    for (let t = 0; t < 500 && centers.length < 4; t++) {
      const a = rnd() * 6.283,
        r = Math.max(Rv + 1.7, 6.2) + rnd() * 3.6,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (r > 9.8 || rdist(x, z) < 1.0) continue;
      if (centers.some((c) => Math.hypot(c[0] - x, c[1] - z) < 3.2)) continue;
      const h = hgtT(x, z);
      if (h < 0.2 || O.hv > O.hl - 0.02 || r > O.Rc - 1.4) continue;
      centers.push([x, z]);
    }
    const okLand = (x, z) => {
      const h = hgtT(x, z);
      return h > 0.15 && O.hv < O.hl - 0.02 && Math.hypot(x, z) < O.Rc - 0.9;
    };
    const arcPath = (A, B, wig) => {
      const rA = Math.hypot(A[0], A[1]),
        rB = Math.hypot(B[0], B[1]),
        aA = Math.atan2(A[1], A[0]);
      let da = Math.atan2(B[1], B[0]) - aA;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const len = (Math.abs(da) * (rA + rB)) / 2 + Math.abs(rB - rA);
      const steps = Math.max(4, Math.ceil(len / 0.12));
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        let r = rA + (rB - rA) * sm(t) + wig * Math.sin(Math.PI * t);
        const a = aA + da * t;
        r = Math.min(coastR(a) - 1.1, Math.max(Rv + 1.2, r));
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return pts;
    };
    const linePath = (A, B) => {
      const steps = Math.max(4, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.12));
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        pts.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
      }
      return pts;
    };
    const roadPaths = [];
    if (centers.length > 1) {
      const inT = [0];
      while (inT.length < centers.length) {
        let best = null;
        for (const i of inT) {
          for (let j = 0; j < centers.length; j++) {
            if (inT.includes(j)) continue;
            const d = Math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1]);
            if (!best || d < best[2]) best = [i, j, d];
          }
        }
        inT.push(best[1]);
        roadPaths.push(arcPath(centers[best[0]], centers[best[1]], (rnd() - 0.5) * 0.8));
      }
    }
    for (const c of centers) {
      const a = rnd() * Math.PI;
      for (const L of [1.4, 0.8]) {
        const A = [c[0] + Math.cos(a) * L, c[1] + Math.sin(a) * L],
          B = [c[0] - Math.cos(a) * L, c[1] - Math.sin(a) * L];
        if (okLand(A[0], A[1]) && okLand(B[0], B[1])) {
          roadPaths.push(linePath(A, B));
          break;
        }
      }
    }

    // Seaport: on the coast near the town, with a road down to the quay
    let port = null;
    if (centers.length) {
      const tcn = centers[0],
        ta = Math.atan2(tcn[1], tcn[0]);
      for (let t = 0; t < 60 && !port; t++) {
        const a = ta + (t === 0 ? 0 : (rnd() - 0.5) * 1.8);
        const rc = coastR(a);
        const ex = Math.cos(a) * (rc - 1.1),
          ez = Math.sin(a) * (rc - 1.1);
        if (rdist(ex, ez) < 1.3) continue;
        if (hgtT(ex, ez) < 0.1 || O.hv > O.hl - 0.02) continue;
        port = { a, rc, x: ex, z: ez };
      }
      if (port) roadPaths.push(arcPath(tcn, [port.x, port.z], 0));
    }
    const roadData = [];

    // Road surface mesh, with bridge decks where a road crosses the river
    if (roads) {
      G.remove(roads);
      roads.geometry.dispose();
    }
    const rv = [],
      rcol = [],
      rix = [],
      spans = [];
    let rbase = 0;
    for (const pts of roadPaths) {
      const ys = pts.map((p) => hgtT(p[0], p[1]));
      const nearR = pts.map((p) => rdist(p[0], p[1]) < 0.6);
      const deck = new Array(pts.length).fill(null);
      for (let i = 0; i < pts.length; ) {
        if (!nearR[i]) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < pts.length && nearR[j + 1]) j++;
        const a0 = Math.max(0, i - 2),
          b0 = Math.min(pts.length - 1, j + 2);
        const dy = Math.max(ys[a0], ys[b0], 0.15) + 0.05;
        for (let k = a0; k <= b0; k++) deck[k] = dy;
        spans.push([pts, a0, b0, dy]);
        i = j + 1;
      }
      roadData.push({
        pts,
        ys: pts.map((p, k) => (deck[k] !== null ? deck[k] + 0.012 : ys[k] + 0.022)),
      });
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k],
          n = pts[Math.min(k + 1, pts.length - 1)],
          o = pts[Math.max(k - 1, 0)];
        const dx = n[0] - o[0],
          dz = n[1] - o[1],
          l = Math.hypot(dx, dz) || 1,
          nx = -dz / l,
          nzv = dx / l;
        for (let j = 0; j < RM; j++) {
          const s = RP[j][0],
            x = p[0] + nx * s * RW,
            z = p[1] + nzv * s * RW;
          const onDeck = deck[k] !== null;
          // (no kerb where another road joins)
          const kerb = RP[j][1] > 0 && roadPaths.some((q) => q !== pts && q.some((e) => Math.abs(e[0] - x) < RW * 1.25 && Math.abs(e[1] - z) < RW * 1.25)) ? 0 : RP[j][1];
          const y = (onDeck ? deck[k] + 0.012 : Math.max(hgtT(x, z), ys[k]) + 0.022) + kerb;
          rv.push(x, y, z);
          const edge = Math.abs(s) > (hard ? 0.885 : 0.75),
            dash = (hard ? j === 5 || j === 6 : j === 2) && Math.floor(k / 2) % 2 === 0;
          const c = hard && edge
            ? [0.74, 0.72, 0.67]
            : onDeck
            ? edge
              ? [0.66, 0.63, 0.58]
              : [0.46, 0.45, 0.44]
            : dash
              ? [0.9, 0.84, 0.58]
              : edge
                ? [0.58, 0.54, 0.46]
                : [0.38, 0.37, 0.36];
          rcol.push(c[0], c[1], c[2]);
        }
        if (k < pts.length - 1) {
          const b = rbase + k * RM;
          for (let j = 0; j < RM - 1; j++) {
            rix.push(b + j, b + j + 1, b + j + RM, b + j + 1, b + j + RM + 1, b + j + RM);
          }
        }
        mark(p[0], p[1], 0.15);
      }
      rbase += pts.length * RM;
    }
    const rdg = new THREE.BufferGeometry();
    rdg.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
    rdg.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
    rdg.setIndex(rix);
    rdg.computeVertexNormals();
    roads = new THREE.Mesh(
      rdg,
      std(0xffffff, {
        vertexColors: true,
        roughness: 0.95,
        flatShading: hard,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    roads.receiveShadow = true;
    G.add(roads);

    // Bridges: deck slab, railings with posts, and support pillars
    for (const [pts, a0, b0, dy] of spans) {
      for (let k = a0; k < b0 && nd < DCAP - 8; k++) {
        const p = pts[k],
          q = pts[k + 1];
        const dx = q[0] - p[0],
          dz = q[1] - p[1],
          len = Math.hypot(dx, dz) || 0.01,
          ry = -Math.atan2(dz, dx),
          nx = -dz / len,
          nzv = dx / len,
          mx = (p[0] + q[0]) / 2,
          mz = (p[1] + q[1]) / 2,
          off = RW + 0.02;
        put(detM, nd++, mx, dy - 0.02, mz, ry, len + 0.01, 0.04, RW * 2 + 0.06, 0, 0, 0xb9b2a5);
        for (const sd of [-1, 1]) {
          put(detM, nd++, mx + nx * off * sd, dy + 0.065, mz + nzv * off * sd, ry, len + 0.01, 0.016, 0.016, 0, 0, 0xf1ebdc);
          if ((k - a0) % 2 === 0) {
            put(detM, nd++, p[0] + nx * off * sd, dy + 0.035, p[1] + nzv * off * sd, ry, 0.02, 0.07, 0.02, 0, 0, 0xf1ebdc);
          }
        }
      }
      const km = (a0 + b0) >> 1,
        p = pts[km],
        q = pts[Math.min(km + 1, pts.length - 1)];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 0.01,
        nx = -(q[1] - p[1]) / len,
        nzv = (q[0] - p[0]) / len;
      for (const sd of [-1, 1]) {
        if (nd >= DCAP) break;
        put(detM, nd++, p[0] + nx * RW * 0.6 * sd, (dy - 0.4) / 2, p[1] + nzv * RW * 0.6 * sd, 0, 0.06, dy + 0.4, 0.06, 0, 0, 0x9e968a);
      }
    }

    // Port structures: quay, pier with pilings, warehouse, containers, crane
    if (port) {
      const ux = Math.cos(port.a),
        uz = Math.sin(port.a),
        vx = -uz,
        vz = ux,
        pry = -Math.atan2(uz, ux),
        rc = port.rc;
      const PP = (r, la) => [ux * r + vx * la, uz * r + vz * la];
      const box = (r, la, y, l, hh, w, c) => {
        if (nd >= DCAP) return;
        const q = PP(r, la);
        put(detM, nd++, q[0], y, q[1], pry, l, hh, w, 0, 0, c);
      };
      box(rc - 0.35, 0, 0, 1.5, 0.24, 1.7, hard ? 0x8b867c : 0xb9b2a5);
      box(rc + 0.42, 0, 0.115, 0.06, 0.02, 1.7, 0xe0b33a);
      box(rc + 1.45, 0, 0.07, 2.1, 0.035, 0.24, 0x8a6a48);
      for (let r = rc + 0.5; r <= rc + 2.45; r += 0.4) {
        for (const la of [-0.11, 0.11]) box(r, la, -0.12, 0.03, 0.4, 0.03, 0x5a4636);
      }
      for (let r = rc + 0.7; r <= rc + 2.4; r += 0.6) box(r, 0.1, 0.105, 0.02, 0.035, 0.02, 0x333333);
      box(rc - 0.5, 0.48, 0.26, 0.46, 0.28, 0.5, 0xc8553d);
      box(rc - 0.5, 0.48, 0.41, 0.5, 0.025, 0.54, 0x8a3a2a);
      box(rc - 0.268, 0.48, 0.18, 0.008, 0.1, 0.18, 0x5a5a5a);
      const CC = [0xd8692f, 0x2f8a8a, 0x3b5f8a, 0xe0b33a, 0xa83a3a];
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
          for (let k = 0; k < 1 + ((i + j) % 2); k++) {
            box(rc - 0.75 + i * 0.22, -0.35 - j * 0.11, 0.16 + k * 0.08, 0.2, 0.078, 0.09, CC[(i * 2 + j + k) % 5]);
          }
        }
      }
      box(rc + 0.2, -0.65, 0.42, 0.04, 0.6, 0.04, 0xe0b33a);
      box(rc + 0.45, -0.65, 0.7, 0.6, 0.03, 0.03, 0xe0b33a);
      box(rc + 0.7, -0.65, 0.58, 0.006, 0.22, 0.006, 0x333333);
      if (hard) {
        // built detail: container ribs, warehouse wall ribs and roof vents,
        // tyres along the quay, a crane with a base, cab, counterweight and
        // bracing, and a hook
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 2; j++)
            for (let k = 0; k < 1 + ((i + j) % 2); k++)
              for (let m = 0; m < 5; m++) box(rc - 0.83 + i * 0.22 + m * 0.04, -0.35 - j * 0.11, 0.16 + k * 0.08, 0.008, 0.068, 0.096, CC[(i * 2 + j + k) % 5]);
        for (let i = 0; i < 6; i++) box(rc - 0.7 + i * 0.08, 0.48, 0.255, 0.014, 0.27, 0.514, 0xb0452f);
        for (let i = 0; i < 3; i++) box(rc - 0.64 + i * 0.14, 0.48, 0.435, 0.05, 0.03, 0.05, 0xd9d4c8);
        box(rc - 0.262, 0.48, 0.24, 0.01, 0.014, 0.2, 0xe0b33a);
        for (let i = 0; i < 9; i++) box(rc + 0.405, -0.76 + i * 0.19, 0.04, 0.03, 0.07, 0.07, 0x222222);
        for (let i = 0; i < 14; i++) box(rc + 0.5 + i * 0.146, 0, 0.09, 0.012, 0.006, 0.25, 0x6f5338);
        box(rc + 0.2, -0.65, 0.15, 0.16, 0.06, 0.16, 0x4a4f55);
        box(rc + 0.23, -0.65, 0.66, 0.08, 0.07, 0.07, 0xf1ebdc);
        box(rc + 0.272, -0.65, 0.665, 0.006, 0.04, 0.055, 0x2e4a63);
        box(rc + 0.08, -0.65, 0.7, 0.09, 0.06, 0.06, 0x4a4f55);
        box(rc + 0.45, -0.65, 0.745, 0.6, 0.01, 0.01, 0xe0b33a);
        for (let i = 0; i < 9; i++) box(rc + 0.18 + i * 0.067, -0.65, 0.725, 0.008, 0.04, 0.012, 0xe0b33a);
        for (let i = 0; i < 6; i++) box(rc + 0.2, -0.65, 0.22 + i * 0.075, 0.056, 0.01, 0.056, 0xc99a28);
        box(rc + 0.7, -0.65, 0.46, 0.03, 0.03, 0.02, 0xd8392b);
      }
      const m0 = PP(rc - 0.4, 0),
        m1 = PP(rc - 0.4, 0.6),
        m2 = PP(rc - 0.4, -0.6);
      mark(m0[0], m0[1], 1.0);
      mark(m1[0], m1[1], 0.6);
      mark(m2[0], m2[1], 0.6);
    }

    const homes = [];
    const BLD = [0xe8e4da, 0xcfd8dc, 0xf0d9b5, 0xb0c4c8, 0xd8c3a5, 0xf2efe8];
    const makeTower = (x, z, h, ry) => {
      const f = 5 + Math.floor(rnd() * 6),
        fh = 0.075,
        bw = 0.3 + rnd() * 0.08,
        bd = 0.28 + rnd() * 0.06,
        H = f * fh + 0.04;
      D.position.set(x, h - 0.04, z);
      D.rotation.set(0, ry, 0);
      D.scale.set(1, 1, 1);
      D.updateMatrix();
      MH.copy(D.matrix);
      part(wallM, nw, 0, (H - 0.04) / 2, 0, bw, H + 0.04, bd, ri(BLD));
      part(roofM, nw, 0, 0, 0, 0.0001, 0.0001, 0.0001, 0xffffff);
      part(detM, nd++, 0, H + 0.012, 0, bw + 0.02, 0.024, bd + 0.02, 0xd9d4c8);
      part(detM, nd++, bw * 0.2, H + 0.05, -bd * 0.15, 0.08, 0.06, 0.07, 0xb8b2a6);
      part(detM, nd++, 0, 0.075, bd / 2 + 0.006, 0.1, 0.07, 0.008, 0x2a2a2a);
      const glass = ri([0x2e4a63, 0x3b6a8a, 0x4f7fa0]);
      const lit = () => (rnd() < 0.12 ? 0xffd27a : glass);
      for (let i = 1; i < f; i++) {
        const y = 0.04 + i * fh + fh * 0.5;
        part(detM, nd++, 0, y, bd / 2 + 0.003, bw * 0.84, fh * 0.5, 0.006, lit());
        part(detM, nd++, 0, y, -bd / 2 - 0.003, bw * 0.84, fh * 0.5, 0.006, lit());
        part(detM, nd++, bw / 2 + 0.003, y, 0, 0.006, fh * 0.5, bd * 0.8, lit());
        part(detM, nd++, -bw / 2 - 0.003, y, 0, 0.006, fh * 0.5, bd * 0.8, lit());
      }
      if (hard) {
        const tr = 0xd6d2c6;
        // plinth, a ledge at every floor, corner posts, upright fins between
        // the windows, a raised roof edge, an entrance canopy and roof gear
        part(detM, nd++, 0, -0.053, 0, bw + 0.034, 0.2, bd + 0.034, 0x8f8a80);
        for (let i = 1; i < f; i++) part(detM, nd++, 0, 0.042 + i * fh, 0, bw + 0.018, 0.013, bd + 0.018, tr);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) part(detM, nd++, (sx * bw) / 2, H / 2, (sz * bd) / 2, 0.026, H - 0.01, 0.026, tr);
          for (const u of [-0.16, 0.16]) {
            part(detM, nd++, u * bw, (H + 0.1) / 2, (sx * (bd + 0.008)) / 2, 0.01, H - 0.12, 0.014, tr);
            part(detM, nd++, (sx * (bw + 0.008)) / 2, (H + 0.1) / 2, u * bd, 0.014, H - 0.12, 0.01, tr);
          }
          part(detM, nd++, 0, H + 0.036, (sx * bd) / 2, bw + 0.026, 0.034, 0.014, tr);
          part(detM, nd++, (sx * bw) / 2, H + 0.036, 0, 0.014, 0.034, bd + 0.026, tr);
          part(detM, nd++, sx * 0.055, 0.075, bd / 2 + 0.05, 0.008, 0.07, 0.008, 0x8f979c);
        }
        part(detM, nd++, 0, 0.116, bd / 2 + 0.035, 0.15, 0.012, 0.075, 0xe0b33a);
        part(detM, nd++, -bw * 0.22, H + 0.045, bd * 0.18, 0.06, 0.044, 0.05, 0xaab0b4);
        part(detM, nd++, -bw * 0.22, H + 0.07, bd * 0.18, 0.04, 0.008, 0.034, 0x33383c);
        part(detM, nd++, bw * 0.2, H + 0.086, -bd * 0.15, 0.094, 0.012, 0.084, 0x8f979c);
        part(detM, nd++, bw * 0.28, H + 0.15, -bd * 0.2, 0.007, 0.13, 0.007, 0x8f979c);
        part(detM, nd++, bw * 0.28, H + 0.215, -bd * 0.2, 0.013, 0.013, 0.013, 0xd8392b);
      }
      mark(x, z, 0.32);
      nw++;
    };
    const makeHouse = (x, z, h, ry) => {
        const two = rnd() < 0.3,
          w = two ? 0.28 : 0.32 + rnd() * 0.06,
          d = 0.24 + rnd() * 0.05,
          hh = two ? 0.36 : 0.2;
        const s = 0.95 + rnd() * 0.2;
        D.position.set(x, h, z);
        D.rotation.set(0, ry, 0);
        D.scale.set(s, s, s);
        D.updateMatrix();
        MH.copy(D.matrix);
        part(wallM, nw, 0, (hh - 0.08) / 2, 0, w, hh + 0.08, d, ri(WALLS));
        part(roofM, nw, 0, hh, 0, w + 0.07, 0.15, d + 0.08, ri(ROOFS));
        if (hard) {
          const tr = 0xe6e1d5,
            dx = w > 0.31 ? 0 : -0.07;
          // stone plinth, corner boards, a belt between floors, window sills
          // and heads, a porch with posts and steps, and a chimney cap
          part(detM, nd++, 0, -0.056, 0, w + 0.022, 0.17, d + 0.022, 0x8f8a80);
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) part(detM, nd++, (sx * w) / 2, hh / 2 + 0.012, (sz * d) / 2, 0.018, hh - 0.028, 0.018, tr);
            if (two) part(detM, nd++, 0, 0.182, (sx * d) / 2, w + 0.012, 0.014, 0.012, tr);
            part(detM, nd++, dx + sx * 0.05, 0.062, d / 2 + 0.06, 0.01, 0.1, 0.01, tr);
          }
          for (const y of two ? [0.1, 0.26] : [0.11])
            for (const sz of [-1, 1])
              for (const sx of w > 0.31 ? [-0.085, 0.085] : [0]) {
                if (sz > 0 && !sx && y < 0.2) continue;
                part(detM, nd++, sx, y - 0.041, (sz * d) / 2 + sz * 0.007, 0.084, 0.009, 0.016, tr);
                part(detM, nd++, sx, y + 0.042, (sz * d) / 2 + sz * 0.006, 0.08, 0.009, 0.013, tr);
              }
          part(detM, nd++, dx, 0.118, d / 2 + 0.036, 0.13, 0.012, 0.075, 0x6a7076);
          part(detM, nd++, dx, 0.006, d / 2 + 0.036, 0.125, 0.018, 0.07, 0xb9b2a5);
          part(detM, nd++, dx, -0.004, d / 2 + 0.082, 0.08, 0.018, 0.026, 0xb9b2a5);
          part(detM, nd++, dx, 0.052, d / 2 + 0.003, 0.082, 0.118, 0.008, tr);
          part(detM, nd++, dx + 0.022, 0.05, d / 2 + 0.012, 0.007, 0.007, 0.007, 0xe0b33a);
          part(detM, nd++, w * 0.28, hh + 0.16, -d * 0.15, 0.058, 0.012, 0.058, 0xb9b2a5);
          part(detM, nd++, w * 0.28, hh + 0.174, -d * 0.15, 0.022, 0.02, 0.022, 0x33302e);
        }
        const rows = two ? [0.1, 0.26] : [0.11],
          fz = d / 2 + 0.004,
          fx = w / 2 + 0.004;
        for (const y of rows) {
          for (const sx of w > 0.31 ? [-0.085, 0.085] : [0]) {
            for (const zz of [fz, -fz]) {
              if (nd > (hard ? 5000 : 1080)) break;
              if (y === rows[0] && zz > 0 && Math.abs(sx) < 0.01) continue;
              part(detM, nd++, sx, y, zz, 0.07, 0.075, 0.008, 0xfaf6ee);
              part(
                detM,
                nd++,
                sx,
                y,
                zz * 1.012 + Math.sign(zz) * 0.001,
                0.052,
                0.057,
                0.008,
                ri(GLASS)
              );
            }
          }
          for (const xx of [fx, -fx]) {
            part(detM, nd++, xx, y, 0, 0.008, 0.075, 0.07, 0xfaf6ee);
            part(
              detM,
              nd++,
              xx + Math.sign(xx) * 0.002,
              y,
              0,
              0.008,
              0.057,
              0.052,
              ri(GLASS)
            );
          }
        }
        part(
          detM,
          nd++,
          w > 0.31 ? 0 : -0.07,
          0.05,
          fz + 0.001,
          0.065,
          0.11,
          0.01,
          ri(DOORS)
        );
        part(
          detM,
          nd++,
          w * 0.28,
          hh + 0.1,
          -d * 0.15,
          0.045,
          0.12,
          0.045,
          0x8a5040
        );
        mark(x, z, 0.3);
        nw++;
    };

    // Line the streets with houses (and towers in the town centre)
    const town = centers[0];
    for (const pts of roadPaths) {
      for (let k = 2; k < pts.length - 2; k += 3) {
        const p = pts[k];
        let dc = 99;
        for (const c of centers) dc = Math.min(dc, Math.hypot(c[0] - p[0], c[1] - p[1]));
        if (dc > 1.9) continue;
        const inTown = town && Math.hypot(town[0] - p[0], town[1] - p[1]) < 1.5;
        const n = pts[k + 1],
          o = pts[k - 1];
        const dx = n[0] - o[0],
          dz = n[1] - o[1],
          l = Math.hypot(dx, dz) || 1,
          nx = -dz / l,
          nzv = dx / l;
        for (const side of [-1, 1]) {
          if (rnd() < (inTown ? 0.1 : 0.3)) continue;
          const off = RW + (inTown ? 0.3 : 0.26);
          const x = p[0] + nx * side * off,
            z = p[1] + nzv * side * off;
          if (occ.has(key(x, z)) || rdist(x, z) < 0.55) continue;
          if (!okLand(x, z)) continue;
          const h = hgtT(x, z);
          const ry = Math.atan2(-side * nx, -side * nzv);
          if (inTown && nw < WCAP && nd < DCAP - (hard ? 110 : 60)) {
            makeTower(x, z, h, ry);
            homes.push([x, z]);
          } else if (nw < WCAP && nd < DCAP - (hard ? 80 : 30)) {
            makeHouse(x, z, h, ry);
            homes.push([x, z]);
          }
        }
      }
    }
    wallM.count = nw;
    roofM.count = nw;
    detM.count = nd;

    // Place the AMOR billboard at a random open spot on land, facing outward
    {
      let spot = null;
      for (let t = 0; t < 400 && !spot; t++) {
        const a = rnd() * 6.283,
          r = Rv + 1.2 + rnd() * 5,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        if (rdist(x, z) < 0.9 || !okLand(x, z)) continue;
        let clear = true;
        for (let ox = -0.85; ox <= 0.85 && clear; ox += CS)
          for (let oz = -0.5; oz <= 0.5 && clear; oz += CS)
            if (occ.has(key(x + ox, z + oz))) clear = false;
        if (!clear && t < 300) continue;
        spot = [x, z];
      }
      if (spot) {
        const [x, z] = spot;
        billboard.visible = true;
        billboard.position.set(x, hgtT(x, z) - 0.02, z);
        billboard.rotation.y = Math.atan2(x, z) + (rnd() - 0.5) * 0.6;
        mark(x, z, 0.9);
      } else billboard.visible = false;
    }

    // Palms along the beach
    let np = 0,
      nl = 0,
      na = 0,
      nb = 0,
      nn = 0;
    for (let i = 0, tries = 0; i < 36 && tries < 400; tries++) {
      const a = rnd() * 6.283,
        r = 7.2 + rnd() * 5.8,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (occ.has(key(x, z)) || rdist(x, z) < 0.35) continue;
      const h = hgtT(x, z);
      if (h < 0.04 || r > O.Rc - 0.15 || r < O.Rc - 1.7 || O.hv > O.hl - 0.02)
        continue;
      mark(x, z, 0.1);
      i++;
      const th = 0.5 + rnd() * 0.35,
        lx = (rnd() - 0.5) * 0.25,
        lz = (rnd() - 0.5) * 0.25;
      put(
        trunkM,
        np++,
        x + lx / 2,
        h + th / 2,
        z + lz / 2,
        0,
        0.55,
        th,
        0.55,
        lz * 0.6,
        -lx * 0.6
      );
      const ry = rnd() * 6;
      for (let k = 0; k < 8; k++) {
        const an = ry + k * 0.785;
        put(
          leafM,
          nl++,
          x + lx,
          h + th,
          z + lz,
          -an,
          0.5,
          0.5,
          0.5,
          0,
          0.2 + rnd() * 0.25,
          ri(LEAF)
        );
      }
    }

    // Forest patches
    const lk = LOOK[mode];
    if (leafy) {
      // real-looking trees: wide acacias, round mangoes, and on the Hawaiian
      // island ohia trees with red flowers; conifers up on the slopes
      const list = [],
        room = new Map(),
        SP = 0.215,
        mix = mode === 'hawaiian' ? ['mango', 'acacia', 'ohia', 'mango', 'acacia'] : ['mango', 'acacia', 'mango'];
      for (let t = 0; t < 7000 && list.length < forest.cap; t++) {
        const a = rnd() * 6.283,
          r = Math.sqrt(rnd()) * 12.6,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        if (r < Rv * 0.4 || occ.has(key(x, z)) || rdist(x, z) < 0.36) continue;
        const den = fbm(x * 0.32 + so + 80, z * 0.32 + 20);
        if (den < 0.46 && rnd() > 0.05) continue;
        const gx = Math.floor(x / SP),
          gz = Math.floor(z / SP);
        let free = true;
        for (let i = -1; i <= 1 && free; i++) for (let j = -1; j <= 1 && free; j++) {
          const q = room.get(gx + i + ',' + (gz + j));
          if (q && Math.hypot(q[0] - x, q[1] - z) < SP) free = false;
        }
        if (!free) continue;
        const h = hgtT(x, z);
        if (h < 0.12 || r > O.Rc - 0.45) continue;
        const onV = O.hv > O.hl - 0.02;
        if (onV && (mode === 'hawaiian' || O.x < lk.gr + 0.08)) continue;
        // (the wide crowns keep off the roofs)
        const by = occ.has(key(x + 0.19, z)) || occ.has(key(x - 0.19, z)) || occ.has(key(x, z + 0.19)) || occ.has(key(x, z - 0.19));
        room.set(gx + ',' + gz, [x, z]);
        const kind = onV ? 'pine' : by ? 'mango' : mix[Math.floor(rnd() * mix.length)];
        list.push({ kind, x, y: h, z, s: (0.72 + rnd() * 0.42) * (by ? 0.62 : 1) * (onV ? 0.8 : 1) });
      }
      forest.set(list);
    } else for (let t = 0; t < 6000 && np < 1350; t++) {
      const a = rnd() * 6.283,
        r = Math.sqrt(rnd()) * 12.6,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (r < Rv * 0.4 || occ.has(key(x, z)) || rdist(x, z) < 0.3) continue;
      const den = fbm(x * 0.32 + so + 80, z * 0.32 + 20);
      if (den < 0.47 && rnd() > 0.04) continue;
      const h = hgtT(x, z);
      if (h < 0.12 || r > O.Rc - 0.45) continue;
      const onV = O.hv > O.hl - 0.02;
      if (onV && (mode === 'hawaiian' || O.x < lk.gr + 0.08)) continue;
      occ.add(key(x, z));
      const pine =
        onV ||
        rnd() < (mode === 'hawaiian' || mode === 'strombolian' ? 0.12 : 0.35);
      const s = 0.75 + rnd() * 0.55,
        X = x + (rnd() - 0.5) * CS * 0.6,
        Z = z + (rnd() - 0.5) * CS * 0.6;
      if (pine) {
        if (nn > 1490) continue;
        put(trunkM, np++, X, h + 0.05 * s, Z, 0, 0.45 * s, 0.12 * s, 0.45 * s);
        const base = new THREE.Color(ri(LEAF)).offsetHSL(0, 0, -0.02);
        for (let k = 0; k < 3; k++) {
          const sc = (1 - k * 0.24) * s;
          put(
            pineM,
            nn++,
            X,
            h + (0.13 + k * 0.09) * s,
            Z,
            rnd() * 3,
            0.5 * sc,
            0.3 * s,
            0.5 * sc,
            0,
            0,
            base.clone().offsetHSL(0, 0, k * 0.03)
          );
        }
      } else {
        if (na > 1490 || nb > 1490) continue;
        put(trunkM, np++, X, h + 0.08 * s, Z, 0, 0.5 * s, 0.17 * s, 0.5 * s);
        const base = new THREE.Color(ri(LEAF)).offsetHSL(0, 0, 0.05),
          n = 3 + Math.floor(rnd() * 2);
        for (let k = 0; k < n; k++) {
          const rr = ((0.09 + rnd() * 0.05) * s) / 0.36,
            useA = rnd() < 0.5,
            m = useA ? blobA : blobB;
          put(
            m,
            useA ? na++ : nb++,
            X + (rnd() - 0.5) * 0.13 * s,
            h + (0.2 + rnd() * 0.09) * s,
            Z + (rnd() - 0.5) * 0.13 * s,
            rnd() * 6,
            rr,
            rr * 0.85,
            rr,
            (rnd() - 0.5) * 0.6,
            (rnd() - 0.5) * 0.6,
            base
              .clone()
              .offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.08)
          );
        }
      }
    }
    taken = (x, z) => occ.has(key(x, z));
    setupActors(port, homes, roadData);
    trunkM.count = np;
    leafM.count = nl;
    blobA.count = na;
    blobB.count = nb;
    pineM.count = nn;
    for (const m of instanced) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    burnSetup();
    if (forest) {
      treeK = forest.trees.map((t) => vIndex(t.x, t.z));
      treeB = new Float32Array(treeK.length);
    }
    shoreUpdate();
  }

  // Background clouds around the island
  // Cumulus clouds: many soft puffs per cloud with a flat base,
  // bright cream tops and warmer shaded undersides.
  const cloudGeo = new THREE.IcosahedronGeometry(1, 3);
  {
    const p = cloudGeo.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const t = sm(cl((p.getY(i) + 1) / 2));
      col.push(0.84 + 0.16 * t, 0.78 + 0.19 * t, 0.72 + 0.18 * t);
    }
    cloudGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  const clouds = new THREE.InstancedMesh(
    cloudGeo,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0x4a4030,
      roughness: 1,
    }),
    300
  );
  clouds.frustumCulled = false;
  S.add(clouds);
  // no sky clouds over the table-top diorama
  clouds.visible = false;
  const cls = [];
  const NCL = 14;
  for (let c = 0; c < NCL; c++) {
    const R1 = Math.random;
    const ang = (c / NCL) * 6.283 + R1() * 0.3,
      rad = 26 + R1() * 14,
      base = 8 + R1() * 9,
      L = 3.5 + R1() * 4.5,
      size = 0.9 + R1() * 0.7,
      thin = R1() < 0.25,
      ph = R1() * 6.283;
    const n = 9 + Math.floor(R1() * 6);
    for (let i = 0; i < n; i++) {
      const u = Math.max(-1, Math.min(1, (i / (n - 1)) * 2 - 1 + (R1() - 0.5) * 0.2));
      const env = 1 - u * u * 0.75;
      const s = size * (0.55 + 0.75 * env) * (0.8 + R1() * 0.4);
      cls.push({
        a: ang,
        rad,
        tx: (u * L) / 2,
        dz: (R1() - 0.5) * 1.4,
        y: base + s * (thin ? 0.15 : 0.38) + env * (thin ? 0.15 : 0.55) * size,
        sx: s * 1.15,
        sy: s * (thin ? 0.42 : 0.78),
        sz: s,
        ph,
      });
    }
    for (let i = 0; i < 3; i++) {
      const s = size * 1.5;
      cls.push({
        a: ang,
        rad,
        tx: ((i - 1) * L) / 3,
        dz: 0,
        y: base + 0.1,
        sx: s * 1.3,
        sy: s * 0.33,
        sz: s,
        ph,
      });
    }
  }
  clouds.count = Math.min(300, cls.length);
  // ---------- Moving life: traffic, boats, beach-goers, evacuees ----------
  const actM = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    for (let i = 0; i < n; i++) m.setColorAt(i, WHITE);
    m.count = 0;
    m.castShadow = true;
    m.frustumCulled = false;
    G.add(m);
    return m;
  };
  const hullGeo = (() => {
    const g = new THREE.BoxGeometry(1, 1, 1, 6, 1, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i);
      let k = 1;
      if (x > 0.15) k = 1 - ((x - 0.15) / 0.35) * 0.92;
      if (y < 0) k *= 0.6;
      p.setZ(i, p.getZ(i) * k);
      if (y > 0 && x > 0.3) p.setY(i, y + (x - 0.3) * 0.4);
    }
    g.computeVertexNormals();
    return g;
  })();
  const vehBody = actM(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.5, metalness: 0.1 }), 48);
  const vehTop = actM(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.4 }), 48);
  const hullM = actM(hullGeo, std(0xffffff, { roughness: 0.6 }), 14);
  const cabM = actM(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.5 }), 14);
  const mastM = actM(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.6 }), 14);
  const pBody = actM(new THREE.CylinderGeometry(0.6, 0.8, 1, 8), std(0xffffff, { roughness: 0.8 }), 90);
  const pHead = actM(new THREE.SphereGeometry(1, 10, 8), std(0xffffff, { roughness: 0.8 }), 90);
  const umbTop = actM(new THREE.ConeGeometry(1, 0.4, 12), std(0xffffff, { roughness: 0.7, side: THREE.DoubleSide }), 16);
  const umbPole = actM(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), std(0xeeeeee), 16);
  const towelM = actM(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.9 }), 16);
  const finM = actM(new THREE.ConeGeometry(1, 1, 3), std(0x3b4650, { roughness: 0.5 }), 90);
  // Shark model (about 0.32 long, +x is the nose): tapered body with a pale
  // belly, open jaws with teeth, dorsal and side fins, and a crescent tail.
  const sharkGeo = (() => {
    const parts = [];
    const GREY = [0.42, 0.48, 0.54],
      BELLY = [0.92, 0.92, 0.9];
    const add = (geo, s, r, t, colFn) => {
      geo.scale(s[0], s[1], s[2]);
      geo.rotateX(r[0]);
      geo.rotateY(r[1]);
      geo.rotateZ(r[2]);
      geo.translate(t[0], t[1], t[2]);
      const g = geo.index ? geo.toNonIndexed() : geo;
      const p = g.attributes.position,
        col = [];
      for (let i = 0; i < p.count; i++) {
        const c = colFn(p.getX(i), p.getY(i), p.getZ(i));
        col.push(c[0], c[1], c[2]);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.deleteAttribute('uv');
      parts.push(g);
    };
    const solid = (c) => () => c;
    // Body: ellipsoid tapering toward the tail
    const body = new THREE.SphereGeometry(1, 24, 14);
    {
      const p = body.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const k = x < 0 ? 1 + x * 0.62 : 1 - x * x * 0.15;
        p.setY(i, p.getY(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    add(body, [0.15, 0.042, 0.048], [0, 0, 0], [0, 0, 0], (x, y) => {
      const t = sm(cl((y + 0.01) / 0.02));
      return [BELLY[0] + (GREY[0] - BELLY[0]) * t, BELLY[1] + (GREY[1] - BELLY[1]) * t, BELLY[2] + (GREY[2] - BELLY[2]) * t];
    });
    // Open mouth: dark red interior, a lower jaw hinged open, and teeth
    add(new THREE.SphereGeometry(1, 14, 8), [0.05, 0.022, 0.032], [0, 0, -0.25], [0.105, -0.022, 0], solid([0.5, 0.08, 0.1]));
    add(new THREE.SphereGeometry(1, 14, 8), [0.06, 0.012, 0.034], [0, 0, -0.5], [0.095, -0.045, 0], solid(BELLY));
    for (let i = 0; i < 6; i++) {
      const zz = (i / 5 - 0.5) * 0.045,
        xx = 0.13 - Math.abs(zz) * 0.6;
      add(new THREE.ConeGeometry(0.0045, 0.012, 4), [1, 1, 1], [Math.PI, 0, 0], [xx, -0.016, zz], solid([1, 1, 0.97]));
    }
    for (let i = 0; i < 5; i++) {
      const zz = (i / 4 - 0.5) * 0.04,
        xx = 0.12 - Math.abs(zz) * 0.6;
      add(new THREE.ConeGeometry(0.004, 0.011, 4), [1, 1, 1], [0, 0, -0.5], [xx, -0.05, zz], solid([1, 1, 0.97]));
    }
    // Eyes
    for (const sz of [-1, 1]) add(new THREE.SphereGeometry(0.006, 8, 6), [1, 1, 1], [0, 0, 0], [0.11, 0.008, sz * 0.03], solid([0.05, 0.05, 0.06]));
    // Dorsal fin
    add(new THREE.ConeGeometry(1, 1, 3), [0.045, 0.075, 0.008], [0, 0, 0.4], [0.0, 0.065, 0], solid(GREY));
    // Pectoral fins
    for (const sz of [-1, 1]) add(new THREE.BoxGeometry(1, 1, 1), [0.055, 0.005, 0.06], [sz * 0.35, 0.5 * sz, -0.25], [0.03, -0.028, sz * 0.06], solid(GREY));
    // Crescent tail: tall upper lobe and shorter lower lobe
    add(new THREE.ConeGeometry(1, 1, 3), [0.022, 0.1, 0.007], [0, 0, 0.75], [-0.175, 0.04, 0], solid(GREY));
    add(new THREE.ConeGeometry(1, 1, 3), [0.018, 0.065, 0.007], [0, 0, Math.PI - 0.8], [-0.17, -0.02, 0], solid(GREY));
    const merged = mergeBufferGeometries(parts);
    merged.computeVertexNormals();
    return merged;
  })();
  const sharkM = actM(sharkGeo, std(0xffffff, { vertexColors: true, roughness: 0.5 }), 90);
  const SHARK_S = 1.35;
  const ringGeo = new THREE.RingGeometry(0.8, 1, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringM = actM(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), 90);
  ringM.castShadow = false;
  const splashM = actM(new THREE.SphereGeometry(1, 10, 8), std(0xffffff, { emissive: 0x9fd0e0, emissiveIntensity: 0.3 }), 270);
  splashM.castShadow = false;
  // hard-surface vehicles and boats: one model for each kind
  const vehH = {},
    boatH = {};
  for (const [set, src, n] of [
    [vehH, VEHICLES, 44],
    [boatH, BOATS, 12],
  ])
    for (const k in src) {
      set[k] = actM(src[k](), hardKit, n);
      set[k].visible = false;
    }
  hardFor(pBody, personModel(), hardKit);
  hardFor(pHead, headModel(), hardKit);
  hardFor(umbTop, umbrellaModel(), hardKit2);
  hardFor(towelM, bevelBox(0.9), HARD.find((h) => h.m === detM).t[1]);
  hardFor(sharkM, sharkM.geometry, std(0xffffff, { vertexColors: true, roughness: 0.4, flatShading: true }));
  const hideAt = (m, i) => put(m, i, 0, -20, 0, 0, 0.0001, 0.0001, 0.0001);

  function track(pts3) {
    const cum = [0];
    for (let i = 1; i < pts3.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts3[i][0] - pts3[i - 1][0], pts3[i][2] - pts3[i - 1][2]));
    }
    return { p: pts3, cum, L: cum[cum.length - 1] || 0.001 };
  }
  const TP = { x: 0, y: 0, z: 0, fx: 1, fz: 0 };
  function at(tr, d) {
    d = Math.max(0, Math.min(tr.L, d));
    let lo = 0,
      hi = tr.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (tr.cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    const a = tr.p[lo],
      b = tr.p[hi];
    const seg = tr.cum[hi] - tr.cum[lo] || 1e-6,
      t = (d - tr.cum[lo]) / seg;
    TP.x = a[0] + (b[0] - a[0]) * t;
    TP.y = a[1] + (b[1] - a[1]) * t;
    TP.z = a[2] + (b[2] - a[2]) * t;
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    TP.fx = (b[0] - a[0]) / l;
    TP.fz = (b[2] - a[2]) / l;
    return TP;
  }
  // Ping-pong position: forward along the track, then back again, forever
  function pingpong(tr, d) {
    let u = d % (2 * tr.L),
      rev = false;
    if (u > tr.L) {
      u = 2 * tr.L - u;
      rev = true;
    }
    const P = at(tr, u);
    if (rev) {
      P.fx = -P.fx;
      P.fz = -P.fz;
    }
    return P;
  }

  const VTYPES = {
    car: { body: [0.14, 0.035, 0.07, 0, 0.032], top: [0.07, 0.03, 0.06, -0.01, 0.064], cols: [0xd8392b, 0x2f6fd0, 0xf2f2f2, 0x2b2b2b, 0xe0b33a, 0x3a9a5a], topc: 0x9fd0e0, sp: [0.45, 0.6] },
    truck: { body: [0.17, 0.075, 0.075, -0.03, 0.06], top: [0.06, 0.06, 0.07, 0.09, 0.048], cols: [0xe8e4da, 0xd8692f, 0x2f8a8a], topc: 0xc0462f, sp: [0.3, 0.4] },
    bus: { body: [0.27, 0.07, 0.078, 0, 0.055], top: [0.25, 0.022, 0.08, 0, 0.07], cols: [0xf2c230, 0xffffff, 0x2f8a8a], topc: 0x2e4a63, sp: [0.3, 0.38] },
    jeepney: { body: [0.2, 0.05, 0.07, 0, 0.042], top: [0.21, 0.012, 0.075, -0.005, 0.078], cols: [0xd8392b, 0x2f6fd0, 0x3a9a5a, 0xe0b33a, 0x9b4fd0], topc: 0xd9dde0, sp: [0.35, 0.45] },
    moto: { body: [0.07, 0.025, 0.02, 0, 0.026], top: [0.02, 0.045, 0.022, -0.005, 0.06], cols: [0x2b2b2b, 0xd8392b, 0x2f6fd0], topc: 0x3b3b3b, sp: [0.55, 0.75] },
  };
  const SHIRTS = [0xd8392b, 0x2f6fd0, 0xe0b33a, 0x3a9a5a, 0xffffff, 0xd85a9a, 0xf28c28, 0x2f8a8a];
  const SKINS = [0xf1c7a3, 0xd9a57b, 0xb07a52, 0x8a5a3c, 0xe8b48c];
  const BOATC = [0xffffff, 0xd8392b, 0x2f6fd0, 0xe0b33a, 0x2f8a8a];
  let vehicles = [],
    boats = [],
    people = [],
    sharks = [],
    actT = 0;

  function setupActors(port, homes, roadData) {
    const R1 = Math.random,
      pick = (a) => a[Math.floor(R1() * a.length)];
    const adiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    vehicles = [];
    boats = [];
    people = [];

    // Sharks: a permanent pack lurking below the surface around the island
    sharks = [];
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * 6.283 + R1() * 0.6,
        off = 1.4 + R1() * 2.8,
        r = coastR(a) + off,
        w = (R1() < 0.5 ? -1 : 1) * (0.035 + R1() * 0.03);
      sharks.push({
        a,
        off,
        w,
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        y: -0.3,
        fx: -Math.sin(a) * Math.sign(w),
        fz: Math.cos(a) * Math.sign(w),
        state: 'patrol',
        t: 0,
        rest: R1() * 1.5,
        target: null,
        pitch: 0,
      });
    }

    // Road traffic: each vehicle drives its road to the end, U-turns and comes back
    const kinds = ['car', 'car', 'car', 'jeepney', 'jeepney', 'truck', 'bus', 'moto', 'moto'];
    for (const rdd of roadData) {
      const tr = track(rdd.pts.map((p, k) => [p[0], rdd.ys[k], p[1]]));
      const n = Math.max(1, Math.floor(tr.L / 1.6));
      for (let i = 0; i < n && vehicles.length < 44; i++) {
        const kind = pick(kinds),
          VT = VTYPES[kind];
        vehicles.push({ tr, d: R1() * tr.L * 2, sp: VT.sp[0] + R1() * (VT.sp[1] - VT.sp[0]), VT, kind, c: pick(VT.cols) });
      }
    }
    vehicles.forEach((v, i) => {
      CL.set(v.c);
      vehBody.setColorAt(i, CL);
      CL.set(v.VT.topc);
      vehTop.setColorAt(i, CL);
    });
    vehBody.count = vehTop.count = vehicles.length;
    // (each vehicle and boat also has a place in the detailed model of its kind)
    for (const k in vehH) vehH[k].count = 0;
    for (const v of vehicles) {
      v.hm = vehH[v.kind];
      v.hi = v.hm.count++;
      setC(v.hm, v.hi, v.c);
    }
    for (const k in vehH) vehH[k].instanceColor.needsUpdate = true;

    // Boats: two moored at the pier, a ferry shuttling out to sea, others circling the island
    if (port) {
      const ux = Math.cos(port.a),
        uz = Math.sin(port.a),
        vx = -uz,
        vz = ux,
        rc = port.rc;
      for (const [r, la] of [[rc + 1.2, 0.27], [rc + 2.0, -0.27]]) {
        boats.push({ kind: 'dock', x: ux * r + vx * la, z: uz * r + vz * la, fx: ux, fz: uz, s: 1, c: pick(BOATC), ph: R1() * 6 });
      }
      const fr = [];
      for (let i = 0; i <= 30; i++) {
        const t = i / 30,
          r = rc + 2.3 + t * 3.4,
          la = 0.5 + Math.sin(t * Math.PI) * 1.2;
        fr.push([ux * r + vx * la, 0, uz * r + vz * la]);
      }
      boats.push({ kind: 'ferry', tr: track(fr), d: 0, sp: 0.35, s: 1.7, c: 0xffffff, ph: R1() * 6 });
    }
    for (let i = 0; i < 5; i++) {
      boats.push({ kind: 'cruise', a: R1() * 6.283, off: 1.6 + R1() * 2.6, w: (R1() < 0.5 ? -1 : 1) * (0.025 + R1() * 0.03), s: 0.8 + R1() * 0.5, c: pick(BOATC), ph: R1() * 6 });
    }
    boats.forEach((b, i) => {
      CL.set(b.c);
      hullM.setColorAt(i, CL);
      CL.set(b.kind === 'ferry' ? 0x2f8a8a : 0xf3ead8);
      cabM.setColorAt(i, CL);
      CL.set(b.kind === 'ferry' ? 0xd8392b : 0x7a5a3a);
      mastM.setColorAt(i, CL);
    });
    hullM.count = cabM.count = mastM.count = boats.length;
    for (const k in boatH) boatH[k].count = 0;
    for (const b of boats) {
      b.hm = boatH[b.kind === 'ferry' ? 'ferry' : 'boat'];
      b.hi = b.hm.count++;
      setC(b.hm, b.hi, b.c);
    }
    for (const k in boatH) boatH[k].instanceColor.needsUpdate = true;

    // Beach-goers: some stroll back and forth, others relax under umbrellas
    let nu = 0;
    for (let t = 0; t < 300 && people.length < 30; t++) {
      const a = R1() * 6.283;
      if (port && adiff(a, port.a) < 0.35) continue;
      const rc = coastR(a),
        back = 0.25 + R1() * 0.6,
        r = rc - back,
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (rdist(x, z) < 0.7) continue;
      const h = hgtT(x, z);
      if (h < 0.02 || O.hv > O.hl - 0.02) continue;
      if (R1() < 0.45) {
        const pts = [];
        const span = 1.2 / r;
        for (let j = -6; j <= 6; j++) {
          const aj = a + (j / 6) * span * 0.5,
            rj = coastR(aj) - back,
            xj = Math.cos(aj) * rj,
            zj = Math.sin(aj) * rj;
          pts.push([xj, Math.max(0.02, hgtT(xj, zj)), zj]);
        }
        const tr = track(pts);
        people.push({ kind: 'walk', tr, d: R1() * tr.L * 2, sp: 0.06 + R1() * 0.05, ph: R1() * 6 });
      } else {
        people.push({ kind: 'stand', x, y: h, z, ry: R1() * 6.283, ph: R1() * 6 });
        if (nu < 16 && R1() < 0.5) {
          const ox = x + Math.cos(a + 1.6) * 0.07,
            oz = z + Math.sin(a + 1.6) * 0.07;
          const cu = pick([0xd8392b, 0xe0b33a, 0x2f6fd0, 0x3a9a5a, 0xd85a9a, 0xffffff]);
          put(umbTop, nu, ox, h + 0.15, oz, 0, 0.09, 0.09, 0.09, 0, 0, cu);
          put(umbPole, nu, ox, h + 0.075, oz, 0, 0.006, 0.15, 0.006, 0, 0, 0xeeeeee);
          put(towelM, nu, ox + Math.cos(a) * 0.04, h + 0.004, oz + Math.sin(a) * 0.04, -a, 0.12, 0.004, 0.06, 0, 0, pick(SHIRTS));
          nu++;
        }
      }
    }
    umbTop.count = umbPole.count = towelM.count = nu;

    // Evacuees: residents run from their homes toward the shore, again and again
    const hs = homes.slice().sort(() => R1() - 0.5).slice(0, 28);
    for (const hm of hs) {
      const a = Math.atan2(hm[1], hm[0]),
        tr0 = coastR(a) - 0.45;
      const r0 = Math.hypot(hm[0], hm[1]);
      if (tr0 - r0 < 0.4) continue;
      const groups = R1() < 0.5 ? 2 : 1;
      for (let g = 0; g < groups && people.length < 90; g++) {
        const la = (R1() - 0.5) * 0.25,
          pts = [];
        for (let j = 0; j <= 16; j++) {
          const t = j / 16,
            r = r0 + (tr0 - r0) * t,
            aa = a + la / Math.max(1, r),
            x = Math.cos(aa) * r,
            z = Math.sin(aa) * r;
          pts.push([x, Math.max(0.02, hgtT(x, z)), z]);
        }
        const tr = track(pts);
        people.push({ kind: 'run', tr, d: R1() * tr.L, sp: 0.26 + R1() * 0.14, ph: R1() * 6, a, phase: 'run', t: 0 });
      }
    }
    people.forEach((p, i) => {
      CL.set(pick(SHIRTS));
      pBody.setColorAt(i, CL);
      CL.set(pick(SKINS));
      pHead.setColorAt(i, CL);
    });
    pBody.count = pHead.count = people.length;
    finM.count = 0;
    ringM.count = people.length;
    sharkM.count = sharks.length;
    splashM.count = people.length * 3;
    for (let i = 0; i < people.length; i++) {
      hideAt(finM, i);
      hideAt(ringM, i);
      for (let k = 0; k < 3; k++) hideAt(splashM, i * 3 + k);
    }
    for (const m of [vehBody, vehTop, hullM, cabM, mastM, pBody, pHead, umbTop, umbPole, towelM]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  function animateActors(dt) {
    actT += dt;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      v.d += v.sp * dt;
      const P = pingpong(v.tr, v.d);
      const fx = P.fx,
        fz = P.fz,
        lane = 0.05;
      const x = P.x - fz * lane,
        z = P.z + fx * lane,
        ry = -Math.atan2(fz, fx);
      if (hard) {
        put(v.hm, v.hi, x, P.y, z, ry, 1, 1, 1);
        continue;
      }
      const b = v.VT.body,
        tp = v.VT.top;
      put(vehBody, i, x + fx * b[3], P.y + b[4], z + fz * b[3], ry, b[0], b[1], b[2]);
      put(vehTop, i, x + fx * tp[3], P.y + tp[4], z + fz * tp[3], ry, tp[0], tp[1], tp[2]);
    }
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      let x, z, fx, fz;
      if (b.kind === 'dock') {
        x = b.x;
        z = b.z;
        fx = b.fx;
        fz = b.fz;
      } else if (b.kind === 'ferry') {
        b.d += b.sp * dt;
        const P = pingpong(b.tr, b.d);
        x = P.x;
        z = P.z;
        fx = P.fx;
        fz = P.fz;
      } else {
        b.a += b.w * dt;
        const r = coastR(b.a) + b.off,
          sg = Math.sign(b.w);
        x = Math.cos(b.a) * r;
        z = Math.sin(b.a) * r;
        fx = -Math.sin(b.a) * sg;
        fz = Math.cos(b.a) * sg;
      }
      const s = b.s,
        y = 0.01 + Math.sin(actT * 1.6 + b.ph) * 0.012,
        ry = -Math.atan2(fz, fx),
        pitch = Math.sin(actT * 1.3 + b.ph) * 0.04;
      if (hard) {
        put(b.hm, b.hi, x, y - 0.012 * s, z, ry, s, s, s, 0, pitch);
        continue;
      }
      put(hullM, i, x, y + 0.03 * s, z, ry, 0.34 * s, 0.07 * s, 0.12 * s, 0, pitch);
      put(cabM, i, x - fx * 0.05 * s, y + 0.085 * s, z - fz * 0.05 * s, ry, (b.kind === 'ferry' ? 0.17 : 0.11) * s, 0.06 * s, 0.08 * s, 0, pitch);
      put(mastM, i, x + fx * 0.03 * s, y + (b.kind === 'ferry' ? 0.13 : 0.17) * s, z + fz * 0.03 * s, ry, 0.012 * s, (b.kind === 'ferry' ? 0.05 : 0.2) * s, 0.012 * s);
    }
    // People. Evacuees run to the shore, wade in and swim out, then either
    // drown (struggle, then sink) or are taken by a circling shark. After a
    // short pause they start again from home, so the scene keeps looping.
    const SWIM_Y = -0.045;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      let x = 0,
        y = 0,
        z = 0,
        ry = 0,
        bounce = 0,
        hide = false,
        ringOn = false,
        finOn = false,
        splashK = 0,
        sx = 0,
        sz = 0,
        sry = 0,
        finY = 0,
        spitch = 0;
      if (p.kind === 'stand') {
        x = p.x;
        y = p.y;
        z = p.z;
        ry = p.ry;
      } else if (p.kind === 'walk') {
        p.d += p.sp * dt;
        const P = pingpong(p.tr, p.d);
        x = P.x;
        y = P.y;
        z = P.z;
        ry = -Math.atan2(P.fz, P.fx);
        bounce = Math.abs(Math.sin(actT * 7 + p.ph)) * 0.005;
      } else {
        if (p.phase === 'run') {
          p.d += p.sp * dt;
          const P = at(p.tr, Math.min(p.d, p.tr.L));
          x = P.x;
          y = P.y;
          z = P.z;
          ry = -Math.atan2(P.fz, P.fx);
          bounce = Math.abs(Math.sin(actT * 16 + p.ph)) * 0.014;
          if (p.d >= p.tr.L) {
            const e = p.tr.p[p.tr.p.length - 1];
            p.phase = 'swim';
            p.t = 0;
            p.sx = e[0];
            p.sz = e[2];
            p.sy = e[1];
            p.rc = coastR(p.a);
            p.fate = Math.random() < 0.55 ? 'drown' : 'shark';
            const far = p.rc + (p.fate === 'shark' ? 0.95 + Math.random() * 0.8 : 0.5 + Math.random() * 1.0),
              wob = (Math.random() - 0.5) * 0.5;
            p.ex = Math.cos(p.a + wob / far) * far;
            p.ez = Math.sin(p.a + wob / far) * far;
            p.dur = Math.hypot(p.ex - p.sx, p.ez - p.sz) / 0.13;
            p.claimed = false;
            p.ldx = null;
            p.psx = null;
          }
        } else {
          p.t += dt;
          const dx = p.ex - p.sx,
            dz = p.ez - p.sz;
          ry = -Math.atan2(dz, dx);
          if (p.phase === 'swim') {
            const u = Math.min(1, p.t / p.dur);
            x = p.sx + dx * u;
            z = p.sz + dz * u;
            const r = Math.hypot(x, z);
            const groundY = p.sy * (1 - sm(cl((r - (p.rc - 0.45)) / 0.45)));
            const deep = sm(cl((r - (p.rc - 0.1)) / 0.4));
            y = groundY * (1 - deep) + SWIM_Y * deep;
            bounce = deep > 0.5 ? Math.sin(actT * 6 + p.ph) * 0.006 : Math.abs(Math.sin(actT * 10 + p.ph)) * 0.008;
            ringOn = deep > 0.6;
            if (u >= 1) {
              p.phase = p.fate;
              p.t = 0;
            }
          } else if (p.phase === 'drown') {
            x = p.ex + Math.sin(actT * 9 + p.ph) * 0.012;
            z = p.ez + Math.cos(actT * 7 + p.ph) * 0.008;
            ringOn = p.t < 4;
            y = p.t < 2.2 ? SWIM_Y + Math.abs(Math.sin(actT * 11 + p.ph)) * 0.03 : SWIM_Y - (p.t - 2.2) * 0.07;
            if (p.t > 4.2) {
              p.phase = 'gone';
              p.t = 0;
            }
          } else if (p.phase === 'shark') {
            // Treading water, unaware, until a shark rises beneath them
            x = p.ex + Math.sin(actT * 2 + p.ph) * 0.006;
            z = p.ez + Math.cos(actT * 1.7 + p.ph) * 0.006;
            ringOn = true;
            y = SWIM_Y + Math.abs(Math.sin(actT * 3 + p.ph)) * 0.01;
          } else if (p.phase === 'taken') {
            // Caught in the shark's jaws: lifted in the breach, then dragged under
            const s = p.shark,
              cp = Math.cos(s.pitch),
              spp = Math.sin(s.pitch);
            const mx = 0.13 * SHARK_S,
              my = -0.03 * SHARK_S;
            const fwd = mx * cp - my * spp,
              upv = mx * spp + my * cp;
            x = s.x + s.fx * fwd;
            z = s.z + s.fz * fwd;
            y = s.y + upv - 0.06;
            ry = -Math.atan2(-s.fz, -s.fx);
            if (p.t < 0.5) splashK = Math.sin((Math.PI * p.t) / 0.5) * 0.8;
            else if (p.t > 0.75 && p.t < 1.6) splashK = Math.sin((Math.PI * (p.t - 0.75)) / 0.85) * 1.6;
            if (p.t > 1.6) {
              p.phase = 'gone';
              p.t = 0;
            }
          } else {
            hide = true;
            if (p.t > 1.2) {
              p.phase = 'run';
              p.d = 0;
              p.t = 0;
              p.claimed = false;
            }
          }
        }
      }
      // Pyroclastic flows (Pelean): people nearby run out of the flow's path;
      // anyone it catches is knocked down and covered in hot ash
      let lie = false;
      if (mode === 'pelean' && (p.py || (!hide && (p.kind !== 'run' || p.phase === 'run')))) {
        const o = pyroPerson(p, i, x, y, z, dt);
        if (o) {
          x = o.x;
          y = o.y;
          z = o.z;
          ry = o.ry;
          bounce = o.bounce || 0;
          lie = !!o.lie;
          hide = !!o.hide;
          ringOn = false;
          splashK = 0;
        }
      }
      if (p.kind === 'run') {
        // Track where each evacuee is and whether they are out in the water
        p.cx = x;
        p.cz = z;
        p.inWater =
          (p.phase === 'swim' && Math.hypot(x, z) > (p.rc || 0) + 0.45) ||
          p.phase === 'shark' ||
          (p.phase === 'drown' && p.t < 2.2);
        if (p.py) p.inWater = false;
      }
      if (hide || y < -0.14) {
        hideAt(pBody, i);
        hideAt(pHead, i);
      } else if (lie) {
        // lying on the ground, covered in ash
        put(pBody, i, x, y + 0.016, z, ry, 0.02, 0.06, 0.02, 0, Math.PI / 2);
        put(pHead, i, x - Math.cos(ry) * 0.042, y + 0.014, z + Math.sin(ry) * 0.042, 0, 0.013, 0.013, 0.013);
      } else {
        put(pBody, i, x, y + 0.035 + bounce, z, ry, 0.02, 0.06, 0.02);
        put(pHead, i, x, y + 0.078 + bounce, z, ry, 0.013, 0.013, 0.013);
      }
      if (p.kind !== 'run') continue;
      if (ringOn) {
        const s = 0.05 + ((actT * 0.8 + p.ph) % 1) * 0.12;
        put(ringM, i, x, 0.012, z, 0, s, 1, s);
      } else hideAt(ringM, i);

      for (let k = 0; k < 3; k++) {
        if (splashK > 0) {
          const s = 0.035 * splashK * (1 + k * 0.45);
          put(splashM, i * 3 + k, x + Math.cos(k * 2.1 + p.ph) * 0.045, 0.01 + splashK * 0.045 * (1 + k * 0.3), z + Math.sin(k * 2.1 + p.ph) * 0.045, 0, s, s, s);
        } else hideAt(splashM, i * 3 + k);
      }
    }
    // Sharks: patrol below the surface, hunt the nearest waiting swimmer,
    // rise up beneath them and strike, then dive deep and return to patrol.
    const PATROL_Y = -0.28;
    for (let j = 0; j < sharks.length; j++) {
      const s = sharks[j];
      s.t += dt;
      let tx = s.x,
        tz = s.z,
        ty = PATROL_Y,
        speed = 0.16,
        steer = true;
      if (s.state === 'patrol') {
        s.a += s.w * dt;
        const lead = s.a + 0.35 * Math.sign(s.w),
          r = coastR(lead) + s.off;
        tx = Math.cos(lead) * r;
        tz = Math.sin(lead) * r;
        s.pitch *= 1 - Math.min(1, dt * 2);
        if (s.t > s.rest) {
          let best = null,
            bd = 1e9;
          for (const p of people) {
            if (p.kind !== 'run' || !p.inWater || p.claimed) continue;
            const d = Math.hypot(p.cx - s.x, p.cz - s.z);
            if (d > 5) continue;
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          if (best) {
            best.claimed = true;
            s.target = best;
            s.state = 'hunt';
            s.t = 0;
          }
        }
      } else if (s.state === 'hunt') {
        const p = s.target;
        if (!p.inWater) {
          // Target got away (drowned first or left the water): find another
          p.claimed = false;
          s.target = null;
          s.state = 'patrol';
          s.t = 0;
          s.rest = 0.3;
        } else {
          tx = p.cx;
          tz = p.cz;
          ty = -0.24;
          speed = 0.3;
          if (Math.hypot(p.cx - s.x, p.cz - s.z) < 0.1) {
            s.state = 'rise';
            s.t = 0;
            s.y0 = s.y;
            // The victim stops where they are, treading water
            p.ex = p.cx;
            p.ez = p.cz;
            p.phase = 'shark';
            p.t = 0;
          }
        }
      } else if (s.state === 'rise') {
        // 1) glide up beneath the swimmer, 2) breach with jaws open and
        // grab them, 3) crash back down into the water with a big splash
        const p = s.target,
          t = s.t;
        steer = false;
        if (t < 0.8) {
          const k = t / 0.8;
          s.x = p.ex - s.fx * 0.12 * SHARK_S;
          s.z = p.ez - s.fz * 0.12 * SHARK_S;
          s.y = s.y0 + (-0.08 - s.y0) * sm(k);
          s.pitch = 0.4 * sm(k);
        } else if (t < 1.5) {
          const k = (t - 0.8) / 0.7;
          s.y = -0.08 + 0.2 * Math.sin((k * Math.PI) / 2);
          s.pitch = 0.4 + 0.7 * sm(k);
          if (p.phase === 'shark') {
            p.phase = 'taken';
            p.t = 0;
            p.shark = s;
          }
        } else if (t < 2.3) {
          const k = (t - 1.5) / 0.8;
          s.x += s.fx * 0.25 * dt;
          s.z += s.fz * 0.25 * dt;
          s.y = 0.12 - 0.34 * sm(k);
          s.pitch = 1.1 - 1.5 * sm(k);
        } else {
          s.state = 'dive';
          s.t = 0;
          s.y0 = s.y;
        }
      } else if (s.state === 'dive') {
        const u = Math.min(1, s.t / 3);
        steer = false;
        s.x += s.fx * 0.14 * dt;
        s.z += s.fz * 0.14 * dt;
        s.y = s.y0 + (-0.55 - s.y0) * sm(u);
        s.pitch = u < 0.3 ? -0.4 - 0.67 * u : -0.6 * (1 - (u - 0.3) / 0.7);
        if (s.t > 3) {
          s.state = 'patrol';
          s.t = 0;
          s.rest = 0.4 + Math.random() * 0.8;
          s.target = null;
          s.a = Math.atan2(s.z, s.x);
          s.off = Math.min(4.5, Math.max(1.2, Math.hypot(s.x, s.z) - coastR(s.a)));
        }
      }
      if (steer) {
        const dx = tx - s.x,
          dz = tz - s.z,
          d = Math.hypot(dx, dz) || 1,
          k = Math.min(1, dt * 1.6);
        s.fx += (dx / d - s.fx) * k;
        s.fz += (dz / d - s.fz) * k;
        const fl = Math.hypot(s.fx, s.fz) || 1;
        s.fx /= fl;
        s.fz /= fl;
        s.x += s.fx * speed * dt;
        s.z += s.fz * speed * dt;
        s.y += (ty - s.y) * Math.min(1, dt * 0.8);
      }
      // Stay in open water: never closer than 0.55 to the coast, and always
      // above the seabed (except while breaching above the surface)
      if (s.state !== 'rise') {
        const a = Math.atan2(s.z, s.x),
          r = Math.hypot(s.x, s.z),
          minR = coastR(a) + 0.35;
        if (r < minR) {
          s.x = Math.cos(a) * minR;
          s.z = Math.sin(a) * minR;
          s.fx += Math.cos(a) * 0.2;
          s.fz += Math.sin(a) * 0.2;
          const fl = Math.hypot(s.fx, s.fz) || 1;
          s.fx /= fl;
          s.fz /= fl;
        }
      }
      if (s.y < 0) {
        const sb = hgtT(s.x, s.z);
        if (s.y < sb + 0.08) s.y = sb + 0.08;
      }
      const ry = -Math.atan2(s.fz, s.fx) + (s.state === 'rise' ? 0 : Math.sin(actT * 4 + j) * 0.08);
      put(sharkM, j, s.x, s.y, s.z, ry, SHARK_S, SHARK_S, SHARK_S, 0, s.pitch);
    }
    for (const m of [vehBody, vehTop, hullM, cabM, mastM, pBody, pHead, finM, sharkM, ringM, splashM]) m.instanceMatrix.needsUpdate = true;
    if (hard) {
      for (const k in vehH) vehH[k].instanceMatrix.needsUpdate = true;
      for (const k in boatH) boatH[k].instanceMatrix.needsUpdate = true;
      // the crust turns slowly on the lava lake
      crust.rotation.y += dt * 0.03;
    }
  }

  let cloudT = 0;
  function drawClouds(dt) {
    if (!clouds.visible) return;
    cloudT += dt;
    for (let i = 0; i < clouds.count; i++) {
      const p = cls[i];
      p.a += dt * 0.006;
      const ca = Math.cos(p.a),
        sa = Math.sin(p.a);
      D.position.set(
        ca * (p.rad + p.dz) - sa * p.tx,
        p.y + Math.sin(cloudT * 0.25 + p.ph) * 0.12,
        sa * (p.rad + p.dz) + ca * p.tx
      );
      D.rotation.set(0, -p.a, 0);
      D.scale.set(p.sx, p.sy, p.sz);
      D.updateMatrix();
      clouds.setMatrixAt(i, D.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;
  }

  // Particles
  function tex(soft) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(soft, 'rgba(255,255,255,.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  }
  function sys(N, size, soft) {
    const gg = new THREE.BufferGeometry();
    // (spare and finished points wait far below, beyond the camera's view;
    // nearer, they showed through the table as a dot)
    const pos = new Float32Array(N * 3).fill(-1e6),
      col = new Float32Array(N * 3);
    gg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    gg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.PointsMaterial({
      size,
      map: tex(soft),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });
    const pts = new THREE.Points(gg, m);
    pts.frustumCulled = false;
    G.add(pts);
    return {
      N,
      m,
      g: gg,
      pos,
      col,
      v: new Float32Array(N * 3),
      a: new Float32Array(N).fill(99),
      L: new Float32Array(N),
      t: new Uint8Array(N),
      c: new Float32Array(N * 3),
      e: new Float32Array(N * 2),
      k: 0,
    };
  }
  const F = sys(1800, 0.3, 0.45),
    A = sys(1500, 1.6, 0.6),
    P = sys(2600, 2.8, 0.55);
  function sp(s, t, x, y, z, vx, vy, vz, L, r, gg, b) {
    const i = s.k;
    s.k = (s.k + 1) % s.N;
    s.t[i] = t;
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = y;
    s.pos[i * 3 + 2] = z;
    s.v[i * 3] = vx;
    s.v[i * 3 + 1] = vy;
    s.v[i * 3 + 2] = vz;
    s.a[i] = 0;
    s.L[i] = L;
    s.c[i * 3] = r;
    s.c[i * 3 + 1] = gg;
    s.c[i * 3 + 2] = b;
    return i;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function surf(r) {
    const c = V.cr * 0.85;
    let h;
    if (r < c) h = V.fl;
    else if (r < V.cr) h = V.fl + ((V.H - V.fl) * (r - c)) / (V.cr - c);
    else if (r < V.R) {
      const x = (r - V.cr) / (V.R - V.cr);
      h = V.H * Math.pow(Math.max(0, 1 - Math.pow(x, V.a)), V.b);
    } else h = 0;
    return Math.max(h, 0.4);
  }
  function frag(spread, v1, v2, r, gg, b) {
    const an = Math.random() * 6.283,
      h = rnd(0, spread),
      o = V.cr * 0.4;
    sp(
      F,
      1,
      rnd(-o, o),
      V.fl + 0.05,
      rnd(-o, o),
      Math.cos(an) * h,
      rnd(v1, v2),
      Math.sin(an) * h,
      4,
      r,
      gg,
      b
    );
  }
  function ash(spread, v1, v2, r, gg, b, L, t) {
    const an = Math.random() * 6.283,
      h = rnd(0, spread),
      o = V.cr * 0.5;
    sp(
      t === 3 ? P : A,
      t || 1,
      rnd(-o, o),
      V.fl + 0.1,
      rnd(-o, o),
      Math.cos(an) * h,
      rnd(v1, v2),
      Math.sin(an) * h,
      L || 6,
      r,
      gg,
      b
    );
  }
  const dk = () => {
    const s = rnd(0.2, 0.34);
    return [s, s, s * 1.05];
  };

  // Vulcanian ejecta: dark blocks torn from the plug and glowing bombs of
  // fresh magma fly on curved paths, bounce, kick up dust, cool and crumble
  // Light smoke (thin ash, gas and dust) for the Vulcanian blast: soft,
  // lumpy puffs that rise, get carried away by the wind, grow and fade out
  // smoothly instead of popping (per-particle size and alpha)
  const SM = (() => {
    const s = sys(700, 1.6, 0.5);
    s.al = new Float32Array(s.N);
    s.sz = new Float32Array(s.N).fill(1);
    s.g.setAttribute('aAlpha', new THREE.BufferAttribute(s.al, 1));
    s.g.setAttribute('aSize', new THREE.BufferAttribute(s.sz, 1));
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const x = cv.getContext('2d');
    // many soft overlapping blobs plus fine wisps: a detailed, irregular puff
    for (let i = 0; i < 26; i++) {
      const big = i < 12,
        cx = 64 + (Math.random() - 0.5) * (big ? 44 : 70),
        cy = 64 + (Math.random() - 0.5) * (big ? 44 : 70),
        r = big ? 18 + Math.random() * 18 : 6 + Math.random() * 10,
        g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, big ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.3)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
    }
    s.m.map.dispose();
    s.m.map = new THREE.CanvasTexture(cv);
    s.m.onBeforeCompile = sh => {
      sh.vertexShader =
        'attribute float aAlpha;\nattribute float aSize;\nvarying float vAlpha;\n' +
        sh.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;\n\tvAlpha = aAlpha;');
      sh.fragmentShader =
        'varying float vAlpha;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.a *= vAlpha;');
    };
    s.m.customProgramCacheKey = () => 'smoke-points';
    return s;
  })();
  function smoke(x, y, z, vx, vy, vz, L, vt, sz, r, g, b) {
    const i = sp(SM, 1, x, y, z, vx, vy, vz, L, r, g, b);
    SM.e[i * 2] = vt;
    SM.e[i * 2 + 1] = sz;
    SM.al[i] = 0;
    SM.sz[i] = sz * 0.6;
  }
  function updSmoke(dt) {
    const s = SM,
      Q = s.pos;
    for (let i = 0; i < s.N; i++) {
      if (s.a[i] >= s.L[i]) {
        s.al[i] = 0;
        Q[i * 3 + 1] = -1e6;
        continue;
      }
      s.a[i] += dt;
      const t = s.a[i] / s.L[i];
      // rise first, then get carried sideways by the wind (+x)
      s.v[i * 3 + 1] += (s.e[i * 2] - s.v[i * 3 + 1]) * 1.2 * dt;
      s.v[i * 3] += (0.8 - s.v[i * 3]) * 0.45 * dt;
      s.v[i * 3 + 2] *= 1 - 0.5 * dt;
      Q[i * 3] += s.v[i * 3] * dt;
      Q[i * 3 + 1] += s.v[i * 3 + 1] * dt;
      Q[i * 3 + 2] += s.v[i * 3 + 2] * dt;
      s.sz[i] = s.e[i * 2 + 1] * (0.6 + 1.6 * Math.sqrt(t));
      s.al[i] = 0.85 * sm(cl(t / 0.08)) * (1 - sm(cl((t - 0.4) / 0.6)));
      const h = 1 + t * 0.5;
      s.col[i * 3] = Math.min(1, s.c[i * 3] * h);
      s.col[i * 3 + 1] = Math.min(1, s.c[i * 3 + 1] * h);
      s.col[i * 3 + 2] = Math.min(1, s.c[i * 3 + 2] * h);
    }
    s.g.attributes.position.needsUpdate = true;
    s.g.attributes.color.needsUpdate = true;
    s.g.attributes.aAlpha.needsUpdate = true;
    s.g.attributes.aSize.needsUpdate = true;
  }
  const rockGeo = (() => {
    const g = new THREE.DodecahedronGeometry(1, 0),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        d = 0.8 + 0.4 * h2(Math.round(x * 50) + Math.round(z * 50) * 0.37, Math.round(y * 50));
      p.setXYZ(i, x * d, y * d * 0.85, z * d);
    }
    g.computeVertexNormals();
    return g;
  })();
  const blkM = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x4b4542, roughness: 1, flatShading: true }), 18);
  const bmbM = new THREE.InstancedMesh(rockGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 26);
  const EJ = [],
    ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const [m, bomb] of [
    [blkM, 0],
    [bmbM, 1],
  ]) {
    m.frustumCulled = false;
    m.castShadow = true;
    for (let i = 0; i < m.count; i++) {
      m.setColorAt(i, WHITE);
      m.setMatrixAt(i, ZERO);
      EJ.push({ m, i, bomb, on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, rx: 0, ry: 0, w: 0, t: 0, land: 0, b: 0, heat: 0 });
    }
    G.add(m);
  }
  let ejDirty = true;
  function hideEj() {
    for (const e of EJ) {
      e.on = false;
      e.m.setMatrixAt(e.i, ZERO);
    }
    ejDirty = true;
  }
  function eject() {
    for (const e of EJ) {
      const an = Math.random() * 6.283,
        h = rnd(0.5, e.bomb ? 2.6 : 2.2);
      Object.assign(e, {
        on: true,
        t: 0,
        land: 0,
        b: 0,
        heat: 1,
        x: rnd(-0.2, 0.2),
        y: V.fl + 0.2,
        z: rnd(-0.2, 0.2),
        vx: Math.cos(an) * h,
        vy: rnd(4.5, 8.5),
        vz: Math.sin(an) * h,
        s: e.bomb ? rnd(0.035, 0.07) : rnd(0.05, 0.11),
        rx: Math.random() * 6,
        ry: Math.random() * 6,
        w: rnd(4, 10),
      });
    }
  }
  function dust(x, y, z, n) {
    for (let k = 0; k < n; k++) {
      const s = rnd(0.42, 0.55);
      smoke(x, y + 0.05, z, rnd(-0.5, 0.5), rnd(0.3, 0.8), rnd(-0.5, 0.5), rnd(1.4, 2), rnd(0.1, 0.25), rnd(0.25, 0.4), s, s * 0.92, s * 0.84);
    }
  }
  const ED = new THREE.Object3D(),
    EC = new THREE.Color();
  function updEjecta(dt) {
    let any = false;
    for (const e of EJ) {
      if (!e.on) continue;
      any = true;
      e.t += dt;
      let sc = e.s;
      if (!e.land) {
        e.vy -= 7 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.z += e.vz * dt;
        e.rx += e.w * dt;
        e.ry += e.w * 0.7 * dt;
        if (e.vy < 0) {
          const g = hgtT(e.x, e.z);
          if (e.y < Math.max(g, 0) + e.s * 0.5) {
            if (g < 0.02) {
              // into the sea: a splash
              for (let k = 0; k < 6; k++) sp(F, 1, e.x, 0.03, e.z, rnd(-0.4, 0.4), rnd(1, 2), rnd(-0.4, 0.4), 0.6, 0.9, 0.95, 1);
              e.on = false;
              e.m.setMatrixAt(e.i, ZERO);
              continue;
            }
            e.y = g + e.s * 0.5;
            dust(e.x, e.y, e.z, e.bomb ? 3 : 5);
            if (!e.b && e.vy < -2) {
              e.b = 1;
              e.vy = -e.vy * 0.25;
              e.vx *= 0.4;
              e.vz *= 0.4;
              e.w *= 0.5;
            } else e.land = e.t;
          }
        }
        if (e.bomb && Math.random() < 0.45)
          sp(F, 1, e.x, e.y, e.z, rnd(-0.15, 0.15), rnd(-0.1, 0.25), rnd(-0.15, 0.15), 0.35, 1, 0.5, 0.1);
      } else {
        const age = e.t - e.land;
        if (age > 4) {
          e.on = false;
          e.m.setMatrixAt(e.i, ZERO);
          continue;
        }
        if (age > 3.2) sc *= 1 - (age - 3.2) / 0.8;
      }
      if (e.bomb) {
        const h = (e.heat = Math.max(0, e.heat - dt * (e.land ? 0.4 : 0.12)));
        EC.setRGB(0.16 + 0.84 * h, 0.1 + 0.55 * h * h, 0.08 + 0.12 * h * h * h);
        bmbM.setColorAt(e.i, EC);
      }
      ED.position.set(e.x, e.y, e.z);
      ED.rotation.set(e.rx, e.ry, 0);
      ED.scale.set(sc, sc * 0.8, sc);
      ED.updateMatrix();
      e.m.setMatrixAt(e.i, ED.matrix);
    }
    if (any || ejDirty) {
      blkM.instanceMatrix.needsUpdate = true;
      bmbM.instanceMatrix.needsUpdate = true;
      if (bmbM.instanceColor) bmbM.instanceColor.needsUpdate = true;
      ejDirty = any;
    }
  }

  // Pelean pyroclastic flows: part of the lava dome collapses and an
  // avalanche of hot ash, gas and rock races down one side of the volcano as
  // a ground-hugging, billowing cloud. Then the ash lifts off and drifts away.
  const PYN = 260;
  const pyGeo = puffGeo.clone();
  const pyFade = new Float32Array(PYN),
    pyHot = new Float32Array(PYN);
  pyGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(pyFade, 1));
  pyGeo.setAttribute('aHot', new THREE.InstancedBufferAttribute(pyHot, 1));
  const pyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false });
  // each puff fades out on its own (dissolving like dust) and glows when hot
  pyMat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      'attribute float aFade;\nattribute float aHot;\nvarying float vFade;\nvarying float vHot;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed *= sqrt(clamp(aFade, 0.0, 1.0));\n  vFade = aFade;\n  vHot = aHot;');
    sh.fragmentShader =
      'varying float vFade;\nvarying float vHot;\n' +
      sh.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\n  if (vFade < 0.01) discard;'
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vHot * vec3(1.0, 0.42, 0.1);');
  };
  pyMat.customProgramCacheKey = () => 'pyro-puff';
  const pyM = new THREE.InstancedMesh(pyGeo, pyMat, PYN);
  pyM.frustumCulled = false;
  pyM.castShadow = true;
  pyM.receiveShadow = true;
  const PY = [];
  for (let i = 0; i < PYN; i++) {
    pyM.setColorAt(i, WHITE);
    pyM.setMatrixAt(i, ZERO);
    PY.push({ on: false });
  }
  G.add(pyM);
  let pyK = 0,
    pyFlow = null,
    pyBase = 0,
    pyNext = 9,
    pyStarted = false,
    pyDirty = true,
    pyFrame = 0,
    pyChecks = 0;
  const PD3 = new THREE.Object3D(),
    PYC = new THREE.Color();
  // Traces left by the flows: grey ash settles on the ground they touch,
  // trees are scorched and houses dusted with ash. Everything recovers
  // gradually, so each 30-second cycle loops smoothly.
  const PCYCLE = 30;
  const ASHC = [0.62, 0.6, 0.57],
    CHAR = [0.16, 0.13, 0.1],
    CHAR2 = [0.3, 0.26, 0.22],
    CHARH = [0.14, 0.12, 0.11];
  let ashList = [],
    ashShow = 0;
  // for each tree of the forest: the ground point it stands on, how burnt it is
  let treeK = [],
    treeB = new Float32Array(0);
  const ashOn = new Uint8Array(NV),
    ashT = new Float32Array(NV),
    BURN = [],
    BM = new THREE.Matrix4(),
    BS = new THREE.Matrix4(),
    BT = new THREE.Matrix4();
  const vIndex = (x, z) => {
    const r = Math.hypot(x, z),
      i = Math.min(NR, Math.round(NR * Math.pow(Math.min(1, r / 14.5), 2 / 3)));
    const j = ((Math.round((Math.atan2(z, x) / (Math.PI * 2)) * NS) % NS) + NS) % NS;
    return i * NS + j;
  };
  // each place stays covered for 8 s after the flow last touched it, then
  // recovers over 20 s (about 30 s in all)
  const restoreF = (age) => (age < 8 ? 1 : 1 - sm(cl((age - 8) / 20)));
  // remember the trees and houses (positions, colours, sizes) after each scatter
  function burnSetup() {
    BURN.length = 0;
    for (const [m, kind] of [
      [blobA, 1],
      [blobB, 1],
      [pineM, 1],
      [leafM, 1],
      [trunkM, 2],
      [roofM, 5],
      [wallM, 3],
      [detM, 4],
    ]) {
      const n = m.count;
      if (!n || !m.instanceColor) continue;
      const e = m.instanceMatrix.array,
        k = new Int32Array(n);
      for (let i = 0; i < n; i++) k[i] = vIndex(e[i * 16 + 12], e[i * 16 + 14]);
      BURN.push({ m, n, kind, k, col: m.instanceColor.array.slice(0, n * 3), mat: e.slice(0, n * 16), b: new Float32Array(n) });
    }
  }
  // lay ash on the terrain points under a puff that touches the ground
  function stamp(x, z, rad, amt) {
    const r = Math.hypot(x, z);
    if (r > 14) return;
    const i0 = Math.round(NR * Math.pow(r / 14.5, 2 / 3)),
      dri = (14.5 * 1.5 * Math.sqrt(Math.max(1, i0) / NR)) / NR,
      di = Math.min(10, Math.ceil(rad / dri)),
      j0 = Math.round((Math.atan2(z, x) / (Math.PI * 2)) * NS);
    for (let i = Math.max(1, i0 - di); i <= Math.min(NR, i0 + di); i++) {
      const dj = Math.min(24, Math.ceil(rad / Math.max(0.02, (cR[i * NS] * 2 * Math.PI) / NS)));
      for (let jj = j0 - dj; jj <= j0 + dj; jj++) {
        const k = i * NS + (((jj % NS) + NS) % NS);
        if (tp[k * 3 + 1] < -0.05) continue;
        const dx = tp[k * 3] - x,
          dz = tp[k * 3 + 2] - z,
          d2 = (dx * dx + dz * dz) / (rad * rad);
        if (d2 >= 1) continue;
        ashA[k] = Math.min(1.5, ashA[k] + amt * (1 - d2));
        ashT[k] = pyT;
        if (!ashOn[k]) {
          ashOn[k] = 1;
          ashList.push(k);
        }
      }
    }
  }
  function ashPaint() {
    let done = 0;
    for (const k of ashList) {
      const r = restoreF(pyT - ashT[k]);
      if (r <= 0) done++;
      const a = Math.min(1, ashA[k]) * r,
        o = k * 3,
        f = 0.8 + 0.4 * ((tcBase[o] + tcBase[o + 1] + tcBase[o + 2]) / 3);
      tc[o] = tcBase[o] + (ASHC[0] * f - tcBase[o]) * a;
      tc[o + 1] = tcBase[o + 1] + (ASHC[1] * f - tcBase[o + 1]) * a;
      tc[o + 2] = tcBase[o + 2] + (ASHC[2] * f - tcBase[o + 2]) * a;
    }
    if (ashList.length) tg.attributes.color.needsUpdate = true;
    // forget the places that have fully recovered
    if (done > 0 && pyFrame % 60 === 0) {
      ashList = ashList.filter((k) => {
        if (restoreF(pyT - ashT[k]) > 0) return true;
        ashA[k] = 0;
        ashOn[k] = 0;
        return false;
      });
    }
  }
  function burnUpdate() {
    for (let i = 0; i < treeK.length; i++) {
      const kk = treeK[i],
        b = ashA[kk] > 0 ? Math.min(1, ashA[kk] * 1.5) * restoreF(pyT - ashT[kk]) : 0;
      if (Math.abs(b - treeB[i]) < 0.03 && !(b === 0 && treeB[i] !== 0)) continue;
      treeB[i] = b;
      forest.tint(i, 1 - 0.8 * b, 1 - 0.86 * b, 1 - 0.84 * b, 1 - 0.22 * b);
    }
    for (const B of BURN) {
      if (B.m.count !== B.n) continue;
      const c = B.m.instanceColor.array,
        e = B.m.instanceMatrix.array,
        tgt = B.kind === 1 ? CHAR : B.kind === 2 ? CHAR2 : CHARH;
      let changed = false;
      for (let i = 0; i < B.n; i++) {
        const kk = B.k[i],
          b = ashA[kk] > 0 ? Math.min(1, ashA[kk] * 1.5) * restoreF(pyT - ashT[kk]) : 0;
        if (Math.abs(b - B.b[i]) < 0.01 && !(b === 0 && B.b[i] !== 0)) continue;
        B.b[i] = b;
        changed = true;
        const o = i * 3;
        c[o] = B.col[o] + (tgt[0] - B.col[o]) * b;
        c[o + 1] = B.col[o + 1] + (tgt[1] - B.col[o + 1]) * b;
        c[o + 2] = B.col[o + 2] + (tgt[2] - B.col[o + 2]) * b;
        if (B.kind !== 2) {
          BM.fromArray(B.mat, i * 16);
          if (B.kind === 3) {
            // burned walls drop to a charred stump (the bottom stays put)
            const k2 = 1 - 0.45 * b;
            BM.multiply(BT.makeTranslation(0, -(1 - k2) * 0.5, 0));
            BM.multiply(BS.makeScale(1, k2, 1));
          } else {
            // leaves shrivel; roofs and windows burn away
            const s = Math.max(0.001, 1 - (B.kind === 1 ? 0.35 : B.kind === 4 ? 1 : 0.95) * b);
            BM.multiply(BS.makeScale(s, s, s));
          }
          BM.toArray(e, i * 16);
        }
      }
      if (changed) {
        B.m.instanceColor.needsUpdate = true;
        if (B.kind !== 2) B.m.instanceMatrix.needsUpdate = true;
      }
    }
  }
  // thin smoke rising from scorched trees
  function smolder() {
    if (!BURN.length) return;
    for (let t = 0; t < 4 && treeK.length; t++) {
      const i = Math.floor(Math.random() * treeK.length);
      if (treeB[i] < 0.5) continue;
      const g = rnd(0.32, 0.42),
        q = forest.trees[i];
      smoke(q.x, q.y + 0.2, q.z, rnd(-0.05, 0.05), rnd(0.2, 0.4), rnd(-0.05, 0.05), rnd(2.5, 3.5), rnd(0.25, 0.4), rnd(0.3, 0.5), g, g * 0.97, g * 0.95);
      return;
    }
    for (let t = 0; t < 4; t++) {
      const B = BURN[Math.floor(Math.random() * BURN.length)];
      if (B.kind !== 1) continue;
      const i = Math.floor(Math.random() * B.n);
      if (B.b[i] < 0.5) continue;
      const g = rnd(0.32, 0.42);
      smoke(B.mat[i * 16 + 12], B.mat[i * 16 + 13] + 0.12, B.mat[i * 16 + 14], rnd(-0.05, 0.05), rnd(0.2, 0.4), rnd(-0.05, 0.05), rnd(2.5, 3.5), rnd(0.25, 0.4), rnd(0.3, 0.5), g, g * 0.97, g * 0.95);
      return;
    }
  }
  // clear all ash and scorch marks (start of each cycle)
  function ashReset() {
    for (const k of ashList) {
      ashA[k] = 0;
      ashOn[k] = 0;
      const o = k * 3;
      tc[o] = tcBase[o];
      tc[o + 1] = tcBase[o + 1];
      tc[o + 2] = tcBase[o + 2];
    }
    if (ashList.length) tg.attributes.color.needsUpdate = true;
    ashList = [];
    ashShow = 0;
    burnUpdate();
    peopleReset();
    crewHide();
  }

  // People and pyroclastic flows: anyone near a flow runs sideways out of its
  // path; those it catches are knocked down and covered in hot ash. They are
  // gone before the scene recovers and return at the start of the next cycle.
  let pyAny = false,
    pyT = 0;
  function pyroPerson(p, i, x, y, z, dt) {
    let st = p.py;
    // the fallen are cleared once their area starts to recover, and everyone
    // goes back to their normal routine later
    if (st && st.st === 'burned' && pyT - st.tb > 22) {
      restorePerson(p, i);
      st = null;
    } else if (st && st.st === 'safe' && st.calm > 10) {
      p.py = null;
      st = null;
    }
    if (!st) {
      if (!pyAny || y < 0.01) return null;
      let best = 1e9;
      for (let j = 0; j < PYN; j++) {
        const q = PY[j];
        if (!q.on || q.lift > 0.3 || q.x === undefined) continue;
        const dx = q.x - x,
          dz = q.z - z,
          d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
      if (best > 1.6 * 1.6) return null;
      const a = Math.atan2(z, x),
        side = Math.sin(a - pyBase) >= 0 ? 1 : -1;
      const dx = Math.cos(a) * 0.45 - Math.sin(a) * side,
        dz = Math.sin(a) * 0.45 + Math.cos(a) * side,
        l = Math.hypot(dx, dz) || 1;
      st = p.py = { st: 'flee', x, y, z, dx: dx / l, dz: dz / l, sp: 0.3 + Math.random() * 0.12, calm: 0 };
    }
    if (st.st !== 'burned') {
      let near = 1e9,
        caught = false;
      for (let j = 0; j < PYN; j++) {
        const q = PY[j];
        if (!q.on || q.lift > 0.3 || q.x === undefined) continue;
        const dx = q.x - st.x,
          dz = q.z - st.z,
          d = dx * dx + dz * dz;
        if (d < near) near = d;
        if (d < (q.s * 0.9 + 0.04) * (q.s * 0.9 + 0.04)) caught = true;
      }
      if (caught) {
        st.st = 'burned';
        st.tb = pyT;
        burnPerson(p, i);
      } else if (st.st === 'flee') {
        const nx = st.x + st.dx * st.sp * dt,
          nz = st.z + st.dz * st.sp * dt;
        if (Math.hypot(nx, nz) < coastR(Math.atan2(nz, nx)) - 0.25) {
          st.x = nx;
          st.z = nz;
        }
        if ((pyFrame + i) % 5 === 0) st.y = Math.max(0.02, hgtT(st.x, st.z));
        st.calm = near > 2.4 * 2.4 ? st.calm + dt : 0;
        if (st.calm > 1.5) {
          st.st = 'safe';
          st.calm = 0;
        }
      } else {
        st.calm = near > 2.4 * 2.4 ? st.calm + dt : 0;
      }
    }
    const ry = -Math.atan2(st.dz, st.dx);
    if (st.st === 'burned') return { x: st.x, y: st.y, z: st.z, ry, lie: true, hide: pyT - st.tb > 7 };
    return { x: st.x, y: st.y, z: st.z, ry, bounce: st.st === 'flee' ? Math.abs(Math.sin(actT * 16 + (p.ph || 0))) * 0.014 : 0 };
  }
  function burnPerson(p, i) {
    if (pBody.instanceColor && pHead.instanceColor) {
      const b = pBody.instanceColor.array,
        h = pHead.instanceColor.array;
      p.pyc = [b[i * 3], b[i * 3 + 1], b[i * 3 + 2], h[i * 3], h[i * 3 + 1], h[i * 3 + 2]];
      b[i * 3] = b[i * 3 + 1] = b[i * 3 + 2] = 0.22;
      h[i * 3] = h[i * 3 + 1] = h[i * 3 + 2] = 0.2;
      pBody.instanceColor.needsUpdate = true;
      pHead.instanceColor.needsUpdate = true;
    }
    // a little cloud of ash where they fall
    for (let k = 0; k < 3; k++) {
      const g = rnd(0.45, 0.55);
      smoke(p.py.x, p.py.y + 0.05, p.py.z, rnd(-0.1, 0.1), rnd(0.2, 0.4), rnd(-0.1, 0.1), 2, 0.25, rnd(0.3, 0.45), g, g, g * 0.97);
    }
  }
  function restorePerson(p, i) {
    if (p.pyc && pBody.instanceColor && pHead.instanceColor) {
      const b = pBody.instanceColor.array,
        h = pHead.instanceColor.array;
      for (let c = 0; c < 3; c++) {
        b[i * 3 + c] = p.pyc[c];
        h[i * 3 + c] = p.pyc[3 + c];
      }
      pBody.instanceColor.needsUpdate = true;
      pHead.instanceColor.needsUpdate = true;
    }
    p.pyc = null;
    p.py = null;
  }
  function peopleReset() {
    let any = false;
    for (let i = 0; i < people.length; i++) {
      const p = people[i];
      if (!p.py) continue;
      if (p.pyc && pBody.instanceColor && pHead.instanceColor) {
        const b = pBody.instanceColor.array,
          h = pHead.instanceColor.array;
        for (let c = 0; c < 3; c++) {
          b[i * 3 + c] = p.pyc[c];
          h[i * 3 + c] = p.pyc[3 + c];
        }
        any = true;
      }
      p.pyc = null;
      p.py = null;
    }
    if (any) {
      pBody.instanceColor.needsUpdate = true;
      pHead.instanceColor.needsUpdate = true;
    }
  }

  // Repair crews: in the recovery part of each cycle, workers in hard hats
  // hammer away at the burned houses while walls rise, roofs and windows come
  // back and the colours return; a stack of planks waits beside each house.
  const WKN = 40,
    WKP = 20;
  const wkMk = (geo, col, n) => {
    const m = new THREE.InstancedMesh(geo, std(col, { roughness: 0.75 }), n);
    m.frustumCulled = false;
    m.castShadow = true;
    for (let i = 0; i < n; i++) m.setMatrixAt(i, ZERO);
    G.add(m);
    return m;
  };
  const wkBody = wkMk(new THREE.CylinderGeometry(0.6, 0.8, 1, 10), 0xf07a1a, WKN),
    wkHead = wkMk(new THREE.SphereGeometry(1, 12, 10), 0xd9a57b, WKN),
    wkHat = wkMk(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xffd23f, WKN),
    wkTool = wkMk(new THREE.BoxGeometry(1, 1, 1), 0x5a3d22, WKN),
    wkPlank = wkMk(new THREE.BoxGeometry(1, 1, 1), 0xc9a06a, WKP);
  const WK_ALL = [wkBody, wkHead, wkHat, wkTool, wkPlank];
  const crewMap = new Map();
  function crewHide() {
    crewMap.clear();
    for (const m of WK_ALL) {
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, ZERO);
      m.instanceMatrix.needsUpdate = true;
    }
  }
  // send a crew to each burned house once its area starts to recover, and
  // let them go when it is rebuilt
  function crewScan() {
    const W = BURN.find((B) => B.m === wallM);
    if (!W) return;
    for (let i = 0; i < W.n; i++) {
      if (crewMap.has(i)) {
        if (W.b[i] < 0.02) crewMap.delete(i);
        continue;
      }
      if (crewMap.size >= WKP || W.b[i] < 0.3 || pyT - ashT[W.k[i]] < 7) continue;
      const x = W.mat[i * 16 + 12],
        z = W.mat[i * 16 + 14],
        a0 = Math.random() * 6.283,
        ws = [];
      for (let k = 0; k < 2; k++) {
        const a = a0 + k * Math.PI + rnd(-0.4, 0.4),
          wx = x + Math.cos(a) * 0.27,
          wz = z + Math.sin(a) * 0.27;
        ws.push({ x: wx, z: wz, y: Math.max(0.02, hgtT(wx, wz)), fx: x - wx, fz: z - wz, ph: Math.random() * 6 });
      }
      const pa = a0 + Math.PI / 2,
        px = x + Math.cos(pa) * 0.3,
        pz = z + Math.sin(pa) * 0.3;
      crewMap.set(i, { t0: pyT, ws, px, pz, py: Math.max(0.02, hgtT(px, pz)), pry: Math.random() * 3 });
    }
  }
  function crewUpdate() {
    const W = BURN.find((B) => B.m === wallM);
    let k = 0,
      c = 0;
    for (const [wi, cr] of crewMap) {
      const burnt = W && W.b ? W.b[wi] : 0;
      const vis = sm(cl((pyT - cr.t0) / 0.6)) * (burnt > 0.02 ? 1 : 0);
      for (const w of cr.ws) {
        if (k >= WKN) break;
        if (vis <= 0) {
          for (const m of [wkBody, wkHead, wkHat, wkTool]) m.setMatrixAt(k, ZERO);
          k++;
          continue;
        }
        const l = Math.hypot(w.fx, w.fz) || 1,
          fx = w.fx / l,
          fz = w.fz / l,
          ry = Math.atan2(fz, -fx);
        const sw = Math.sin(pyT * 9 + w.ph),
          lean = 0.12 + 0.12 * Math.max(0, sw),
          s = vis;
        put(wkBody, k, w.x, w.y + 0.035 * s, w.z, ry, 0.02 * s, 0.06 * s, 0.02 * s, 0, lean);
        const hx = w.x + fx * lean * 0.045,
          hz = w.z + fz * lean * 0.045;
        put(wkHead, k, hx, w.y + 0.078 * s, hz, 0, 0.013 * s, 0.013 * s, 0.013 * s);
        put(wkHat, k, hx, w.y + 0.084 * s, hz, 0, 0.016 * s, 0.012 * s, 0.016 * s);
        // hammer going up and down
        put(wkTool, k, w.x + fx * 0.035, w.y + (0.075 + 0.025 * sw) * s, w.z + fz * 0.035, ry, 0.008 * s, 0.03 * s, 0.008 * s, 0, 0.6 * sw);
        if (Math.random() < 0.006) {
          const g = rnd(0.7, 0.8);
          smoke(w.x + fx * 0.12, w.y + 0.08, w.z + fz * 0.12, rnd(-0.05, 0.05), rnd(0.1, 0.25), rnd(-0.05, 0.05), 1.5, 0.15, rnd(0.15, 0.25), g, g * 0.95, g * 0.88);
        }
        k++;
      }
      if (c < WKP) {
        if (vis > 0) put(wkPlank, c, cr.px, cr.py + 0.012, cr.pz, cr.pry, 0.16, 0.024, 0.05);
        else wkPlank.setMatrixAt(c, ZERO);
      }
      c++;
    }
    // hide the unused workers and planks
    for (; k < WKN; k++) for (const m of [wkBody, wkHead, wkHat, wkTool]) m.setMatrixAt(k, ZERO);
    for (; c < WKP; c++) wkPlank.setMatrixAt(c, ZERO);
    for (const m of WK_ALL) m.instanceMatrix.needsUpdate = true;
  }
  function hidePyro() {
    for (let i = 0; i < PYN; i++) {
      PY[i].on = false;
      pyM.setMatrixAt(i, ZERO);
    }
    pyFlow = null;
    pyStarted = false;
    pyDirty = true;
    ashReset();
  }
  function pyroSpawn(f) {
    const i = pyK;
    pyK = (pyK + 1) % PYN;
    const p = PY[i],
      k = f.t / f.dur,
      off = Math.random();
    Object.assign(p, {
      on: true,
      t: 0,
      L: rnd(4, 5.5),
      a: f.base + rnd(-0.18, 0.18),
      da: rnd(-0.18, 0.18),
      r: V.cr * rnd(0.5, 1.05),
      v: rnd(2, 3) * (1 - 0.35 * k),
      s0: rnd(0.07, 0.13) * (1 + 0.4 * off),
      off: 0.25 + 0.6 * off,
      y: V.fl + 0.3,
      gh: null,
      lift: 0,
      rx: Math.random() * 6.28,
      ry: Math.random() * 6.28,
      spin: rnd(1.5, 3),
      hot: rnd(0.55, 1),
    });
    // darker at the base of the flow, lighter grey on the billowing top
    const c = 0.32 + 0.2 * off + rnd(-0.03, 0.03);
    pyM.setColorAt(i, PYC.setRGB(c * 1.06, c * 0.99, c * 0.9));
  }
  function updPyro(dt) {
    if (mode === 'pelean') {
      // the dome slumps when part of it collapses, then slowly grows back
      const pt = tm,
        f = 1 - 0.15 * sm(cl(pt / 0.35)) + 0.15 * sm(cl((pt - 1.8) / 5));
      dome.scale.setScalar(V.cr * 1.25 * f);
      dome.material.emissiveIntensity = 1 + 2 * Math.max(0, 1 - pt / 1.4);
    }
    if (pyFlow) {
      pyFlow.t += dt;
      pyFlow.acc += dt * pyFlow.rate;
      while (pyFlow.acc >= 1) {
        pyFlow.acc--;
        pyroSpawn(pyFlow);
      }
      if (pyFlow.t > pyFlow.dur) pyFlow = null;
    }
    pyFrame++;
    pyT += dt;
    let any = false;
    for (let i = 0; i < PYN; i++) {
      const p = PY[i];
      if (!p.on) continue;
      any = true;
      p.t += dt;
      if (p.t >= p.L) {
        p.on = false;
        pyM.setMatrixAt(i, ZERO);
        continue;
      }
      // fast down the steep cone, slowing on flat ground and over the sea
      const onCone = p.r < V.R;
      const slope = onCone ? Math.max(0, (surf(p.r - 0.1) - surf(p.r + 0.1)) / 0.2) : 0;
      p.v += ((onCone ? 1.1 + 1.9 * slope : 0.3) - p.v) * (onCone ? 1.2 : 0.9) * dt;
      p.r += p.v * dt;
      p.a += (p.da * p.v * dt) / Math.max(0.5, p.r);
      const x = Math.cos(p.a) * p.r,
        z = Math.sin(p.a) * p.r;
      // hug the real ground (refreshed every few frames to save work)
      if (p.gh === null || ((pyFrame + i) & 3) === 0) p.gh = Math.max(0, hgtT(x, z));
      const grow = 1 + 1.3 * cl((p.r - V.cr) / (V.R - V.cr)) + 0.12 * p.t;
      const s = p.s0 * grow * (0.3 + 0.7 * sm(cl(p.t / 0.3)));
      p.x = x;
      p.z = z;
      p.s = s;
      // the ash rises off the ground once the flow slows down
      if (p.v < 0.9 || p.t > p.L * 0.45) p.lift += (0.12 + 0.18 * cl(1 - p.v)) * dt;
      p.y += (p.gh + s * p.off + p.lift - p.y) * Math.min(1, dt * 8);
      // where the flow touches the ground it leaves a layer of ash
      if (p.lift < 0.2 && p.r > V.cr * 1.6 && ((pyFrame + i) & 1) === 0) stamp(x, z, s * 1.6, 5 * dt);
      p.rx += p.spin * p.v * dt;
      const fade = sm(cl(p.t / 0.2)) * (1 - sm(cl((p.t - p.L * 0.55) / (p.L * 0.45))));
      pyFade[i] = fade;
      pyHot[i] = p.hot * Math.max(0, 1 - p.t / 1.4);
      const sc = s * (0.55 + 0.45 * fade) * (1 + 0.07 * Math.sin(p.t * 5 + i));
      PD3.position.set(x, p.y, z);
      PD3.rotation.set(p.rx, p.ry, 0);
      PD3.scale.set(sc, sc * 0.82, sc);
      PD3.updateMatrix();
      pyM.setMatrixAt(i, PD3.matrix);
      // fine ash drifting off the cloud
      if (p.t > 0.6 && Math.random() < 0.002) {
        const g = rnd(0.5, 0.62);
        smoke(x, p.y + s * 0.4, z, rnd(-0.15, 0.15), rnd(0.15, 0.35), rnd(-0.15, 0.15), rnd(2.5, 3.5), rnd(0.2, 0.35), rnd(0.5, 0.85), g, g * 0.97, g * 0.93);
      }
    }
    if (any || pyDirty) {
      pyM.instanceMatrix.needsUpdate = true;
      pyGeo.attributes.aFade.needsUpdate = true;
      pyGeo.attributes.aHot.needsUpdate = true;
      if (pyM.instanceColor) pyM.instanceColor.needsUpdate = true;
      pyDirty = any;
    }
    // ash and scorch marks: full until 14 s into the cycle, then fade away
    pyAny = any;
    if (mode === 'pelean') {
      if (pyFrame % 15 === 0) crewScan();
      crewUpdate();
    }
    if (ashList.length && pyFrame % 3 === 0) {
      ashPaint();
      burnUpdate();
      smolder();
    }
    // if this device cannot build the puff shader, use plain puffs instead
    if (any && pyChecks < 300) {
      pyChecks++;
      for (const pr of R.info.programs || []) {
        if (pr.cacheKey && pr.cacheKey.indexOf('pyro-puff') >= 0 && pr.diagnostics && pr.diagnostics.runnable === false) {
          pyMat.onBeforeCompile = () => {};
          pyMat.customProgramCacheKey = () => 'pyro-plain';
          pyMat.needsUpdate = true;
          pyChecks = 999;
        }
      }
    }
  }

  // Plinian eruption column (like Pinatubo in 1991): a jet of hot gas and ash
  // roars out of the vent, rises as a billowing column that widens as it mixes
  // with air, and high up spreads sideways into a huge umbrella cloud that the
  // wind carries away while curtains of fine ash fall out of it
  const plGeo = (() => {
    // a cauliflower: rounded lobes of several sizes with dark creases between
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
    const g = new THREE.SphereGeometry(1, 32, 22),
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
      const sh = 0.6 + 0.4 * cl((big + small * 0.6) / 0.24);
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
  })();
  const PLN = 360;
  const plFade = new Float32Array(PLN),
    plHot = new Float32Array(PLN);
  plGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(plFade, 1));
  plGeo.setAttribute('aHot', new THREE.InstancedBufferAttribute(plHot, 1));
  const plM = new THREE.InstancedMesh(plGeo, pyMat, PLN);
  plM.frustumCulled = false;
  plM.castShadow = true;
  plM.receiveShadow = true;
  const PLU = [];
  for (let i = 0; i < PLN; i++) {
    plM.setColorAt(i, WHITE);
    plM.setMatrixAt(i, ZERO);
    PLU.push({ on: false });
  }
  G.add(plM);
  // curtains of fine ash falling out of the umbrella cloud: soft streaks
  // that thin out toward the ground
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
    G.add(m);
    FALLS.push({ m, p: null, t: 0, w: 1 });
  }
  let plK = 0,
    plAcc = 0,
    plDirty = true,
    plFallT = 0,
    camLift = 0,
    camZoom = 1;
  const PLD = new THREE.Object3D(),
    PLC = new THREE.Color();
  // Ash fall: the ground, trees, houses and rocks are slowly covered by a
  // pale grey layer of ash, thickest downwind (+x) under the umbrella and
  // near the volcano; steep slopes hold less. It is all cleared when another
  // eruption type is picked.
  var plObj = null;
  let plT = 0,
    plPaintF = 0;
  const plCov = new Float32Array(NV),
    ASHP = [0.46, 0.45, 0.43];
  // [mesh, how much ash it holds, its colour once covered]
  // (just a dull, dusty tint: the ash layer on top is drawn by the shader below)
  const PLASH = [
    [blobA, 0.3, [0.42, 0.42, 0.4]],
    [blobB, 0.3, [0.42, 0.42, 0.4]],
    [pineM, 0.3, [0.42, 0.42, 0.4]],
    [leafM, 0.3, [0.41, 0.41, 0.39]],
    [roofM, 0.2, [0.46, 0.45, 0.43]],
    [wallM, 0.12, [0.46, 0.45, 0.43]],
    [detM, 0.08, [0.46, 0.45, 0.43]],
    [rockM, 0.25, [1.6, 1.57, 1.5]],
  ];
  function plinObjects() {
    plObj = [];
    for (const [m, kf, tgt] of PLASH) {
      const n = m.count;
      if (!n || !m.instanceColor) continue;
      const e = m.instanceMatrix.array,
        k = new Int32Array(n);
      for (let i = 0; i < n; i++) k[i] = vIndex(e[i * 16 + 12], e[i * 16 + 14]);
      plObj.push({ m, n, kf, tgt, k, col: m.instanceColor.array.slice(0, n * 3) });
    }
  }
  function plinAsh(dt) {
    plT += dt;
    ASHU.value = Math.min(3, Math.max(0, plT - 5) / 40);
    if (++plPaintF % 24) return;
    // ash starts to settle once the umbrella cloud has formed
    const eff = Math.max(0, plT - 5) / 40;
    if (eff <= 0) return;
    const nrm = tg.attributes.normal.array;
    for (let k = 0; k < NV; k++) {
      const o = k * 3;
      if (tp[o + 1] < -0.03) continue;
      const x = tp[o],
        z = tp[o + 2];
      const lobe = Math.exp(-((x - 3.5) * (x - 3.5)) / 49 - (z * z) / 23),
        near = Math.exp(-(x * x + z * z) / 20),
        flat = 0.4 + 0.6 * sm(cl((nrm[o + 1] - 0.55) / 0.35));
      const a = 0.92 * cl(eff * (0.2 + 0.8 * Math.max(lobe, 0.85 * near)) * (0.4 + 1.2 * c1[k]) * flat);
      plCov[k] = a;
      const f = 0.8 + 0.4 * ((tcBase[o] + tcBase[o + 1] + tcBase[o + 2]) / 3);
      tc[o] = tcBase[o] + (ASHP[0] * f - tcBase[o]) * a;
      tc[o + 1] = tcBase[o + 1] + (ASHP[1] * f - tcBase[o + 1]) * a;
      tc[o + 2] = tcBase[o + 2] + (ASHP[2] * f - tcBase[o + 2]) * a;
    }
    tg.attributes.color.needsUpdate = true;
    if (!plObj) plinObjects();
    for (let i = 0; i < treeK.length; i++) {
      const a = 1 - 0.35 * plCov[treeK[i]];
      forest.tint(i, a, a, a);
    }
    for (const B of plObj) {
      if (B.m.count !== B.n) continue;
      const c = B.m.instanceColor.array;
      for (let i = 0; i < B.n; i++) {
        const a = plCov[B.k[i]] * B.kf,
          o = i * 3;
        c[o] = B.col[o] + (B.tgt[0] - B.col[o]) * a;
        c[o + 1] = B.col[o + 1] + (B.tgt[1] - B.col[o + 1]) * a;
        c[o + 2] = B.col[o + 2] + (B.tgt[2] - B.col[o + 2]) * a;
      }
      B.m.instanceColor.needsUpdate = true;
    }
  }
  // Ash settling on top of things: a shader turns the upward-facing parts of
  // trees, roofs, rocks, cars, boats and people pale grey (like snow), while
  // their sides only get a light dusting. As the layer builds up it spreads
  // from flat tops to steeper surfaces. It is thickest downwind and near the
  // volcano, matching the ash on the ground.
  const ASHU = { value: 0 },
    ASHMATS = [];
  const ASH_GLSL = [
    'uniform float uAsh;',
    'varying vec3 vAshW;',
    'float ashH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }',
    'float ashN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ashH(i), ashH(i + vec2(1.0, 0.0)), f.x), mix(ashH(i + vec2(0.0, 1.0)), ashH(i + vec2(1.0, 1.0)), f.x), f.y); }',
    '',
  ].join('\n');
  const ASH_FRAG = [
    '  if (uAsh > 0.001) {',
    '    vec2 ashQ = vAshW.xz;',
    '    float ashLobe = exp(-((ashQ.x - 3.5) * (ashQ.x - 3.5)) / 49.0 - (ashQ.y * ashQ.y) / 23.0),',
    '      ashNear = exp(-dot(ashQ, ashQ) / 20.0),',
    '      ashNz = ashN(ashQ * 3.0) * 0.6 + ashN(ashQ * 11.0) * 0.4,',
    '      ashAmt = clamp(uAsh * (0.2 + 0.8 * max(ashLobe, 0.85 * ashNear)) * (0.6 + 0.8 * ashNz), 0.0, 1.0);',
    '    vec3 ashC = vec3(0.44, 0.43, 0.41) * (0.88 + 0.24 * ashN(vAshW.xz * 41.0 + vAshW.y * 17.0));',
    '    // a light dusting on every side',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, ashC * 0.9, 0.25 * ashAmt);',
    '    // a thick layer on top, reaching steeper surfaces as it builds up, with a',
    '    // faint shadow line along its edge',
    '    float ashUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)),',
    '      ashTh = mix(0.95, 0.2, ashAmt) + (ashNz - 0.5) * 0.2,',
    '      ashTop = smoothstep(ashTh, ashTh + 0.15, ashUp) * (0.4 + 0.6 * smoothstep(0.05, 0.45, ashAmt)),',
    '      ashEdge = (smoothstep(ashTh - 0.12, ashTh, ashUp) - smoothstep(ashTh, ashTh + 0.15, ashUp)) * smoothstep(0.1, 0.5, ashAmt);',
    '    diffuseColor.rgb *= 1.0 - 0.18 * ashEdge;',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, ashC, ashTop);',
    '    // ash is dull and powdery: no shine where it lies',
    '    roughnessFactor = mix(roughnessFactor, 1.0, max(ashTop, 0.3 * ashAmt));',
    '    metalnessFactor *= 1.0 - ashTop;',
    '  }',
  ].join('\n');
  function ashPatch(mat) {
    if (!mat || mat.userData.ashP) return;
    const prev = mat.onBeforeCompile,
      prevKey = mat.customProgramCacheKey;
    mat.userData.ashP = [prev, prevKey];
    mat.onBeforeCompile = (sh, r) => {
      if (prev) prev.call(mat, sh, r);
      sh.uniforms.uAsh = ASHU;
      sh.vertexShader =
        'varying vec3 vAshW;\n' +
        sh.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n  vec4 ashP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n  ashP = instanceMatrix * ashP;\n#endif\n  vAshW = (modelMatrix * ashP).xyz;'
        );
      sh.fragmentShader = ASH_GLSL + '\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ASH_FRAG);
    };
    mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : '') + '-plinash';
    mat.needsUpdate = true;
    ASHMATS.push(mat);
  }
  for (const m of instanced) ashPatch(m.material);
  for (const m of [vehBody, vehTop, hullM, cabM, mastM, pBody, pHead, umbTop, towelM]) ashPatch(m.material);
  // (and the detailed models and trees)
  for (const h of HARD) if (h.m !== terrain) ashPatch(h.t[1]);
  ashPatch(hardKit);
  if (forest) {
    ashPatch(forest.rich);
    ashPatch(forest.plain);
  }
  // if this device cannot build the ash shader, go back to plain materials
  let ashChecks = 0;
  function ashWatch() {
    if (ashChecks > 400) return;
    ashChecks++;
    for (const pr of R.info.programs || []) {
      if (pr.cacheKey && pr.cacheKey.indexOf('plinash') >= 0 && pr.diagnostics && pr.diagnostics.runnable === false) {
        for (const m of ASHMATS) {
          m.onBeforeCompile = m.userData.ashP[0];
          m.customProgramCacheKey = m.userData.ashP[1];
          m.needsUpdate = true;
        }
        ashChecks = 999;
        return;
      }
    }
  }
  function plinAshClear() {
    plT = 0;
    plPaintF = 0;
    ASHU.value = 0;
    if (forest && plObj) forest.trees.forEach((t, i) => forest.tint(i, 1, 1, 1));
    if (plObj) {
      for (const B of plObj) {
        if (B.m.count !== B.n) continue;
        B.m.instanceColor.array.set(B.col);
        B.m.instanceColor.needsUpdate = true;
      }
    }
    plObj = null;
  }
  function hidePlin() {
    for (let i = 0; i < PLN; i++) {
      PLU[i].on = false;
      plM.setMatrixAt(i, ZERO);
    }
    for (const f of FALLS) {
      f.p = null;
      f.m.visible = false;
    }
    plDirty = true;
    plAcc = 0;
    plinAshClear();
  }
  function updPlin(dt) {
    const on = mode === 'plinian';
    if (!on && !plDirty) return;
    const y0 = V.fl + 0.15,
      HN = y0 + 7.4,
      lean = 0.018;
    if (on) plinAsh(dt);
    // a steady stream of new puffs leaves the vent
    if (on) {
      plAcc += 32 * dt;
      while (plAcc >= 1) {
        plAcc--;
        for (let n = 0; n < PLN; n++) {
          const p = PLU[plK];
          plK = (plK + 1) % PLN;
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
            s0: rnd(0.45, 0.58),
            s: 0.4,
            fl: 0.9,
            x: 0,
            y: y0 + rnd(-0.1, 0.1),
            z: 0,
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
      const p = PLU[i];
      if (!p.on) continue;
      if (!on) {
        p.on = false;
        plM.setMatrixAt(i, ZERO);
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
        p.r = p.q * (0.6 + 0.34 * h);
        p.x = Math.cos(p.a) * p.r + lean * h * h;
        p.z = Math.sin(p.a) * p.r;
        p.s = p.s0 * (1 + 0.3 * h);
        plHot[i] = 0.5 * cl(1 - h / 1.4);
        if (p.vy < 0.3 && h > HN - y0 - 2) {
          // it stops rising and joins the umbrella cloud
          p.um = true;
          p.ur = rnd(1.5, 2.4) * (0.55 + 0.6 * p.q);
          p.su = p.s;
          p.wx = 0;
          p.ud = rnd(-0.25, 0.35) + 0.6 * (1 - p.q);
          p.c += 0.1;
          // about half the puffs merge into their neighbours; the rest grow
          // into the big billows of the umbrella
          if (Math.random() < 0.3) p.UL = rnd(1, 1.8);
          else {
            p.UL = rnd(7.5, 9.5);
            p.su = Math.min(p.su, 1.5);
          }
        }
      } else {
        // the umbrella: spreads out sideways, slows down, sags a little at
        // its edges and drifts downwind (+x)
        p.ut += dt;
        p.ur = Math.max(0.12, p.ur * Math.exp(-0.25 * dt));
        p.r += p.ur * dt;
        p.wx += 0.3 * dt;
        p.x = Math.cos(p.a) * p.r + lean * (HN - y0) * (HN - y0) + p.wx;
        p.z = Math.sin(p.a) * p.r;
        p.y += (HN + 0.3 + p.ud * (1 - 0.5 * cl(p.r / 6)) - 0.08 * Math.max(0, p.r - 2.5) - p.y) * 1.4 * dt;
        p.s = Math.min(2.1, p.su * (1 + 0.06 * p.ut));
        plHot[i] = 0;
        if (p.ut > p.UL) {
          p.on = false;
          plM.setMatrixAt(i, ZERO);
          continue;
        }
      }
      any = true;
      p.rx += p.spin * dt;
      p.ry += p.spin * 0.6 * dt;
      p.fl += ((p.um ? 0.5 : 0.9) - p.fl) * Math.min(1, 1.5 * dt);
      // grow out of the vent; at the end shrink into the neighbours while
      // thinning out
      const fo = Math.min(3, p.UL * 0.6),
        e = p.um ? sm(cl((p.ut - (p.UL - fo)) / fo)) : 0;
      const mg = p.UL < 3;
      const sc = p.s * (0.6 + 0.4 * sm(cl(p.t / 0.3))) * (1 - (mg ? 0.85 : 0.45) * e) * (1 + 0.05 * Math.sin(p.t * 2.3 + p.sd));
      plFade[i] = mg ? 1 : 1 - sm(cl((e - 0.35) / 0.65));
      PLD.position.set(p.x, p.y, p.z);
      PLD.rotation.set(p.rx * 0.3, p.ry, 0);
      PLD.scale.set(sc, sc * p.fl, sc);
      PLD.updateMatrix();
      plM.setMatrixAt(i, PLD.matrix);
      // dark ash low down, paler higher up
      const c = Math.min(1, p.c + 0.02 * (p.y - y0));
      PLC.setRGB(c * 1.02, c, c * 0.95);
      plM.setColorAt(i, PLC);
    }
    if (any || plDirty) {
      plM.instanceMatrix.needsUpdate = true;
      plGeo.attributes.aFade.needsUpdate = true;
      plGeo.attributes.aHot.needsUpdate = true;
      if (plM.instanceColor) plM.instanceColor.needsUpdate = true;
      plDirty = any;
    }
    // hang a curtain of falling ash under one of the big umbrella billows
    plFallT -= dt;
    if (on && plFallT <= 0) {
      plFallT = rnd(0.5, 0.9);
      const f = FALLS.find(o => !o.p);
      if (f) {
        for (let tries = 0; tries < 16; tries++) {
          const p = PLU[(Math.random() * PLN) | 0];
          if (p.on && p.um && p.UL > 5 && p.r > 2 && Math.abs(p.x) < BHW - 2 && Math.abs(p.z) < BHW - 2 && p.ut > 0.8 && p.ut < p.UL - 3.5 && !FALLS.some(o => o.p === p)) {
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
        e = sm(cl((p.ut - (p.UL - fo)) / fo)),
        top = p.y - p.s * 0.3;
      f.m.position.set(p.x, top, p.z);
      f.m.rotation.y = Math.atan2(C.position.x - p.x, C.position.z - p.z);
      f.m.scale.set(f.w * p.s * 1.6, top + 0.2, 1);
      f.m.material.opacity = 0.55 * sm(cl(f.t / 1.5)) * (1 - e);
    }
    // if this device cannot build the puff shader, use plain puffs instead
    if (any && pyChecks < 300) {
      pyChecks++;
      for (const pr of R.info.programs || []) {
        if (pr.cacheKey && pr.cacheKey.indexOf('pyro-puff') >= 0 && pr.diagnostics && pr.diagnostics.runnable === false) {
          pyMat.onBeforeCompile = () => {};
          pyMat.customProgramCacheKey = () => 'pyro-plain';
          pyMat.needsUpdate = true;
          pyChecks = 999;
        }
      }
    }
  }

  // 3D smoke for the Hawaiian, Strombolian, phreatic and phreatomagmatic
  // eruptions: billowing gas, steam and ash with real shape, light and shadow
  const SP3 = createPuffs(R, G, 220, { ws: 32, hs: 22 });
  let spAcc = 0;
  // a puff leaving the vent at a random spot (rad: vent radius, spread:
  // sideways speed)
  function vpuff(rad, y, vy, spread, s, L, c, q) {
    const an = Math.random() * 6.283,
      rr = rad * Math.sqrt(Math.random()),
      h = Math.random() * spread;
    return SP3.spawn(Object.assign({ x: Math.cos(an) * rr, y, z: Math.sin(an) * rr, vx: Math.cos(an) * h, vy, vz: Math.sin(an) * h, s, L, c }, q));
  }
  const spGround = (x, z) => {
    const r = Math.hypot(x, z);
    return r < V.R ? surf(r) : 0.3;
  };

  // ---------------------------------------------------------------------
  // Cross-section: the island is cut in half along x (the near half is
  // hidden) and the cut face shows what is inside: the volcano's layers,
  // the crust, the mantle and the plates, with magma, gas, steam and water
  // moving as they do in each kind of eruption.
  // ---------------------------------------------------------------------
  var xsOn = false,
    xsDirty = true;
  const XP = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  R.localClippingEnabled = true;
  // columns of the cut face: the terrain grid lines along the cut, then the open sea
  const xsCols = [];
  for (let x = -BHW; x < -14.6; x += 0.8) xsCols.push([x, -1]);
  for (let i = NR; i >= 1; i--) xsCols.push([-cR[i * NS], i * NS + NS / 2]);
  xsCols.push([0, 0]);
  for (let i = 1; i <= NR; i++) xsCols.push([cR[i * NS], i * NS]);
  for (let x = 15.2; x <= BHW + 1e-6; x += 0.8) xsCols.push([x, -1]);
  const XN = xsCols.length,
    xsPos = new Float32Array(XN * 6),
    xsG = new Float32Array(XN * 2),
    xsIdx = [];
  for (let c = 0; c < XN; c++) {
    xsPos[c * 6] = xsPos[c * 6 + 3] = xsCols[c][0];
    xsPos[c * 6 + 1] = BOT;
    if (c < XN - 1) xsIdx.push(c * 2, c * 2 + 2, c * 2 + 1, c * 2 + 1, c * 2 + 2, c * 2 + 3);
  }
  const xsGeo = new THREE.BufferGeometry();
  xsGeo.setAttribute('position', new THREE.BufferAttribute(xsPos, 3));
  xsGeo.setAttribute('aG', new THREE.BufferAttribute(xsG, 1));
  xsGeo.setIndex(xsIdx);
  const xsU = {
    uT: { value: 0 },
    uMode: { value: 0 },
    uSet: { value: 0 },
    uPh: { value: 0 },
    uPress: { value: 0 },
    uPlug: { value: 1 },
    uCh: { value: new THREE.Vector4() },
    uCh2: { value: new THREE.Vector4() },
    uV: { value: new THREE.Vector4() },
    uW: { value: 0.15 },
    uWT: WAVE_T,
  };
  const xsCap = new THREE.Mesh(xsGeo, new THREE.ShaderMaterial({ uniforms: xsU, vertexShader: XS_VERT, fragmentShader: XS_FRAG, side: THREE.DoubleSide }));
  xsCap.frustumCulled = false;
  xsCap.visible = false;
  G.add(xsCap);
  // In the cut view the half island is open on the cut side, so when the
  // lamp shines from behind it the land casts no shadow out of that side.
  // This wall along the cut, the shape of the land above the sea, closes it
  // for the shadows only (it is never seen): the table then shows the shadow
  // of the whole half volcano.
  const xsShPos = new Float32Array(XN * 6);
  for (let c = 0; c < XN; c++) xsShPos[c * 6] = xsShPos[c * 6 + 3] = xsCols[c][0];
  const xsShGeo = new THREE.BufferGeometry();
  xsShGeo.setAttribute('position', new THREE.BufferAttribute(xsShPos, 3));
  xsShGeo.setIndex(xsIdx);
  const xsShadow = new THREE.Mesh(xsShGeo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  xsShadow.castShadow = true;
  xsShadow.frustumCulled = false;
  xsShadow.visible = false;
  G.add(xsShadow);
  // the inside of the Pelean lava dome: hot, pasty lava under a cooled crust
  const xsDome = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 40, 0, Math.PI),
    new THREE.ShaderMaterial({ uniforms: { uT: xsU.uT }, vertexShader: XS_DOME_VERT, fragmentShader: XS_DOME_FRAG, side: THREE.DoubleSide })
  );
  xsDome.visible = false;
  G.add(xsDome);
  // ---------------------------------------------------------------------
  // Diorama: the island and its sea sit on a square block of the Earth
  // resting on a white table. The sides show the water, the seabed and the
  // rock layers below (the same layers as the cross-section). Everything
  // that moves on the island and the sea stays inside the block.
  // ---------------------------------------------------------------------
  const BLK = new THREE.Group();
  S.add(BLK);
  // parts on the near side (z > 0), hidden in the cross-section view
  const blkNear = [],
    blkRock = [];
  function blkSide(ax, az, bx, bz, nx, nz, near) {
    // the top of the rock follows the uneven sea floor
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25)),
      rp = [],
      ga = [],
      wp = [],
      wc = [],
      ix = [];
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n,
        z = az + ((bz - az) * i) / n,
        f = seaFloor(x, z);
      rp.push(x, BOT, z, x, f, z);
      ga.push(f, f);
      wp.push(x, f, z, x, 0, z);
      wc.push(0.07, 0.36, 0.45, 0.3, 0.7, 0.78);
      if (i < n) ix.push(2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    g.setAttribute('aG', new THREE.Float32BufferAttribute(ga, 1));
    g.setIndex(ix);
    const rock = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ uniforms: { uShade: { value: 0.8 }, uSet: xsU.uSet, uT: xsU.uT }, vertexShader: LAND_VERT, fragmentShader: WALL_FRAG, side: THREE.DoubleSide })
    );
    rock.frustumCulled = false;
    rock.userData.n = [nx, nz];
    blkRock.push(rock);
    // the cut through the sea above it: see-through water
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
    wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
    wg.setIndex(ix);
    wg.computeVertexNormals();
    const sea = new THREE.Mesh(
      wg,
      swellSide(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6, roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false }), 1.0, 0.25)
    );
    BLK.add(rock, sea);
    if (near) blkNear.push(rock, sea);
  }
  blkSide(-BHW, -BHW, BHW, -BHW, 0, -1, false);
  blkSide(-BHW, BHW, BHW, BHW, 0, 1, true);
  blkSide(-BHW, -BHW, -BHW, 0, -1, 0, false);
  blkSide(-BHW, 0, -BHW, BHW, -1, 0, true);
  blkSide(BHW, -BHW, BHW, 0, 1, 0, false);
  blkSide(BHW, 0, BHW, BHW, 1, 0, true);
  // (no table under the island on the home page)
  const table = hero
    ? { uL: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, prep() {} }
    : dioramaTable(S, BHW, BOT, LD);
  // Golden-hour light, sky, fog and quality steps (see rich.ts)
  const rich = lux
    ? createRich({
        R, S, C, CT, dl, hemi, studio,
        half: BHW,
        water: water.material,
        drops: [F.m],
        smoke: SP3.mesh.material,
        size: () => [W, CH],
        onStep(q) {
          forest.level(q);
          // the last step has the plain ground too
          for (const h of HARD) if (h.m === terrain) {
            const old = terrain.material;
            if (!h.lux) h.lux = h.t[1];
            h.t[1] = q.plain ? h.t[0] : h.lux;
            if (hard) {
              terrain.material = h.t[1];
              terrain.material.clippingPlanes = old.clippingPlanes;
              terrain.material.clipShadows = old.clipShadows;
            }
          }
        },
        onFail() {
          // plain ground, lake and objects
          lux = false;
          grass.visible = false;
          for (const h of HARD) if (h.m === terrain) h.m.material = h.t[1] = h.t[0];
          lake.material = lakePlain;
          for (const m of [F.m]) {
            m.blending = THREE.NormalBlending;
            m.color.setScalar(1);
          }
        },
      })
    : null;
  let turn = 0;
  function draw() {
    if (forest) forest.update(C.position);
    for (const m of [SP3.mesh, plM, pyM]) trimPuffs(m);
    if (!rich) {
      // (on the home page the shadows are drawn anew in every third frame)
      R.shadowMap.autoUpdate = false;
      R.shadowMap.needsUpdate = turn++ % 3 === 0;
      R.render(S, C);
      return;
    }
    grass.count = lux ? Math.floor(grassN * rich.q.grass) : 0;
    grass.visible = grass.count > 0 && C.position.distanceTo(CT.target) < 20;
    // from far away the small chamfers on boxes cannot be seen
    const away = C.position.distanceTo(CT.target) > 24;
    for (const m of [detM, wallM]) if (hard) m.geometry.setDrawRange(0, away ? 36 : Infinity);
    rich.draw(xsOn);
  }

  // The lamp turns with the view: it stays at the right of the screen, so
  // the block's shadow always falls to the left, however it is turned
  const YAX = new THREE.Vector3(0, 1, 0);
  function relight() {
    const az = Math.atan2(C.position.x - CT.target.x, C.position.z - CT.target.z),
      L = goldenLight(az),
      lh = Math.hypot(L.x, L.z) || 1;
    dl.position.copy(L).multiplyScalar(19);
    LX.sun.value.copy(L);
    for (const l of studio) l.position.copy(l.userData.base).applyAxisAngle(YAX, az);
    table.uL.value.copy(L);
    for (const m of blkRock) m.material.uniforms.uShade.value = 0.58 + 0.5 * Math.max(0, (m.userData.n[0] * L.x + m.userData.n[1] * L.z) / lh);
  }
  // fit the top of the cut face to the ground along the cut
  function xsUpdate() {
    const sub = XSC[mode].set < 0.5;
    for (let c = 0; c < XN; c++) {
      const x = xsCols[c][0],
        k = xsCols[c][1];
      let g = k >= 0 ? tp[k * 3 + 1] : seaFloor(x, 0);
      if (k < 0 && sub && x < 0) g -= 0.7 * Math.exp(-Math.pow((x + 17) / 2.2, 2));
      xsPos[c * 6 + 4] = xsShPos[c * 6 + 4] = Math.max(g, 0);
      xsG[c * 2] = xsG[c * 2 + 1] = g;
    }
    xsGeo.attributes.position.needsUpdate = true;
    xsShGeo.attributes.position.needsUpdate = true;
    xsGeo.attributes.aG.needsUpdate = true;
  }
  function xsConfig(m) {
    const X = XSC[m];
    xsU.uMode.value = XS_MODES.indexOf(m);
    xsU.uSet.value = X.set;
    xsU.uCh.value.set(X.ch[0], X.ch[1], X.ch[2], X.ch[3]);
    const c2 = X.ch2 || [0, 0, 0, 0];
    xsU.uCh2.value.set(c2[0], c2[1], c2[2], c2[3]);
    xsU.uW.value = X.w;
    xsDirty = true;
    if (xsOn) xsLabels();
  }
  // hide the near half of everything: the island and the smoke, ash, lava
  // and flying rocks over it (only the cut face and its shadow wall stay)
  const XS_KEEP = new Set([xsCap, xsShadow, xsDome]);
  // smoke clouds and rocks are drawn on both sides while cut, so the cut
  // shows their inside instead of a hole
  const XS_SOLID = new Set([plM, SP3.mesh, pyM, puffs, blkM, bmbM]);
  function xsClip(on) {
    G.traverse(o => {
      if (!(o.isMesh || o.isPoints) || XS_KEEP.has(o)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        m.clippingPlanes = on ? [XP] : null;
        m.clipShadows = on;
        if (!XS_SOLID.has(o)) continue;
        if (m.userData.xsSide === undefined) m.userData.xsSide = m.side;
        const side = on ? THREE.DoubleSide : m.userData.xsSide;
        if (m.side !== side) {
          m.side = side;
          // the cut halves still cast whole shadows: the cut is closed for
          // the lamp too
          m.shadowSide = on ? THREE.DoubleSide : null;
          m.needsUpdate = true;
        }
      }
    });
  }
  // button, labels and a short explanation
  const xsBtn = document.createElement('button');
  xsBtn.type = 'button';
  xsBtn.className = 'xs-btn';
  xsBtn.setAttribute('aria-pressed', 'false');
  xsBtn.innerHTML = `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M3 20h18'/><path d='M5 20l5-11h4l5 11'/><path d='M12 20v-9'/><path d='M8.5 14h7' stroke-dasharray='2 2'/></svg><span>Cross-section</span>`;
  wrap.appendChild(xsBtn);
  if (hero) xsBtn.style.display = 'none';
  const xsLay = document.createElement('div');
  xsLay.className = 'xs-layer';
  wrap.appendChild(xsLay);
  const xsCapEl = document.createElement('div');
  xsCapEl.className = 'xs-cap';
  wrap.appendChild(xsCapEl);
  let xsLab = [],
    xsSave = null,
    xsTw = null,
    xsDown = false;
  function xsLabels() {
    xsLay.innerHTML = '';
    xsLab = XSC[mode].labels.map(([txt, x, y, side]) => {
      const el = document.createElement('div');
      el.className = 'xs-lab' + (side === 'l' ? ' l' : '');
      el.innerHTML = '<i></i><b></b><span></span>';
      el.querySelector('span').textContent = txt;
      xsLay.appendChild(el);
      return { el, v: new THREE.Vector3(x, y, 0), l: side === 'l' };
    });
    xsCapEl.textContent = XSC[mode].cap;
  }
  function xsSet(on) {
    if (on === xsOn) return;
    xsOn = on;
    xsClip(on);
    xsCap.visible = on;
    xsShadow.visible = on;
    clouds.visible = false;
    for (const o of blkNear) o.visible = !on;
    xsBtn.classList.toggle('on', on);
    xsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    xsCapEl.classList.toggle('on', on);
    if (on) {
      xsSave = { p: C.position.clone(), t: CT.target.clone(), lift: camLift, zoom: camZoom };
      xsTw = { p: new THREE.Vector3(0, 3.37, 42.8), t: new THREE.Vector3(0, -3.6, 0) };
      // only the far half of the block is left: its shadow too
      table.uC.value.set(0, -BHW / 2);
      table.uB.value.set(BHW, BHW / 2);
      xsUpdate();
      xsDirty = false;
      xsLabels();
    } else {
      table.uC.value.set(0, 0);
      table.uB.value.set(BHW, BHW);
      xsLay.innerHTML = '';
      xsLab = [];
      xsDome.visible = false;
      if (xsSave) {
        xsTw = { p: xsSave.p, t: xsSave.t };
        camLift = xsSave.lift;
        camZoom = xsSave.zoom;
      }
    }
    idle = 0;
  }
  // pointer events, because the viewer blocks touch events to stop scrolling
  xsBtn.addEventListener('pointerdown', e => {
    e.stopPropagation();
    xsDown = true;
  });
  xsBtn.addEventListener('pointerup', e => {
    e.stopPropagation();
    if (xsDown) xsSet(!xsOn);
    xsDown = false;
  });
  xsBtn.addEventListener('pointercancel', () => (xsDown = false));
  xsBtn.addEventListener('click', e => {
    if (e.detail === 0) xsSet(!xsOn);
  });
  const xsV = new THREE.Vector3();
  function xsFrame(dt) {
    if (!xsOn) return;
    if (xsDirty) {
      xsUpdate();
      xsDirty = false;
    }
    xsU.uT.value = (xsU.uT.value + dt) % 600;
    xsU.uV.value.set(V.fl, V.H, V.cr, V.R);
    let ph = 0,
      pr = 0,
      plug = 1;
    // keep the inside in step with the eruption above it
    if (mode === 'strombolian') ph = Math.min(1, tm / 1.3);
    else if (mode === 'vulcanian') {
      pr = vPress(tm);
      plug = sm(cl((tm - 2.6) / 1.4));
      ph = tm / VPERIOD;
    } else if (mode === 'phreatic') ph = Math.min(1, tm / 2.6);
    else if (mode === 'phreatomagmatic') ph = Math.min(1, tm / 1.6);
    xsU.uPh.value = ph;
    xsU.uPress.value = pr;
    xsU.uPlug.value = plug;
    // the plug label follows what is happening at the top of the conduit
    if (mode === 'vulcanian' && xsLab[0]) {
      const L0 = xsLab[0],
        txt = plug > 0.5 ? 'Solid plug' : tm < 1.2 ? 'Blast: the plug shatters' : 'Fresh magma refills the vent';
      if (L0.txt !== txt) {
        L0.txt = txt;
        L0.el.querySelector('span').textContent = txt;
        L0.w = 0;
      }
    }
    for (const f of FALLS) f.m.visible = false;
    xsDome.visible = mode === 'pelean' && dome.visible;
    if (xsDome.visible) {
      xsDome.position.set(dome.position.x, dome.position.y, 0.004);
      xsDome.scale.copy(dome.scale);
    }
    // labels only while the cut face is turned toward the viewer
    const front = C.position.z - CT.target.z > 0.3 * C.position.distanceTo(CT.target);
    for (const L of xsLab) {
      xsV.copy(L.v).project(C);
      const x = (xsV.x * 0.5 + 0.5) * W,
        y = (-xsV.y * 0.5 + 0.5) * CH;
      const show = front && xsV.z < 1 && x > 4 && x < W - 4 && y > 4 && y < CH - 4;
      L.el.style.display = show ? '' : 'none';
      if (!show) continue;
      if (!L.w) L.w = L.el.offsetWidth;
      // keep the text on screen: put it on the other side near an edge
      const left = L.l ? x - L.w > 2 || x + L.w > W - 2 : x + L.w > W - 2 && x - L.w > 2;
      L.el.classList.toggle('l', left);
      L.el.style.transform = 'translate(' + (left ? x - L.w + 4 : x - 4).toFixed(1) + 'px, calc(' + y.toFixed(1) + 'px - 50%))';
    }
  }

  function emit(dt) {
    tm += dt;
    if (mode === 'hawaiian') {
      for (let i = 0; i < 7; i++) frag(0.8, 3.2, 4.8, 1, rnd(0.4, 0.72), 0.08);
      // a steady plume of volcanic gas and steam, lit orange from below by
      // the lava fountain
      spAcc += dt * 6;
      while (spAcc >= 1) {
        spAcc--;
        const g = rnd(0.72, 0.84);
        vpuff(V.cr * 0.45, V.fl + 0.45, rnd(1.0, 1.5), 0.25, rnd(0.26, 0.36), rnd(6, 8), [g, g, g * 1.04], { gr: 0.45, rise: 0.7, kd: 0.6, hot: 0.35, lighten: 0.15 });
      }
      PL.intensity = 2.4 + Math.sin(tm * 9) * 0.4;
    } else if (mode === 'strombolian') {
      if (tm > 1.3) {
        tm = 0;
        for (let i = 0; i < 70; i++)
          frag(2, 5.5, 8.5, 1, rnd(0.35, 0.65), 0.08);
        // each burst throws up a dark puff of ash that rises and drifts away
        for (let i = 0; i < 12; i++) {
          const g = rnd(0.24, 0.34);
          vpuff(V.cr * 0.35, V.fl + 0.25, rnd(2.4, 3.6), 0.5, rnd(0.22, 0.32), rnd(5, 7), [g * 1.05, g, g * 0.95], { gr: 0.4, rise: 0.6, kd: 1.1, hot: 0.8, lighten: 0.5 });
        }
      }
      // thin gas between the bursts
      spAcc += dt * 1.2;
      while (spAcc >= 1) {
        spAcc--;
        const g = rnd(0.7, 0.8);
        vpuff(V.cr * 0.4, V.fl + 0.3, rnd(0.8, 1.2), 0.15, rnd(0.16, 0.22), rnd(4, 5), [g, g, g * 1.03], { gr: 0.4, rise: 0.6, kd: 0.6, lighten: 0.15 });
      }
      PL.intensity = Math.max(0.8, 4 - tm * 4);
    } else if (mode === 'vulcanian') {
      // Gas pressure builds under the plug until it shatters: a short,
      // violent blast of ash, gas, blocks and glowing volcanic bombs
      if (tm > VPERIOD) {
        tm = 0;
        vCloud = true;
        for (let i = 0; i < 70; i++) {
          const an = Math.random() * 6.283,
            h = rnd(0, 1),
            s = rnd(0.34, 0.48);
          smoke(rnd(-0.2, 0.2), V.fl + 0.2, rnd(-0.2, 0.2), Math.cos(an) * h, rnd(3.5, 6.5), Math.sin(an) * h, rnd(6, 8), rnd(0.15, 0.4), rnd(0.8, 1.3), s, s * 0.94, s * 0.88);
        }
        for (let i = 0; i < 24; i++) frag(2.4, 4.5, 7.5, 1, 0.5, 0.1);
        eject();
      }
      const pr = vPress(tm);
      // gas hissing out of the plug's cracks, faster as the pressure builds
      if (tm > 3.4) {
        vGas += dt * (1.5 + 14 * pr);
        while (vGas >= 1) {
          vGas--;
          const s = rnd(0.74, 0.84),
            an = Math.random() * 6.283,
            r = V.cr * 0.7 * Math.sqrt(Math.random());
          smoke(Math.cos(an) * r, V.fl + 0.15, Math.sin(an) * r, rnd(-0.1, 0.1), rnd(0.6, 1.2) + 1.5 * pr, rnd(-0.1, 0.1), rnd(3, 4), rnd(0.3, 0.6), rnd(0.3, 0.5) + 0.3 * pr, s, s * 0.98, s * 0.95);
        }
      }
      PL.intensity =
        tm < 2.6 ? 0.8 + 4.2 * Math.max(0, 1 - tm / 1.1) : 0.4 + 0.5 * (1 - sm(cl((tm - 2.6) / 2))) + 1.6 * pr;
    } else if (mode === 'pelean') {
      // Every 8-11 seconds part of the lava dome collapses and a pyroclastic
      // flow races down a random side (see updPyro). Each place it touches
      // recovers about 30 seconds later.
      if (tm > pyNext || !pyStarted) {
        tm = 0;
        pyStarted = true;
        // (in the cross-section view, flows run down the half that is shown)
        pyBase = xsOn ? Math.PI * (1.1 + 0.8 * Math.random()) : Math.random() * 6.283;
        pyFlow = { base: pyBase, t: 0, dur: 1.6, acc: 0, rate: 150 };
        pyNext = rnd(8, 11);
      }
      // gas and ash steaming gently from the dome
      if (Math.random() < 0.12) {
        const g = rnd(0.55, 0.7),
          an = Math.random() * 6.283,
          r = V.cr * 0.5 * Math.random();
        smoke(Math.cos(an) * r, V.fl + 0.35, Math.sin(an) * r, rnd(-0.1, 0.1), rnd(0.6, 1), rnd(-0.1, 0.1), rnd(3, 4), rnd(0.4, 0.6), rnd(0.5, 0.8), g, g * 0.97, g * 0.94);
      }
      PL.intensity = 1 + Math.sin(tm * 3) * 0.3 + 2.5 * Math.max(0, 1 - tm / 1.5);
    } else if (mode === 'plinian') {
      // the ash column itself is drawn by updPlin; glowing bits of pumice
      // and rock are thrown up inside its base
      for (let i = 0; i < 2; i++) frag(0.5, 5, 7, 1, 0.55, 0.1);
      PL.intensity = 3 + Math.sin(tm * 12) * 0.5;
    } else if (mode === 'phreatic') {
      if (tm > 2.6) {
        tm = 0;
        // a billowing cloud of white steam, darkened at its base by dust
        // from the shattered old rock
        for (let i = 0; i < 32; i++) {
          const dusty = i < 10,
            g = dusty ? rnd(0.55, 0.66) : rnd(0.88, 0.96);
          vpuff(V.cr * 0.5, V.fl + 0.3, rnd(3, 5.2), 1.1, rnd(0.3, 0.42), rnd(6, 8), dusty ? [g * 1.03, g, g * 0.93] : [g, g, g * 0.97], { gr: 0.34, rise: 0.45, kd: 0.9, lighten: dusty ? 0.3 : 0.05 });
        }
        for (let i = 0; i < 20; i++) frag(2.2, 4, 6.5, 0.35, 0.33, 0.33);
      }
      // the hot crater lake steams gently between the explosions
      spAcc += dt * 2;
      while (spAcc >= 1) {
        spAcc--;
        const g = rnd(0.9, 0.97);
        vpuff(V.cr * 0.7, V.fl + 0.12, rnd(0.5, 0.8), 0.1, rnd(0.12, 0.18), rnd(4, 5), [g, g, g * 0.99], { gr: 0.35, rise: 0.6, kd: 0.6, lighten: 0.02 });
      }
      PL.intensity = 0.2;
    } else if (mode === 'phreatomagmatic') {
      // Surtseyan: black rooster-tail jets of wet tephra, billowing white
      // steam, and base surges of ash and steam racing out from the crater
      if (tm > 1.6) {
        tm = 0;
        for (let i = 0; i < 90; i++) {
          const s = rnd(0.12, 0.2);
          frag(3.2, 4.5, 8, s, s, s * 1.05);
        }
        // dark clouds of wet ash shot up with the jets; steam turns them paler
        for (let i = 0; i < 10; i++) {
          const g = rnd(0.16, 0.24);
          vpuff(V.cr * 0.5, V.fl + 0.3, rnd(3.2, 5), 0.9, rnd(0.22, 0.3), rnd(4.5, 6), [g, g, g * 1.05], { gr: 0.3, rise: 0.5, kd: 1.0, lighten: 1.2 });
        }
        if (Math.random() < 0.5) {
          // base surge: a ring of ash and steam racing out over the water
          for (let i = 0; i < 40; i++) {
            const an = xsOn ? Math.PI * (1 + Math.random()) : Math.random() * 6.283,
              s = rnd(2.4, 3.4),
              g = rnd(0.72, 0.86);
            SP3.spawn({ x: Math.cos(an) * V.cr, y: V.H, z: Math.sin(an) * V.cr, vx: Math.cos(an) * s, vz: Math.sin(an) * s, s: rnd(0.28, 0.38), gr: 0.6, L: rnd(2.8, 3.6), c: [g, g, g * 0.97], gnd: 0, flat: 0.65, lighten: 0.1 });
          }
        }
      }
      // a tall, billowing column of white steam
      spAcc += dt * 5;
      while (spAcc >= 1) {
        spAcc--;
        const g = rnd(0.9, 0.98);
        vpuff(V.cr * 0.6, V.fl + 0.3, rnd(1.8, 2.8), 0.3, rnd(0.26, 0.36), rnd(6, 8), [g, g, g * 0.98], { gr: 0.36, rise: 0.8, kd: 0.5, lighten: 0.02 });
      }
      PL.intensity = 0.1;
    }
  }

  function updAsh(a, dt) {
    const Q = a.pos;
    for (let i = 0; i < a.N; i++) {
      if (a.a[i] >= a.L[i]) {
        Q[i * 3 + 1] = -1e6;
        continue;
      }
      a.a[i] += dt;
      const t = a.a[i] / a.L[i];
      if (a.t[i] === 2) {
        const an = a.e[i * 2];
        const r = a.e[i * 2 + 1] + a.v[i * 3] * dt;
        a.v[i * 3] = Math.max(0.3, a.v[i * 3] - dt * 0.45);
        a.e[i * 2 + 1] = r;
        a.v[i * 3 + 1] += dt * 0.12;
        Q[i * 3] = Math.cos(an) * r;
        Q[i * 3 + 2] = Math.sin(an) * r;
        Q[i * 3 + 1] = surf(r) + 0.35 + a.v[i * 3 + 1] * a.a[i] * 1.5;
        const hot = t < 0.22 && a.c[i * 3] < 0.6;
        a.col[i * 3] = hot ? 0.95 : a.c[i * 3];
        a.col[i * 3 + 1] = hot ? 0.45 : a.c[i * 3 + 1];
        a.col[i * 3 + 2] = hot ? 0.12 : a.c[i * 3 + 2];
        continue;
      }
      const pl = a.t[i] === 3,
        k = pl ? 0.55 : a.t[i] === 4 ? 0.9 : 1.1;
      a.v[i * 3 + 1] += (0.4 - a.v[i * 3 + 1]) * k * dt;
      if (pl && Q[i * 3 + 1] > V.fl + 8) {
        const r = Math.hypot(Q[i * 3], Q[i * 3 + 2]) + 0.01;
        a.v[i * 3] += (Q[i * 3] / r) * 2.6 * dt;
        a.v[i * 3 + 2] += (Q[i * 3 + 2] / r) * 2.6 * dt;
        a.v[i * 3 + 1] *= 1 - 1.8 * dt;
      }
      const dr = pl ? 0.12 : 0.25;
      a.v[i * 3] *= 1 - dr * dt;
      a.v[i * 3 + 2] *= 1 - dr * dt;
      a.v[i * 3] += 0.25 * dt;
      Q[i * 3] += a.v[i * 3] * dt;
      Q[i * 3 + 1] += a.v[i * 3 + 1] * dt;
      Q[i * 3 + 2] += a.v[i * 3 + 2] * dt;
      const h = a.t[i] === 4 ? 1 : 1 + t * 0.45;
      a.col[i * 3] = Math.min(1, a.c[i * 3] * h);
      a.col[i * 3 + 1] = Math.min(1, a.c[i * 3 + 1] * h);
      a.col[i * 3 + 2] = Math.min(1, a.c[i * 3 + 2] * h);
    }
    a.g.attributes.position.needsUpdate = true;
    a.g.attributes.color.needsUpdate = true;
  }

  function upd(dt) {
    const s = F,
      Pp = s.pos;
    for (let i = 0; i < s.N; i++) {
      if (s.a[i] >= s.L[i]) {
        Pp[i * 3 + 1] = -1e6;
        continue;
      }
      s.a[i] += dt;
      const t = s.a[i] / s.L[i];
      if (s.t[i] === 1) {
        s.v[i * 3 + 1] -= 7 * dt;
        Pp[i * 3] += s.v[i * 3] * dt;
        Pp[i * 3 + 1] += s.v[i * 3 + 1] * dt;
        Pp[i * 3 + 2] += s.v[i * 3 + 2] * dt;
        const r = Math.hypot(Pp[i * 3], Pp[i * 3 + 2]);
        if (
          s.v[i * 3 + 1] < 0 &&
          (Pp[i * 3 + 1] < surf(r) || Pp[i * 3 + 1] < 0)
        ) {
          if (mode === 'hawaiian' && r > V.cr && r < V.R) {
            s.t[i] = 2;
            s.e[i * 2] = Math.atan2(Pp[i * 3 + 2], Pp[i * 3]);
            s.e[i * 2 + 1] = r;
            s.a[i] = 0;
            s.L[i] = rnd(6, 9);
          } else {
            s.a[i] = s.L[i];
            Pp[i * 3 + 1] = -1e6;
          }
        }
        s.col[i * 3] = s.c[i * 3];
        s.col[i * 3 + 1] = s.c[i * 3 + 1] * (1 - t * 0.4);
        s.col[i * 3 + 2] = s.c[i * 3 + 2];
      } else {
        const r = s.e[i * 2 + 1] + 0.6 * dt * (1 - t * 0.6);
        s.e[i * 2 + 1] = r;
        const an = s.e[i * 2];
        Pp[i * 3] = Math.cos(an) * r;
        Pp[i * 3 + 2] = Math.sin(an) * r;
        Pp[i * 3 + 1] = surf(r) + 0.12;
        s.col[i * 3] = 1 - t * 0.45;
        s.col[i * 3 + 1] = 0.5 * (1 - t * 0.8);
        s.col[i * 3 + 2] = 0.06;
      }
    }
    s.g.attributes.position.needsUpdate = true;
    s.g.attributes.color.needsUpdate = true;
    updAsh(A, dt);
    updAsh(P, dt);
    updSmoke(dt);
  }

  // Changing the volcano's shape (see setMode): the ground is worked out
  // once in the old shape and once in the new, and each frame only blends
  // the two a little further. (Working the whole ground out again in every
  // frame made the view stall for a few seconds after each change.)
  const MO = {
    on: false,
    m: 0,
    d: 0,
    V0: {},
    y0: new Float32Array(NV),
    y1: new Float32Array(NV),
    c0: new Float32Array(NV * 3),
    c1: new Float32Array(NV * 3),
    n0: new Float32Array(NV * 3),
    n1: new Float32Array(NV * 3),
    g0: new Float32Array(NV),
    g1: new Float32Array(NV),
  };
  function grab(y, c, n, g) {
    for (let k = 0; k < NV; k++) y[k] = tp[k * 3 + 1];
    c.set(tc);
    n.set(tg.attributes.normal.array);
    g.set(tglow);
  }
  function morph(dt) {
    if (!MO.on) return;
    MO.m += (1 - MO.m) * Math.min(1, dt * 3.5);
    if ((1 - MO.m) * MO.d < 0.002) {
      MO.m = 1;
      MO.on = false;
    }
    const m = MO.m,
      a = 1 - m,
      nrm = tg.attributes.normal.array;
    for (const k in T) V[k] = MO.on ? MO.V0[k] + (T[k] - MO.V0[k]) * m : T[k];
    for (let k = 0; k < NV; k++) {
      tp[k * 3 + 1] = MO.y0[k] * a + MO.y1[k] * m;
      tglow[k] = MO.g0[k] * a + MO.g1[k] * m;
    }
    for (let i = 0; i < NV * 3; i++) {
      tc[i] = MO.c0[i] * a + MO.c1[i] * m;
      nrm[i] = MO.n0[i] * a + MO.n1[i] * m;
    }
    tcBase.set(tc);
    for (const nm of ['position', 'color', 'glow', 'normal']) tg.attributes[nm].needsUpdate = true;
    lake.scale.setScalar(V.cr * 0.98);
    lake.position.y = V.fl + 0.03;
    crust.scale.setScalar(V.cr * 0.98);
    crust.position.y = V.fl + 0.03;
    dome.scale.setScalar(V.cr * 1.25);
    dome.position.y = V.fl;
    PL.position.set(0, V.fl + 0.8, 0);
    xsDirty = true;
  }

  const ro = new ResizeObserver(() => {
    W = wrap.clientWidth;
    CH = wrap.clientHeight;
    if (!W || !CH) return;
    R.setSize(W, CH);
    if (hero) {
      // (home page, e.g. after turning the phone) fit the island again, seen
      // from the same side
      const off = C.position.clone().sub(CT.target),
        v = heroView(Math.atan2(off.x, off.z)),
        dir = v.pos.clone().sub(v.target).multiplyScalar(camZoom);
      CT.target.copy(v.target);
      CT.target.y += camLift;
      C.position.copy(CT.target).add(dir);
      lastD = dir.length();
      heroOffset(v.L);
      return;
    }
    C.aspect = W / CH;
    C.updateProjectionMatrix();
  });
  ro.observe(wrap);

  return {
    R,
    setMode(m) {
      mode = m;
      T = SHAPES[m];
      tm = 0;
      for (const s of [F, A, P, SM]) {
        s.pos.fill(-1e6);
        s.a.fill(99);
      }
      dome.visible = m === 'pelean';
      vulc.visible = m === 'vulcanian';
      // start a couple of seconds before a blast, while the plug is swelling
      vCloud = false;
      tm = m === 'vulcanian' ? VPERIOD - 2.2 : 0;
      hideEj();
      hidePyro();
      hidePlin();
      SP3.clear();
      spAcc = 0;
      setHard(lux);
      lake.visible = m !== 'pelean';
      {
        const wet = m === 'phreatic' || m === 'phreatomagmatic',
          old = lake.material;
        lake.material = !hard ? lakePlain : wet ? lakeWater : m === 'vulcanian' ? lakePlain : lakeLava;
        lake.material.clippingPlanes = old.clippingPlanes;
        lake.material.clipShadows = old.clipShadows;
        crust.visible = hard && m === 'hawaiian';
      }
      lake.material.color.set(
        m === 'phreatic'
          ? (hard ? 0x2b7f84 : 0x3fb8c4)
          : m === 'phreatomagmatic'
            ? (hard ? 0x3a6f7e : 0x4f8fa3)
            : m === 'vulcanian'
              ? 0xb83a12
              : 0xffa62b
      );
      scatter();
      // the ground in the old shape (on the new island) and in the new
      // shape, to blend from one to the other (see morph)
      let far = 0;
      for (const k in T) far = Math.max(far, Math.abs(T[k] - V[k]));
      if (far > 0.002) {
        Object.assign(MO.V0, V);
        Object.assign(V, T);
        build();
        grab(MO.y1, MO.c1, MO.n1, MO.g1);
        Object.assign(V, MO.V0);
        build();
        grab(MO.y0, MO.c0, MO.n0, MO.g0);
        MO.d = far;
        MO.m = 0;
        MO.on = true;
      } else {
        Object.assign(V, T);
        MO.on = false;
        build();
      }
      if (rich) rich.rest();
      if (lux && rich.q.grass) growGrass(MO.on ? (q) => MO.y1[q] : (q) => tp[q * 3 + 1], MO.on ? MO.c1 : tc);
      xsConfig(m);
      // the new roads and river are cut in the cut view too
      if (xsOn) xsClip(true);
    },
    frame(dt) {
      idle += dt;
      CT.autoRotate = idle > (hero ? 1.5 : 4) && !xsTw;
      // glide to and from the cross-section view
      if (xsTw) {
        const k = Math.min(1, dt * 3);
        C.position.lerp(xsTw.p, k);
        CT.target.lerp(xsTw.t, k);
        if (C.position.distanceTo(xsTw.p) < 0.03 && CT.target.distanceTo(xsTw.t) < 0.03) xsTw = null;
      }
      if (!xsOn && !xsTw) {
        // raise the view and step back a little to fit the tall Plinian
        // column and its wide umbrella cloud
        const lg = mode === 'plinian' ? 2.6 : 0,
          ld = (lg - camLift) * Math.min(1, dt * 2.5);
        if (Math.abs(ld) > 1e-4) {
          camLift += ld;
          CT.target.y += ld;
          C.position.y += ld;
        }
        const zg = mode === 'plinian' ? 1.2 : 1,
          zn = camZoom + (zg - camZoom) * Math.min(1, dt * 2.5);
        if (Math.abs(zn - camZoom) > 1e-4) {
          C.position.sub(CT.target).multiplyScalar(zn / camZoom).add(CT.target);
          camZoom = zn;
        }
      }
      CT.update();
      const camD = C.position.distanceTo(CT.target);
      if (!xsOn && !xsTw && lastD > 0 && Math.abs(camD - lastD) > 1e-4) {
        const dy = tyAt(camD) - tyAt(lastD);
        CT.target.y += dy;
        C.position.y += dy;
      }
      lastD = camD;
      relight();
      morph(dt);
      emit(dt);
      upd(dt);
      drawClouds(dt);
      animateActors(dt);
      animVulc(dt);
      updEjecta(dt);
      updPyro(dt);
      updPlin(dt);
      SP3.update(dt, 0.45, 0, spGround);
      xsFrame(dt);
      if (!rich || rich.fresh) table.prep(R, dl);
      draw();
      rockWatch(R);
      ashWatch();
    },
    dispose() {
      ro.disconnect();
      CT.dispose();
      if (rich) rich.dispose();
      lakeWater.dispose();
      lakePlain.dispose();
      if (lakeLava) lakeLava.dispose();
      for (const h of HARD) {
        h.g.forEach((g) => g.dispose());
        h.t.concat(h.lux || []).forEach((t) => t.dispose());
      }
      S.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(mm => {
            if (mm.map) mm.map.dispose();
            mm.dispose();
          });
        }
      });
      xsBtn.remove();
      xsLay.remove();
      xsCapEl.remove();
      freeTile();
      R.dispose();
      // free the graphics memory now, not whenever the browser gets round to it
      try {
        R.forceContextLoss();
      } catch (e) {}
      if (R.domElement.parentNode)
        R.domElement.parentNode.removeChild(R.domElement);
    },
  };
}
