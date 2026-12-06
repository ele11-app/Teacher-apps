// @ts-nocheck
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import landTopo from 'world-atlas/land-50m.json';

// ---------------------------------------------------------------------------
// Lesson content: Location of volcanoes
// ---------------------------------------------------------------------------
export const LOC = {
  boundary: {
    name: 'Tectonic plate boundaries',
    color: '#e8641b',
    desc: 'Volcanoes are commonly found along tectonic plate boundaries, where plates interact, creating conditions for volcanic activity. Subduction zones, like the Ring of Fire in the Pacific Ocean, produce highly active volcanoes such as Mount Fuji in Japan.',
    examples: ['fuji', 'mayon', 'taal', 'pinatubo'],
    view: [-172, 14, 3.3],
  },
  hotspot: {
    name: 'Hot spots',
    color: '#d6336c',
    desc: 'Volcanoes also occur in hot spots, where magma rises forming volcanoes such as Mauna Loa and Kīlauea in Hawaii.',
    examples: ['maunaloa', 'kilauea'],
    view: [-165, 24, 2.6],
  },
};

export const PLACES = {
  fuji: {
    name: 'Mount Fuji',
    short: 'Mount Fuji',
    lon: 138.73,
    lat: 35.36,
    loc: 'boundary',
    place: 'Honshu, Japan · 3,776 m',
    facts: [
      'Lies on the Ring of Fire, where ocean plates sink beneath Japan at subduction zones.',
      'Japan’s highest mountain. It last erupted in 1707.',
    ],
  },
  mayon: {
    name: 'Mayon Volcano',
    short: 'Mayon',
    lon: 123.69,
    lat: 13.26,
    loc: 'boundary',
    place: 'Albay, Philippines · 2,463 m',
    facts: [
      'Lies on the Ring of Fire. The Philippine Sea Plate sinks beneath the Philippines at the Philippine Trench, east of the islands.',
      'The most active volcano in the Philippines.',
    ],
  },
  taal: {
    name: 'Taal Volcano',
    short: 'Taal',
    lon: 120.99,
    lat: 14.0,
    loc: 'boundary',
    place: 'Batangas, Philippines · 311 m',
    facts: [
      'Lies on the Ring of Fire, linked to the plate sinking at the Manila Trench, west of Luzon.',
      'Its 2020 eruption began as a phreatic (steam-driven) eruption.',
    ],
  },
  pinatubo: {
    name: 'Mount Pinatubo',
    short: 'Pinatubo',
    lon: 120.35,
    lat: 15.13,
    loc: 'boundary',
    place: 'Zambales, Philippines · 1,486 m',
    facts: [
      'Lies on the Ring of Fire, formed by the plate sinking at the Manila Trench, west of Luzon.',
      'Its 1991 eruption was the second-largest of the 20th century.',
    ],
  },
  maunaloa: {
    name: 'Mauna Loa',
    short: 'Mauna Loa',
    lon: -155.6,
    lat: 19.48,
    loc: 'hotspot',
    place: 'Island of Hawaiʻi, USA · 4,169 m',
    facts: [
      'Formed over the Hawaiian hot spot, in the middle of the Pacific Plate and far from any plate boundary.',
      'The largest active volcano on Earth.',
    ],
  },
  kilauea: {
    name: 'Kīlauea',
    short: 'Kīlauea',
    lon: -155.29,
    lat: 19.41,
    loc: 'hotspot',
    place: 'Island of Hawaiʻi, USA · 1,247 m',
    facts: [
      'Sits over the Hawaiian hot spot, where magma rises from deep inside the Earth.',
      'One of the most active volcanoes in the world.',
    ],
  },
};

export const LAYERS = [
  { id: 'bounds', name: 'Plate boundaries' },
  { id: 'rof', name: 'Ring of Fire' },
  { id: 'volc', name: 'Volcanoes' },
  { id: 'hot', name: 'Hot spots' },
];

// Simplified plate boundaries as [lon, lat] lines. rof = subduction zones of
// the Pacific Ring of Fire.
const BOUNDS = [
  // Ring of Fire (subduction zones)
  { rof: 1, pts: [[-148, 58.5], [-152, 57.2], [-156, 55.8], [-160, 54.6], [-164, 53.4], [-168, 52.2], [-172, 51.4], [-176, 51.0], [180, 50.9], [176, 51.3], [172, 52.2], [168, 53.4], [164.5, 55.0]] },
  { rof: 1, pts: [[164.5, 55.0], [162.5, 53.5], [160.5, 51.5], [157.5, 49.5], [154, 47.2], [150.5, 44.8], [147, 42.5], [144.6, 40.5], [144.2, 38], [142.7, 35.8], [142.2, 33.5], [142.2, 30.5], [142.8, 27.5], [143.5, 24.5], [145, 21], [146.7, 17.5], [147, 14.5], [145.5, 12], [142.7, 11.2], [139.5, 10.5], [138.3, 8.7], [137.5, 7], [136, 3.5], [134.5, 0.3]] },
  { rof: 1, pts: [[138.6, 34.6], [136, 33.2], [133.5, 32.4], [132, 31], [131, 29.5], [129.5, 27.8], [128, 26.2], [126.5, 24.8], [124, 23.9], [122.5, 23.4]] },
  { rof: 1, pts: [[120.6, 22.2], [120, 20.5], [119.3, 18.5], [119.2, 16.5], [119.6, 14.8], [120.3, 13.3]] },
  { rof: 1, pts: [[125.2, 14.6], [126.2, 12.5], [126.6, 10.5], [126.9, 8.5], [127, 6.5], [126.9, 4.5], [127.5, 2.5]] },
  { rof: 1, pts: [[93.8, 14], [93, 11], [92.6, 8], [93.5, 5.5], [95, 3.2], [96.8, 1.2], [98.6, -1.5], [100.6, -4], [103, -6.3], [105.5, -8.2], [108.5, -9.6], [111.5, -10.3], [115, -10.8], [118.5, -11.1], [122, -11.2], [125.5, -10.6], [128.5, -9.6], [131.2, -8.2], [132.5, -6.5], [132.3, -5], [131, -4]] },
  { rof: 1, pts: [[134.5, 0.3], [137, -0.5], [139.5, -1.3], [142, -2.3], [144.5, -3.2], [147.5, -6.3], [150, -6.9], [152.5, -6.4], [154.5, -6.8], [156.5, -8.2], [158.5, -9.6], [161, -10.9]] },
  { rof: 1, pts: [[161, -10.9], [165.6, -10.8], [166.2, -13], [166.8, -15.3], [167.7, -17.6], [168.8, -19.8], [170.3, -21.8], [171.5, -22.6]] },
  { rof: 1, pts: [[-173, -15.2], [-172.9, -17.5], [-173.4, -19.8], [-174.3, -22], [-175.3, -24.5], [-176.3, -27], [-177.2, -30], [-178.1, -33], [-179, -35.5], [180, -37.3], [178.9, -39], [177.6, -40.8], [176, -42.2]] },
  { rof: 1, pts: [[166.5, -45.8], [165.5, -47.5], [164.8, -49.5]] },
  { rof: 1, pts: [[-126.8, 50.3], [-126.2, 48.5], [-125.3, 46], [-124.9, 43.5], [-124.6, 40.6]] },
  { rof: 1, pts: [[-105.6, 21.2], [-104.6, 19], [-102.5, 17.6], [-99.5, 16.3], [-96.5, 15.3], [-94, 14.6], [-92, 13.6], [-90, 12.8], [-88, 12], [-86.5, 10.8], [-85.4, 9.5], [-84, 8.2], [-82.8, 7.5]] },
  { rof: 1, pts: [[-78.6, 6], [-79.2, 3.5], [-80, 1], [-81.6, -2], [-82, -4.5], [-81.2, -7.5], [-79.9, -10], [-78.6, -12.5], [-76.6, -15], [-72.9, -17.6], [-71.6, -20], [-71.3, -23], [-71.6, -26], [-72.1, -29], [-72.7, -32], [-73.6, -35], [-74.6, -38], [-75.1, -41], [-75.8, -44], [-76.3, -46.5]] },
  // Other plate boundaries (ridges, faults and collision zones)
  { pts: [[125, 78.5], [80, 85.5], [20, 85], [-3, 80.5], [3, 74], [-8, 71.2], [-14, 67.5], [-18, 65], [-23, 63], [-29, 60], [-33, 56], [-35, 52.5], [-30, 48.5], [-28.5, 44], [-29, 39.5], [-33, 36], [-37, 33], [-41, 28], [-44.5, 23], [-45.5, 18], [-45, 14], [-40, 10], [-33, 7], [-27, 3], [-18, 0.5], [-14, -2], [-13, -6], [-13.5, -12], [-14, -18], [-13, -24], [-13.5, -30], [-15.5, -36], [-16, -42], [-11, -49], [-4, -53], [5, -54.5]] },
  { pts: [[5, -54.5], [15, -53], [25, -48], [33, -44.5], [42, -40], [52, -33], [60, -29], [67, -25.5], [70, -25.5]] },
  { pts: [[70, -25.5], [67.5, -21], [66, -15], [67, -10], [66.5, -3], [63, 2.5], [58.5, 8], [57, 13.2], [52, 14], [46, 12.5], [43.5, 12.5], [41.5, 15], [39, 19], [36.5, 23.5], [34.5, 27.5], [34.6, 29.5], [35.5, 31.5], [36, 34], [36.5, 36.5]] },
  { pts: [[70, -25.5], [76, -31], [79, -37], [86, -42], [95, -45], [105, -48.5], [115, -49.5], [125, -50], [135, -51.5], [145, -56], [152, -60], [160, -62], [170, -63.5], [180, -64.5], [-170, -65], [-158, -63], [-148, -58], [-136, -55.5], [-124, -54], [-117, -50], [-114, -45], [-112, -38], [-111.5, -32]] },
  { pts: [[-111.5, -32], [-112.5, -26], [-113, -20], [-112.5, -14], [-110.5, -8], [-105, -4], [-103, 0], [-102.5, 4], [-103.5, 9], [-104.5, 13], [-107, 17], [-108.6, 20.5], [-109.5, 23], [-111.5, 26.5], [-113.5, 29.5], [-115, 31.7], [-116, 33.2], [-117.5, 34.2], [-120.5, 35.8], [-122.5, 37.6], [-124.3, 40.3], [-127.5, 40.4], [-129.5, 44.5], [-130, 46.5], [-129, 48.5], [-130.5, 50.5], [-132.5, 53], [-135.5, 56.5], [-138.5, 58.5], [-142, 59.8], [-145, 60], [-148, 58.5]] },
  { pts: [[-102.5, 2.2], [-98, 2.3], [-92, 2], [-86, 1.8], [-83.5, 5], [-82.8, 7.5]] },
  { pts: [[-112, -36], [-100, -36.5], [-90, -38.5], [-82, -42], [-76.3, -46.5]] },
  { pts: [[-28.8, 39.2], [-20, 37.2], [-14, 36.5], [-10, 36.3], [-3, 36], [4, 36.8], [10, 37.6], [15, 37.5], [19, 39], [21, 37.2], [25, 34.8], [29, 35.4], [33, 35.2], [36, 36.3], [40, 37.5], [44, 38], [47, 35.5], [50, 32], [54, 28.2], [57.5, 25.8], [62, 25.2], [66.5, 25.4], [68, 28], [70.5, 32], [73.5, 34.6], [77, 34], [80, 30.8], [84, 28.5], [88, 27], [92, 27], [95.5, 28], [97, 26], [95.5, 22], [94.5, 18.5], [93.8, 14]] },
  { pts: [[57, 13.2], [60, 17], [62, 22], [64, 24.5], [66.5, 25.4]] },
  { pts: [[41.5, 11.5], [39.5, 8], [38, 5], [36.5, 2], [36, -2], [35.5, -6], [34, -9], [34.5, -13], [35, -16]] },
  { pts: [[-88, 15.6], [-84, 16.8], [-80, 19], [-75, 19.8], [-71, 19.9], [-66, 19.3], [-62.5, 18.3], [-60.2, 16], [-59.5, 13.5], [-60.5, 11.5], [-64.5, 10.8], [-69, 11.6], [-73, 11], [-76.5, 9.2], [-78.5, 8], [-82.8, 7.5]] },
  { pts: [[-65, -54.8], [-55, -53.5], [-45, -53.5], [-38, -54], [-30, -54.5], [-26.2, -56], [-25.6, -58.5], [-27, -60.5], [-33, -60.8], [-45, -60.5], [-55, -61], [-62, -61]] },
  { pts: [[176, -42.2], [172.5, -42.8], [170, -43.8], [167.5, -45.2], [166.5, -45.8]] },
  { pts: [[164.8, -49.5], [161.5, -53], [159, -57], [158.5, -60], [160, -62]] },
  { pts: [[171.5, -22.6], [174, -21], [177, -16.5], [-178, -15], [-173, -15.2]] },
];

// Volcanoes on the Ring of Fire
const RING = [
  [-152.74, 60.49], [-153.43, 59.36], [-155.16, 58.27], [-161.89, 55.42], [-163.97, 54.76], [-168.13, 53.43], [-169.94, 52.82], [-175.51, 51.93], [-177.6, 51.8], [177.6, 52.1],
  [160.64, 56.06], [161.36, 56.65], [158.83, 53.26], [156.87, 51.31], [152.25, 47.77], [148.85, 45.39],
  [141.29, 42.69], [140.84, 42.54], [142.68, 43.42], [140.44, 38.14], [138.52, 36.4], [137.48, 35.89], [139.4, 34.73], [131.1, 32.88], [130.3, 32.76], [130.66, 31.58], [130.22, 30.44], [129.71, 29.64],
  [140.31, 30.48], [141.29, 24.75], [145.67, 16.35], [145.8, 18.13], [144.89, 20.53],
  [121.94, 19.52], [122.2, 19.08], [124.05, 12.77], [123.13, 10.41], [124.67, 9.2], [125.27, 6.99],
  [98.39, 3.17], [98.83, 2.58], [101.26, -1.7], [105.42, -6.1], [107.73, -7.32], [110.44, -7.54], [112.31, -7.93], [112.95, -7.94], [112.92, -8.11], [114.24, -8.06], [115.51, -8.34], [116.46, -8.42], [118.0, -8.25], [121.82, -8.77], [124.79, 1.36], [127.33, 0.8], [125.4, 2.78], [129.87, -4.52],
  [145.04, -4.08], [152.2, -4.27], [148.15, -8.95], [155.2, -6.14], [151.33, -5.05], [145.96, -4.65],
  [169.45, -19.53], [168.12, -16.25], [167.83, -15.4],
  [-175.39, -20.55], [-177.92, -29.27], [-174.37, -18.99], [-175.07, -19.75],
  [175.57, -39.28], [174.06, -39.3], [177.18, -37.52], [175.64, -39.13], [176.5, -38.23],
  [-122.18, 46.2], [-121.76, 46.85], [-121.7, 45.37], [-122.19, 41.41], [-121.5, 40.49], [-121.81, 48.78], [-121.77, 44.1], [-122.1, 42.93],
  [-98.62, 19.02], [-103.62, 19.51], [-97.27, 19.03], [-102.25, 19.49], [-93.23, 17.36],
  [-91.55, 14.76], [-90.88, 14.47], [-90.6, 14.38], [-89.63, 13.81], [-88.27, 13.43], [-87.0, 12.7], [-86.16, 11.98], [-84.7, 10.46], [-83.85, 9.98],
  [-75.32, 4.89], [-77.37, 1.22], [-78.44, -0.68], [-78.44, -1.47], [-78.34, -2.0], [-78.8, -1.47], [-71.41, -16.29], [-70.9, -16.36], [-69.14, -18.17], [-67.73, -23.37], [-68.54, -27.11], [-70.57, -35.24], [-71.93, -39.42], [-71.73, -38.69], [-72.61, -41.33], [-72.65, -42.83], [-72.49, -41.1], [-72.12, -40.59], [-72.97, -45.9],
];
// Volcanoes at other plate boundaries
const OTHER = [
  [15.0, 37.75], [14.43, 40.82], [15.21, 38.79], [25.4, 36.4], [37.36, -3.07], [29.25, -1.52], [40.67, 13.6], [35.9, -2.76], [-19.7, 63.98], [-62.18, 16.72], [-61.17, 14.81], [44.3, 39.7], [52.11, 35.95], [-28.4, 38.47],
];
// Hot spots: Hawaii, Yellowstone, Galápagos, Iceland, Réunion
const HOT = [[-155.4, 19.45], [-110.67, 44.43], [-91.13, -0.37], [-17.5, 64.6], [55.71, -21.24]];
// Hawaiian–Emperor chain, youngest (Hawaiʻi) to oldest
const CHAIN = [
  [-155.5, 19.6], [-156.3, 20.8], [-157.0, 21.1], [-158.0, 21.5], [-159.5, 22.05], [-161.9, 23.06], [-164.7, 23.58], [-166.2, 23.8], [-168.0, 25.0], [-170.6, 25.4], [-171.7, 25.8], [-174.0, 26.06], [-175.8, 27.85], [-177.37, 28.2], [-178.3, 28.4], [179.5, 29.6], [176, 30.8], [172.3, 32.1], [171.6, 35.3], [171, 38.8], [170.6, 41.1], [170.3, 44.6], [168.5, 48], [167.5, 51], [164.5, 53],
];

const cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const sm = (t) => t * t * (3 - 2 * t);
const D2R = Math.PI / 180;
// Same mapping as three.js sphere UVs, so markers line up with the texture
function ll2v(lon, lat, r) {
  const a = lon * D2R,
    b = lat * D2R;
  return new THREE.Vector3(r * Math.cos(b) * Math.cos(a), r * Math.sin(b), -r * Math.cos(b) * Math.sin(a));
}

// The earth map is drawn once and reused
let EARTH_CANVAS = null;
function earthCanvas() {
  if (EARTH_CANVAS) return EARTH_CANVAS;
  const TW = 2048,
    TH = 1024;
  const cv = document.createElement('canvas');
  cv.width = TW;
  cv.height = TH;
  const x = cv.getContext('2d');
  const proj = geoEquirectangular()
    .scale(TW / (2 * Math.PI))
    .translate([TW / 2, TH / 2])
    .precision(0.2);
  const path = geoPath(proj, x);
  const land = feature(landTopo, landTopo.objects.land);
  const og = x.createLinearGradient(0, 0, 0, TH);
  og.addColorStop(0, '#2a6a8c');
  og.addColorStop(0.5, '#2f87a6');
  og.addColorStop(1, '#2a6a8c');
  x.fillStyle = og;
  x.fillRect(0, 0, TW, TH);
  x.beginPath();
  path(geoGraticule10());
  x.strokeStyle = 'rgba(255,255,255,0.07)';
  x.lineWidth = 1;
  x.stroke();
  // shallow water along the coasts
  x.lineJoin = 'round';
  x.beginPath();
  path(land);
  x.strokeStyle = 'rgba(110,200,212,0.28)';
  x.lineWidth = 10;
  x.stroke();
  x.strokeStyle = 'rgba(140,215,222,0.4)';
  x.lineWidth = 4;
  x.stroke();
  // land, coloured by latitude (ice, forest, desert, rainforest)
  x.save();
  x.beginPath();
  path(land);
  x.clip();
  const lg = x.createLinearGradient(0, 0, 0, TH);
  [
    [90, '#f3f5f4'],
    [72, '#e7ece8'],
    [62, '#9fb98a'],
    [50, '#79a865'],
    [38, '#a9b46f'],
    [28, '#d9c38a'],
    [18, '#b9b26e'],
    [8, '#5f9b52'],
    [0, '#4e9049'],
    [-10, '#69a058'],
    [-22, '#cfb57e'],
    [-32, '#a8b072'],
    [-46, '#86aa6c'],
    [-58, '#c9d6c8'],
    [-64, '#eef2f0'],
    [-90, '#f3f5f4'],
  ].forEach(([lat, c]) => lg.addColorStop((90 - lat) / 180, c));
  x.fillStyle = lg;
  x.fillRect(0, 0, TW, TH);
  for (let i = 0; i < 9000; i++) {
    x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.07)';
    x.fillRect(Math.random() * TW, Math.random() * TH, 3, 3);
  }
  x.restore();
  x.beginPath();
  path(land);
  x.strokeStyle = 'rgba(38,66,48,0.55)';
  x.lineWidth = 1.2;
  x.stroke();
  EARTH_CANVAS = cv;
  return cv;
}

function roundRect(x, X, Y, w, h, r) {
  x.beginPath();
  x.moveTo(X + r, Y);
  x.lineTo(X + w - r, Y);
  x.arcTo(X + w, Y, X + w, Y + r, r);
  x.lineTo(X + w, Y + h - r);
  x.arcTo(X + w, Y + h, X + w - r, Y + h, r);
  x.lineTo(X + r, Y + h);
  x.arcTo(X, Y + h, X, Y + h - r, r);
  x.lineTo(X, Y + r);
  x.arcTo(X, Y, X + r, Y, r);
  x.closePath();
}

// ---------------------------------------------------------------------------
// 3D globe
// ---------------------------------------------------------------------------
function createGlobe(wrap, onPick) {
  let W = wrap.clientWidth || 360,
    H = wrap.clientHeight || 420;
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  R.setSize(W, H);
  R.setClearColor(0x000000, 0);
  R.domElement.style.touchAction = 'none';
  wrap.appendChild(R.domElement);
  const S = new THREE.Scene();
  const C = new THREE.PerspectiveCamera(40, W / H, 0.05, 200);
  C.position.copy(ll2v(LOC.boundary.view[0], LOC.boundary.view[1], LOC.boundary.view[2]));
  S.add(C);
  const CT = new OrbitControls(C, R.domElement);
  CT.enablePan = false;
  CT.enableDamping = true;
  CT.dampingFactor = 0.08;
  CT.minDistance = 1.35;
  CT.maxDistance = 6;
  CT.zoomSpeed = 0.8;
  CT.autoRotateSpeed = 0.5;
  CT.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  S.add(new THREE.AmbientLight(0xffffff, 0.62));
  const sun = new THREE.DirectionalLight(0xffffff, 0.7);
  sun.position.set(-1.5, 2, 3);
  C.add(sun);
  const aniso = R.capabilities.getMaxAnisotropy();

  // Earth
  const earthTex = new THREE.CanvasTexture(earthCanvas());
  earthTex.anisotropy = aniso;
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.MeshStandardMaterial({ map: earthTex, roughness: 0.92, metalness: 0 }));
  S.add(earth);
  // Atmosphere glow
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 64, 48),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ float i = pow(max(0.0, 0.68 - dot(vN, vec3(0.0, 0.0, 1.0))), 2.2); gl_FragColor = vec4(0.45, 0.78, 1.0, 1.0) * i; }',
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
  );
  S.add(atmo);
  // Stars
  {
    const n = 700,
      p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(60);
      p.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    S.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.7 })));
  }

  // Plate boundaries and the Ring of Fire, drawn on a see-through layer
  const OW = 2048,
    OH = 1024;
  const ocv = document.createElement('canvas');
  ocv.width = OW;
  ocv.height = OH;
  const ox = ocv.getContext('2d');
  const otex = new THREE.CanvasTexture(ocv);
  otex.anisotropy = aniso;
  const overlay = new THREE.Mesh(new THREE.SphereGeometry(1.003, 128, 96), new THREE.MeshBasicMaterial({ map: otex, transparent: true, depthWrite: false }));
  S.add(overlay);
  const px = (lon) => ((lon + 180) / 360) * OW,
    py = (lat) => ((90 - lat) / 180) * OH;
  function strokeLine(pts) {
    // unwrap across the 180° line, then draw three copies side by side
    const u = [];
    let prev = null;
    for (const [lo, la] of pts) {
      let l = lo;
      if (prev !== null) {
        while (l - prev > 180) l -= 360;
        while (l - prev < -180) l += 360;
      }
      u.push([l, la]);
      prev = l;
    }
    for (const off of [-OW, 0, OW]) {
      ox.beginPath();
      u.forEach(([lo, la], i) => (i ? ox.lineTo(px(lo) + off, py(la)) : ox.moveTo(px(lo) + off, py(la))));
      ox.stroke();
    }
  }
  let layers = { bounds: true, rof: true, volc: true, hot: true };
  function drawOverlay() {
    ox.clearRect(0, 0, OW, OH);
    ox.lineJoin = 'round';
    ox.lineCap = 'round';
    if (layers.rof) {
      ox.save();
      ox.shadowColor = 'rgba(255,90,20,0.95)';
      ox.shadowBlur = 26;
      ox.strokeStyle = 'rgba(255,106,31,0.55)';
      ox.lineWidth = 18;
      BOUNDS.forEach((b) => b.rof && strokeLine(b.pts));
      ox.restore();
      ox.strokeStyle = 'rgba(255,140,50,0.95)';
      ox.lineWidth = 6;
      BOUNDS.forEach((b) => b.rof && strokeLine(b.pts));
    }
    if (layers.bounds) {
      ox.strokeStyle = 'rgba(255,236,180,0.95)';
      ox.lineWidth = 2.6;
      BOUNDS.forEach((b) => strokeLine(b.pts));
    }
    otex.needsUpdate = true;
  }

  // Volcanoes
  const UP = new THREE.Vector3(0, 1, 0);
  const D = new THREE.Object3D();
  const coneGeo = new THREE.ConeGeometry(0.011, 0.028, 6);
  coneGeo.translate(0, 0.014, 0);
  const VOLCS = RING.concat(OTHER);
  const vMesh = new THREE.InstancedMesh(coneGeo, new THREE.MeshStandardMaterial({ color: 0xd62828, emissive: 0x6a0c00, emissiveIntensity: 0.6, roughness: 0.6 }), VOLCS.length);
  vMesh.frustumCulled = false;
  S.add(vMesh);
  const VN = VOLCS.map(([lo, la]) => ll2v(lo, la, 1));
  let vK = -1;
  function placeVolcs(k) {
    VN.forEach((n, i) => {
      D.position.copy(n);
      D.quaternion.setFromUnitVectors(UP, n);
      D.scale.setScalar(k);
      D.updateMatrix();
      vMesh.setMatrixAt(i, D.matrix);
    });
    vMesh.instanceMatrix.needsUpdate = true;
  }

  // Hot spots: glowing spots plus the Hawaiian chain of islands
  const hotGroup = new THREE.Group();
  S.add(hotGroup);
  const glowTex = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const x = cv.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  const hotSprites = HOT.map(([lo, la], i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3d9a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.copy(ll2v(lo, la, 1.012));
    s.userData.k = i === 0 ? 1.35 : 1;
    hotGroup.add(s);
    return s;
  });
  const chainMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), CHAIN.length);
  {
    const young = new THREE.Color(0xff6a2a),
      old = new THREE.Color(0x4a3426),
      c = new THREE.Color();
    CHAIN.forEach(([lo, la], i) => {
      const n = ll2v(lo, la, 1);
      D.position.copy(n);
      D.quaternion.setFromUnitVectors(UP, n);
      const k = 1 - (i / (CHAIN.length - 1)) * 0.45;
      D.scale.set(k, 0.45, k);
      D.updateMatrix();
      chainMesh.setMatrixAt(i, D.matrix);
      chainMesh.setColorAt(i, c.copy(young).lerp(old, Math.min(1, i / 8)));
    });
  }
  hotGroup.add(chainMesh);

  // Example volcanoes: bigger markers with name labels
  const exGeo = new THREE.ConeGeometry(0.016, 0.042, 12);
  exGeo.translate(0, 0.021, 0);
  const exMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff3300, emissiveIntensity: 0.5, roughness: 0.5 });
  const exHot = new THREE.MeshStandardMaterial({ color: 0xff3d9a, emissive: 0xc0105a, emissiveIntensity: 0.5, roughness: 0.5 });
  function makeLabel(text) {
    const cv = document.createElement('canvas');
    const x = cv.getContext('2d');
    const font = '600 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    x.font = font;
    const w = Math.ceil(x.measureText(text).width) + 44,
      h = 72;
    cv.width = w;
    cv.height = h;
    x.font = font;
    x.fillStyle = 'rgba(16,22,30,0.82)';
    roundRect(x, 0, 0, w, h, h / 2);
    x.fill();
    x.fillStyle = '#ffffff';
    x.textBaseline = 'middle';
    x.fillText(text, 22, h / 2 + 2);
    const t = new THREE.CanvasTexture(cv);
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true }));
    sp.center.set(0.5, -0.45);
    sp.renderOrder = 10;
    sp.userData.aspect = w / h;
    return sp;
  }
  const EX = {};
  for (const id in PLACES) {
    const p = PLACES[id],
      n = ll2v(p.lon, p.lat, 1);
    const m = new THREE.Mesh(exGeo, p.loc === 'hotspot' ? exHot : exMat);
    m.position.copy(n);
    m.quaternion.setFromUnitVectors(UP, n);
    S.add(m);
    const lab = makeLabel(p.short);
    lab.position.copy(ll2v(p.lon, p.lat, 1.03));
    S.add(lab);
    EX[id] = { m, lab, n, pos: ll2v(p.lon, p.lat, 1.02) };
  }
  // Pulsing ring around the selected volcano
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.02, 0.027, 48),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  S.add(ring);
  let sel = null;

  // Camera fly-to
  let fly = null,
    idle = 0,
    t = 0;
  const qt = new THREE.Quaternion();
  function flyTo(lon, lat, dist, dur) {
    const a = C.position.clone().normalize(),
      b = ll2v(lon, lat, 1).normalize();
    fly = { a, q: new THREE.Quaternion().setFromUnitVectors(a, b), r0: C.position.length(), r1: dist, t: 0, d: dur || 1.4 };
    idle = 0;
  }

  // Taps on example volcanoes
  let dX = 0,
    dY = 0,
    dT = 0;
  const onDown = (e) => {
    dX = e.clientX;
    dY = e.clientY;
    dT = performance.now();
    idle = 0;
    fly = null;
  };
  const onUp = (e) => {
    if (Math.hypot(e.clientX - dX, e.clientY - dY) > 8 || performance.now() - dT > 450) return;
    const r = R.domElement.getBoundingClientRect(),
      cam = C.position.clone().normalize();
    let best = null,
      bd = 32;
    for (const id in EX) {
      const e2 = EX[id];
      if (e2.n.dot(cam) < 0.12) continue;
      const v = e2.pos.clone().project(C);
      const d = Math.hypot(((v.x + 1) / 2) * r.width - (e.clientX - r.left), ((1 - v.y) / 2) * r.height - (e.clientY - r.top));
      if (d < bd) {
        bd = d;
        best = id;
      }
    }
    if (best && onPick) onPick(best);
  };
  R.domElement.addEventListener('pointerdown', onDown);
  R.domElement.addEventListener('pointerup', onUp);
  CT.addEventListener('start', () => {
    idle = 0;
    fly = null;
  });
  // Sideways one-finger swipes on the page spin the globe (see main.ts)
  const spinAxis = new THREE.Vector3(0, 1, 0);
  wrap.__spin = (dx) => {
    fly = null;
    idle = 0;
    C.position.applyAxisAngle(spinAxis, (-2 * Math.PI * dx * CT.rotateSpeed) / (R.domElement.clientHeight || 400));
  };

  const ro = new ResizeObserver(() => {
    W = wrap.clientWidth;
    H = wrap.clientHeight;
    if (!W || !H) return;
    R.setSize(W, H);
    C.aspect = W / H;
    C.updateProjectionMatrix();
  });
  ro.observe(wrap);

  drawOverlay();
  const cam = new THREE.Vector3();
  return {
    flyTo,
    select(id) {
      sel = id;
    },
    setLayers(l) {
      layers = Object.assign({}, l);
      drawOverlay();
      vMesh.visible = layers.volc;
      hotGroup.visible = layers.hot;
    },
    frame(dt) {
      t += dt;
      idle += dt;
      if (fly) {
        fly.t = Math.min(1, fly.t + dt / fly.d);
        const k = sm(fly.t);
        qt.identity().slerp(fly.q, k);
        C.position.copy(fly.a).applyQuaternion(qt).multiplyScalar(fly.r0 + (fly.r1 - fly.r0) * k);
        if (fly.t >= 1) fly = null;
      }
      CT.autoRotate = !fly && idle > 6;
      const dist = C.position.length();
      CT.rotateSpeed = 0.15 + 0.35 * cl((dist - 1.3) / 2.5);
      CT.update();
      cam.copy(C.position).normalize();
      // keep markers a readable size when zoomed out
      const k = Math.min(1.8, Math.max(0.55, dist / 2.3));
      if (Math.abs(k - vK) > 0.02) {
        vK = k;
        placeVolcs(k);
      }
      for (const id in EX) {
        const e = EX[id],
          facing = e.n.dot(cam);
        e.m.scale.setScalar(k);
        const show = facing > 0.2 && (id === sel || dist < 1.9);
        e.lab.visible = show;
        if (show) {
          const h = C.position.distanceTo(e.pos) * 0.05;
          e.lab.scale.set(h * e.lab.userData.aspect, h, 1);
        }
      }
      ring.visible = !!sel && EX[sel].n.dot(cam) > 0.05;
      if (ring.visible) {
        const n = EX[sel].n,
          p = (t * 0.8) % 1;
        ring.position.copy(n).multiplyScalar(1.004);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        ring.scale.setScalar((1 + 1.6 * p) * k);
        ring.material.opacity = 1 - p;
      }
      hotSprites.forEach((s, i) => {
        const z = (0.1 + 0.025 * Math.sin(t * 3 + i * 1.7)) * s.userData.k * Math.max(0.7, k);
        s.scale.set(z, z, 1);
      });
      R.render(S, C);
    },
    dispose() {
      ro.disconnect();
      CT.dispose();
      R.domElement.removeEventListener('pointerdown', onDown);
      R.domElement.removeEventListener('pointerup', onUp);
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
// Animated cross-section illustrations
// ---------------------------------------------------------------------------
const TXT = `font-size='11' font-weight='600' fill='#1d2b2f'`;
const TXW = `font-size='10.5' font-weight='600' fill='#ffffff'`;

const SUBDUCTION_SVG = `
<svg class='diagram-svg' viewBox='0 0 400 250' role='img' aria-label='Cross-section of a subduction zone: an ocean plate sinks beneath a continental plate, rock melts into magma, and the magma rises to form a volcano'>
  <defs>
    <linearGradient id='sdSky' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#bfe3ea'/><stop offset='1' stop-color='#e9f5f2'/></linearGradient>
    <linearGradient id='sdMantle' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#f2ad62'/><stop offset='1' stop-color='#c4502a'/></linearGradient>
    <radialGradient id='sdMelt'><stop offset='0' stop-color='#fff0a8'/><stop offset='0.55' stop-color='#ff9a2a' stop-opacity='0.85'/><stop offset='1' stop-color='#ff5a1f' stop-opacity='0'/></radialGradient>
  </defs>
  <rect width='400' height='250' fill='url(#sdMantle)'/>
  <rect width='400' height='86' fill='url(#sdSky)'/>
  <path d='M0 72 H214 L206 100 H0 Z' fill='#3f9cbc'/>
  <path d='M0 100 H186 C214 102 236 120 266 156 L322 226 L300 240 L248 168 C224 134 204 118 184 118 H0 Z' fill='#4b5868'/>
  <path d='M0 113 H186 C211 115 230 130 255 164 L309 236' fill='none' stroke='#8796a8' stroke-width='2' stroke-dasharray='8 10'>
    <animate attributeName='stroke-dashoffset' from='0' to='-36' dur='1.8s' repeatCount='indefinite'/>
  </path>
  <path d='M206 100 L226 84 H400 V140 H268 C250 124 230 108 206 100 Z' fill='#9a7a55'/>
  <path d='M226 84 H400 V90 H221 Z' fill='#6f9e58'/>
  <ellipse cx='300' cy='176' rx='30' ry='13' fill='url(#sdMelt)'>
    <animate attributeName='opacity' values='0.7;1;0.7' dur='2s' repeatCount='indefinite'/>
  </ellipse>
  <path id='sdRise' d='M300 176 C303 150 316 120 318 52' fill='none' stroke='#ff8a2a' stroke-width='5' stroke-linecap='round' opacity='0.85'/>
  <path d='M286 86 L310 50 Q318 44 326 50 L350 86 Z' fill='#5b5b63'/>
  <path d='M310 50 Q318 57 326 50' fill='none' stroke='#ff7a2a' stroke-width='3'/>
  <g fill='#ffd36a'>
    <circle r='4'><animateMotion dur='2.4s' repeatCount='indefinite'><mpath href='#sdRise' xlink:href='#sdRise'/></animateMotion></circle>
    <circle r='3.4'><animateMotion dur='2.4s' begin='-0.8s' repeatCount='indefinite'><mpath href='#sdRise' xlink:href='#sdRise'/></animateMotion></circle>
    <circle r='3.8'><animateMotion dur='2.4s' begin='-1.6s' repeatCount='indefinite'><mpath href='#sdRise' xlink:href='#sdRise'/></animateMotion></circle>
  </g>
  <g fill='#6a6a72'>
    <circle cx='318' cy='44' r='5'><animate attributeName='cy' values='46;12' dur='2.6s' repeatCount='indefinite'/><animate attributeName='r' values='5;12' dur='2.6s' repeatCount='indefinite'/><animate attributeName='opacity' values='0.9;0' dur='2.6s' repeatCount='indefinite'/></circle>
    <circle cx='312' cy='44' r='5'><animate attributeName='cy' values='46;12' dur='2.6s' begin='-1.3s' repeatCount='indefinite'/><animate attributeName='r' values='4;11' dur='2.6s' begin='-1.3s' repeatCount='indefinite'/><animate attributeName='opacity' values='0.9;0' dur='2.6s' begin='-1.3s' repeatCount='indefinite'/></circle>
  </g>
  <path d='M30 85 H70 V80 L80 88 L70 96 V91 H30 Z' fill='#ffffff' opacity='0.92'/>
  <text x='86' y='92' ${TXW}>Plate moves</text>
  <text x='96' y='112' ${TXW}>Ocean plate</text>
  <text x='182' y='64' ${TXT}>Trench</text>
  <path d='M202 68 L207 96' stroke='#1d2b2f' stroke-width='1.4'/>
  <text x='394' y='106' ${TXW} text-anchor='end'>Continental</text>
  <text x='394' y='119' ${TXW} text-anchor='end'>plate</text>
  <text x='296' y='46' ${TXT} text-anchor='end'>Volcano</text>
  <text x='324' y='154' ${TXT}>Magma</text>
  <text x='324' y='166' ${TXT}>rises</text>
  <text x='336' y='186' ${TXT}>Rock</text>
  <text x='336' y='198' ${TXT}>melts</text>
  <text x='150' y='196' ${TXT} text-anchor='middle'>Plate sinks into the mantle</text>
  <text x='150' y='209' font-size='10.5' fill='#1d2b2f' text-anchor='middle'>(subduction)</text>
  <text x='24' y='238' ${TXT}>Mantle</text>
</svg>`;

const HOTSPOT_SVG = `
<svg class='diagram-svg' viewBox='0 0 400 250' role='img' aria-label='Cross-section of a hot spot: a plume of hot rock rises under the middle of a plate and forms a volcano; as the plate moves, older volcanoes are carried away to form a chain of islands'>
  <defs>
    <linearGradient id='hsSky' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#bfe3ea'/><stop offset='1' stop-color='#e9f5f2'/></linearGradient>
    <linearGradient id='hsMantle' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#f2ad62'/><stop offset='1' stop-color='#c4502a'/></linearGradient>
    <linearGradient id='hsPlume' x1='0' y1='1' x2='0' y2='0'><stop offset='0' stop-color='#ffe9a0'/><stop offset='1' stop-color='#ff7a1f'/></linearGradient>
  </defs>
  <rect width='400' height='250' fill='url(#hsMantle)'/>
  <rect width='400' height='70' fill='url(#hsSky)'/>
  <rect y='66' width='400' height='44' fill='#3f9cbc'/>
  <path d='M286 250 C288 206 292 176 270 156 C262 148 276 134 300 134 C324 134 338 148 330 156 C308 176 312 206 314 250 Z' fill='url(#hsPlume)' opacity='0.92'/>
  <g fill='#fff3c4'>
    <circle cx='300' cy='248' r='4'><animate attributeName='cy' values='248;140' dur='2.2s' repeatCount='indefinite'/><animate attributeName='opacity' values='0;1;0' dur='2.2s' repeatCount='indefinite'/></circle>
    <circle cx='296' cy='248' r='3'><animate attributeName='cy' values='248;140' dur='2.2s' begin='-0.7s' repeatCount='indefinite'/><animate attributeName='opacity' values='0;1;0' dur='2.2s' begin='-0.7s' repeatCount='indefinite'/></circle>
    <circle cx='304' cy='248' r='3.5'><animate attributeName='cy' values='248;140' dur='2.2s' begin='-1.4s' repeatCount='indefinite'/><animate attributeName='opacity' values='0;1;0' dur='2.2s' begin='-1.4s' repeatCount='indefinite'/></circle>
  </g>
  <rect y='110' width='400' height='24' fill='#4b5868'/>
  <path d='M0 129 H400' stroke='#8796a8' stroke-width='2' stroke-dasharray='8 10'>
    <animate attributeName='stroke-dashoffset' from='0' to='36' dur='1.8s' repeatCount='indefinite'/>
  </path>
  <path d='M40 110 L60 84 Q65 80 70 84 L90 110 Z' fill='#525866'/>
  <path d='M112 110 L134 70 Q140 64 146 70 L168 110 Z' fill='#6b6f5e'/>
  <path d='M135 66 Q140 61 145 66 Z' fill='#6f9e58'/>
  <path d='M180 110 L208 58 Q215 52 222 58 L250 110 Z' fill='#6b6f5e'/>
  <path d='M199 66 L208 58 Q215 52 222 58 L231 66 Z' fill='#6f9e58'/>
  <path id='hsRise' d='M300 134 L300 48' fill='none' stroke='#ff8a2a' stroke-width='4' stroke-linecap='round' opacity='0.9'/>
  <path d='M252 110 L288 48 Q300 40 312 48 L348 110 Z' fill='#5b5b63'/>
  <path d='M290 50 Q300 56 310 50' fill='none' stroke='#ff7a2a' stroke-width='3'/>
  <path d='M304 50 Q307 62 312 72' fill='none' stroke='#ff6a1f' stroke-width='3' stroke-linecap='round'/>
  <g fill='#ffd36a'>
    <circle r='3.4'><animateMotion dur='1.8s' repeatCount='indefinite'><mpath href='#hsRise' xlink:href='#hsRise'/></animateMotion></circle>
    <circle r='3'><animateMotion dur='1.8s' begin='-0.9s' repeatCount='indefinite'><mpath href='#hsRise' xlink:href='#hsRise'/></animateMotion></circle>
  </g>
  <g fill='#ff8a2a'>
    <circle cx='300' cy='44' r='2.6'><animate attributeName='cy' values='46;26;46' dur='1.2s' repeatCount='indefinite'/><animate attributeName='opacity' values='1;0.2;1' dur='1.2s' repeatCount='indefinite'/></circle>
    <circle cx='295' cy='44' r='2'><animate attributeName='cy' values='46;32;46' dur='1s' begin='-0.3s' repeatCount='indefinite'/></circle>
    <circle cx='305' cy='44' r='2'><animate attributeName='cy' values='46;30;46' dur='1.1s' begin='-0.6s' repeatCount='indefinite'/></circle>
  </g>
  <path d='M96 117.5 H56 V113 L44 120 L56 127 V122.5 H96 Z' fill='#ffffff' opacity='0.92'/>
  <text x='102' y='124' ${TXW}>Plate moves</text>
  <text x='300' y='88' ${TXW} text-anchor='middle'>Active</text>
  <text x='300' y='100' ${TXW} text-anchor='middle'>volcano</text>
  <text x='394' y='18' ${TXT} text-anchor='end'>Mauna Loa &amp; Kīlauea</text>
  <text x='178' y='20' ${TXT} text-anchor='middle'>Older, extinct islands</text>
  <text x='65' y='76' ${TXW} text-anchor='middle'>Oldest</text>
  <text x='270' y='196' ${TXT} text-anchor='end'>Hot spot</text>
  <text x='270' y='209' font-size='10.5' fill='#1d2b2f' text-anchor='end'>(mantle plume)</text>
  <text x='24' y='238' ${TXT}>Mantle</text>
</svg>`;

export const DIAGRAMS = {
  boundary: {
    title: 'How a subduction zone makes volcanoes',
    svg: SUBDUCTION_SVG,
    cap: 'At a subduction zone, one plate sinks beneath another into the hot mantle. The sinking plate releases water that makes the rock above it melt into magma. The magma rises and forms volcanoes, such as Mount Fuji.',
  },
  hotspot: {
    title: 'How a hot spot makes volcanoes',
    svg: HOTSPOT_SVG,
    cap: 'At a hot spot, very hot rock (a mantle plume) rises from deep inside the Earth and melts into magma under the middle of a plate. As the Pacific Plate slowly moves over the Hawaiian hot spot, older volcanoes are carried away and new ones form, making a chain of islands.',
  },
};

// ---------------------------------------------------------------------------
// Page logic
// ---------------------------------------------------------------------------
export function mountLocation(root) {
  const wrap = root.querySelector('#viewer'),
    catBox = root.querySelector('#cats'),
    exBox = root.querySelector('#ex'),
    layBox = root.querySelector('#layers');
  const elCatName = root.querySelector('#catname'),
    elCatDesc = root.querySelector('#catdesc');
  const elName = root.querySelector('#vname'),
    elBadge = root.querySelector('#vbadge'),
    elPlace = root.querySelector('#vplace'),
    elFacts = root.querySelector('#vfacts');
  const elDiagTitle = root.querySelector('#diagtitle'),
    elDiag = root.querySelector('#diagram'),
    elDiagCap = root.querySelector('#diagcap');
  let loc = 'boundary',
    vid = 'fuji',
    scene = null,
    raf = 0,
    alive = true;
  const layers = { bounds: true, rof: true, volc: true, hot: true };

  function renderLayers() {
    layBox.innerHTML = LAYERS.map(
      (l) =>
        `<button class='layer-chip${layers[l.id] ? ' on' : ''}' data-l='${l.id}' aria-pressed='${layers[l.id]}'><span class='sw sw-${l.id}'></span>${l.name}</button>`
    ).join('');
  }
  function renderLoc() {
    const c = LOC[loc],
      d = DIAGRAMS[loc];
    catBox.querySelectorAll('.cat-btn').forEach((b) => b.classList.toggle('on', b.dataset.c === loc));
    elCatName.textContent = c.name;
    elCatName.style.color = c.color;
    elCatDesc.textContent = c.desc;
    exBox.innerHTML = c.examples.map((id) => `<button class='ex-chip' data-v='${id}'>${PLACES[id].short}</button>`).join('');
    elDiagTitle.textContent = d.title;
    elDiag.innerHTML = d.svg;
    elDiagCap.textContent = d.cap;
  }
  function select(id, zoom) {
    vid = id;
    const p = PLACES[id];
    exBox.querySelectorAll('.ex-chip').forEach((b) => b.classList.toggle('on', b.dataset.v === id));
    elName.textContent = p.name;
    elBadge.textContent = p.loc === 'hotspot' ? 'Hot spot' : 'Ring of Fire';
    elBadge.style.background = LOC[p.loc].color;
    elPlace.textContent = p.place;
    elFacts.innerHTML = p.facts.map((f) => '<li>' + f + '</li>').join('');
    if (scene) {
      scene.select(id);
      if (zoom) scene.flyTo(p.lon, p.lat, 1.9, 1.5);
    }
  }
  function setLoc(l) {
    loc = l;
    renderLoc();
    if (l === 'hotspot' && !layers.hot) {
      layers.hot = true;
      renderLayers();
      if (scene) scene.setLayers(layers);
    }
  }
  const onCat = (e) => {
    const b = e.target.closest('.cat-btn');
    if (!b || b.dataset.c === loc) return;
    setLoc(b.dataset.c);
    select(LOC[loc].examples[0], false);
    const v = LOC[loc].view;
    if (scene) scene.flyTo(v[0], v[1], v[2], 1.6);
  };
  const onEx = (e) => {
    const b = e.target.closest('.ex-chip');
    if (b) select(b.dataset.v, true);
  };
  const onLayer = (e) => {
    const b = e.target.closest('.layer-chip');
    if (!b) return;
    layers[b.dataset.l] = !layers[b.dataset.l];
    renderLayers();
    if (scene) scene.setLayers(layers);
  };
  catBox.addEventListener('click', onCat);
  exBox.addEventListener('click', onEx);
  layBox.addEventListener('click', onLayer);

  // Touches inside the 3D view only move the globe, never the page
  const stop = (e) => e.preventDefault();
  const blocked = ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'wheel', 'contextmenu'];
  blocked.forEach((ev) => wrap.addEventListener(ev, stop, { passive: false }));

  renderLoc();
  renderLayers();
  try {
    scene = createGlobe(wrap, (id) => {
      if (PLACES[id].loc !== loc) setLoc(PLACES[id].loc);
      select(id, true);
    });
    scene.setLayers(layers);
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
    wrap.innerHTML = `<div class='viewer-msg'>The 3D globe needs WebGL, which is not available on this device or browser.</div>`;
  }
  select(vid, false);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    catBox.removeEventListener('click', onCat);
    exBox.removeEventListener('click', onEx);
    layBox.removeEventListener('click', onLayer);
    blocked.forEach((ev) => wrap.removeEventListener(ev, stop));
    if (scene) scene.dispose();
  };
}
