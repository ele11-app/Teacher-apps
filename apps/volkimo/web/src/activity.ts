// @ts-nocheck
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LX, useTile, groundMat, glowing } from './lux';
import { canRich, createRich, goldenLight, goldenLamps } from './rich';
import { Forest } from './forest';
import { heroPace, trimPuffs, applyRockDetail, cavity, addStudioLights, shadowSize, rockWatch, mottle, erosion, erodeSlopes, createPuffs, createPlinian, dioramaLight, fitDiorama, dioramaTable, LAND_VERT, LAND_FRAG, waterWaves, swellSide, seaDepth } from './look';

// ---------------------------------------------------------------------------
// Volcano activity: active, potentially active and inactive volcanoes, each
// with stylised 3D models of real examples (poster art style).
// ---------------------------------------------------------------------------

// ---------- maths helpers ----------
const cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const sm = (t) => {
  t = cl(t);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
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
const fbm = (x, y) => vn(x, y) * 0.55 + vn(x * 2.03 + 5.2, y * 2.03 + 1.3) * 0.3 + vn(x * 4.1 + 9.7, y * 4.1 + 3.1) * 0.15;
const ridged = (x, y) => 1 - Math.abs(fbm(x, y) * 2 - 1);
const smax = (a, b, k) => {
  const h = cl(0.5 + (0.5 * (a - b)) / k);
  return b + (a - b) * h + k * h * (1 - h) * 0.5;
};
const gs = (d, w) => Math.exp(-(d * d) / (w * w));
const adiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const mixc = (c1, c2, t) => [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
// gullies running down the slopes at natural, irregular spacing (0..1)
const gully = (a, x, z, n) => {
  const g = Math.min(1, Math.max(0, (0.42 - erosion(a, Math.hypot(x, z), n / 12)) / 0.32));
  return Math.pow(g * g * (3 - 2 * g), 1.5);
};
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax,
    dz = bz - az;
  const t = cl(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}
// Crater bowl: flat floor inside, blending back to the slope at the rim
function bowl(v, x, z, cx, cz, rad, floor) {
  const d = Math.hypot(x - cx, z - cz);
  if (d > rad * 1.6) return v;
  return Math.min(v, floor + (v - floor) * sm((d - rad * 0.6) / (rad * 0.8)));
}
// Breach: a crater wall that has collapsed, opening a valley in direction (dx, dz)
function breach(v, x, z, cx, cz, dx, dz, width, floor0, drop) {
  const px = x - cx,
    pz = z - cz;
  const e = px * dx + pz * dz,
    lat = Math.abs(px * dz - pz * dx);
  if (e < -0.4) return v;
  const k = sm((width + e * 0.25 - lat) / 0.5) * sm((e + 0.4) / 0.6);
  const floor = floor0 - Math.max(0, e - 0.6) * drop;
  return mix(v, Math.min(v, floor), k);
}

// ---------- colours ----------
const GA = [0.25, 0.52, 0.2],
  GB = [0.14, 0.37, 0.16],
  ROCK = [0.42, 0.4, 0.39],
  ASH = [0.66, 0.63, 0.58],
  SNOW = [0.95, 0.96, 0.99],
  SAND = [0.9, 0.78, 0.5],
  RAIN = [0.12, 0.36, 0.16],
  RAIN2 = [0.07, 0.26, 0.12];
const greens = (x, z) => mixc(GA, GB, fbm(x * 0.7 + 3, z * 0.7));
const plainH = (x, z) => 0.12 + 0.07 * fbm(x * 0.22 + 7, z * 0.22 + 3);
const paddy = (x, z) => {
  const i = Math.floor(x * 1.4 + Math.sin(z * 0.4) * 0.6),
    j = Math.floor(z * 1.4),
    k = h2(i, j);
  return k < 0.4 ? [0.46, 0.66, 0.27] : k < 0.75 ? [0.36, 0.56, 0.22] : k < 0.9 ? [0.7, 0.7, 0.36] : [0.5, 0.42, 0.3];
};

export { cl, sm, mix, h2, vn, fbm, ridged, smax, gs, adiff, mixc, gully, segDist, bowl, breach, greens, plainH, paddy, GA, GB, ROCK, ASH, SNOW, SAND, RAIN, RAIN2 };

// ---------- categories (paraphrased from the lesson) ----------
export const CATS = {
  active: {
    name: 'Active volcanoes',
    color: '#e8641b',
    desc: 'An active volcano has erupted within historical times: within about the last 600 years according to written records, or within roughly the last 10,000 years according to young volcanic rocks.',
    signs: ['Often shows signs of activity such as earthquakes, gas release or minor eruptions', 'Has young, fresh-looking volcanic rocks and lava flows', 'Is watched closely by volcano scientists'],
    examples: ['mayon', 'taal', 'etna', 'sthelens'],
  },
  potential: {
    name: 'Potentially active volcanoes',
    color: '#d49a1c',
    desc: 'A potentially active volcano has no record of eruptions, either in historical documents or in scientific studies, but it may still erupt in the future because its structure suggests it is not yet fully inactive.',
    signs: ['Its cone and crater still look fairly young and not badly worn down', 'May have hot springs, steaming ground or gas vents', 'No eruptions in written records'],
    examples: ['malinao', 'apo', 'fuji', 'yellowstone'],
  },
  inactive: {
    name: 'Inactive volcanoes',
    color: '#3a9a5a',
    desc: 'An inactive volcano has not erupted in the past and shows heavy weathering. Rain and time have worn its shape down and cut deep gullies and cracks into it. It is not expected to erupt again.',
    signs: ['Worn-down, rounded or jagged shape', 'Deep gullies and cracks carved by rain', 'Often covered by forest or grass'],
    examples: ['haleakala', 'arayat', 'batulao'],
  },
};

// ---------- the volcanoes ----------
const taalRim = (a) => 9.4 + 1.1 * (fbm(Math.cos(a) * 1.5 + 3, Math.sin(a) * 1.5 + 1) - 0.5) * 2;
const ETNA_CR = [
  [0.2, 0.1],
  [-0.35, -0.3],
  [0.45, -0.35],
  [0.6, 0.45],
];
const ETNA_CONES = [
  [3, -5],
  [-4, 3.5],
  [5.5, 2.2],
  [-2, -6],
  [1.5, 6],
  [-6.5, -1],
  [6, -4],
  [-3, 5.5],
];
const APO_PK = [
  [0, 0, 0.3],
  [0.65, 0.3, 0.22],
  [-0.4, 0.55, 0.2],
];
const APO_VY = 2.95;
const FUJI_LAKES = [
  [-0.95, 11, 0.6],
  [-0.72, 11.1, 0.35],
  [-0.48, 10.9, 0.5],
  [0.05, 10.7, 0.9],
  [0.72, 10.9, 0.7],
].map(([o, rr, s]) => [Math.cos(-Math.PI / 2 + o) * rr, Math.sin(-Math.PI / 2 + o) * rr, s]);
const YS_GP = [-4.2, 0.2],
  YS_OF = [-4.4, 1.6],
  YS_NOR = [-3.4, -3.9],
  YS_THERM = [YS_GP, YS_OF, YS_NOR];
const HK_CONES = [
  [-0.7, 0.2],
  [0.2, -0.35],
  [1.1, 0.35],
  [1.9, -0.25],
  [-0.1, 0.45],
  [2.6, 0.3],
];
const AR = [-0.924, -0.383];
const arRiver = (z) => 6.6 + 1.3 * Math.sin(z * 0.35 + 1);
const BT_PK = [
  [-4.4, 1.3],
  [-3.6, 1.7],
  [-2.9, 2.0],
  [-2.1, 1.6],
  [-1.4, 2.3],
  [-0.6, 1.9],
  [0.2, 2.6],
  [0.9, 2.15],
  [1.7, 2.4],
  [2.5, 1.9],
  [3.3, 1.6],
  [4.1, 1.3],
];

export const VOLC = {
  // ===================== ACTIVE =====================
  mayon: {
    name: 'Mayon Volcano',
    short: 'Mayon',
    cat: 'active',
    place: 'Albay, Philippines',
    height: '2,462 m',
    facts: ['Famous for its almost perfectly symmetrical cone.', 'The most active volcano in the Philippines, with many eruptions recorded since 1616.', 'Lava, rock avalanches and mudflows often travel down its gullies.'],
    view: { az: 0.55, dist: 22, ty: 2.2, el: 0.3 },
    h(x, z, r, a) {
      const u = r / 8.5;
      let v = -1;
      if (u < 1) {
        const s = Math.sin(Math.PI * u);
        v = 5.2 * Math.pow(1 - u, 1.5) * (1 - 0.07 * gully(a, x, z, 13) * s) + (fbm(x * 1.5, z * 1.5) - 0.5) * 0.12 * s;
        v -= 0.22 * sm(1 - r / 0.3);
      }
      return smax(v, plainH(x, z) - Math.max(0, x - 9.5) * 0.35, 0.4);
    },
    col(x, z, h, ny, r, a) {
      const u = r / 8.5,
        field = paddy(x, z);
      if (u >= 1) return field;
      let c = mixc(ROCK, ASH, 0.3 + 0.4 * fbm(x * 2, z * 2));
      c = mixc(c, [0.74, 0.71, 0.66], gully(a, x, z, 13) * 0.7 * (1 - u));
      c = mixc(c, greens(x, z), sm((u - 0.36 + (fbm(x, z) - 0.5) * 0.15) / 0.22));
      c = mixc(c, field, sm((u - 0.85) / 0.15));
      const lw = 0.05 + 0.05 * u,
        d = adiff(a, 0.8);
      if (u < 0.34 && d < lw) c = mixc(c, u < 0.15 ? [1, 0.75, 0.25] : [0.95, 0.38, 0.08], sm(1 - d / lw) * (1 - sm((u - 0.26) / 0.08)));
      return c;
    },
    trees: {
      n: 520,
      ok(x, z, h, ny, r) {
        const u = r / 8.5;
        if (h < 0.1 || u < 0.55) return null;
        if (u < 1) return Math.random() < 0.8 ? 'b' : null;
        return Math.random() < 0.12 ? 'b' : null;
      },
    },
    fx: [{ big: true, x: 0, z: 0, rate: 5, vy: [0.8, 1.2], spread: 0.15, life: 8, col: [0.9, 0.88, 0.84] }],
    glow: { x: 0, z: 0, i: 1.4 },
  },

  taal: {
    name: 'Taal Volcano',
    short: 'Taal',
    cat: 'active',
    place: 'Batangas, Philippines',
    height: '311 m',
    facts: ['A volcano island in the middle of Taal Lake, which fills a huge caldera left by much older eruptions.', 'Its main crater holds a green, acidic crater lake.', 'It erupted in January 2020, spreading ash far beyond Batangas.'],
    view: { tx: 0.3, tz: 0.6, ty: 0.3, az: 0.5, dist: 13, el: 0.45 },
    // keep the crater lake's floor smooth (see relief)
    flat: [[0.25, 0.55, 0.95]],
    h(x, z, r, a) {
      const rim = taalRim(a);
      let v;
      if (r < rim) v = -0.55 + 0.5 * sm((r - (rim - 1.3)) / 1.3);
      else {
        const k = sm((r - rim) / 0.6);
        v = 0.55 * k + 0.3 * sm((r - rim - 0.6) / 2) + 0.5 * sm(-z / 7) * k + (fbm(x * 0.5, z * 0.5) - 0.5) * 0.12;
      }
      const ix = x - 0.3,
        iz = z - 0.6,
        ri = Math.hypot(ix, iz),
        ia = Math.atan2(iz, ix);
      const iR = 2.7 * (1 + 0.15 * (fbm(Math.cos(ia) * 2 + 9, Math.sin(ia) * 2) - 0.5) * 2);
      let iv = 0.62 * Math.pow(cl(1 - ri / iR), 0.8) - 0.42 + (fbm(x * 2, z * 2) - 0.5) * 0.06;
      iv = bowl(iv, x, z, 0.25, 0.55, 0.85, 0.1);
      iv += 0.22 * gs(Math.hypot(x + 1.1, z + 0.3), 0.4);
      return Math.max(v, iv);
    },
    col(x, z, h, ny) {
      if (Math.hypot(x - 0.3, z - 0.6) < 3.3) {
        let c = mixc([0.56, 0.5, 0.43], [0.46, 0.43, 0.38], fbm(x * 3, z * 3));
        c = mixc(c, [0.44, 0.56, 0.3], sm((fbm(x * 1.2 + 4, z * 1.2) - 0.55) / 0.15) * sm((0.45 - h) / 0.3));
        if (ny < 0.75) c = mixc(c, [0.5, 0.4, 0.32], 0.6);
        return c;
      }
      let c = mixc(greens(x, z), paddy(x, z), sm((fbm(x * 0.4 + 2, z * 0.4) - 0.45) / 0.2));
      if (ny < 0.7) c = mixc(c, [0.5, 0.43, 0.33], sm((0.7 - ny) / 0.2));
      return c;
    },
    trees: {
      n: 450,
      ok(x, z, h, ny) {
        if (h < 0.25) return null;
        if (Math.hypot(x - 0.3, z - 0.6) < 3.3) return Math.random() < 0.15 ? 'b' : null;
        return ny > 0.75 && Math.random() < 0.6 ? 'b' : null;
      },
    },
    fx: [{ big: true, x: 0.25, z: 0.55, y: 0.2, rate: 4, vy: [0.4, 0.7], spread: 0.25, life: 6, col: [0.95, 0.95, 0.93] }],
    extras({ disc }) {
      disc(0.25, 0.14, 0.55, 0.56, 0x8fbf4a, 0.92);
    },
  },

  etna: {
    name: 'Mount Etna',
    short: 'Etna',
    cat: 'active',
    place: 'Sicily, Italy',
    height: 'about 3,300 m (it changes as it erupts)',
    facts: ['The tallest active volcano in Europe.', 'Erupts very often from several summit craters, so its height keeps changing.', 'The Valle del Bove is a huge horseshoe-shaped valley on its eastern side.'],
    view: { az: 0.85, dist: 25, ty: 2.0, el: 0.33 },
    h(x, z, r, a) {
      const u = r / 11;
      let v = -1;
      if (u < 1) {
        v = 4.3 * Math.pow(Math.max(0, 1 - Math.pow(u, 1.2)), 1.4);
        for (const [cx, cz] of ETNA_CR) {
          const d = Math.hypot(x - cx, z - cz);
          v += 0.35 * gs(d, 0.35) - 0.3 * gs(d, 0.13);
        }
        const e = Math.hypot((x - 3.4) / 2.2, (z - 0.4) / 1.6);
        if (e < 1.3) v -= 0.95 * sm((1.3 - e) / 0.7) * sm((x - 1.6) / 0.8);
        for (const [cx, cz] of ETNA_CONES) {
          const d = Math.hypot(x - cx, z - cz);
          v += 0.18 * gs(d, 0.32) - 0.06 * gs(d, 0.1);
        }
        v += (fbm(x * 1.2, z * 1.2) - 0.5) * 0.15 * Math.sin(Math.PI * u);
      }
      return smax(v, plainH(x, z) - Math.max(0, x - 8.8) * 0.45, 0.5);
    },
    col(x, z, h, ny, r, a) {
      let c;
      if (h > 2.3) c = mixc([0.22, 0.2, 0.21], [0.4, 0.32, 0.27], fbm(x * 1.5, z * 1.5));
      else if (h > 1.2) c = mixc(mixc([0.3, 0.26, 0.24], [0.38, 0.33, 0.28], fbm(x, z)), greens(x, z), sm((2.3 - h) / 1.0));
      else c = mixc(greens(x, z), [0.55, 0.6, 0.32], sm((fbm(x * 0.6 + 5, z * 0.6) - 0.4) / 0.3));
      const g = gully(a, x, z, 9);
      if (h > 1.0 && g > 0.75) c = mixc(c, [0.12, 0.11, 0.12], (g - 0.75) * 3);
      if (h > 3.3) c = mixc(c, SNOW, sm((h - 3.3 + (fbm(x * 3, z * 3) - 0.5) * 0.6) / 0.3));
      return c;
    },
    trees: {
      n: 620,
      ok(x, z, h, ny) {
        if (h < 0.15 || h > 2.4 || ny < 0.7) return null;
        return h > 1.1 ? (Math.random() < 0.6 ? 'p' : null) : Math.random() < 0.35 ? 'b' : null;
      },
    },
    fx: [
      { big: true, x: 0.6, z: 0.45, rate: 6, vy: [0.7, 1.1], spread: 0.2, life: 8, col: [0.78, 0.77, 0.76] },
      { big: false, x: 0.2, z: 0.1, rate: 2, vy: [0.4, 0.6], spread: 0.1, life: 5, col: [0.95, 0.95, 0.95] },
    ],
    glow: { x: 0.6, z: 0.45, i: 0.8 },
  },

  sthelens: {
    name: 'Mount St. Helens',
    short: 'St. Helens',
    cat: 'active',
    place: 'Washington, United States',
    height: '2,549 m',
    facts: ['In 1980 its north side collapsed in a giant landslide and sideways blast.', 'That eruption lowered the summit by about 400 m and left a horseshoe-shaped crater open to the north.', 'A lava dome and a glacier now sit inside the crater.'],
    view: { az: Math.PI, dist: 17, ty: 2.0, el: 0.38 },
    h(x, z, r) {
      const u = r / 7.5;
      let v = -1;
      if (u < 1) {
        v = 4.7 * Math.pow(1 - u, 1.2) + (fbm(x * 1.3, z * 1.3) - 0.5) * 0.15 * Math.sin(Math.PI * u);
        v = Math.min(v, 3.55 + (fbm(x * 2, z * 2) - 0.5) * 0.2);
        v = bowl(v, x, z, 0, -0.4, 1.6, 2.2);
        v = breach(v, x, z, 0, -0.4, 0, -1, 1.5, 2.2, 0.45);
        v += 0.6 * gs(Math.hypot(x, z + 0.5), 0.55);
      }
      const n = -z;
      let p = plainH(x, z) + (n > 3 ? 0.1 * vn(x * 2.5, z * 2.5) * sm((n - 3) / 1.5) : 0);
      p -= 0.45 * sm(1 - Math.hypot(x - 0.9, z + 6.3) / 1.4);
      return smax(v, p, 0.35);
    },
    col(x, z, h, ny, r) {
      const n = -z,
        rc = Math.hypot(x, z + 0.4);
      const blast = n > 0.5 && Math.abs(x) < 1.6 + n * 0.75;
      let c = mixc([0.12, 0.33, 0.16], [0.18, 0.42, 0.2], fbm(x * 1.2, z * 1.2));
      c = mixc(c, [0.62, 0.6, 0.56], sm((h - 1.2) / 0.8));
      if (blast) c = mixc(c, mixc([0.7, 0.66, 0.58], [0.55, 0.47, 0.38], (Math.sin(x * 14 + z * 3) * 0.5 + 0.5) * 0.4), 0.85 * sm((n - 0.5) / 1.0));
      if (rc < 1.9 && h < 3.3) c = mixc([0.4, 0.38, 0.36], [0.5, 0.48, 0.45], fbm(x * 4, z * 4));
      if (rc > 0.55 && rc < 1.5 && z > -0.6 && h < 3.0 && h > 2.0) c = mixc(c, [0.88, 0.92, 0.97], 0.85);
      if (h > 3.35) c = mixc(c, SNOW, sm((h - 3.35) / 0.15));
      return c;
    },
    trees: {
      n: 650,
      ok(x, z, h, ny) {
        const n = -z;
        if (h < 0.12 || h > 2.2 || ny < 0.75) return null;
        if (n > 0.5 && Math.abs(x) < 1.6 + n * 0.75) return null;
        return Math.random() < 0.7 ? 'p' : null;
      },
    },
    fx: [{ big: false, x: 0, z: -0.5, rate: 3, vy: [0.3, 0.5], spread: 0.15, life: 5, col: [0.95, 0.95, 0.95] }],
  },

  // ================= POTENTIALLY ACTIVE =================
  malinao: {
    name: 'Mount Malinao',
    short: 'Malinao',
    cat: 'potential',
    place: 'Albay and Camarines Sur, Philippines',
    height: '1,548 m',
    facts: ['A forested volcano north-northwest of Mayon with a large summit crater that opens to the east.', 'Hot ground at its eastern foot powers the Tiwi geothermal power plant.', 'No eruptions have ever been recorded.'],
    view: { az: Math.PI / 2, dist: 19, ty: 1.6, el: 0.32 },
    h(x, z, r, a) {
      const u = r / 8.5;
      let v = -1;
      if (u < 1) {
        const s = Math.sin(Math.PI * u);
        v = 3.7 * Math.pow(1 - u, 1.3) * (1 - 0.12 * gully(a, x, z, 11) * s) + (fbm(x * 1.6, z * 1.6) - 0.5) * 0.2 * s;
        v = bowl(v, x, z, 0.3, 0, 1.5, 2.1);
        v = breach(v, x, z, 0.3, 0, 1, 0, 1.2, 2.1, 0.42);
      }
      let p = plainH(x, z) + 0.25 * fbm(x * 0.35 + 3, z * 0.35);
      const tw = Math.hypot(x - 7.6, z + 0.8);
      if (tw < 1.3) p = mix(p, 0.2, sm((1.3 - tw) / 0.5));
      return smax(v, p, 0.4);
    },
    col(x, z, h, ny, r) {
      let c = mixc([0.16, 0.42, 0.18], [0.1, 0.3, 0.14], fbm(x * 1.2, z * 1.2));
      const cr = Math.hypot(x - 0.3, z);
      if (cr < 2.4 && ny < 0.8) c = mixc(c, [0.5, 0.44, 0.38], sm((0.8 - ny) / 0.2));
      const tw = Math.hypot(x - 7.6, z + 0.8);
      if (tw < 1.2) c = mixc(c, [0.76, 0.72, 0.62], sm((1.2 - tw) / 0.4));
      if (r > 8.6 && h < 0.3) c = mixc(c, paddy(x, z), 0.5);
      return c;
    },
    trees: {
      n: 780,
      ok(x, z, h, ny) {
        if (h < 0.1 || ny < 0.7) return null;
        if (Math.hypot(x - 0.3, z) < 1.2 || Math.hypot(x - 7.6, z + 0.8) < 1.3) return null;
        return Math.random() < 0.75 ? 'b' : null;
      },
    },
    fx: [
      { big: false, x: 7.3, z: -1.2, rate: 3, vy: [0.4, 0.6], spread: 0.1, life: 4, col: [0.97, 0.97, 0.97] },
      { big: false, x: 7.9, z: -0.4, rate: 3, vy: [0.4, 0.6], spread: 0.1, life: 4, col: [0.97, 0.97, 0.97] },
      { big: true, x: 8.0, z: -1.1, y: 0.62, rate: 2, vy: [0.5, 0.7], spread: 0.08, life: 5, col: [0.97, 0.97, 0.97] },
    ],
    extras({ add, H, std }) {
      const g = new THREE.Group();
      const box = (x, z, w, hh, d, c, ry, y0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), std(c));
        m.position.set(x, (y0 ?? H(x, z)) + hh / 2, z);
        m.rotation.y = ry || 0;
        m.castShadow = m.receiveShadow = true;
        g.add(m);
      };
      box(7.6, -0.8, 0.45, 0.18, 0.3, 0xe8e4da);
      box(7.2, -0.45, 0.25, 0.12, 0.2, 0xcfd8dc);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.35, 20), std(0xd9d4c8));
      tower.position.set(8.0, H(8.0, -1.1) + 0.175, -1.1);
      tower.castShadow = true;
      g.add(tower);
      for (const [wx, wz] of [
        [6.9, -1.6],
        [6.8, -0.2],
        [8.4, -0.2],
      ]) {
        const len = Math.hypot(7.6 - wx, -0.8 - wz),
          mx = (wx + 7.6) / 2,
          mz = (wz - 0.8) / 2;
        box(mx, mz, len, 0.025, 0.025, 0xb8b8b8, -Math.atan2(-0.8 - wz, 7.6 - wx), Math.max(H(wx, wz), H(7.6, -0.8)) + 0.05);
        box(wx, wz, 0.08, 0.08, 0.08, 0x8a8a8a);
      }
      add(g);
    },
  },

  apo: {
    name: 'Mount Apo',
    short: 'Apo',
    cat: 'potential',
    place: 'Davao del Sur and Cotabato, Philippines',
    height: '2,954 m',
    facts: ['The highest mountain in the Philippines.', 'Sulfur vents (solfataras) near its summit still release steam and gas.', 'Covered in thick rainforest and home to the Philippine eagle.'],
    view: { az: 0.25, dist: 24, ty: 2.4, el: 0.3 },
    h(x, z, r) {
      const u = r / 10;
      let v = -1;
      if (u < 1) {
        const s = Math.sin(Math.PI * u);
        v = 4.7 * Math.pow(1 - u, 1.15) + (ridged(x * 0.9, z * 0.9) - 0.5) * 0.35 * s + (fbm(x * 2, z * 2) - 0.5) * 0.12;
        for (const [px, pz, ph] of APO_PK) v += ph * gs(Math.hypot(x - px, z - pz), 0.35);
        v -= 0.25 * gs(Math.hypot(x + 0.9, z - 0.45), 0.4);
        const dv = Math.hypot(x - 2.3, z + 2.4);
        if (dv < 1.3) {
          v = mix(v, APO_VY, sm((1.3 - dv) / 0.6));
          v -= 0.12 * sm((0.6 - dv) / 0.25);
        }
      }
      return smax(v, plainH(x, z) + 0.3 * fbm(x * 0.3 + 1, z * 0.3 + 8), 0.5);
    },
    col(x, z, h, ny) {
      let c = mixc(RAIN, RAIN2, fbm(x * 1.3, z * 1.3));
      if (h > 3.9) c = mixc(c, mixc([0.55, 0.55, 0.4], [0.5, 0.48, 0.44], fbm(x * 3, z * 3)), sm((h - 3.9) / 0.4));
      const sd = Math.hypot(x + 0.9, z - 0.45);
      if (sd < 0.7) c = mixc(c, [0.93, 0.87, 0.45], sm((0.7 - sd) / 0.3) * 0.9);
      if (ny < 0.7) c = mixc(c, [0.4, 0.38, 0.32], 0.4);
      return c;
    },
    trees: {
      n: 850,
      ok(x, z, h, ny) {
        if (h < 0.15 || h > 3.8 || ny < 0.7) return null;
        if (Math.hypot(x - 2.3, z + 2.4) < 0.75) return null;
        return Math.random() < 0.8 ? 'b' : null;
      },
    },
    fx: [
      { big: false, x: -0.95, z: 0.4, rate: 3, vy: [0.4, 0.7], spread: 0.15, life: 5, col: [0.97, 0.96, 0.9] },
      { big: false, x: -0.7, z: 0.62, rate: 2, vy: [0.4, 0.6], spread: 0.12, life: 5, col: [0.97, 0.96, 0.9] },
    ],
    extras({ disc }) {
      disc(2.3, APO_VY - 0.03, -2.4, 0.62, 0x3f8fa8, 0.9);
    },
  },

  fuji: {
    name: 'Mount Fuji',
    short: 'Fuji',
    cat: 'potential',
    place: 'Honshu, Japan',
    height: '3,776 m',
    facts: ["Japan's highest mountain: a tall, nearly symmetrical cone.", 'Snow covers its upper slopes for much of the year.', 'Five lakes lie along its northern foot, and a large side crater sits on its south-east flank.'],
    view: { az: 0.35, dist: 24, ty: 2.3, el: 0.28 },
    h(x, z, r, a) {
      const u = r / 9.5;
      let v = -1;
      if (u < 1) {
        const s = Math.sin(Math.PI * u);
        v = Math.min(5.0 * Math.pow(1 - u, 1.75), 4.65);
        if (r < 0.6) v = Math.min(v, 4.65 - 0.35 * sm(1 - r / 0.6));
        v *= 1 - 0.03 * gully(a, x, z, 16) * s;
        v += (fbm(x * 1.4, z * 1.4) - 0.5) * 0.08 * s;
        v -= 0.45 * sm(1 - Math.hypot(x - 1.6, z - 1.2) / 0.55);
        v += 0.22 * gs(Math.hypot(x - 2.15, z - 1.45), 0.28);
      }
      let p = plainH(x, z);
      for (const [lx, lz, lr] of FUJI_LAKES) p -= 0.38 * sm(1 - Math.hypot(x - lx, z - lz) / lr);
      return smax(v, p, 0.45);
    },
    col(x, z, h, ny, r, a) {
      const scoria = mixc([0.5, 0.34, 0.28], [0.34, 0.27, 0.25], fbm(x * 1.8, z * 1.8));
      let c = h > 1.7 ? scoria : mixc(scoria, mixc([0.14, 0.38, 0.17], [0.08, 0.28, 0.13], fbm(x, z)), sm((1.7 - h) / 0.5));
      const snowLine = 3.05 - gully(a, x, z, 16) * 0.7 + (fbm(x * 2, z * 2) - 0.5) * 0.4;
      if (h > snowLine) c = mixc(c, SNOW, sm((h - snowLine) / 0.15));
      return c;
    },
    trees: {
      n: 720,
      ok(x, z, h, ny) {
        if (h < 0.12 || h > 1.5 || ny < 0.75) return null;
        return Math.random() < 0.5 ? (Math.random() < 0.5 ? 'p' : 'b') : null;
      },
    },
    fx: [],
    extras({ add }) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, roughness: 1, emissive: 0x555555 });
      for (const [rad, y, t] of [
        [1.9, 5.35, 0.16],
        [1.5, 5.55, 0.13],
        [1.0, 5.72, 0.1],
      ]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 14), mat);
        m.scale.set(rad, t, rad);
        m.position.y = y;
        g.add(m);
      }
      add(g);
      return (dt) => {
        g.rotation.y += dt * 0.05;
      };
    },
  },

  yellowstone: {
    name: 'Yellowstone Caldera',
    short: 'Yellowstone',
    cat: 'potential',
    place: 'Wyoming, United States',
    height: 'Caldera about 72 km × 48 km',
    facts: ['A giant caldera (a huge collapsed crater) made by enormous ancient eruptions.', 'Heat below the ground powers thousands of hot springs and geysers, such as Old Faithful.', "The rainbow colours of Grand Prismatic Spring come from heat-loving microbes."],
    view: { ty: 0.6, az: 0.25, dist: 25, el: 0.75 },
    dry: true,
    // keep the lake and the hot springs smooth (see relief)
    flat: () => [[3.6, 3.0, 4.6]].concat(YS_THERM.map(([x, z]) => [x, z, 1.1])),
    h(x, z) {
      const e = Math.hypot(x / 9, z / 6.5);
      let v = 0.6 + 0.12 * fbm(x * 0.5, z * 0.5);
      v += 0.75 * gs(e - 1, 0.12) * (0.6 + 0.8 * fbm(x * 0.7 + 2, z * 0.7));
      v += 0.3 * sm((e - 1) / 0.4);
      if (x > 8.5) v += (x - 8.5) * 0.35 * (0.6 + 0.8 * ridged(x * 0.6, z * 0.6));
      if (z < -9) v += (-z - 9) * 0.25 * (0.6 + 0.8 * ridged(x * 0.5 + 3, z * 0.5));
      v += 0.3 * gs(Math.hypot(x + 2.5, z + 1.5), 1.3) + 0.25 * gs(Math.hypot(x - 2.2, z + 2.8), 1.2);
      const lx = x - 3.6,
        lz = z - 3.0,
        la = Math.atan2(lz, lx);
      const lr = 2.5 * (1 + 0.28 * Math.sin(3 * la + 1) + 0.15 * Math.sin(5 * la + 2));
      const ld = Math.hypot(lx, lz) / lr;
      if (ld < 1.2) v -= 0.4 * sm((1.2 - ld) / 0.5);
      const cd = segDist(x, z, 5.0, 0.6, 5.6, -5.2);
      if (cd < 0.7) v -= 0.5 * sm((0.7 - cd) / 0.45);
      for (const [tx, tz] of YS_THERM) {
        const d = Math.hypot(x - tx, z - tz);
        if (d < 1) v = mix(v, 0.62, sm((1 - d) / 0.5));
      }
      return v;
    },
    col(x, z, h) {
      let c = mixc([0.14, 0.36, 0.17], [0.1, 0.28, 0.14], fbm(x * 1.1, z * 1.1));
      c = mixc(c, [0.62, 0.66, 0.38], sm((fbm(x * 0.5 + 9, z * 0.5 + 2) - 0.62) / 0.1) * 0.8);
      if (h > 1.6) c = mixc(c, [0.48, 0.46, 0.42], sm((h - 1.6) / 0.4));
      if (h > 2.4) c = mixc(c, SNOW, sm((h - 2.4 + (fbm(x * 3, z * 3) - 0.5) * 0.4) / 0.2));
      const cd = segDist(x, z, 5.0, 0.6, 5.6, -5.2);
      if (cd < 0.8 && h < 0.58) c = mixc(c, [0.86, 0.74, 0.38], sm((0.8 - cd) / 0.3));
      for (const [tx, tz] of YS_THERM) {
        const d = Math.hypot(x - tx, z - tz);
        if (d < 1.1) c = mixc(c, mixc([0.92, 0.9, 0.84], [0.86, 0.62, 0.36], fbm(x * 4, z * 4) * 0.7), sm((1.1 - d) / 0.4));
      }
      if (h < 0.56) c = mixc(c, [0.7, 0.66, 0.52], 0.5);
      return c;
    },
    trees: {
      n: 950,
      ok(x, z, h, ny) {
        if (h < 0.58 || h > 2.2 || ny < 0.75) return null;
        for (const [tx, tz] of YS_THERM) if (Math.hypot(x - tx, z - tz) < 1.15) return null;
        if (segDist(x, z, 5.0, 0.6, 5.6, -5.2) < 0.85) return null;
        return Math.random() < 0.8 ? 'p' : null;
      },
    },
    fx: [
      { big: false, x: YS_GP[0], z: YS_GP[1], rate: 4, vy: [0.3, 0.5], spread: 0.25, life: 4, col: [0.97, 0.97, 0.97] },
      { big: false, x: YS_NOR[0], z: YS_NOR[1], rate: 3, vy: [0.3, 0.6], spread: 0.3, life: 4, col: [0.97, 0.97, 0.97] },
      { big: false, x: YS_NOR[0] + 0.4, z: YS_NOR[1] + 0.3, rate: 2, vy: [0.3, 0.5], spread: 0.15, life: 4, col: [0.97, 0.97, 0.97] },
      { big: false, x: YS_OF[0], z: YS_OF[1], rate: 1.5, vy: [0.2, 0.4], spread: 0.1, life: 3, col: [0.97, 0.97, 0.97] },
      { big: false, x: YS_OF[0], z: YS_OF[1], rate: 45, vy: [2.2, 2.8], spread: 0.05, life: 2.2, col: [0.98, 0.99, 1], geyser: { period: 11, on: 3.5 } },
    ],
    extras({ add, disc, H }) {
      disc(3.6, 0.5, 3.0, 4.4, 0x2f8fb0, 0.88);
      const [gx, gz] = YS_GP,
        gy = H(gx, gz) + 0.006;
      const rings = [
        [0, 0.32, 0x1f7fbf],
        [0.32, 0.42, 0x6fbf9f],
        [0.42, 0.5, 0xe8c23a],
        [0.5, 0.68, 0xe07b2a],
        [0.68, 0.8, 0xb5562a],
      ];
      rings.forEach(([r0, r1, c], i) => {
        const geo = r0 === 0 ? new THREE.CircleGeometry(r1, 40) : new THREE.RingGeometry(r0, r1, 40);
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }));
        m.position.set(gx, gy + i * 0.002, gz);
        m.receiveShadow = true;
        add(m);
      });
    },
  },

  // ===================== INACTIVE =====================
  haleakala: {
    name: 'Haleakalā',
    short: 'Haleakalā',
    cat: 'inactive',
    place: 'Maui, Hawaiʻi, United States',
    height: '3,055 m',
    facts: ['A huge, gently sloping shield volcano that forms most of East Maui.', "Its summit 'crater' is really a long valley carved by erosion, dotted with reddish cinder cones.", 'Visitors often watch the sunrise from above a sea of clouds.'],
    view: { az: 0.25, dist: 25, ty: 2.2, el: 0.55 },
    h(x, z, r, a) {
      const u = r / 11.5;
      let v;
      if (u < 1) {
        const s = Math.sin(Math.PI * u);
        v = 4.0 * Math.pow(1 - Math.pow(u, 1.7), 0.9);
        v *= 1 - 0.06 * gully(a, x, z, 10) * s;
        v += (fbm(x * 1.2, z * 1.2) - 0.5) * 0.15 * s;
      } else v = -0.55 * sm((r - 11.5) / 1.6);
      const e = Math.hypot((x - 0.8) / 3.0, z / 1.15);
      if (e < 1.35) {
        const floor = 3.05 + (fbm(x * 1.5, z * 1.5) - 0.5) * 0.15;
        v = Math.min(v, floor + (v - floor) * sm((e - 0.85) / 0.45));
      }
      v = breach(v, x, z, 1.8, -0.8, 0, -1, 0.9, 3.05, 0.32);
      v = breach(v, x, z, 3.0, 0.7, 0.6, 0.8, 0.8, 3.05, 0.3);
      if (e < 1) {
        for (const [cx, cz] of HK_CONES) {
          const d = Math.hypot(x - cx, z - cz);
          v += 0.26 * gs(d, 0.3) - 0.1 * gs(d, 0.09);
        }
      }
      return v;
    },
    col(x, z, h) {
      const e = Math.hypot((x - 0.8) / 3.0, z / 1.15);
      if (e < 1.05 && h < 3.6) return mixc(mixc([0.62, 0.32, 0.22], [0.45, 0.34, 0.3], fbm(x * 3, z * 3)), [0.33, 0.29, 0.29], sm((fbm(x * 5 + 2, z * 5) - 0.55) / 0.15));
      if (h > 3.0) return mixc([0.55, 0.42, 0.34], [0.46, 0.4, 0.36], fbm(x * 2, z * 2));
      if (h > 2.0) return mixc([0.66, 0.6, 0.36], [0.55, 0.42, 0.34], sm((h - 2.6) / 0.4));
      return mixc(greens(x, z), [0.66, 0.6, 0.36], sm((h - 1.4) / 0.6));
    },
    trees: {
      n: 320,
      ok(x, z, h, ny) {
        if (h < 0.12 || h > 1.3 || ny < 0.75) return null;
        return Math.random() < 0.6 ? 'b' : null;
      },
    },
    fx: [],
    extras({ add }) {
      const n = 44;
      const m = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 20, 12),
        new THREE.MeshStandardMaterial({ color: 0xfaf3e3, emissive: 0x6a6050, roughness: 1 }),
        n
      );
      const D = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.1,
          rr = 8.4 + Math.random() * 1.2,
          s = 0.55 + Math.random() * 0.5;
        D.position.set(Math.cos(a) * rr, 1.95 + Math.random() * 0.25, Math.sin(a) * rr);
        D.scale.set(s * 1.4, s * 0.45, s);
        D.rotation.set(0, -a, 0);
        D.updateMatrix();
        m.setMatrixAt(i, D.matrix);
      }
      const g = new THREE.Group();
      g.add(m);
      add(g);
      return (dt) => {
        g.rotation.y += dt * 0.02;
      };
    },
  },

  arayat: {
    name: 'Mount Arayat',
    short: 'Arayat',
    cat: 'inactive',
    place: 'Pampanga, Philippines',
    height: '1,026 m',
    facts: ['Rises alone from the flat farmland of the Central Luzon plain.', 'Its old summit crater collapsed on the west-northwest side, leaving a horseshoe-shaped opening.', 'Covered in forest and protected as a national park.'],
    view: { az: -1.96, dist: 15, ty: 1.2, el: 0.3 },
    h(x, z, r, a) {
      const u = r / 5.2;
      let v = -1;
      if (u < 1) {
        const s = Math.sin(Math.PI * u);
        v = 3.0 * Math.pow(1 - u, 1.2) * (1 - 0.1 * gully(a, x, z, 12) * s) + (fbm(x * 1.8, z * 1.8) - 0.5) * 0.18 * s;
        v = bowl(v, x, z, 0, 0, 1.0, 1.9);
        v = breach(v, x, z, 0, 0, AR[0], AR[1], 1.0, 1.9, 0.42);
        v += 0.28 * gs(Math.hypot(x - 0.6, z + 0.6), 0.35) + 0.15 * gs(Math.hypot(x - 0.7, z - 0.6), 0.3);
        v += 0.32 * gs(Math.hypot(x - AR[0] * 1.5, z - AR[1] * 1.5), 0.35);
      }
      let p = 0.1 + 0.03 * fbm(x * 0.3, z * 0.3);
      const e = x * AR[0] + z * AR[1],
        lat = Math.abs(x * AR[1] - z * AR[0]);
      if (e > 4 && e < 9.5 && lat < 3.2) p += 0.16 * vn(x * 2.2, z * 2.2) * sm((e - 4) / 1) * sm((9.5 - e) / 1.5) * sm((3.2 - lat) / 1);
      const rd = Math.abs(x - arRiver(z));
      if (rd < 0.45) p -= 0.25 * sm((0.45 - rd) / 0.3);
      return smax(v, p, 0.3);
    },
    col(x, z, h, ny, r) {
      const u = r / 5.2,
        field = paddy(x, z);
      if (u > 1.05) {
        const rd = Math.abs(x - arRiver(z));
        return rd < 0.8 ? mixc(field, greens(x, z), sm((0.8 - rd) / 0.3)) : field;
      }
      let c = mixc([0.16, 0.42, 0.18], [0.1, 0.3, 0.14], fbm(x * 1.3, z * 1.3));
      if (ny < 0.72) c = mixc(c, [0.48, 0.43, 0.36], sm((0.72 - ny) / 0.2));
      const wd = Math.hypot(x - AR[0] * 1.5, z - AR[1] * 1.5);
      if (wd < 0.4) c = mixc(c, [0.85, 0.85, 0.82], sm((0.4 - wd) / 0.15));
      return mixc(c, field, sm((u - 0.95) / 0.1));
    },
    trees: {
      n: 650,
      ok(x, z, h, ny, r) {
        if (h < 0.1) return null;
        if (r < 5.2) return ny > 0.7 && Math.random() < 0.85 ? 'b' : null;
        const rd = Math.abs(x - arRiver(z));
        if (rd < 1.0 && rd > 0.45) return Math.random() < 0.5 ? 'b' : null;
        return Math.random() < 0.02 ? 'b' : null;
      },
    },
    fx: [],
  },

  batulao: {
    name: 'Mount Batulao',
    short: 'Batulao',
    cat: 'inactive',
    place: 'Batangas, Philippines',
    height: '811 m',
    facts: ['Worn down into a rugged ridge with many jagged peaks (about a dozen).', 'Its grassy slopes and deep gullies show a very long history of weathering.', 'A popular hiking mountain west of Tagaytay.'],
    view: { az: 0.6, dist: 15, ty: 1.0, el: 0.38 },
    h(x, z) {
      const ca = Math.cos(0.35),
        sa = Math.sin(0.35);
      const s = x * ca + z * sa,
        t = -x * sa + z * ca;
      let ridge = 0.9 * sm((5.2 - Math.abs(s)) / 2.5);
      for (const [ps, ph] of BT_PK) ridge = Math.max(ridge, ph * Math.exp(-((s - ps) * (s - ps)) / 0.18));
      const across = Math.pow(cl(1 - Math.abs(t) / (1.6 + 0.4 * fbm(s * 0.8, 3))), 1.25);
      let v = ridge * across;
      v *= 1 - 0.28 * Math.pow(Math.abs(Math.sin(s * 3.6 + fbm(x, z) * 2)), 2) * sm(Math.abs(t) / 0.5);
      v += 0.22 * ridged(x * 1.4, z * 1.4) * across;
      return smax(v, 0.18 + 0.35 * fbm(x * 0.28 + 4, z * 0.28 + 1), 0.3);
    },
    col(x, z, h, ny) {
      let c = mixc([0.62, 0.6, 0.31], [0.42, 0.56, 0.26], fbm(x * 0.9 + 3, z * 0.9));
      if (ny < 0.68) c = mixc(c, [0.55, 0.52, 0.47], sm((0.68 - ny) / 0.15));
      else if (ny < 0.85 && h < 1.0) c = mixc(c, [0.16, 0.38, 0.17], 0.5 * sm((fbm(x * 2, z * 2) - 0.4) / 0.2));
      if (h < 0.5) c = mixc(c, greens(x, z), 0.5);
      return c;
    },
    trees: {
      n: 320,
      ok(x, z, h, ny) {
        if (h > 1.0 || ny < 0.7) return null;
        return Math.random() < (h < 0.55 ? 0.3 : 0.25) ? 'b' : null;
      },
    },
    fx: [],
  },
};

// ---------------------------------------------------------------------------
// 3D scene
// ---------------------------------------------------------------------------
// The diorama block for these scenes: half width, bottom, how far the
// ground reaches (to fill the corners), and the starting corner view
const BHA = 12,
  BOTA = -7,
  RMAX = 17.2,
  DIO_AZ = 0.7,
  DIO_EL = 0.52;

// The volcano on the home page (see main.ts): one of these volcanoes,
// floating on the page without its table, turning slowly by itself (it can
// also be turned with a finger). Returns a function that removes it.
// focus (optional): how much of the left of the view is taken by text beside
// it, in pixels (see createScene's fitFor)
export function mountActHero(wrap, DEFS, id, mode, focus) {
  let alive = true,
    raf = 0,
    sc = null;
  try {
    sc = createScene(wrap, DEFS, { focus });
    sc.show(id, mode);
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

// hero: the home page's volcano (see mountActHero)
export function createScene(wrap, DEFS = VOLC, hero = false) {
  let W = wrap.clientWidth,
    CH = wrap.clientHeight;
  // (on the home page the page shows through around the volcano)
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: !!hero });
  R.setPixelRatio(Math.min(window.devicePixelRatio, hero ? 1.5 : 2));
  const freeTile = useTile(R);
  R.setSize(W, CH);
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.domElement.style.touchAction = 'none';
  // the rich rendering (see rich.ts; not on the home page, which stays light)
  const lux = canRich(R, hero);
  if (hero) R.domElement.style.filter = 'saturate(0.84)';
  wrap.appendChild(R.domElement);

  // Diorama look: the land sits on a block of the Earth on a white table,
  // seen from a corner through a narrow lens (almost isometric)
  const S = new THREE.Scene();
  S.background = hero ? null : new THREE.Color(0xf3f2ef);
  // (on the home page it is seen close up and a little higher, the block
  // filling the width of the panel; its corners pass the edges as it turns)
  const HERO_EL = 0.68;
  // When text sits beside the view (the home page in landscape), the volcano
  // is centred in the space to the right of it (hero.focus: the text's width
  // in pixels), and seen even closer
  const heroLeft = () => (hero && hero.focus && W && CH ? Math.max(0, Math.min(W * 0.6, hero.focus() || 0)) : 0);
  const fitFor = (az) => {
    if (!hero) return fitDiorama(W && CH ? W / CH : 0.7, 30, BHA, BOTA, 6, az, DIO_EL, goldenLight(az));
    const L = heroLeft(),
      v = fitDiorama(W && CH ? (W - L) / CH : 0.7, 30, BHA, BOTA, 4, az, HERO_EL, goldenLight(az));
    v.D *= L > 0 ? 0.45 : 0.66;
    v.target.set(0, 0.5, 0);
    v.pos
      .set(Math.sin(az) * Math.cos(HERO_EL), Math.sin(HERO_EL), Math.cos(az) * Math.cos(HERO_EL))
      .multiplyScalar(v.D)
      .add(v.target);
    v.L = L;
    return v;
  };
  let VIEW = fitFor(DIO_AZ),
    tyNear = 2,
    lastD = 0;
  // zooming in moves the view up to the volcano; zooming out shows the block
  const tyAt = (d) => {
    const k = Math.min(1, Math.max(0, (d - 10) / Math.max(1, VIEW.D - 10)));
    return tyNear + (VIEW.target.y - tyNear) * k * k * (3 - 2 * k);
  };
  const C = new THREE.PerspectiveCamera(30, W / CH, 0.3, 900);
  C.position.copy(VIEW.pos);
  // the picture is moved right by half the text's width (see fitFor)
  const heroOffset = (L) => {
    C.aspect = (W + L) / CH;
    if (L > 0) C.setViewOffset(W + L, CH, 0, 0, W, CH);
    else C.clearViewOffset();
    C.updateProjectionMatrix();
  };
  if (hero) heroOffset(VIEW.L);
  // everything on the land is cut off at the sides of the block
  R.localClippingEnabled = true;
  const CLIP = [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), BHA),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), BHA),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), BHA),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), BHA),
  ];
  const clip = (m) => {
    m.clippingPlanes = CLIP;
    m.clipShadows = true;
    return m;
  };
  const CT = new OrbitControls(C, R.domElement);
  let idle = 99,
    tween = null;
  CT.enableDamping = true;
  CT.dampingFactor = 0.08;
  CT.target.copy(VIEW.target);
  CT.minDistance = 3;
  CT.maxDistance = VIEW.D * 1.6;
  CT.maxPolarAngle = Math.PI / 2 - 0.03;
  CT.autoRotateSpeed = 0.5;
  CT.rotateSpeed = 0.8;
  CT.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  if (hero) {
    // on the home page it only turns, by itself or with a finger sideways,
    // always seen from the same height
    CT.enableZoom = false;
    CT.enablePan = false;
    CT.autoRotateSpeed = 1.2;
    CT.minPolarAngle = CT.maxPolarAngle = Math.PI / 2 - HERO_EL;
    R.domElement.style.touchAction = 'pan-y';
  }
  CT.addEventListener('start', () => {
    idle = -1e9;
    tween = null;
  });
  CT.addEventListener('end', () => {
    idle = 0;
  });
  // Sideways one-finger swipes on the page spin the model (see main.ts)
  const spinAxis = new THREE.Vector3(0, 1, 0);
  wrap.__spin = (dx) => {
    tween = null;
    const off = C.position.clone().sub(CT.target);
    off.applyAxisAngle(spinAxis, (-2 * Math.PI * dx * CT.rotateSpeed) / (R.domElement.clientHeight || 400));
    C.position.copy(CT.target).add(off);
    idle = 0;
  };

  // Studio lighting for a miniature-model look: soft sky light, a warm key
  // light with crisp shadows, plus a cool fill and a rim light
  const hemi = new THREE.HemisphereLight(0xd6ecf0, 0x3a4a2c, 0.58);
  S.add(hemi);
  const studio = addStudioLights(S, DIO_AZ);
  // the lamp: at the right of the screen (it turns with the view, see relight)
  const dl = new THREE.DirectionalLight(0xffe8c8, 1.35);
  dl.position.copy(goldenLight(DIO_AZ)).multiplyScalar(19);
  dl.castShadow = true;
  dl.shadow.mapSize.set(shadowSize(R), shadowSize(R));
  Object.assign(dl.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 });
  dl.shadow.bias = -0.0006;
  dl.shadow.normalBias = 0.02;
  S.add(dl);
  goldenLamps(dl, hemi, studio);
  const PL = new THREE.PointLight(0xff7a20, 0, 10);
  S.add(PL);
  const PL2 = new THREE.PointLight(0xdfe8ff, 0, 40);
  S.add(PL2);
  let flash = null;
  const G = new THREE.Group();
  S.add(G);
  const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.9, metalness: 0 }, o || {}));

  const deep = new THREE.Mesh(new THREE.PlaneGeometry(BHA * 2, BHA * 2), new THREE.MeshBasicMaterial({ color: 0x0f5f72 }));
  deep.rotation.x = -Math.PI / 2;
  deep.position.y = -0.7;
  G.add(deep);
  // how deep the water is all over the block, for its colour (filled in
  // for each volcano, see show)
  const seaD = seaDepth(BHA, 0.4, () => -0.7);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(BHA * 2, BHA * 2), std(0x1fa2b4, { transparent: true, opacity: 0.62, roughness: 0.25, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2;
  water.receiveShadow = true;
  waterWaves(water, null, seaD);
  G.add(water);

  // Terrain: polar grid, denser near the centre
  const NR = 260,
    NS = 380,
    NV = (NR + 1) * NS;
  const tp = new Float32Array(NV * 3),
    tc = new Float32Array(NV * 3),
    cR = new Float32Array(NV),
    cA = new Float32Array(NV);
  for (let i = 0; i <= NR; i++) {
    const r = RMAX * Math.pow(i / NR, 1.4);
    for (let j = 0; j < NS; j++) {
      const k = i * NS + j,
        a = (j / NS) * Math.PI * 2;
      cR[k] = r;
      cA[k] = a;
      tp[k * 3] = Math.cos(a) * r;
      tp[k * 3 + 2] = Math.sin(a) * r;
    }
  }
  const idx = new Uint32Array(NR * NS * 6);
  let q = 0;
  for (let i = 0; i < NR; i++) {
    for (let j = 0; j < NS; j++) {
      const a = i * NS + j,
        b = i * NS + ((j + 1) % NS),
        c = (i + 1) * NS + j,
        d = (i + 1) * NS + ((j + 1) % NS);
      idx[q++] = a;
      idx[q++] = b;
      idx[q++] = c;
      idx[q++] = b;
      idx[q++] = d;
      idx[q++] = c;
    }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  tg.setIndex(new THREE.BufferAttribute(idx, 1));
  // where lava glows (worked out from the painted colours, see show)
  const tglow = new Float32Array(NV);
  tg.setAttribute('glow', new THREE.BufferAttribute(tglow, 1));
  tg.setAttribute('crack', new THREE.BufferAttribute(new Float32Array(NV * 2), 2));
  const plainGround = clip(applyRockDetail(std(0xffffff, { vertexColors: true, roughness: 0.95 }), R, 0.045, tg)),
    richGround = lux ? clip(groundMat({ glsl: 'varying vec2 vCrack;\nvarying vec2 vCrP;\n', col: '  float crLine = 0.0;\n', lit: '' })) : plainGround,
    terrain = new THREE.Mesh(tg, richGround);
  terrain.castShadow = terrain.receiveShadow = true;
  terrain.frustumCulled = false;
  G.add(terrain);

  // Trees
  function canopyGeo(sd) {
    const g = new THREE.IcosahedronGeometry(0.36, 1);
    const p = g.attributes.position,
      col = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const n = Math.sin(x * 15 + sd) * Math.sin(y * 13 + sd * 2.1) * Math.sin(z * 16 + sd * 3.3);
      const d = 1 + 0.22 * n;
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
    const g = new THREE.ConeGeometry(0.3, 0.9, 14, 3);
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
        sh = 0.6 + 0.45 * (k - 0.92);
      }
      col.push(sh, sh, sh);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  const WHITE = new THREE.Color(1, 1, 1);
  const im = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, clip(mat), n);
    for (let i = 0; i < n; i++) m.setColorAt(i, WHITE);
    m.count = 0;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    G.add(m);
    return m;
  };
  const canM = im(canopyGeo(1.3), std(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.85 }), 1000);
  const pineM = im(pineGeo(), std(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.85 }), 1000);
  const trunkM = im(new THREE.CylinderGeometry(0.04, 0.07, 1, 7), std(0x6e4526), 2000);
  const forest = R.capabilities.isWebGL2 ? new Forest(G, hero ? 260 : 640, clip, hero) : null;
  const LEAF = [0x2d6e30, 0x3a8a3a, 0x245e2c, 0x4d9a40, 0x356f2a, 0x5aa548, 0x1f5528];
  const D = new THREE.Object3D(),
    CL = new THREE.Color();
  function put(m, i, x, y, z, s, sy, c) {
    D.position.set(x, y, z);
    D.rotation.set(0, Math.random() * 6.28, 0);
    D.scale.set(s, sy, s);
    D.updateMatrix();
    m.setMatrixAt(i, D.matrix);
    if (c !== undefined) {
      CL.set(c);
      m.setColorAt(i, CL);
    }
  }

  // Particles (plumes, steam, geysers)
  function tex() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.55, 'rgba(255,255,255,.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  }
  function psys(N, size) {
    const geo = new THREE.BufferGeometry();
    // (spare and finished points wait far below, beyond the camera's view;
    // nearer, they showed through the table as a dot)
    const pos = new Float32Array(N * 3).fill(-1e6),
      col = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: tex(), vertexColors: true, transparent: true, depthWrite: false }));
    pts.frustumCulled = false;
    G.add(pts);
    return {
      N,
      mat: pts.material,
      geo,
      pos,
      col,
      k: 0,
      v: new Float32Array(N * 3),
      age: new Float32Array(N).fill(99),
      L: new Float32Array(N),
      c: new Float32Array(N * 3),
      g: new Uint8Array(N),
      kd: new Float32Array(N),
      um: new Float32Array(N),
      ox: new Float32Array(N),
      oz: new Float32Array(N),
      pe: new Int16Array(N),
      pd: new Float32Array(N),
      ps: new Float32Array(N),
      ol: new Float32Array(N),
      dk: new Uint8Array(N),
    };
  }
  const PB = psys(1200, 1.3),
    PS = psys(1400, 0.45),
    PA = psys(2400, 2.2),
    PF = psys(1800, 0.24);
  // 3D smoke (steam, gas and ash billows) with real shape, light and shadow
  const SP3 = createPuffs(R, G, 380, { ws: 28, hs: 20 });
  // a Plinian eruption column and umbrella cloud (Pinatubo), see createPlinian
  const PLI = createPlinian(R, G, { bound: BHA });
  function emitP(s, x, y, z, vx, vy, vz, L, c, grav, o) {
    const i = s.k;
    s.k = (s.k + 1) % s.N;
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = y;
    s.pos[i * 3 + 2] = z;
    s.v[i * 3] = vx;
    s.v[i * 3 + 1] = vy;
    s.v[i * 3 + 2] = vz;
    s.age[i] = 0;
    s.L[i] = L;
    s.c[i * 3] = c[0];
    s.c[i * 3 + 1] = c[1];
    s.c[i * 3 + 2] = c[2];
    s.g[i] = typeof grav === 'number' ? grav : grav ? 1 : 0;
    o = o || {};
    s.kd[i] = o.kd !== undefined ? o.kd : 0.6;
    s.um[i] = o.um || 0;
    s.ox[i] = o.ox !== undefined ? o.ox : x;
    s.oz[i] = o.oz !== undefined ? o.oz : z;
    s.pe[i] = o.pe !== undefined ? o.pe : -1;
    s.pd[i] = 0;
    s.ps[i] = o.ps || 0;
    s.ol[i] = o.ol || 0;
    s.dk[i] = o.dk ? 1 : 0;
  }
  function updP(s, dt) {
    const P = s.pos;
    for (let i = 0; i < s.N; i++) {
      if (s.age[i] >= s.L[i]) {
        P[i * 3 + 1] = -1e6;
        continue;
      }
      s.age[i] += dt;
      const t = s.age[i] / s.L[i];
      const g = s.g[i];
      if (g === 3) {
        // lava following its downhill path
        const fp = flowPaths[s.pe[i]];
        s.pd[i] += s.ps[i] * dt * (1 - 0.5 * t);
        if (!fp || s.pd[i] >= fp.L) {
          s.age[i] = s.L[i];
          P[i * 3 + 1] = -1e6;
          continue;
        }
        const Q = trackAt(fp, s.pd[i]);
        P[i * 3] = Q.x + Q.nx * s.ol[i];
        P[i * 3 + 1] = Q.y;
        P[i * 3 + 2] = Q.z + Q.nz * s.ol[i];
      } else if (g === 2) {
        // pyroclastic flow racing down the slopes, hugging the ground
        const damp = Math.max(0, 1 - 0.35 * dt);
        s.v[i * 3] *= damp;
        s.v[i * 3 + 2] *= damp;
        P[i * 3] += s.v[i * 3] * dt;
        P[i * 3 + 2] += s.v[i * 3 + 2] * dt;
        P[i * 3 + 1] = Math.max(0, H(P[i * 3], P[i * 3 + 2])) + 0.22 + s.age[i] * 0.12;
      } else {
        if (g === 1) s.v[i * 3 + 1] -= 2.4 * dt;
        else {
          s.v[i * 3 + 1] += (0.15 - s.v[i * 3 + 1]) * s.kd[i] * dt;
          s.v[i * 3] += 0.12 * dt;
          if (s.um[i] && P[i * 3 + 1] > s.um[i]) {
            // ash column spreading out into an umbrella cloud
            const dx = P[i * 3] - s.ox[i],
              dz = P[i * 3 + 2] - s.oz[i],
              dl = Math.hypot(dx, dz) + 0.01;
            s.v[i * 3] += (dx / dl) * 2.2 * dt;
            s.v[i * 3 + 2] += (dz / dl) * 2.2 * dt;
            s.v[i * 3 + 1] *= 1 - 1.5 * dt;
          }
        }
        P[i * 3] += s.v[i * 3] * dt;
        P[i * 3 + 1] += s.v[i * 3 + 1] * dt;
        P[i * 3 + 2] += s.v[i * 3 + 2] * dt;
        if (g === 1 && s.um[i] && s.v[i * 3 + 1] < 0 && P[i * 3 + 1] < s.um[i]) {
          s.age[i] = s.L[i];
          P[i * 3 + 1] = -1e6;
          continue;
        }
      }
      if (s.dk[i]) {
        s.col[i * 3] = s.c[i * 3] * (1 - t * 0.45);
        s.col[i * 3 + 1] = s.c[i * 3 + 1] * (1 - t * 0.85);
        s.col[i * 3 + 2] = s.c[i * 3 + 2] * (1 - t * 0.9);
      } else {
        const f = 1 + t * 0.25;
        s.col[i * 3] = Math.min(1, s.c[i * 3] * f);
        s.col[i * 3 + 1] = Math.min(1, s.c[i * 3 + 1] * f);
        s.col[i * 3 + 2] = Math.min(1, s.c[i * 3 + 2] * f);
      }
    }
    s.geo.attributes.position.needsUpdate = true;
    s.geo.attributes.color.needsUpdate = true;
  }

  const extras = new THREE.Group();
  G.add(extras);
  let cur = null,
    emitters = [],
    updaters = [],
    glow = null,
    T = 0;
  // Irregular summits and craters, so no crater rim, caldera or peak is a
  // perfect circle or a level line. Near the top of each volcano the ground
  // is pushed sideways a little by smooth noise (wobbly outlines), and the
  // crests of rims, ridges and tips rise and dip unevenly (high points and
  // low notches). Each volcano gets a random shape, kept while its modes are
  // switched.
  const WSEED = {},
    WXa = new Float32Array(NV),
    WZa = new Float32Array(NV),
    jag = new Float32Array(NV);
  let wS = 0,
    WX = 0,
    WZ = 0,
    jagOn = false;
  const warp = (x, z) => {
    const m = 0.3 * (1 - sm((Math.hypot(x, z) - 3) / 3));
    WX = x;
    WZ = z;
    if (m > 0.002) {
      WX += 2 * m * (fbm(x * 0.55 + wS, z * 0.55 + 3.1) - 0.5 + 0.25 * (fbm(x * 1.4 + wS + 9, z * 1.4) - 0.5));
      WZ += 2 * m * (fbm(x * 0.55 + wS + 17, z * 0.55 - 5.3) - 0.5 + 0.25 * (fbm(x * 1.4 - wS, z * 1.4 + 11) - 0.5));
    }
  };
  // Unevenness of the ground, so no surface is flat and plain: low swells
  // and hollows, hummocks and small knolls on the lowland and the sea floor.
  // It fades out up the volcano (which has its own ridges and gullies), near
  // the shore and around crater lakes and hot springs (flatList), so no land
  // sinks under the water and no sea floor rises out of it.
  let flatList = [];
  const relief = (x, z, h) => {
    let w;
    if (h > 0.04) w = sm((h - 0.04) / 0.08) * (1 - sm((h - 0.5) / 0.5));
    else if (h < -0.06) w = sm((-0.06 - h) / 0.12);
    else return 0;
    if (w <= 0) return 0;
    for (const f of flatList) w *= sm((Math.hypot(x - f[0], z - f[1]) - f[2]) / 0.8);
    let n = 0.55 * (fbm(x * 0.21 + 31, z * 0.21 - 7) - 0.5) + 0.24 * (fbm(x * 0.6 - 11, z * 0.6 + 23) - 0.5) + 0.06 * (vn(x * 2.2 + 5, z * 2.2 - 3) - 0.5);
    if (h > 0 && n < 0) n *= Math.min(1, (h - 0.04) / 0.2);
    if (h < 0 && n > 0) n *= Math.min(1, (-0.06 - h) / 0.25);
    return n * w;
  };
  const hW = (x, z) => {
    warp(x, z);
    const h = cur.h(WX, WZ, Math.hypot(WX, WZ), Math.atan2(WZ, WX));
    return h + relief(x, z, h);
  };
  const jagAt = (x, z) => {
    if (!jagOn) return 0;
    const i = Math.min(NR, Math.round(NR * Math.pow(Math.min(1, Math.hypot(x, z) / RMAX), 1 / 1.4))),
      j = ((Math.round((Math.atan2(z, x) / (Math.PI * 2)) * NS) % NS) + NS) % NS;
    return jag[i * NS + j];
  };
  const H = (x, z) => hW(x, z) + jagAt(x, z);
  function roughen() {
    let hmax = 0.5;
    for (let k = 0; k < NV; k++) hmax = Math.max(hmax, tp[k * 3 + 1]);
    const J = 0.05 + 0.035 * hmax;
    jag.fill(0);
    for (let i = 2; i < NR - 1; i++) {
      const r = cR[i * NS],
        di = Math.max(1, Math.min(12, Math.round(0.3 / Math.max(1e-3, cR[(i + 1) * NS] - r)))),
        dj = Math.max(1, Math.min(60, Math.round(0.3 / ((r * 2 * Math.PI) / NS)))),
        i0 = Math.max(0, i - di),
        i1 = Math.min(NR, i + di);
      for (let j = 0; j < NS; j++) {
        const k = i * NS + j,
          h = tp[k * 3 + 1],
          hm = sm((h - 0.5 * hmax) / (0.3 * hmax));
        if (hm <= 0) continue;
        // how far this point stands above its neighbours (rims, crests, tips)
        const cv = h - 0.25 * (tp[(i0 * NS + j) * 3 + 1] + tp[(i1 * NS + j) * 3 + 1] + tp[(i * NS + ((j + dj) % NS)) * 3 + 1] + tp[(i * NS + ((j - dj + NS) % NS)) * 3 + 1]),
          ck = sm((cv - 0.03) / 0.12);
        if (ck <= 0) continue;
        const x = tp[k * 3],
          z = tp[k * 3 + 2],
          n = 2 * (fbm(x * 1.6 + wS + 40, z * 1.6 - wS) - 0.5) + 0.6 * (vn(x * 5 + wS, z * 5 + 2) - 0.5);
        jag[k] = J * n * ck * hm;
      }
    }
    for (let k = 0; k < NV; k++) tp[k * 3 + 1] += jag[k];
    jagOn = true;
  }

  // Lava flow paths: follow the steepest way downhill from a vent
  let flowPaths = [];
  function downhill(sx, sz, old, pw) {
    const pts = [];
    let x = sx,
      z = sz,
      dx = 0,
      dz = 0,
      sea = null;
    const e = 0.08;
    for (let i = 0; i < 420; i++) {
      const h = H(x, z);
      pts.push([x, Math.max(h, 0) + 0.045, z]);
      if (h < 0.01) {
        sea = [x, z];
        break;
      }
      const gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
        gz = (H(x, z + e) - H(x, z - e)) / (2 * e),
        gl = Math.hypot(gx, gz);
      const nx = (gl > 1e-4 ? -gx / gl : dx) * 0.6 + dx * 0.4 + (vn(x * 3 + 7, z * 3) - 0.5) * 0.3;
      const nz = (gl > 1e-4 ? -gz / gl : dz) * 0.6 + dz * 0.4 + (vn(x * 3, z * 3 + 7) - 0.5) * 0.3;
      const nl = Math.hypot(nx, nz) || 1;
      dx = nx / nl;
      dz = nz / nl;
      x += dx * 0.07;
      z += dz * 0.07;
      if (Math.abs(x) > BHA || Math.abs(z) > BHA) break;
    }
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    return { p: pts, cum, L: cum[cum.length - 1] || 0.01, sea, old, pw: pw || 0.36 };
  }
  const TQ = { x: 0, y: 0, z: 0, nx: 0, nz: 0 };
  function trackAt(fp, d) {
    let lo = 0,
      hi = fp.cum.length - 1;
    if (hi < 1) {
      const p = fp.p[0];
      TQ.x = p[0];
      TQ.y = p[1];
      TQ.z = p[2];
      TQ.nx = TQ.nz = 0;
      return TQ;
    }
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (fp.cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    const a = fp.p[lo],
      b = fp.p[hi],
      seg = fp.cum[hi] - fp.cum[lo] || 1e-6,
      t = Math.min(1, Math.max(0, (d - fp.cum[lo]) / seg));
    TQ.x = a[0] + (b[0] - a[0]) * t;
    TQ.y = a[1] + (b[1] - a[1]) * t;
    TQ.z = a[2] + (b[2] - a[2]) * t;
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    TQ.nx = -(b[2] - a[2]) / l;
    TQ.nz = (b[0] - a[0]) / l;
    return TQ;
  }
  function nearFlow(x, z) {
    let m = 99;
    for (const fp of flowPaths) {
      for (let j = 0; j < fp.p.length; j += 2) {
        const d = (x - fp.p[j][0]) ** 2 + (z - fp.p[j][2]) ** 2;
        if (d < m) m = d;
      }
    }
    return Math.sqrt(m);
  }
  // Paint lava fields: black rock along each flow, glowing channel while erupting
  function paintFlows(glowOn) {
    for (const fp of flowPaths) {
      const pts = fp.p,
        pw = fp.pw;
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (const p of pts) {
        x0 = Math.min(x0, p[0]);
        x1 = Math.max(x1, p[0]);
        z0 = Math.min(z0, p[2]);
        z1 = Math.max(z1, p[2]);
      }
      x0 -= pw;
      x1 += pw;
      z0 -= pw;
      z1 += pw;
      for (let k = 0; k < NV; k++) {
        const x = tp[k * 3],
          z = tp[k * 3 + 2];
        if (x < x0 || x > x1 || z < z0 || z > z1 || tp[k * 3 + 1] < 0.01) continue;
        let best = 99,
          bi = 0;
        for (let j = 0; j < pts.length; j += 2) {
          const d = (x - pts[j][0]) ** 2 + (z - pts[j][2]) ** 2;
          if (d < best) {
            best = d;
            bi = j;
          }
        }
        const d = Math.sqrt(best);
        if (d > pw) continue;
        let c = [tc[k * 3], tc[k * 3 + 1], tc[k * 3 + 2]];
        c = mixc(c, [0.1, 0.09, 0.1], sm((pw - d) / (pw * 0.5)) * (fp.old ? 0.85 : 1));
        if (glowOn && !fp.old) {
          const along = bi / pts.length;
          c = mixc(c, along < 0.5 ? [1, 0.62, 0.15] : [0.92, 0.3, 0.06], sm((0.13 - d) / 0.07) * (1 - along * 0.4));
        }
        tc[k * 3] = c[0];
        tc[k * 3 + 1] = c[1];
        tc[k * 3 + 2] = c[2];
      }
    }
  }

  function clearExtras() {
    for (const ch of extras.children.slice()) {
      extras.remove(ch);
      ch.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
  }

  // ---------------------------------------------------------------------
  // Diorama: the land sits on a square block of the Earth resting on a
  // white table. Its sides show grass, soil and the rock layers below, and
  // see-through water where the block cuts through the sea.
  // ---------------------------------------------------------------------
  const BN = 120,
    blkSides = [];
  for (const [ax, az, bx, bz, nx, nz] of [
    [-BHA, BHA, BHA, BHA, 0, 1],
    [BHA, BHA, BHA, -BHA, 1, 0],
    [BHA, -BHA, -BHA, -BHA, 0, -1],
    [-BHA, -BHA, -BHA, BHA, -1, 0],
  ]) {
    const rp = new Float32Array((BN + 1) * 6),
      ga = new Float32Array((BN + 1) * 2),
      wp = new Float32Array((BN + 1) * 6),
      wc = new Float32Array((BN + 1) * 6),
      ix = [];
    for (let i = 0; i <= BN; i++) {
      const t = i / BN,
        x = ax + (bx - ax) * t,
        z = az + (bz - az) * t;
      rp.set([x, BOTA, z, x, 0, z], i * 6);
      wp.set([x, 0, z, x, 0, z], i * 6);
      wc.set([0.07, 0.36, 0.45, 0.3, 0.7, 0.78], i * 6);
      if (i < BN) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const rg = new THREE.BufferGeometry(),
      wg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('aG', new THREE.BufferAttribute(ga, 1));
    rg.setIndex(ix);
    wg.setAttribute('position', new THREE.BufferAttribute(wp, 3));
    wg.setAttribute('color', new THREE.BufferAttribute(wc, 3));
    wg.setIndex(ix);
    const rock = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: { uShade: { value: 0.8 }, uBot: { value: BOTA } }, vertexShader: LAND_VERT, fragmentShader: LAND_FRAG, side: THREE.DoubleSide }));
    const sea = new THREE.Mesh(wg, swellSide(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6, roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false }), 0.4, 0.08));
    rock.frustumCulled = sea.frustumCulled = false;
    S.add(rock, sea);
    blkSides.push({ ax, az, bx, bz, nx, nz, rock, rp, ga, wp, rg, wg });
  }
  // fit the top of each side to the ground along the edge of the block
  function fitBlock() {
    for (const b of blkSides) {
      for (let i = 0; i <= BN; i++) {
        const t = i / BN,
          g = Math.max(-0.7, H(b.ax + (b.bx - b.ax) * t, b.az + (b.bz - b.az) * t) + 0.02);
        b.rp[i * 6 + 4] = g;
        b.ga[i * 2] = b.ga[i * 2 + 1] = g;
        b.wp[i * 6 + 1] = Math.min(g, 0);
      }
      b.rg.attributes.position.needsUpdate = true;
      b.rg.attributes.aG.needsUpdate = true;
      b.wg.attributes.position.needsUpdate = true;
      b.wg.computeVertexNormals();
    }
  }
  // (no table under the volcano on the home page)
  const table = hero
    ? { uL: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector2() }, uB: { value: new THREE.Vector2() }, prep() {} }
    : dioramaTable(S, BHA, BOTA, goldenLight(DIO_AZ));
  const rich = lux
    ? createRich({
        R, S, C, CT, dl, hemi, studio,
        half: BHA,
        water: water.material,
        drops: [PF.mat],
        smoke: SP3.mesh.material,
        size: () => [W, CH],
        onStep(q) {
          forest.level(q);
          terrain.material = q.plain ? plainGround : richGround;
        },
        onFail() {
          terrain.material = plainGround;
          PF.mat.blending = THREE.NormalBlending;
          PF.mat.color.setScalar(1);
        },
      })
    : null;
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
    for (const b of blkSides) b.rock.material.uniforms.uShade.value = 0.58 + 0.5 * Math.max(0, (b.nx * L.x + b.nz * L.z) / lh);
  }

  // The finished ground (heights, slopes, and colours before any lava is
  // painted on) of the last few volcanoes shown, so going back to one, or
  // switching its modes, does not work it all out again
  const KEEP = new Map();
  function keep(id) {
    const y = new Float32Array(NV);
    for (let k = 0; k < NV; k++) y[k] = tp[k * 3 + 1];
    KEEP.set(id, { y, jag: jag.slice(), n: tg.attributes.normal.array.slice(), c: tc.slice() });
    if (KEEP.size > 4) KEEP.delete(KEEP.keys().next().value);
  }
  function show(id, mode, keepCam) {
    cur = DEFS[id];
    flatList = typeof cur.flat === 'function' ? cur.flat() : cur.flat || [];
    const fxList = (mode === 'quiet' ? cur.fxQuiet : mode === 'erupt' ? cur.fxErupt : cur.fx) || [];
    // terrain heights with an irregular summit (before the lava flow paths,
    // which follow the ground)
    wS = WSEED[id] ?? (WSEED[id] = Math.random() * 60);
    const kept = KEEP.get(id);
    if (kept) {
      // (now the most recently shown)
      KEEP.delete(id);
      KEEP.set(id, kept);
      for (let k = 0; k < NV; k++) tp[k * 3 + 1] = kept.y[k];
      jag.set(kept.jag);
      jagOn = true;
    } else {
      jagOn = false;
      for (let k = 0; k < NV; k++) {
        tp[k * 3 + 1] = hW(tp[k * 3], tp[k * 3 + 2]);
        WXa[k] = WX;
        WZa[k] = WZ;
      }
      roughen();
    }
    fitBlock();
    flowPaths = [];
    const fxPi = [];
    fxList.forEach((f, i) => {
      if (f.type === 'flow' || f.type === 'oldflow') {
        fxPi[i] = flowPaths.length;
        flowPaths.push(downhill(f.x, f.z, f.type === 'oldflow', f.paint));
      }
    });
    // colours using the surface slope (and the shifted summit)
    // sharp erosion ridges and gullies down the steep slopes
    // (a kept ground has them already, and its slopes and colours too)
    if (!kept) erodeSlopes(tp, cR, cA, NR, NS, 0.45);
    // the water is darker where the ground under it is deeper
    seaD.update(tp, NR, NS, RMAX, 1.4);
    tg.attributes.position.needsUpdate = true;
    if (kept) {
      tg.attributes.normal.array.set(kept.n);
      tg.attributes.normal.needsUpdate = true;
      tc.set(kept.c);
    } else tg.computeVertexNormals();
    const nrm = tg.attributes.normal.array;
    if (!kept) for (let k = 0; k < NV; k++) {
      const x = tp[k * 3],
        z = tp[k * 3 + 2],
        h = tp[k * 3 + 1];
      const wx = WXa[k],
        wz = WZa[k];
      let c = cur.col(wx, wz, h, nrm[k * 3 + 1], Math.hypot(wx, wz), (Math.atan2(wz, wx) + Math.PI * 2) % (Math.PI * 2));
      if (!cur.dry) {
        if (h < 0.02) {
          c = mixc(SAND, [0.5, 0.8, 0.72], sm((0.02 - h) / 0.08));
          c = mixc(c, [0.05, 0.36, 0.45], sm(-h / 0.6));
        } else if (h < 0.07) c = mixc(SAND, c, sm((h - 0.02) / 0.05));
      }
      tc[k * 3] = c[0];
      tc[k * 3 + 1] = c[1];
      tc[k * 3 + 2] = c[2];
    }
    if (!kept) keep(id);
    if (flowPaths.length) paintFlows(mode !== 'quiet');
    // bright orange ground is lava, and gives off light
    for (let k = 0; k < NV; k++) {
      const cr = tc[k * 3],
        cb = tc[k * 3 + 2];
      tglow[k] = sm((cr - 0.55) / 0.35) * sm((cr - 2.6 * cb) / 0.35) * (1 - sm((tc[k * 3 + 1] - 0.82 * cr) / 0.1)) * 0.8;
    }
    tg.attributes.glow.needsUpdate = true;
    cavity(tp, tc, cR, NR, NS, 0.9);
    mottle(tp, tc, 0.35);
    tg.attributes.color.needsUpdate = true;
    if (rich) rich.rest();

    // trees
    let nb = 0,
      np = 0,
      nt = 0;
    const want = cur.trees.n,
      e = 0.06,
      list = [],
      // which broad-leaved trees grow here
      place = cur.place || '',
      broad = /Hawai/.test(place) ? ['mango', 'acacia', 'ohia'] : /Philippines|Indonesia|Tanzania|Africa/.test(place) ? ['mango', 'acacia', 'mango'] : ['mango'];
    for (let t = 0; t < want * 10 && nb + np < want; t++) {
      const x = (Math.random() * 2 - 1) * (BHA - 0.3),
        z = (Math.random() * 2 - 1) * (BHA - 0.3),
        r = Math.hypot(x, z),
        a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
      if (flowPaths.length && nearFlow(x, z) < 0.45) continue;
      const h = H(x, z);
      const gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
        gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
      const ny = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      const kind = cur.trees.ok(x, z, h, ny, r, a);
      if (!kind) continue;
      if (forest) {
        if (list.some((q) => Math.abs(q.x - x) < 0.17 && Math.abs(q.z - z) < 0.17)) continue;
        list.push({ kind: kind === 'p' ? 'pine' : broad[Math.floor(Math.random() * broad.length)], x, y: h, z, s: 0.55 + Math.random() * 0.33 });
        nb++;
        continue;
      }
      const s = 0.75 + Math.random() * 0.5,
        leaf = LEAF[Math.floor(Math.random() * LEAF.length)];
      if (kind === 'p' && np < 1000) {
        put(pineM, np++, x, h + 0.16 * s, z, 0.42 * s, 0.42 * s, leaf);
        put(trunkM, nt++, x, h + 0.03 * s, z, 0.5 * s, 0.08 * s);
      } else if (nb < 1000) {
        put(canM, nb++, x, h + 0.16 * s, z, 0.4 * s, 0.36 * s, leaf);
        put(trunkM, nt++, x, h + 0.05 * s, z, 0.5 * s, 0.12 * s);
      }
    }
    if (forest) {
      forest.set(list);
      nb = 0;
    }
    canM.count = nb;
    pineM.count = np;
    trunkM.count = nt;
    for (const m of [canM, pineM, trunkM]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // effects
    for (const s of [PB, PS, PA, PF]) {
      s.pos.fill(-1e6);
      s.age.fill(99);
    }
    SP3.clear();
    PLI.clear();
    emitters = fxList.map((f, i) => Object.assign({}, f, { y: f.y ?? H(f.x, f.z) + 0.05, acc: 0, t: 0, pi: fxPi[i] }));
    for (const fp of flowPaths) {
      // steam where hot lava pours into the sea
      if (fp.sea && !fp.old) emitters.push({ big: true, x: fp.sea[0], z: fp.sea[1], y: 0.05, rate: 4, vy: [0.5, 0.8], spread: 0.3, life: 6, col: [0.97, 0.97, 0.97], acc: 0, t: 0 });
    }
    const gl = mode === 'quiet' ? null : mode === 'erupt' ? cur.glowErupt || cur.glow : cur.glow;
    glow = gl ? { x: gl.x, z: gl.z, y: gl.y ?? H(gl.x, gl.z) + 0.3, i: gl.i } : null;
    PL.intensity = 0;
    PL2.intensity = 0;
    flash = null;

    // extra models (lakes, hot springs, buildings, clouds)
    clearExtras();
    updaters = [];
    if (cur.extras) {
      const disc = (x, y, z, r, c, op) => {
        const geo = new THREE.CircleGeometry(r, 48);
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, std(c, { transparent: op < 1, opacity: op, roughness: 0.25, metalness: 0.1 }));
        m.position.set(x, y, z);
        m.receiveShadow = true;
        extras.add(m);
      };
      const up = cur.extras({ add: (o) => extras.add(o), disc, H, std, erupting: mode !== 'quiet', nearFlow });
      if (up) updaters.push(up);
    }
    extras.traverse((o) => {
      if (rich && o.material && o.material.emissiveMap) glowing(o.material, 0.7);
      if (o.material && !o.isPoints && !o.isSprite) for (const mm of Array.isArray(o.material) ? o.material : [o.material]) clip(mm);
    });

    // glide the camera to a corner view of the whole block, from this
    // volcano's best side
    if (hero) {
      // (on the home page: straight to this volcano's best side, no glide)
      VIEW = fitFor(cur.view.az);
      tyNear = cur.view.ty;
      C.position.copy(VIEW.pos);
      CT.target.copy(VIEW.target);
      CT.update();
      heroOffset(VIEW.L);
      return;
    }
    if (keepCam) return;
    const v = cur.view;
    VIEW = fitFor(v.az);
    tyNear = v.ty;
    CT.maxDistance = VIEW.D * 1.6;
    tween = { p: VIEW.pos.clone(), t: VIEW.target.clone() };
    idle = 0;
  }

  const ro = new ResizeObserver(() => {
    W = wrap.clientWidth;
    CH = wrap.clientHeight;
    if (!W || !CH) return;
    R.setSize(W, CH);
    if (hero) {
      // (home page, e.g. after turning the phone) fit the volcano again, seen
      // from the same side
      const off = C.position.clone().sub(CT.target);
      VIEW = fitFor(Math.atan2(off.x, off.z));
      CT.target.copy(VIEW.target);
      C.position.copy(VIEW.pos);
      lastD = VIEW.D;
      heroOffset(VIEW.L);
      return;
    }
    C.aspect = W / CH;
    C.updateProjectionMatrix();
  });
  ro.observe(wrap);

  let turn = 0;
  const rr = (a) => a[0] + Math.random() * (a[1] - a[0]);
  return {
    R,
    show,
    frame(dt) {
      T += dt;
      idle += dt;
      if (tween) {
        const k = Math.min(1, dt * 2.5);
        C.position.lerp(tween.p, k);
        CT.target.lerp(tween.t, k);
        if (C.position.distanceTo(tween.p) < 0.05) tween = null;
      }
      CT.autoRotate = !tween && idle > (hero ? 1.5 : 5);
      CT.update();
      const camD = C.position.distanceTo(CT.target);
      if (!tween && lastD > 0 && Math.abs(camD - lastD) > 1e-4) {
        const dy = tyAt(camD) - tyAt(lastD);
        CT.target.y += dy;
        C.position.y += dy;
      }
      lastD = camD;
      relight();
      let plinEm = null;
      for (const em of emitters) {
        if (em.type === 'oldflow') continue;
        if (em.type === 'plinian') {
          plinEm = em;
          continue;
        }
        if (em.geyser && (T + 3) % em.geyser.period > em.geyser.on) continue;
        if (em.type === 'pyro') {
          // bursts of pyroclastic flows sweeping down one side of the volcano
          em.t += dt;
          if (em.t > em.every) {
            em.t = 0;
            const base = em.dirs ? em.dirs[Math.floor(Math.random() * em.dirs.length)] : Math.random() * 6.283;
            for (let i = 0; i < Math.round(em.n * 0.35); i++) {
              const an = base + (Math.random() - 0.5) * em.width,
                sp = rr(em.speed),
                s0 = 0.32 + Math.random() * 0.2;
              SP3.spawn({ x: em.x + Math.cos(an) * em.r0, y: em.y, z: em.z + Math.sin(an) * em.r0, vx: Math.cos(an) * sp, vz: Math.sin(an) * sp, s: 0.2 + Math.random() * 0.1, gr: 0.2, L: rr(em.lifeR), c: [s0 * 1.12, s0, s0 * 0.9], gnd: 0, flat: 0.8, hot: 0.6, lighten: 0.35 });
            }
          }
          continue;
        }
        if (em.type === 'lightning') {
          if (Math.random() < dt * em.rate) flash = { t: 0.1, x: em.x + (Math.random() - 0.5) * em.spread, y: rr(em.yr), z: em.z + (Math.random() - 0.5) * em.spread };
          continue;
        }
        em.acc += em.rate * dt;
        while (em.acc >= 1) {
          em.acc -= 1;
          const an = Math.random() * 6.283,
            sp = Math.random() * em.spread,
            px = em.x + Math.cos(an) * em.spread * 0.5,
            pz = em.z + Math.sin(an) * em.spread * 0.5,
            life = em.life * (0.7 + Math.random() * 0.6);
          if (em.type === 'flow') {
            const fp = flowPaths[em.pi];
            if (!fp) break;
            const spd = rr(em.speed || [0.3, 0.45]);
            emitP(PF, fp.p[0][0], fp.p[0][1], fp.p[0][2], 0, 0, 0, (fp.L / spd) * 1.6, [1, 0.6 + Math.random() * 0.25, 0.12], 3, { pe: em.pi, ps: spd, ol: (Math.random() - 0.5) * (em.width || 0.16), dk: 1 });
          } else if (em.type === 'fountain' || em.type === 'bombs') {
            emitP(PF, px, em.y, pz, Math.cos(an) * sp, rr(em.vy), Math.sin(an) * sp, life, em.col || [1, 0.55 + Math.random() * 0.35, 0.1], 1, { um: em.y - 0.3, dk: 1 });
          } else if (em.type === 'column') {
            // eruption column: dark billows that rise, then spread into an umbrella
            if (Math.random() < 0.4) {
              const s0 = 0.24 + Math.random() * 0.1;
              SP3.spawn({ x: px, y: em.y, z: pz, vx: Math.cos(an) * sp, vy: rr(em.vy), vz: Math.sin(an) * sp, s: em.s ? rr(em.s) : 0.26 + Math.random() * 0.12, gr: em.gr ?? 0.14, L: life, c: [s0 * 1.04, s0, s0 * 0.96], rise: 0.15, kd: em.kd || 0.45, um: em.um, ox: em.x, oz: em.z, hot: 0.5, lighten: 0.7 });
            }
          } else if (em.geyser) {
            emitP(em.big ? PB : PS, px, em.y, pz, Math.cos(an) * sp, rr(em.vy), Math.sin(an) * sp, life, em.col, true);
          } else {
            // steam, gas or ash rising from a vent as soft 3D billows
            const big = !!em.big,
              vy = rr(em.vy);
            SP3.spawn({ x: px, y: em.y, z: pz, vx: Math.cos(an) * sp * 0.6, vy, vz: Math.sin(an) * sp * 0.6, s: big ? 0.14 + Math.random() * 0.06 : 0.05 + Math.random() * 0.025, gr: big ? 0.13 : 0.18, L: life, c: em.col, rise: vy * 0.6, kd: 0.6, lighten: 0.12 });
          }
        }
      }
      updP(PB, dt);
      updP(PS, dt);
      updP(PA, dt);
      updP(PF, dt);
      SP3.update(dt, 0.3, 0, H);
      PLI.update(dt, plinEm, C.position);
      if (flash) {
        // volcanic lightning inside the ash column
        PL2.position.set(flash.x, flash.y, flash.z);
        PL2.intensity = 7;
        flash.t -= dt;
        if (flash.t <= 0) {
          flash = null;
          PL2.intensity = 0;
        }
      }
      for (const u of updaters) u(dt);
      if (glow) {
        PL.position.set(glow.x, glow.y, glow.z);
        PL.intensity = glow.i * (1 + 0.2 * Math.sin(T * 7));
      }
      if (!rich || rich.fresh) table.prep(R, dl);
      trimPuffs(SP3.mesh);
      trimPuffs(PLI.mesh);
      if (forest) forest.update(C.position);
      if (rich) rich.draw(false);
      else {
        // (on the home page the shadows are drawn anew in every third frame)
        R.shadowMap.autoUpdate = false;
        R.shadowMap.needsUpdate = turn++ % 3 === 0;
        R.render(S, C);
      }
      rockWatch(R);
    },
    dispose() {
      ro.disconnect();
      CT.dispose();
      if (rich) rich.dispose();
      S.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((mm) => {
            if (mm.map) mm.map.dispose();
            mm.dispose();
          });
        }
      });
      freeTile();
      R.dispose();
      // free the graphics memory now, not whenever the browser gets round to it
      try {
        R.forceContextLoss();
      } catch (e) {}
      if (R.domElement.parentNode) R.domElement.parentNode.removeChild(R.domElement);
    },
  };
}

// ---------------------------------------------------------------------------
// Page logic
// ---------------------------------------------------------------------------
export function mountActivity(root) {
  const wrap = root.querySelector('#viewer'),
    catBox = root.querySelector('#cats'),
    exBox = root.querySelector('#ex');
  const elCatName = root.querySelector('#catname'),
    elCatDesc = root.querySelector('#catdesc'),
    elSigns = root.querySelector('#catsigns');
  const elName = root.querySelector('#vname'),
    elBadge = root.querySelector('#vbadge'),
    elPlace = root.querySelector('#vplace'),
    elFacts = root.querySelector('#vfacts');
  let cat = 'active',
    vid = 'mayon',
    scene = null,
    raf = 0,
    alive = true;

  function renderCat() {
    const c = CATS[cat];
    catBox.querySelectorAll('.cat-btn').forEach((b) => b.classList.toggle('on', b.dataset.c === cat));
    elCatName.textContent = c.name;
    elCatName.style.color = c.color;
    elCatDesc.textContent = c.desc;
    elSigns.innerHTML = c.signs.map((s) => '<li>' + s + '</li>').join('');
    exBox.innerHTML = c.examples.map((id) => '<button class="ex-chip" data-v="' + id + '">' + VOLC[id].short + '</button>').join('');
  }
  function selectVolcano(id) {
    vid = id;
    const v = VOLC[id],
      c = CATS[v.cat];
    exBox.querySelectorAll('.ex-chip').forEach((b) => b.classList.toggle('on', b.dataset.v === id));
    elName.textContent = v.name;
    elBadge.textContent = c.name.replace(' volcanoes', '');
    elBadge.style.background = c.color;
    elPlace.textContent = v.place + ' · ' + v.height;
    elFacts.innerHTML = v.facts.map((f) => '<li>' + f + '</li>').join('');
    if (scene) scene.show(id);
  }
  const onCat = (e) => {
    const b = e.target.closest('.cat-btn');
    if (!b || b.dataset.c === cat) return;
    cat = b.dataset.c;
    renderCat();
    selectVolcano(CATS[cat].examples[0]);
  };
  const onEx = (e) => {
    const b = e.target.closest('.ex-chip');
    if (b && b.dataset.v !== vid) selectVolcano(b.dataset.v);
  };
  catBox.addEventListener('click', onCat);
  exBox.addEventListener('click', onEx);

  // Touches inside the 3D view only move the camera, never the page
  const stop = (e) => e.preventDefault();
  const blocked = ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'wheel', 'contextmenu'];
  blocked.forEach((ev) => wrap.addEventListener(ev, stop, { passive: false }));

  renderCat();
  try {
    scene = createScene(wrap);
    let last = performance.now();
    const loop = (n) => {
      if (!alive) return;
      const dt = Math.min(0.05, (n - last) / 1000);
      last = n;
      scene.frame(dt);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  } catch (err) {
    console.warn('3D view unavailable', err);
    scene = null;
    wrap.innerHTML = '<div class="viewer-msg">The 3D view needs WebGL, which is not available on this device or browser.</div>';
  }
  selectVolcano(vid);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    catBox.removeEventListener('click', onCat);
    exBox.removeEventListener('click', onEx);
    blocked.forEach((ev) => wrap.removeEventListener(ev, stop));
    if (scene) scene.dispose();
  };
}
