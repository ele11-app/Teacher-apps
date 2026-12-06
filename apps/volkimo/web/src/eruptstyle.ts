// @ts-nocheck
import * as THREE from 'three';
import { createScene, sm, mix, fbm, ridged, gs, mixc, gully, segDist, bowl, paddy } from './activity';

// ---------------------------------------------------------------------------
// Eruption style: effusive vs explosive, with animated 3D models of
// Kilauea, Mauna Loa (effusive) and Pinatubo, Vesuvius (explosive).
// ---------------------------------------------------------------------------

export const STYLES = {
  effusive: {
    name: 'Effusive eruptions',
    color: '#e8641b',
    desc: 'Effusive eruptions are gentle. Lava pours out steadily onto the surface and gas escapes slowly, so the lava can flow a long way and build up broad, shield-shaped volcanoes.',
    signs: ['Hot, runny lava that flows easily', 'Gas escapes gently, so there are few explosions', 'Lava fountains, lava lakes and long rivers of lava', 'Builds wide, gently sloping shield volcanoes'],
    examples: ['kilauea', 'maunaloa'],
  },
  explosive: {
    name: 'Explosive eruptions',
    color: '#5b5f8a',
    desc: 'Explosive eruptions are violent. Gas pressure that has built up inside the magma is released suddenly, blasting huge amounts of ash, gas and volcanic rock into the air.',
    signs: ['Thick, sticky magma that traps gas bubbles', 'Tall ash columns that spread out into giant clouds', 'Pyroclastic flows: fast avalanches of hot ash, gas and rock', 'Usually builds steep, cone-shaped stratovolcanoes'],
    examples: ['pinatubo', 'vesuvius'],
  },
};

// ---------- shape helpers ----------
const kVeg = (x, z) => sm((fbm(x * 0.6 + 4, z * 0.6 + 1) - 0.45) / 0.2) * sm((-x - z + 1) / 4 + 0.3);
const mlXZ = (s, t) => [(s + t) * 0.707, (t - s) * 0.707];
const ML_FISS = [2.4, 2.65, 2.9, 3.15, 3.4, 3.65, 3.9].map((s) => mlXZ(s, 0.05));
const ML_FLOW1 = mlXZ(4.15, 0.18),
  ML_FLOW2 = mlXZ(3.3, 0.22),
  ML_MID = mlXZ(3.15, 0.05);
const PIN_V = [
  [1, 0.15],
  [0.6, 0.8],
  [-1, 0.2],
  [-0.2, -1],
  [0.15, 1],
  [0.75, -0.65],
].map(([dx, dz]) => {
  const l = Math.hypot(dx, dz);
  return [dx / l, dz / l];
});
function pinLahar(x, z) {
  let m = 0;
  for (const [ux, uz] of PIN_V) {
    const e = x * ux + z * uz,
      lat = Math.abs(x * uz - z * ux);
    if (e > 1.6) {
      const w = 0.45 + e * 0.05;
      m = Math.max(m, sm((w - lat) / 0.35) * sm((e - 1.6) / 1));
    }
  }
  return m;
}
const VC = [0.6, 0.7];
const vesSea = (x, z) => -x * 0.8 + z * 0.6 + (fbm(x * 0.3, z * 0.3) - 0.5) * 1.2;
const FOREST = (x, z) => mixc([0.16, 0.42, 0.18], [0.1, 0.3, 0.14], fbm(x * 1.2, z * 1.2));

function lavaLakeTexture(hot) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = hot ? '#ff8a1e' : '#3a2f2c';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = hot ? '#3a2522' : '#221c1b';
  for (let i = 0; i < 60; i++) {
    g.beginPath();
    g.arc(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 12, 0, 7);
    g.fill();
  }
  const tx = new THREE.CanvasTexture(cv);
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.repeat.set(2, 2);
  return tx;
}

export const SVOLC = {
  // ===================== EFFUSIVE =====================
  kilauea: {
    name: 'Kīlauea',
    short: 'Kīlauea',
    cat: 'effusive',
    place: 'Island of Hawaiʻi, United States',
    height: '1,247 m',
    modes: ['Erupting', 'Quiet'],
    facts: [
      'One of the most active volcanoes on Earth, built up from countless runny lava flows.',
      'Since December 2024 it has erupted in repeated episodes of tall lava fountains inside Halemaʻumaʻu crater at its summit.',
      'From 1983 to 2018 lava from its East Rift Zone often flowed all the way to the ocean, adding new land to the coast.',
    ],
    view: { tx: 0.8, tz: 0.8, ty: 1.4, az: 0.7, dist: 18, el: 0.48 },
    h(x, z, r) {
      const u = r / 12;
      let v = 2.3 * Math.pow(Math.max(0, 1 - Math.pow(u, 1.4)), 1.2);
      v += Math.max(0, (-x - z) / 1.414 - 3) * 0.32;
      v += 0.18 * gs(segDist(x, z, 1.4, 0.2, 9, 1.6), 0.7);
      const e = Math.hypot(x / 2.1, z / 1.45);
      if (e < 1.4) v = Math.min(v, 1.95 + (v - 1.95) * sm((e - 0.88) / 0.3));
      const hd = Math.hypot(x + 0.5, z - 0.3);
      if (hd < 1.0) v = Math.min(v, 1.7 + (v - 1.7) * sm((hd - 0.55) / 0.3));
      v += 0.16 * gs(Math.hypot(x + 1.05, z - 0.25), 0.22);
      for (const [px, pz] of [
        [2.4, 0.45],
        [3.3, 0.6],
        [4.3, 0.8],
      ])
        v -= 0.18 * gs(Math.hypot(x - px, z - pz), 0.25);
      const pd = Math.hypot(x - 5.6, z - 1.05);
      v += 0.35 * gs(pd, 0.5) - 0.2 * gs(pd, 0.18);
      v += (fbm(x * 1.2, z * 1.2) - 0.5) * 0.1;
      v = Math.max(v, 0.1 + 0.05 * fbm(x * 0.5, z * 0.5));
      const coast = 6.2 + 0.35 * Math.sin(x * 0.6) - x * 0.28;
      const sea = sm((z - coast) / 1.4);
      return v * (1 - sea) - 0.5 * sea;
    },
    col(x, z, h, ny) {
      const e = Math.hypot(x / 2.1, z / 1.45);
      const rock = mixc([0.2, 0.19, 0.2], [0.34, 0.3, 0.28], fbm(x * 2.2, z * 2.2));
      let c = mixc(rock, mixc([0.2, 0.45, 0.2], [0.32, 0.52, 0.26], fbm(x, z)), kVeg(x, z) * 0.85);
      if (e < 1.1) c = mixc([0.24, 0.23, 0.24], [0.33, 0.31, 0.3], fbm(x * 4, z * 4));
      if (ny < 0.7) c = mixc(c, [0.42, 0.35, 0.3], 0.6);
      return c;
    },
    trees: {
      n: 380,
      ok(x, z, h, ny) {
        if (h < 0.12 || ny < 0.75 || Math.hypot(x / 2.1, z / 1.45) < 1.5) return null;
        return Math.random() < 0.6 * kVeg(x, z) ? 'b' : null;
      },
    },
    fxErupt: [
      { type: 'fountain', x: -0.62, z: 0.12, y: 1.72, rate: 60, vy: [1.9, 2.6], spread: 0.25, life: 1.6 },
      { type: 'fountain', x: -0.55, z: 0.5, y: 1.72, rate: 50, vy: [1.6, 2.2], spread: 0.25, life: 1.5 },
      { big: true, x: -0.55, z: 0.3, y: 2.2, rate: 7, vy: [0.9, 1.3], spread: 0.3, life: 8, col: [0.86, 0.86, 0.88] },
      { type: 'flow', x: 5.6, z: 1.4, rate: 22, speed: [0.35, 0.5], width: 0.22, paint: 0.5 },
      { type: 'oldflow', x: 3.0, z: 0.95, paint: 0.55 },
      { type: 'oldflow', x: 7.2, z: 1.75, paint: 0.5 },
    ],
    fxQuiet: [
      { big: false, x: -0.55, z: 0.3, y: 1.75, rate: 3, vy: [0.4, 0.6], spread: 0.3, life: 5, col: [0.95, 0.95, 0.95] },
      { type: 'oldflow', x: 5.6, z: 1.4, paint: 0.5 },
      { type: 'oldflow', x: 3.0, z: 0.95, paint: 0.55 },
      { type: 'oldflow', x: 7.2, z: 1.75, paint: 0.5 },
    ],
    glowErupt: { x: -0.55, z: 0.3, y: 2.0, i: 2.2 },
    extras({ add, erupting }) {
      const tx = lavaLakeTexture(erupting);
      const mat = new THREE.MeshStandardMaterial({
        map: tx,
        emissive: erupting ? 0xff5a10 : 0x000000,
        emissiveMap: erupting ? tx : null,
        emissiveIntensity: erupting ? 0.9 : 0,
        roughness: 0.6,
      });
      const geo = new THREE.CircleGeometry(0.62, 40);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(-0.5, 1.72, 0.3);
      add(m);
      return erupting
        ? (dt) => {
            tx.offset.x += dt * 0.02;
            tx.offset.y += dt * 0.012;
          }
        : null;
    },
  },

  maunaloa: {
    name: 'Mauna Loa',
    short: 'Mauna Loa',
    cat: 'effusive',
    place: 'Island of Hawaiʻi, United States',
    height: '4,169 m',
    modes: ['2022 eruption', 'Quiet'],
    facts: [
      'The largest active volcano on Earth; it covers about half of the Island of Hawaiʻi.',
      'Its gentle slopes are made of thin, runny lava flows stacked on top of each other: a classic shield volcano.',
      'In 2022, lines of lava fountains ("curtains of fire") opened on its Northeast Rift Zone and sent lava flows toward a major highway.',
    ],
    view: { az: 2.36, dist: 27, ty: 2.6, el: 0.38 },
    h(x, z) {
      const s = x * 0.707 - z * 0.707,
        t = x * 0.707 + z * 0.707;
      const rr = Math.hypot(s / 1.18, t) / 13.2;
      let v = rr < 1 ? 4.3 * Math.pow(1 - Math.pow(rr, 1.5), 1.15) : -0.6 * sm((rr - 1) * 6);
      v += 0.28 * gs(t, 0.9) * sm(1 - Math.abs(s) / 12);
      const e = Math.hypot(s / 2.0, t / 1.1);
      if (e < 1.4) v = Math.min(v, 3.95 + (v - 3.95) * sm((e - 0.85) / 0.35));
      v += (fbm(x * 0.9, z * 0.9) - 0.5) * 0.12;
      return v;
    },
    col(x, z, h, ny, r, a) {
      let c = mixc([0.45, 0.36, 0.3], [0.33, 0.29, 0.28], fbm(x * 1.5, z * 1.5));
      c = mixc(c, [0.16, 0.15, 0.16], sm((gully(a, x, z, 18) - 0.55) / 0.3) * 0.8);
      c = mixc(c, mixc([0.25, 0.5, 0.22], [0.45, 0.55, 0.3], fbm(x, z)), sm((1.5 - h) / 0.9));
      const s = x * 0.707 - z * 0.707,
        t = x * 0.707 + z * 0.707;
      if (Math.hypot(s / 2.0, t / 1.1) < 1.05) c = mixc([0.22, 0.21, 0.22], [0.32, 0.29, 0.28], fbm(x * 4, z * 4));
      if (ny < 0.7) c = mixc(c, [0.42, 0.35, 0.3], 0.5);
      return c;
    },
    trees: {
      n: 400,
      ok(x, z, h, ny) {
        if (h < 0.12 || h > 1.4 || ny < 0.75) return null;
        return Math.random() < 0.45 ? 'b' : null;
      },
    },
    fxErupt: [
      ...ML_FISS.map(([x, z]) => ({ type: 'fountain', x, z, rate: 14, vy: [1.0, 1.4], spread: 0.1, life: 1.2 })),
      { type: 'flow', x: ML_FLOW1[0], z: ML_FLOW1[1], rate: 20, speed: [0.35, 0.5], width: 0.22, paint: 0.5 },
      { type: 'flow', x: ML_FLOW2[0], z: ML_FLOW2[1], rate: 14, speed: [0.3, 0.45], width: 0.18, paint: 0.42 },
      { big: true, x: ML_MID[0], z: ML_MID[1], rate: 6, vy: [0.9, 1.3], spread: 0.6, life: 8, col: [0.86, 0.86, 0.88] },
      { type: 'oldflow', x: mlXZ(-2.5, 0.7)[0], z: mlXZ(-2.5, 0.7)[1], paint: 0.4 },
      { type: 'oldflow', x: mlXZ(0.6, 1.3)[0], z: mlXZ(0.6, 1.3)[1], paint: 0.4 },
    ],
    fxQuiet: [
      { big: false, x: 0, z: 0, rate: 1.5, vy: [0.3, 0.5], spread: 0.6, life: 4, col: [0.95, 0.95, 0.95] },
      { type: 'oldflow', x: ML_FLOW1[0], z: ML_FLOW1[1], paint: 0.45 },
      { type: 'oldflow', x: mlXZ(-2.5, 0.7)[0], z: mlXZ(-2.5, 0.7)[1], paint: 0.4 },
      { type: 'oldflow', x: mlXZ(0.6, 1.3)[0], z: mlXZ(0.6, 1.3)[1], paint: 0.4 },
    ],
    glowErupt: { x: ML_MID[0], z: ML_MID[1], i: 2.0 },
  },

  // ===================== EXPLOSIVE =====================
  pinatubo: {
    name: 'Mount Pinatubo',
    short: 'Pinatubo',
    cat: 'explosive',
    place: 'Zambales, Tarlac and Pampanga, Philippines',
    height: '1,486 m (1,745 m before 1991)',
    modes: ['1991 eruption', 'Today'],
    facts: [
      'Its June 1991 eruption was one of the largest volcanic eruptions of the 20th century.',
      'It blasted ash more than 30 km into the sky, and its gas cooled the whole planet by about 0.5 °C.',
      'Its summit collapsed into a caldera about 2.5 km wide, which is now filled by Lake Pinatubo.',
    ],
    view: { az: 1.2, dist: 24, ty: 3.0, el: 0.3 },
    h(x, z, r) {
      const u = r / 7.5;
      let v = u < 1 ? 3.0 * Math.pow(1 - u, 1.15) : 0;
      v += (ridged(x * 0.55 + 3, z * 0.55) - 0.4) * 1.1 * sm(1 - r / 13) * sm((r - 2) / 2);
      v = Math.max(v, 0.2 + 0.4 * fbm(x * 0.4, z * 0.4));
      v = mix(v, 0.15 + 0.05 * fbm(x, z), sm((x - 8) / 2));
      v -= 0.35 * pinLahar(x, z);
      v = Math.max(v, 0.08);
      return bowl(v, x, z, 0, 0, 1.3, 1.2);
    },
    col(x, z, h, ny, r) {
      const lah = pinLahar(x, z);
      let c = mixc(FOREST(x, z), [0.55, 0.6, 0.32], sm((fbm(x * 0.5 + 3, z * 0.5) - 0.55) / 0.15) * 0.6);
      const bare = sm((3.2 - r) / 1.5);
      c = mixc(c, mixc([0.72, 0.68, 0.6], [0.6, 0.55, 0.48], fbm(x * 3, z * 3)), Math.max(bare, lah * 0.9));
      if (ny < 0.72) c = mixc(c, [0.55, 0.5, 0.44], 0.4);
      if (x > 8) c = mixc(c, paddy(x, z), sm((x - 8) / 1.5));
      return c;
    },
    trees: {
      n: 700,
      ok(x, z, h, ny, r) {
        if (r < 3.2 || ny < 0.72 || h < 0.1 || pinLahar(x, z) > 0.3) return null;
        if (x > 9) return Math.random() < 0.05 ? 'b' : null;
        return Math.random() < 0.7 ? 'b' : null;
      },
    },
    fxErupt: [
      // a Plinian eruption column and umbrella cloud, the same as the Plinian
      // eruption of the Eruption types island (see createPlinian)
      { type: 'plinian', x: 0, z: 0, y: 1.4, h: 7.2, k: 0.75 },
      { type: 'pyro', x: 0, z: 0, y: 1.6, every: 4.5, n: 150, width: 1.6, speed: [1.6, 2.6], r0: 1.0, lifeR: [3, 5] },
      { type: 'bombs', x: 0, z: 0, y: 1.5, rate: 8, vy: [3, 4.5], spread: 1.4, life: 2.5, col: [0.4, 0.22, 0.16] },
      { type: 'lightning', x: 0, z: 0, yr: [4, 9], spread: 3, rate: 0.7 },
    ],
    fxQuiet: [],
    glowErupt: { x: 0, z: 0, y: 1.8, i: 1.5 },
    extras({ disc, erupting }) {
      if (!erupting) disc(0, 1.24, 0, 1.15, 0x56b8b0, 0.92);
    },
  },

  vesuvius: {
    name: 'Mount Vesuvius',
    short: 'Vesuvius',
    cat: 'explosive',
    place: 'Campania, Italy',
    height: '1,281 m',
    modes: ['AD 79 eruption', 'Today'],
    facts: [
      'Its eruption in AD 79 buried the Roman towns of Pompeii and Herculaneum.',
      'That eruption sent a column of ash and pumice about 33 km high. Huge eruptions like it are called "Plinian", after Pliny the Younger, who described it.',
      'Its young cone (Gran Cono) stands inside the broken rim of an older volcano, Mount Somma. It last erupted in 1944.',
    ],
    view: { az: -0.785, dist: 21, ty: 2.2, el: 0.3 },
    h(x, z, r) {
      let v = 1.5 * Math.pow(Math.max(0, 1 - r / 9.5), 1.3);
      const sc = Math.hypot(x - 0.2, z + 0.1),
        sa = Math.atan2(z + 0.1, x - 0.2);
      const arcK = sm((0.15 - Math.sin(sa)) / 0.35);
      const somma = sc < 3.4 ? 1.6 + 1.15 * sm((sc - 2.6) / 0.8) : 2.75 * Math.pow(Math.max(0, 1 - (sc - 3.4) / 5.5), 1.3);
      v = Math.max(v, somma * arcK);
      const cd = Math.hypot(x - VC[0], z - VC[1]);
      const cone = bowl(3.0 * Math.pow(Math.max(0, 1 - cd / 3.4), 1.25), x, z, VC[0], VC[1], 0.5, 2.55);
      v = Math.max(v, cone);
      v += (fbm(x * 1.4, z * 1.4) - 0.5) * 0.1;
      v = Math.max(v, 0.12 + 0.05 * fbm(x * 0.5, z * 0.5));
      const sea = sm((vesSea(x, z) - 6.2) / 1.2);
      return v * (1 - sea) - 0.5 * sea;
    },
    col(x, z, h, ny) {
      const cd = Math.hypot(x - VC[0], z - VC[1]);
      let c = mixc(FOREST(x, z), mixc([0.55, 0.6, 0.32], [0.45, 0.55, 0.28], fbm(x * 3, z * 3)), sm((1.0 - h) / 0.6));
      c = mixc(c, mixc([0.5, 0.38, 0.32], [0.4, 0.35, 0.33], fbm(x * 3, z * 3)), sm((1.9 - cd) / 0.6) * sm((h - 1.7) / 0.3));
      if (h > 1.4 && h < 1.9 && cd > 1.9 && cd < 3.6 && z < 0.4) c = mixc(c, [0.22, 0.21, 0.22], 0.7);
      if (ny < 0.65) c = mixc(c, [0.45, 0.4, 0.36], 0.6);
      return c;
    },
    trees: {
      n: 650,
      ok(x, z, h, ny) {
        if (h < 0.6 || h > 1.9 || ny < 0.7) return null;
        return Math.random() < 0.7 ? 'b' : null;
      },
    },
    fxErupt: [
      { type: 'column', x: VC[0], z: VC[1], y: 2.7, rate: 30, vy: [5.5, 7], spread: 0.35, life: 14, um: 10.5, kd: 0.42 },
      { type: 'pyro', x: VC[0], z: VC[1], y: 2.7, every: 5, n: 150, width: 1.2, speed: [1.6, 2.4], r0: 0.6, lifeR: [3.5, 5.5], dirs: [Math.PI / 2, Math.PI, Math.PI * 0.75] },
      { type: 'bombs', x: VC[0], z: VC[1], y: 2.8, rate: 8, vy: [3, 4.5], spread: 1.3, life: 2.5, col: [0.4, 0.22, 0.16] },
      { type: 'lightning', x: VC[0], z: VC[1], yr: [5, 10], spread: 3, rate: 0.7 },
    ],
    fxQuiet: [
      { big: false, x: VC[0] + 0.2, z: VC[1], y: 2.6, rate: 2, vy: [0.3, 0.5], spread: 0.1, life: 4, col: [0.96, 0.96, 0.96] },
      { type: 'oldflow', x: VC[0] - 0.2, z: VC[1] - 0.75, paint: 0.4 },
    ],
    glowErupt: { x: VC[0], z: VC[1], y: 3.0, i: 1.5 },
    extras({ add, H }) {
      // towns crowding the plains and the coast of the Bay of Naples
      const n = 380;
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), n);
      const D = new THREE.Object3D(),
        CC = new THREE.Color();
      const WALL = [0xf2e6cf, 0xe9d3a8, 0xf5f0e6, 0xd8a47a, 0xe8c48e];
      let k = 0;
      for (let t = 0; t < 6000 && k < n; t++) {
        const r = 4 + Math.random() * 9.5,
          a = Math.random() * 6.283,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        const h = H(x, z);
        if (h < 0.13 || h > 0.85) continue;
        if (Math.random() > 0.15 + 0.7 * sm((vesSea(x, z) - 1.5) / 3)) continue;
        const s = 0.12 + Math.random() * 0.1,
          hh = 0.07 + Math.random() * 0.18;
        D.position.set(x, h + hh / 2 - 0.02, z);
        D.rotation.set(0, Math.random() * 3, 0);
        D.scale.set(s, hh, s * (0.8 + Math.random() * 0.5));
        D.updateMatrix();
        m.setMatrixAt(k, D.matrix);
        CC.set(WALL[Math.floor(Math.random() * WALL.length)]);
        m.setColorAt(k, CC);
        k++;
      }
      m.count = k;
      m.castShadow = m.receiveShadow = true;
      add(m);
    },
  },
};

// ---------------------------------------------------------------------------
// Page logic
// ---------------------------------------------------------------------------
export function mountStyle(root) {
  const wrap = root.querySelector('#viewer'),
    catBox = root.querySelector('#cats'),
    exBox = root.querySelector('#ex'),
    modeBox = root.querySelector('#modes');
  const elCatName = root.querySelector('#catname'),
    elCatDesc = root.querySelector('#catdesc'),
    elSigns = root.querySelector('#catsigns');
  const elName = root.querySelector('#vname'),
    elBadge = root.querySelector('#vbadge'),
    elPlace = root.querySelector('#vplace'),
    elFacts = root.querySelector('#vfacts');
  let cat = 'effusive',
    vid = 'kilauea',
    mode = 'erupt',
    scene = null,
    raf = 0,
    alive = true;

  function renderCat() {
    const c = STYLES[cat];
    catBox.querySelectorAll('.cat-btn').forEach((b) => b.classList.toggle('on', b.dataset.c === cat));
    elCatName.textContent = c.name;
    elCatName.style.color = c.color;
    elCatDesc.textContent = c.desc;
    elSigns.innerHTML = c.signs.map((s) => '<li>' + s + '</li>').join('');
    exBox.innerHTML = c.examples.map((id) => '<button class="ex-chip" data-v="' + id + '">' + SVOLC[id].short + '</button>').join('');
  }
  function renderModes() {
    const v = SVOLC[vid];
    modeBox.innerHTML =
      '<button class="cat-btn mode-btn' + (mode === 'erupt' ? ' on' : '') + '" data-m="erupt">' + v.modes[0] + '</button>' +
      '<button class="cat-btn mode-btn' + (mode === 'quiet' ? ' on' : '') + '" data-m="quiet">' + v.modes[1] + '</button>';
  }
  function selectVolcano(id) {
    vid = id;
    mode = 'erupt';
    const v = SVOLC[id],
      c = STYLES[v.cat];
    exBox.querySelectorAll('.ex-chip').forEach((b) => b.classList.toggle('on', b.dataset.v === id));
    renderModes();
    elName.textContent = v.name;
    elBadge.textContent = v.cat === 'effusive' ? 'Effusive' : 'Explosive';
    elBadge.style.background = c.color;
    elPlace.textContent = v.place + ' · ' + v.height;
    elFacts.innerHTML = v.facts.map((f) => '<li>' + f + '</li>').join('');
    if (scene) scene.show(id, mode);
  }
  const onCat = (e) => {
    const b = e.target.closest('.cat-btn');
    if (!b || b.dataset.c === cat) return;
    cat = b.dataset.c;
    renderCat();
    selectVolcano(STYLES[cat].examples[0]);
  };
  const onEx = (e) => {
    const b = e.target.closest('.ex-chip');
    if (b && b.dataset.v !== vid) selectVolcano(b.dataset.v);
  };
  const onMode = (e) => {
    const b = e.target.closest('.mode-btn');
    if (!b || b.dataset.m === mode) return;
    mode = b.dataset.m;
    renderModes();
    if (scene) scene.show(vid, mode, true);
  };
  catBox.addEventListener('click', onCat);
  exBox.addEventListener('click', onEx);
  modeBox.addEventListener('click', onMode);

  // Touches inside the 3D view only move the camera, never the page
  const stop = (e) => e.preventDefault();
  const blocked = ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'wheel', 'contextmenu'];
  blocked.forEach((ev) => wrap.addEventListener(ev, stop, { passive: false }));

  renderCat();
  try {
    scene = createScene(wrap, SVOLC);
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
    modeBox.removeEventListener('click', onMode);
    blocked.forEach((ev) => wrap.removeEventListener(ev, stop));
    if (scene) scene.dispose();
  };
}
