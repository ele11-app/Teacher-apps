// @ts-nocheck
import './styles.css';
import * as THREE from 'three';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const IMG = 'https://cdn.jsdelivr.net/npm/three-globe@2.31.0/example/img/';

/* ---------- image + math helpers ---------- */
const imgCache = {};
function loadImage(name) {
  if (!imgCache[name]) {
    imgCache[name] = new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = IMG + name;
    });
  }
  return imgCache[name];
}
function toVec(lat, lng, r = 1) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const th = ((lng + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(th),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(th)
  );
}
function pathPts(path, step = 0.012) {
  const out = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = toVec(path[i][0], path[i][1]);
    const b = toVec(path[i + 1][0], path[i + 1][1]);
    const n = Math.max(1, Math.ceil(a.angleTo(b) / step));
    for (let k = 0; k <= n; k++)
      out.push(
        a
          .clone()
          .lerp(b, k / n)
          .normalize()
          .multiplyScalar(1.006)
      );
  }
  return out;
}
function sprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.beginPath();
  g.arc(32, 32, 28, 0, 7);
  g.fillStyle = '#fff';
  g.fill();
  return new THREE.CanvasTexture(c);
}

/* water/land mask measured from a real map image */
let maskPromise = null;
function getMask() {
  if (!maskPromise) {
    maskPromise = loadImage('earth-water.png').then(im => {
      const W = 1024,
        H = 512;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H);
      const bright = new Uint8Array(W * H);
      let wB = 0,
        tot = 0;
      for (let y = 0; y < H; y++) {
        const wt = Math.cos((y / H - 0.5) * Math.PI);
        for (let x = 0; x < W; x++) {
          const v = d.data[(y * W + x) * 4] > 128 ? 1 : 0;
          bright[y * W + x] = v;
          wB += v * wt;
          tot += wt;
        }
      }
      let waterIsBright = true;
      let water = wB / tot;
      if (water < 0.4) {
        waterIsBright = false;
        water = 1 - water;
      }
      for (let i = 0; i < W * H; i++) {
        const isWater = waterIsBright ? bright[i] : 1 - bright[i];
        const o = i * 4;
        d.data[o] = isWater ? 30 : 93;
        d.data[o + 1] = isWater ? 110 : 163;
        d.data[o + 2] = isWater ? 190 : 90;
        d.data[o + 3] = 255;
      }
      g.putImageData(d, 0, 0);
      return { canvas: c, water: water * 100 };
    });
  }
  return maskPromise;
}

/* ---------- reusable textured 3D globe ---------- */
function createGlobe(el, layers, labels) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  camera.position.z = 3.4;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  el.appendChild(renderer.domElement);
  const group = new THREE.Group();
  scene.add(group);
  scene.add(new THREE.AmbientLight(0xffffff, 1.0));
  const dl = new THREE.DirectionalLight(0xffffff, 1.3);
  dl.position.set(3, 2, 4);
  scene.add(dl);

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 64),
    new THREE.MeshPhongMaterial({ color: 0x24507f })
  );
  group.add(mesh);
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 64, 48),
    new THREE.ShaderMaterial({
      vertexShader:
        'varying vec3 vN;void main(){vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'varying vec3 vN;void main(){float i=pow(0.62-dot(vN,vec3(0.,0.,1.)),2.0);gl_FragColor=vec4(0.3,0.6,1.0,1.0)*i;}',
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
    })
  );
  scene.add(atmo);

  const layerObjs = {};
  const spr = sprite();
  Object.entries(layers || {}).forEach(([name, L]) => {
    const geo = new THREE.BufferGeometry().setFromPoints(L.pts);
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: L.color,
        size: L.size,
        map: spr,
        transparent: true,
        alphaTest: 0.2,
        depthWrite: false,
      })
    );
    pts.visible = L.on !== false;
    group.add(pts);
    layerObjs[name] = pts;
  });

  const labelGroups = {};
  const labelMeshes = [];
  (labels || []).forEach(([text, lat, lng, color, sc, grp]) => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.font = 'bold 54px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(text, 256, 64);
    g.fillStyle = color || '#fff';
    g.fillText(text, 256, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const sp = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide })
    );
    // Upright 'signpost' label: orientation is updated every frame (see updateLabels).
    const n = toVec(lat, lng, 1).normalize();
    sp.userData.n = n;
    sp.position.copy(n.clone().multiplyScalar(1.03));
    sp.renderOrder = 2;
    labelMeshes.push(sp);
    const s = sc || 0.5;
    sp.scale.set(s, s / 4, 1);
    const key = grp || 'main';
    if (!labelGroups[key]) { labelGroups[key] = new THREE.Group(); group.add(labelGroups[key]); }
    labelGroups[key].add(sp);
  });

  const mats = {};
  let msgEl = document.createElement('p');
  msgEl.className = 'hint';
  msgEl.hidden = true;
  msgEl.textContent =
    'Could not load the satellite texture (network blocked). Showing a plain globe.';
  el.after(msgEl);

  async function setMode(mode) {
    try {
      if (!mats[mode]) {
        if (mode === 'mask') {
          const m = await getMask();
          mats[mode] = new THREE.MeshPhongMaterial({
            map: new THREE.CanvasTexture(m.canvas),
          });
        } else {
          const name =
            mode === 'night' ? 'earth-night.jpg' : 'earth-blue-marble.jpg';
          const im = await loadImage(name);
          const t = new THREE.Texture(im);
          t.colorSpace = THREE.SRGBColorSpace;
          t.needsUpdate = true;
          if (mode === 'night')
            mats[mode] = new THREE.MeshBasicMaterial({ map: t });
          else if (mode === 'relief') {
            const bi = await loadImage('earth-topology.png');
            const bt = new THREE.Texture(bi);
            bt.needsUpdate = true;
            mats[mode] = new THREE.MeshPhongMaterial({
              map: t,
              bumpMap: bt,
              bumpScale: 12,
              shininess: 4,
            });
          } else
            mats[mode] = new THREE.MeshPhongMaterial({ map: t, shininess: 6 });
        }
      }
      mesh.material = mats[mode];
      msgEl.hidden = true;
    } catch (e) {
      msgEl.hidden = false;
    }
  }

  /* interaction */
  let auto = true,
    target = null,
    dragging = false,
    lx = 0,
    ly = 0,
    visible = true;
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => {
    dragging = true;
    auto = false;
    target = null;
    lx = e.clientX;
    ly = e.clientY;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (!dragging) return;
    group.rotateOnWorldAxis(
      new THREE.Vector3(0, 1, 0),
      (e.clientX - lx) * 0.006
    );
    group.rotateOnWorldAxis(
      new THREE.Vector3(1, 0, 0),
      (e.clientY - ly) * 0.006
    );
    lx = e.clientX;
    ly = e.clientY;
  });
  const up = () => {
    dragging = false;
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  function focus(lat, lng) {
    auto = false;
    target = new THREE.Quaternion().setFromUnitVectors(
      toVec(lat, lng),
      new THREE.Vector3(0, 0, 1)
    );
  }
  /* Keep every label standing upright (text horizontal on screen), turning left/right
     with the globe like a signpost, and hidden when it goes around the back. */
  const _wn = new THREE.Vector3(), _h = new THREE.Vector3(), _r = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();
  const _wq = new THREE.Quaternion(), _inv = new THREE.Quaternion();
  function updateLabels() {
    if (!labelMeshes.length) return;
    _inv.copy(group.quaternion).invert();
    for (const sp of labelMeshes) {
      _wn.copy(sp.userData.n).applyQuaternion(group.quaternion); // world-space surface normal
      const front = _wn.z; // camera looks down -z, so +z faces the viewer
      if (front < 0.08) { sp.visible = false; continue; }
      sp.visible = true;
      // Face direction = surface normal with its vertical part removed, so the label never tips flat.
      _h.set(_wn.x, 0, _wn.z);
      if (_h.lengthSq() < 1e-6) _h.set(0, 0, 1);
      _h.normalize();
      _r.crossVectors(_up, _h).normalize();
      _m.makeBasis(_r, _up, _h);
      _wq.setFromRotationMatrix(_m);
      sp.quaternion.copy(_inv).multiply(_wq); // world -> group-local
      sp.material.opacity = Math.min(1, (front - 0.08) / 0.25);
    }
  }
  function resize() {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  /* zoom: buttons, mouse wheel, pinch */
  const ZMIN = 1.7, ZMAX = 6, ZDEF = camera.position.z;
  let zoomT = ZDEF;
  const setZoom = (z) => { zoomT = Math.min(ZMAX, Math.max(ZMIN, z)); };
  const ptrs = new Map();
  let pinch0 = 0, z0 = ZDEF;
  const pdist = () => {
    const p = Array.from(ptrs.values());
    return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1;
  };
  cv.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { pinch0 = pdist(); z0 = zoomT; }
  }, true);
  cv.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size >= 2) {
      if (pinch0) setZoom((z0 * pinch0) / pdist());
      e.stopImmediatePropagation();
    }
  }, true);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => cv.addEventListener(t, (e) => { ptrs.delete(e.pointerId); pinch0 = 0; }, true));
  cv.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoomT * (1 + e.deltaY * 0.001)); }, { passive: false });
  (function zoomLoop() {
    requestAnimationFrame(zoomLoop);
    const dz = zoomT - camera.position.z;
    if (Math.abs(dz) > 0.001) camera.position.z += dz * 0.2;
  })();

  new ResizeObserver(resize).observe(el);
  resize();
  new IntersectionObserver(en => {
    visible = en[0].isIntersecting;
  }).observe(el);
  (function loop() {
    requestAnimationFrame(loop);
    if (!visible) return;
    if (target) group.quaternion.slerp(target, 0.07);
    else if (auto) group.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), 0.0025);
    updateLabels();
    renderer.render(scene, camera);
  })();

  setMode('satellite');
  return {
    setMode,
    focus,
    setLabels: (g, v) => { if (labelGroups[g]) labelGroups[g].visible = v; },
    setLayer: (n, v) => {
      if (layerObjs[n]) layerObjs[n].visible = v;
    },
  };
}

/* ---------- Section 1: surface globe ---------- */
const LABELS_A = [
  ['Asia', 40, 95, '#fff', 0.5], ['Africa', 5, 20, '#fff', 0.5], ['North America', 48, -100, '#fff', 0.62], ['South America', -15, -60, '#fff', 0.62], ['Antarctica', -76, 50, '#fff', 0.5], ['Europe', 52, 15, '#fff', 0.42], ['Australia', -25, 134, '#fff', 0.5],
  ['Pacific Ocean', 0, -150, '#8fd8ff', 0.62], ['Atlantic Ocean', 5, -32, '#8fd8ff', 0.62], ['Indian Ocean', -22, 80, '#8fd8ff', 0.55], ['Southern Ocean', -62, 120, '#8fd8ff', 0.55], ['Arctic Ocean', 82, -140, '#8fd8ff', 0.5],
  ['North Pole', 90, 0, '#ffd166', 0.4], ['South Pole', -90, 0, '#ffd166', 0.4],
];
const homeGlobe = createGlobe($('#homeGlobe'), null, []);
const globeA = createGlobe($('#globeA'), null, LABELS_A);
$('#lblA').addEventListener('change', (e) => globeA.setLabels('main', e.target.checked));
const notes = {
  satellite: 'Real satellite imagery wrapped on a 3D sphere. Drag to rotate.',
  relief:
    'Relief mode adds bump mapping so mountain ranges and the seafloor-edge continents look raised.',
  night: 'City lights show where people live, almost all on land.',
  mask: 'Water is blue, land is green. Count how much blue you see!',
};
$('#mapTabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  $$('#mapTabs button').forEach(x => x.classList.toggle('on', x === b));
  globeA.setMode(b.dataset.mode);
  $('#mapNote').textContent = notes[b.dataset.mode];
});
const places = {
  cont: [
    ['Asia', 34, 95, 'Largest continent, home to the Himalayas.'],
    [
      'Africa',
      3,
      20,
      'Second largest; contains the Great Rift Valley, a divergent boundary.',
    ],
    [
      'North America',
      45,
      -100,
      'Rockies on the west; Pacific Ring of Fire along its coast.',
    ],
    [
      'South America',
      -15,
      -60,
      'The Andes mark a subduction zone on its west edge.',
    ],
    ['Antarctica', -80, 0, 'Frozen continent around the South Pole.'],
    ['Europe', 50, 15, 'Includes the Alps, formed by plate collision.'],
    [
      'Australia',
      -25,
      134,
      'Smallest continent, sitting in the middle of its plate.',
    ],
  ],
  ocean: [
    [
      'Pacific Ocean',
      0,
      -150,
      'Largest and deepest ocean; ringed by the Ring of Fire.',
    ],
    [
      'Atlantic Ocean',
      0,
      -30,
      'Split down the middle by the Mid-Atlantic Ridge.',
    ],
    [
      'Indian Ocean',
      -20,
      80,
      'Warmest ocean, bordered by Africa, Asia, and Australia.',
    ],
    ['Southern Ocean', -65, 100, 'Surrounds Antarctica.'],
    ['Arctic Ocean', 85, 0, 'Smallest ocean, mostly covered by sea ice.'],
  ],
};
Object.entries(places).forEach(([k, list]) => {
  const box = $(k === 'cont' ? '#contChips' : '#oceanChips');
  list.forEach(p => {
    const b = document.createElement('button');
    b.textContent = p[0];
    b.onclick = () => {
      globeA.focus(p[1], p[2]);
      $('#surfaceInfo').innerHTML = '<b>' + p[0] + '.</b> ' + p[3];
    };
    box.appendChild(b);
  });
});
getMask()
  .then(m => {
    $('#measured').innerHTML =
      'Measured from the 3D map image (area-weighted pixel count): about <b>' +
      m.water.toFixed(0) +
      '% water</b> and <b>' +
      (100 - m.water).toFixed(0) +
      '% land</b>.';
  })
  .catch(() => {
    $('#measured').textContent = 'Textbook values: 71% water, 29% land.';
  });
$('#guess').oninput = e => {
  $('#guessVal').textContent = e.target.value;
};
$('#reveal').onclick = () => {
  const g = +$('#guess').value,
    d = Math.abs(g - 71);
  const o = $('#guessOut');
  o.hidden = false;
  o.textContent =
    'Answer: 71% water, 29% land. ' +
    (d <= 3
      ? 'Excellent, very close!'
      : d <= 15
        ? 'Not far off.'
        : 'Surprising, right? Oceans dominate.');
};

/* ---------- Section 2: layers cutaway ---------- */
let LAYERS = [
  {
    id: 'crust',
    n: 'Crust',
    r: 150,
    c: '#8b5a2b',
    t: 'The thin, solid, outermost rock shell. Continental crust is granite-rich; oceanic crust is basalt. It is the only layer where life exists.',
    f: ['5–70 km thick', 'Solid rock', '~15–1000 °C at base'],
  },
  {
    id: 'litho',
    n: 'Lithosphere',
    r: 144,
    c: '#a9744f',
    t: 'The rigid outer shell made of the crust plus the uppermost mantle. It is broken into tectonic plates.',
    f: ['~100 km average', 'Rigid', 'Plates'],
  },
  {
    id: 'asth',
    n: 'Asthenosphere',
    r: 137,
    c: '#d9822b',
    t: 'Hot, soft, slowly flowing rock in the upper mantle. Lithospheric plates glide on it.',
    f: ['Ductile', 'Flows slowly', 'Plates ride here'],
  },
  {
    id: 'um',
    n: 'Upper Mantle',
    r: 128,
    c: '#e0662a',
    t: 'Solid rock that can creep over long times. Heat from below drives slow convection that moves plates.',
    f: ['To ~660 km', 'Hot rock', 'Convection'],
  },
  {
    id: 'lm',
    n: 'Lower Mantle',
    r: 112,
    c: '#c94a1e',
    t: "Hotter, denser, high-pressure rock that makes up most of Earth's volume.",
    f: ['~660–2,890 km', 'Very high pressure'],
  },
  {
    id: 'oc',
    n: 'Outer Core',
    r: 82,
    c: '#f0a30a',
    t: "A liquid layer of iron and nickel. Its motion generates Earth's magnetic field.",
    f: ['~2,890–5,150 km', 'Liquid', 'Magnetic field'],
  },
  {
    id: 'ic',
    n: 'Inner Core',
    r: 29,
    c: '#ffd84d',
    t: 'A solid ball of iron and nickel, kept solid by immense pressure despite temperatures around 5,000 °C or more.',
    f: ['~5,150–6,371 km', 'Solid', '≥ 5,000 °C'],
  },
];
const LAYERS_TEXT = LAYERS;
const DEPTH_TEXT = { crust: '5–70 km thick', litho: '0–~100 km', asth: '~100–660 km', um: '0–660 km', lm: '~660–2,890 km', oc: '2,890–5,150 km', ic: '5,150–6,371 km' };
LAYERS.forEach((l) => { l.d = DEPTH_TEXT[l.id]; });
const MODES = {
  text: { L: LAYERS_TEXT, note: 'Textbook view: the layers named in the lesson figure. The crust plus the uppermost mantle form the lithosphere, and the asthenosphere lies below it.' },
  chem: {
    note: 'Chemical layers are divided by what the material is made of: a thin silicate crust, a thick iron-magnesium silicate mantle, and a metallic iron-nickel core.',
    L: [
      { id: 'cr', n: 'Crust', r: 150, c: '#8b5a2b', d: '0–70 km', t: 'Light silicate rocks rich in silicon, aluminum, and oxygen: granite-rich continental crust and basalt-rich oceanic crust. It is only about 1% of Earth\'s volume.', f: ['Silicate rock', 'Granite / basalt', '~1% of volume'] },
      { id: 'ma', n: 'Mantle', r: 142, c: '#d6572a', d: 'to 2,890 km', t: 'A thick layer of dense silicate rock rich in iron and magnesium (peridotite). It makes up about 84% of Earth\'s volume.', f: ['Fe–Mg silicates', '~84% of volume'] },
      { id: 'co', n: 'Core', r: 82, c: '#f0b90a', d: '2,890–6,371 km', t: 'Mostly metallic iron and nickel. Chemically it is a metal, unlike the rocky layers above, with a liquid outer part and a solid inner part.', f: ['Iron + nickel', 'Metal'] },
    ],
  },
  mech: {
    note: 'Mechanical layers are divided by how the material behaves: rigid, soft, stiff, liquid, or solid. Plates are pieces of the rigid lithosphere moving over the soft asthenosphere.',
    L: [
      { id: 'li', n: 'Lithosphere', r: 150, c: '#a9744f', d: '0–~100 km', t: 'The rigid, brittle outer shell made of the crust and uppermost mantle. It is broken into tectonic plates, and earthquakes happen here.', f: ['Rigid', 'Broken into plates', 'Includes crust'] },
      { id: 'as', n: 'Asthenosphere', r: 134, c: '#d9822b', d: '~100–660 km', t: 'A weak, partly soft layer of the upper mantle that flows slowly like thick putty. Plates glide on it.', f: ['Soft, ductile', 'Plates move on it'] },
      { id: 'me', n: 'Mesosphere', r: 118, c: '#c94a1e', d: '~660–2,890 km', t: 'The stiffer lower mantle. Enormous pressure keeps it solid even though it is very hot, though it still creeps over millions of years.', f: ['Strong, solid', 'High pressure'] },
      { id: 'ocm', n: 'Outer Core', r: 82, c: '#f0a30a', d: '2,890–5,150 km', t: 'Liquid iron and nickel. Its flowing motion generates Earth\'s magnetic field.', f: ['Liquid', 'Magnetic field'] },
      { id: 'icm', n: 'Inner Core', r: 29, c: '#ffd84d', d: '5,150–6,371 km', t: 'A solid iron-nickel ball. Pressure keeps it solid even at about 5,000 °C or more.', f: ['Solid', '≥ 5,000 °C'] },
    ],
  },
};
const lsvg = $('#layerSvg');
function drawLayers(mode) {
  const L = MODES[mode].L;
  LAYERS = L;
  const n = L.length, cx = 150, cy = 160;
  let s = '';
  L.forEach((l) => { s += '<circle data-id="' + l.id + '" cx="' + cx + '" cy="' + cy + '" r="' + (l.r + (L[L.indexOf(l) + 1] ? L[L.indexOf(l) + 1].r : 0)) / 2 + '" fill="none" style="stroke:' + l.c + ';stroke-width:' + (l.r - (L[L.indexOf(l) + 1] ? L[L.indexOf(l) + 1].r : 0)) + 'px"></circle>'; });
  L.forEach((l, i) => {
    const rm = (l.r + (L[i + 1] ? L[i + 1].r : 0)) / 2;
    const a = ((-62 + (i * 124) / Math.max(1, n - 1)) * Math.PI) / 180;
    const ax = cx + rm * Math.cos(a), ay = cy + rm * Math.sin(a);
    const ly = 30 + (i * 260) / Math.max(1, n - 1);
    s += '<line x1="' + ax + '" y1="' + ay + '" x2="308" y2="' + ly + '" stroke="#fff" stroke-opacity=".7"/><circle cx="' + ax + '" cy="' + ay + '" r="3" fill="#fff" style="pointer-events:none"></circle>';
    s += '<text data-id="' + l.id + '" x="314" y="' + (ly - 1) + '" fill="#fff" font-size="15" font-weight="700">' + l.n + '</text><text data-id="' + l.id + '" x="314" y="' + (ly + 15) + '" fill="#9db2cf" font-size="12">' + l.d + '</text>';
  });
  lsvg.innerHTML = s;
}
function setLayerMode(m) {
  drawLayers(m);
  document.querySelectorAll('#layerTabs button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
  $('#layerNote').textContent = MODES[m].note;
  showLayer(LAYERS[0].id);
}
$('#layerTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setLayerMode(b.dataset.m); });
lsvg.addEventListener('click', (e) => { const t = e.target.closest('text'); if (t && t.dataset.id) showLayer(t.dataset.id); });
const _legacy = LAYERS.map(
  l =>
    '<circle data-id="' +
    l.id +
    '" cx="160" cy="160" r="' +
    l.r +
    '" fill="' +
    l.c +
    '"></circle>'
).join('');
function showLayer(id) {
  const l = LAYERS.find(x => x.id === id);
  lsvg.classList.add('has-sel');
  lsvg.querySelectorAll('text[data-id]').forEach((t) => t.classList.toggle('dim', t.dataset.id !== id));
  $$('circle', lsvg).forEach(c =>
    c.classList.toggle('sel', c.dataset.id === id)
  );
  $('#layerTitle').textContent = l.n;
  $('#layerText').textContent = l.t;
  $('#layerFacts').innerHTML = l.f.map(f => '<span>' + f + '</span>').join('');
}
lsvg.addEventListener('click', e => {
  const c = e.target.closest('circle');
  if (c) showLayer(c.dataset.id);
});
setLayerMode('text');

/* ---------- Section 3: crust types + isostasy ---------- */
const CR = {
  cont: {
    t: 'Continental crust',
    rows: [
      'Thicker (30–70 km) but less dense',
      'Mostly granite',
      'Forms landmasses: mountains, valleys, plains',
      'Supports ecosystems, settlements, and natural resources',
    ],
  },
  ocean: {
    t: 'Oceanic crust',
    rows: [
      'Thinner (5–10 km) but denser',
      'Mostly basalt, a dark iron-rich rock',
      'Forms the seafloor beneath the oceans',
      'Dense, so it sinks beneath continental crust at subduction zones',
    ],
  },
};
let crType = 'cont';
function drawIso() {
  const t = +$('#thick').value;
  $('#thickVal').textContent = t;
  const svg = $('#isoSvg');
  svg.setAttribute('viewBox', '0 0 400 300');
  const SEA = 118, FLOOR = 140, OC = 14, K = 1.6;
  const LT = SEA - t * 0.18 * K;
  const RB = Math.max(SEA + t * 0.82 * K, FLOOR + OC + 6);
  const m = (t - 25) * 0.9 + 10;
  const coastX = 150 + (55 * (SEA - LT)) / (FLOOR - LT);
  const cont = crType === 'cont';
  const oOp = cont ? 0.5 : 1, cOp = cont ? 1 : 0.5;
  const halo = "paint-order='stroke' stroke='rgba(0,0,0,.7)' stroke-width='3' stroke-linejoin='round'";
  const tx = (x, y, s, size, anchor, extra) => `<text x='${x}' y='${y}' font-size='${size || 11}' text-anchor='${anchor || 'middle'}' fill='#fff' ${halo} ${extra || ''}>${s}</text>`;
  const dim = (x, y1, y2) => `<g stroke='#fff' stroke-width='1.5' opacity='.9'><line x1='${x}' y1='${y1}' x2='${x}' y2='${y2}'/><line x1='${x - 4}' y1='${y1}' x2='${x + 4}' y2='${y1}'/><line x1='${x - 4}' y1='${y2}' x2='${x + 4}' y2='${y2}'/></g>`;
  const pk = LT - m;
  const defs = `<defs>
    <linearGradient id='gSky' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#081326'/><stop offset='1' stop-color='#245a8f'/></linearGradient>
    <linearGradient id='gSea' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#4aa3ec'/><stop offset='1' stop-color='#17538f'/></linearGradient>
    <linearGradient id='gMantle' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#e2672b'/><stop offset='.55' stop-color='#b4401c'/><stop offset='1' stop-color='#661a0c'/></linearGradient>
    <linearGradient id='gGran' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#cfae84'/><stop offset='1' stop-color='#9a7850'/></linearGradient>
    <linearGradient id='gBas' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#566073'/><stop offset='1' stop-color='#262b35'/></linearGradient>
    <pattern id='pGran' width='12' height='12' patternUnits='userSpaceOnUse'><rect width='12' height='12' fill='url(#gGran)'/><circle cx='2' cy='3' r='1.1' fill='#f0dcc0' opacity='.7'/><circle cx='8' cy='8' r='1.3' fill='#5f452c' opacity='.55'/><circle cx='7' cy='2' r='.8' fill='#fff3dc' opacity='.6'/><circle cx='3' cy='10' r='.9' fill='#7a5b3a' opacity='.5'/></pattern>
    <pattern id='pBas' width='10' height='7' patternUnits='userSpaceOnUse'><rect width='10' height='7' fill='url(#gBas)'/><path d='M0 3.5 Q2.5 1 5 3.5 T10 3.5' stroke='#7b879b' stroke-width='.7' fill='none' opacity='.55'/></pattern>
    <clipPath id='cpIso'><rect width='400' height='300' rx='14'/></clipPath>
  </defs>`;
  const selStroke = (on) => (on ? "stroke='#fff' stroke-width='2.5' stroke-linejoin='round'" : "stroke='#000' stroke-opacity='.35' stroke-width='1'");
  svg.innerHTML =
    defs +
    "<g clip-path='url(#cpIso)'>" +
    "<rect width='400' height='300' fill='url(#gSky)'/>" +
    "<rect y='134' width='400' height='166' fill='url(#gMantle)'/>" +
    `<polygon points='${coastX},${SEA} 400,${SEA} 400,${FLOOR} 205,${FLOOR}' fill='url(#gSea)'/>` +
    `<line x1='${coastX}' y1='${SEA}' x2='400' y2='${SEA}' stroke='#bfe2ff' stroke-width='1.5' opacity='.8'/>` +
    `<g opacity='${oOp}'><polygon points='205,${FLOOR} 400,${FLOOR} 400,${FLOOR + OC} 205,${FLOOR + OC}' fill='url(#pBas)' ${selStroke(!cont)}/></g>` +
    `<g opacity='${cOp}'><polygon points='0,${LT} 150,${LT} 205,${FLOOR} 205,${FLOOR + OC} 165,${RB} 0,${RB}' fill='url(#pGran)' ${selStroke(cont)}/>` +
    `<polygon points='18,${LT} 62,${pk} 112,${LT}' fill='#6c7d49'/><polygon points='88,${LT} 122,${LT - m * 0.55} 150,${LT}' fill='#566638'/><polygon points='62,${pk} 47,${pk + m * 0.32} 77,${pk + m * 0.32}' fill='#f4f8ff'/></g>` +
    `<line x1='0' y1='${SEA}' x2='${coastX}' y2='${SEA}' stroke='#fff' stroke-dasharray='4 4' opacity='.55'/>` +
    '</g>' +
    `<rect x='.5' y='.5' width='399' height='299' rx='14' fill='none' stroke='#ffffff' stroke-opacity='.18'/>` +
    tx(14, 24, "Earth's crust: cross-section", 12, 'start', "font-weight='700'") +
    tx(62, Math.max(44, pk - 8), 'Mountain', 11) +
    tx(394, SEA - 6, 'Sea level', 10.5, 'end') +
    tx(75, SEA + 12, 'Continental crust', 12, 'middle', "font-weight='700'") +
    tx(75, SEA + 26, 'Granite · ρ ≈ 2.7 g/cm³', 9.5) +
    dim(138, LT, RB) +
    tx(144, (LT + RB) / 2 + 4, t + ' km', 11, 'start', "font-weight='700'") +
    tx(75, RB + 16, '▲ Crustal root', 11) +
    tx(300, (SEA + FLOOR) / 2 + 4, 'Ocean water', 11) +
    tx(270, FLOOR + 11, 'Oceanic crust · Basalt', 10) +
    dim(352, FLOOR, FLOOR + OC) +
    tx(358, FLOOR + 11, '~7 km', 10, 'start', "font-weight='700'") +
    tx(300, FLOOR + OC + 18, 'ρ ≈ 3.0 g/cm³', 10) +
    tx(200, 284, 'Upper mantle: hot, dense, slowly flowing (ρ ≈ 3.3 g/cm³)', 11);
}
function drawIsoOld() {
  const t = +$('#thick').value;
  $('#thickVal').textContent = t;
  const k = 1.7,
    sea = 120;
  const above = t * 0.18 * k,
    below = t * 0.82 * k;
  const ot = 7,
    oAbove = 3,
    oBelow = ot * k * 0.9;
  const hi = crType === 'cont';
  $('#isoSvg').innerHTML =
    '<rect width="400" height="260" fill="#0b1b33"/>' +
    '<rect y="' +
    (sea + 8) +
    '" width="400" height="140" fill="#e0662a"/>' +
    '<rect x="200" y="' +
    sea +
    '" width="200" height="20" fill="#2b6cb0" opacity=".7"/>' +
    '<rect x="215" y="' +
    (sea + 20) +
    '" width="170" height="' +
    oBelow +
    '" fill="#3b4a5e" stroke="' +
    (hi ? 'none' : '#fff') +
    '" stroke-width="3"/>' +
    '<rect x="15" y="' +
    (sea - above) +
    '" width="170" height="' +
    (above + below) +
    '" fill="#a9855a" stroke="' +
    (hi ? '#fff' : 'none') +
    '" stroke-width="3"/>' +
    '<polygon points="15,' +
    (sea - above) +
    ' 60,' +
    (sea - above - 18) +
    ' 100,' +
    (sea - above) +
    '" fill="#7a8c4b"/>' +
    '<text x="100" y="' +
    (sea + 8) +
    '" fill="#fff" font-size="12" text-anchor="middle">Continental</text>' +
    '<text x="300" y="' +
    (sea + 18 + 14) +
    '" fill="#fff" font-size="12" text-anchor="middle">Oceanic</text>' +
    '<text x="200" y="250" fill="#fff" font-size="12" text-anchor="middle">Mantle (denser, hot, soft)</text>' +
    '<line x1="0" y1="' + sea + '" x2="400" y2="' + sea + '" stroke="#fff" stroke-dasharray="4 3" opacity=".6"/>' +
    '<text x="4" y="' + (sea - 4) + '" fill="#fff" font-size="11">Sea level</text>' +
    '<text x="62" y="' + (sea - above - 24) + '" fill="#fff" font-size="11" text-anchor="middle">Mountain</text>' +
    '<text x="100" y="' + (sea + 22) + '" fill="#2a1a08" font-size="11" text-anchor="middle">Granite</text>' +
    '<text x="100" y="' + (sea + below - 4) + '" fill="#2a1a08" font-size="11" text-anchor="middle">Crustal root</text>' +
    '<text x="300" y="' + (sea + 14) + '" fill="#fff" font-size="11" text-anchor="middle">Ocean water</text>' +
    '<text x="300" y="' + (sea + 50) + '" fill="#fff" font-size="11" text-anchor="middle">Basalt</text>';
  void oAbove;
}
function showCrust() {
  const c = CR[crType];
  $('#crustInfo').innerHTML =
    '<h3>' +
    c.t +
    '</h3><ul>' +
    c.rows.map(r => '<li>' + r + '</li>').join('') +
    '</ul>';
  $$('#crustTabs button').forEach(b =>
    b.classList.toggle('on', b.dataset.c === crType)
  );
  drawIso();
}
$('#crustTabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) {
    crType = b.dataset.c;
    showCrust();
  }
});
$('#thick').oninput = drawIso;
showCrust();

/* ---------- Section 4: plate boundary diagrams ---------- */
const DEF = `
  <defs>
    <linearGradient id="sea" x2="0" y2="1">
      <stop stop-color="#37b9e8" stop-opacity=".82"/>
      <stop offset="1" stop-color="#07518b" stop-opacity=".92"/>
    </linearGradient>
    <linearGradient id="mantle" x2="0" y2="1">
      <stop stop-color="#e78b48"/>
      <stop offset=".48" stop-color="#b94d32"/>
      <stop offset="1" stop-color="#682c38"/>
    </linearGradient>
    <linearGradient id="basalt" x2="0" y2="1">
      <stop stop-color="#71899a"/>
      <stop offset=".55" stop-color="#344b61"/>
      <stop offset="1" stop-color="#1c3048"/>
    </linearGradient>
    <linearGradient id="continent" x2="0" y2="1">
      <stop stop-color="#d8b77e"/>
      <stop offset=".5" stop-color="#a77b4d"/>
      <stop offset="1" stop-color="#654b3d"/>
    </linearGradient>
    <linearGradient id="magma" x2="0" y2="1">
      <stop stop-color="#fff1a6"/>
      <stop offset=".35" stop-color="#ff9c43"/>
      <stop offset="1" stop-color="#d83b2d"/>
    </linearGradient>
    <filter id='fxRock' x='0' y='0' width='480' height='300' filterUnits='userSpaceOnUse' color-interpolation-filters='sRGB'>
      <feTurbulence type='fractalNoise' baseFrequency='.02 .045' numOctaves='4' seed='7' result='coarse'/>
      <feTurbulence type='fractalNoise' baseFrequency='.08 .11' numOctaves='3' seed='14' result='bump'/>
      <feTurbulence type='fractalNoise' baseFrequency='.7' numOctaves='2' seed='3' result='fine'/>
      <feTurbulence type='fractalNoise' baseFrequency='.012 .16' numOctaves='3' seed='12' result='strata'/>
      <feColorMatrix in='coarse' type='matrix' values='0 0 0 0 .06  0 0 0 0 .04  0 0 0 0 .03  1.5 0 0 0 -.55' result='blotch'/>
      <feColorMatrix in='strata' type='matrix' values='0 0 0 0 .05  0 0 0 0 .03  0 0 0 0 .02  1.8 0 0 0 -.8' result='bands'/>
      <feColorMatrix in='fine' type='matrix' values='0 0 0 0 1  0 0 0 0 .96  0 0 0 0 .88  3.2 0 0 0 -1.95' result='flecks'/>
      <feDiffuseLighting in='bump' surfaceScale='5' diffuseConstant='1' lighting-color='#fff' result='relief'>
        <feDistantLight azimuth='225' elevation='48'/>
      </feDiffuseLighting>
      <feColorMatrix in='relief' type='matrix' values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.5 0 0 0 -1.95' result='reliefHi'/>
      <feColorMatrix in='relief' type='matrix' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.2 0 0 0 1.55' result='reliefLo'/>
      <feMerge>
        <feMergeNode in='blotch'/>
        <feMergeNode in='bands'/>
        <feMergeNode in='reliefLo'/>
        <feMergeNode in='reliefHi'/>
        <feMergeNode in='flecks'/>
      </feMerge>
    </filter>
    <filter id='fxLand' x='0' y='0' width='480' height='300' filterUnits='userSpaceOnUse' color-interpolation-filters='sRGB'>
      <feTurbulence type='fractalNoise' baseFrequency='.05' numOctaves='4' seed='31' result='n'/>
      <feTurbulence type='fractalNoise' baseFrequency='.12 .09' numOctaves='3' seed='2' result='m'/>
      <feTurbulence type='fractalNoise' baseFrequency='.09 .12' numOctaves='3' seed='19' result='bump'/>
      <feColorMatrix in='n' type='matrix' values='0 0 0 0 .04  0 0 0 0 .15  0 0 0 0 .07  1.8 0 0 0 -.65' result='moss'/>
      <feColorMatrix in='m' type='matrix' values='0 0 0 0 .82  0 0 0 0 .78  0 0 0 0 .46  2.8 0 0 0 -1.45' result='dry'/>
      <feDiffuseLighting in='bump' surfaceScale='4' diffuseConstant='1' lighting-color='#fff' result='relief'>
        <feDistantLight azimuth='225' elevation='50'/>
      </feDiffuseLighting>
      <feColorMatrix in='relief' type='matrix' values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.5 0 0 0 -1.95' result='reliefHi'/>
      <feColorMatrix in='relief' type='matrix' values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.2 0 0 0 1.55' result='reliefLo'/>
      <feMerge>
        <feMergeNode in='moss'/>
        <feMergeNode in='reliefLo'/>
        <feMergeNode in='reliefHi'/>
        <feMergeNode in='dry'/>
      </feMerge>
    </filter>
    <filter id='fxWater' x='0' y='0' width='480' height='300' filterUnits='userSpaceOnUse' color-interpolation-filters='sRGB'>
      <feTurbulence type='fractalNoise' baseFrequency='.01 .13' numOctaves='3' seed='5' result='n'/>
      <feColorMatrix in='n' type='matrix' values='0 0 0 0 .72  0 0 0 0 .94  0 0 0 0 1  2.6 0 0 0 -1.15'/>
    </filter>
    <filter id='fxMantle' x='0' y='0' width='480' height='300' filterUnits='userSpaceOnUse' color-interpolation-filters='sRGB'>
      <feTurbulence type='fractalNoise' baseFrequency='.014 .035' numOctaves='4' seed='21' result='n'/>
      <feColorMatrix in='n' type='matrix' values='0 0 0 0 1  0 0 0 0 .78  0 0 0 0 .42  2.2 0 0 0 -.95' result='glow'/>
      <feColorMatrix in='n' type='matrix' values='0 0 0 0 .32  0 0 0 0 .08  0 0 0 0 .1  -1.9 0 0 0 1.15' result='dark'/>
      <feMerge>
        <feMergeNode in='dark'/>
        <feMergeNode in='glow'/>
      </feMerge>
    </filter>
    <pattern id='rockGrain' width='480' height='300' patternUnits='userSpaceOnUse'><rect width='480' height='300' filter='url(#fxRock)'/></pattern>
    <pattern id='landGrain' width='480' height='300' patternUnits='userSpaceOnUse'><rect width='480' height='300' filter='url(#fxLand)'/></pattern>
    <pattern id='oceanGrain' width='480' height='300' patternUnits='userSpaceOnUse'><rect width='480' height='300' filter='url(#fxWater)'/></pattern>
    <pattern id='mantleGrain' width='480' height='300' patternUnits='userSpaceOnUse'><rect width='480' height='300' filter='url(#fxMantle)'/></pattern>
    <filter id="softGlow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <marker id="ah" markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto">
      <path d="M0 0L8 4L0 8Z" fill="#f4f8ff"/>
    </marker>
  </defs>
  <rect width="480" height="300" rx="14" fill="#07172c"/>
  <path d="M0 0H480V300H0Z" fill="url(#rockGrain)" opacity=".18"/>
  <g opacity=".42" fill="none" stroke="#355477">
    <path d="M0 34H480M0 266H480"/>
    <path d="M24 0V300M456 0V300"/>
  </g>
`;
const arrow = (x1, y1, x2, y2, cls) => `
  <g class="plate-force ${cls || ''}">
    <path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="#f4f8ff" stroke-width="3.5" stroke-linecap="round" marker-end="url(#ah)"/>
  </g>`;
const lab = (x, y, s, anchor = 'start') => `
  <text x="${x}" y="${y}" text-anchor="${anchor}" class="geo-label">${s}</text>`;
/* 3D block diagram for continental collision (oblique projection) */
const COL3D = (() => {
  const dx = 60;
  const dy = -38;
  const xs = [24, 110, 150, 182, 205, 216, 232, 262, 298, 342, 390];
  const surf = [128, 127, 118, 96, 72, 64, 80, 100, 120, 126, 128];
  const moho = [170, 171, 174, 186, 198, 202, 198, 188, 180, 176, 175];
  const base = [208, 208, 212, 226, 238, 244, 240, 228, 216, 210, 208];
  const last = xs.length - 1;
  const r1 = (v) => Math.round(v * 10) / 10;
  const pts = (arr) => xs.map((x, i) => [x, arr[i]]);
  const rev = (p) => p.slice().reverse();
  const S = pts(surf);
  const M = pts(moho);
  const B = pts(base);
  const seg = (p) => {
    let d = '';
    for (let i = 0; i < p.length - 1; i++) {
      const p0 = p[i - 1] || p[i];
      const p1 = p[i];
      const p2 = p[i + 1];
      const p3 = p[i + 2] || p2;
      d += 'C' + r1(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + r1(p1[1] + (p2[1] - p0[1]) / 6) + ' ' + r1(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + r1(p2[1] - (p3[1] - p1[1]) / 6) + ' ' + p2[0] + ' ' + p2[1];
    }
    return d;
  };
  const line = (p) => p.map((q) => 'L' + q[0] + ' ' + q[1]).join('');
  const crustD = 'M24 128' + line(S.slice(1)) + 'L390 ' + moho[last] + seg(rev(M)) + 'Z';
  const mantleD = 'M24 ' + moho[0] + seg(M) + 'L390 ' + base[last] + seg(rev(B)) + 'Z';
  const asthD = 'M24 ' + base[0] + seg(B) + 'L390 262L24 262Z';
  const layer = (d, g, tex) => `<path d='${d}' fill='url(#${g})'/><path d='${d}' fill='url(#${tex})' opacity='.26'/>`;

  let strata = '';
  [0.28, 0.56, 0.8].forEach((t, k) => {
    const mid = pts(surf.map((s, i) => s + t * (moho[i] - s)));
    strata += `<path d='M${mid[0][0]} ${r1(mid[0][1])}${seg(mid)}' fill='none' stroke='${k === 1 ? '#f0c9a0' : '#2a1710'}' stroke-opacity='.32' stroke-width='1.3'/>`;
  });
  const lithMid = pts(moho.map((m, i) => m + 0.5 * (base[i] - m)));
  strata += `<path d='M24 ${r1(lithMid[0][1])}${seg(lithMid)}' fill='none' stroke='#fff' stroke-opacity='.22' stroke-width='1.2'/>`;

  let flank = '';
  let green = '';
  let rock = '';
  let cracks = '';
  for (let i = 0; i < last; i++) {
    const a = S[i];
    const b = S[i + 1];
    const q = 'M' + a[0] + ' ' + a[1] + 'L' + b[0] + ' ' + b[1] + 'L' + (b[0] + dx) + ' ' + (b[1] + dy) + 'L' + (a[0] + dx) + ' ' + (a[1] + dy) + 'Z';
    const sl = (b[1] - a[1]) / (b[0] - a[0]);
    const isRock = Math.min(a[1], b[1]) < 112;
    let fill = '#5d8260';
    if (isRock) {
      fill = sl < -0.05 ? '#5f5d58' : sl > 0.05 ? '#9a978d' : '#7c7a73';
    } else {
      fill = sl < -0.05 ? '#44654d' : sl > 0.05 ? '#6f9570' : i < 4 ? '#5d8260' : '#527a5a';
    }
    flank += `<path d='${q}' fill='${fill}' stroke='${fill}' stroke-width='.8' stroke-linejoin='round'/>`;
    if (isRock) {
      rock += q;
      [0.33, 0.66].forEach((t) => {
        cracks += 'M' + r1(a[0] + dx * t) + ' ' + r1(a[1] + dy * t) + 'L' + r1(b[0] + dx * t) + ' ' + r1(b[1] + dy * t);
      });
    } else {
      green += q;
    }
  }

  const back = S.map((p) => [p[0] + dx, p[1] + dy]);
  const topD = 'M24 128' + line(S.slice(1)) + line(rev(back)) + 'Z';
  const frontD = 'M24 128' + line(S.slice(1)) + 'L390 262L24 262Z';
  const edgeD = 'M24 128' + line(S.slice(1));
  const mohoD = 'M24 ' + moho[0] + seg(M);
  const baseD = 'M24 ' + base[0] + seg(B);
  const yArrow = (d) => `<path d='${d}' fill='none' stroke='#2a1a05' stroke-opacity='.4' stroke-width='7' stroke-linecap='round'/><path d='${d}' fill='none' stroke='#ffe27a' stroke-width='4.2' stroke-linecap='round' marker-end='url(#ahY)'/>`;
  const dot = (x, y) => `<circle cx='${x}' cy='${y}' r='2.6' fill='#fff' stroke='#10202f' stroke-width='1'/>`;

  return `
      <defs>
        <linearGradient id='cCrust' x2='0' y2='1'><stop stop-color='#c79267'/><stop offset='1' stop-color='#8d5a3f'/></linearGradient>
        <linearGradient id='cLith' x2='0' y2='1'><stop stop-color='#efcdb4'/><stop offset='1' stop-color='#cfa588'/></linearGradient>
        <linearGradient id='cAsth' x2='0' y2='1'><stop stop-color='#f7a53f'/><stop offset='1' stop-color='#e0711f'/></linearGradient>
        <linearGradient id='sCrust' x2='0' y2='1'><stop stop-color='#9c6e4c'/><stop offset='1' stop-color='#6a432f'/></linearGradient>
        <linearGradient id='sLith' x2='0' y2='1'><stop stop-color='#cdaa8f'/><stop offset='1' stop-color='#a8806a'/></linearGradient>
        <linearGradient id='sAsth' x2='0' y2='1'><stop stop-color='#d98a2e'/><stop offset='1' stop-color='#b95a17'/></linearGradient>
        <marker id='ahY' markerWidth='5' markerHeight='5' refX='3.4' refY='2.5' orient='auto'><path d='M0 0L5 2.5L0 5Z' fill='#ffe27a' stroke='#2a1a05' stroke-width='.4'/></marker>
        <filter id='blurS' x='-5%' y='-60%' width='110%' height='220%'><feGaussianBlur stdDeviation='3'/></filter>
        <filter id='blurM' x='-10%' y='-60%' width='120%' height='220%'><feGaussianBlur stdDeviation='7'/></filter>
        <linearGradient id='lightFront' x2='0' y2='1'><stop stop-color='#fff' stop-opacity='.2'/><stop offset='.4' stop-color='#fff' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.32'/></linearGradient>
        <linearGradient id='lightTop' x1='1' y1='1' x2='0' y2='0'><stop stop-color='#000' stop-opacity='.1'/><stop offset='1' stop-color='#fff' stop-opacity='.2'/></linearGradient>
        <linearGradient id='castSh' gradientUnits='userSpaceOnUse' x1='300' y1='112' x2='430' y2='100'><stop stop-color='#000' stop-opacity='.4'/><stop offset='1' stop-color='#000' stop-opacity='0'/></linearGradient>
        <clipPath id='frontClip'><path d='${frontD}'/></clipPath>
      </defs>
      <g transform='translate(30 4) scale(.93)'>
        <path d='M20 262H392L452 224L474 248L402 284H10Z' fill='#000' opacity='.5' filter='url(#blurM)'/>
        ${layer('M390 128L450 90V137L390 175Z', 'sCrust', 'rockGrain')}
        ${layer('M390 175L450 137V170L390 208Z', 'sLith', 'rockGrain')}
        ${layer('M390 208L450 170V224L390 262Z', 'sAsth', 'mantleGrain')}
        ${layer(asthD, 'cAsth', 'mantleGrain')}
        ${layer(mantleD, 'cLith', 'rockGrain')}
        ${layer(crustD, 'cCrust', 'rockGrain')}
        ${strata}
        <path d='${frontD}' fill='url(#lightFront)'/>
        <path d='M390 128L450 90V224L390 262Z' fill='#000' opacity='.24'/>
        <g clip-path='url(#frontClip)'>
          <path d='${mohoD}' transform='translate(0 3)' fill='none' stroke='#000' stroke-opacity='.32' stroke-width='7' filter='url(#blurS)'/>
          <path d='${baseD}' transform='translate(0 3)' fill='none' stroke='#000' stroke-opacity='.32' stroke-width='7' filter='url(#blurS)'/>
        </g>
        <path d='${mohoD}' fill='none' stroke='#2a1710' stroke-opacity='.6' stroke-width='1.6'/>
        <path d='${mohoD}' transform='translate(0 1.6)' fill='none' stroke='#ffe3c4' stroke-opacity='.35' stroke-width='1'/>
        <path d='${baseD}' fill='none' stroke='#7a3a10' stroke-opacity='.55' stroke-width='1.6'/>
        <path d='${baseD}' transform='translate(0 1.6)' fill='none' stroke='#ffd9a0' stroke-opacity='.4' stroke-width='1'/>
        <path d='M166 104C184 138 198 170 214 202' fill='none' stroke='#241812' stroke-width='2.6' stroke-linecap='round'/>
        <path d='M168 105C186 139 200 171 216 202' fill='none' stroke='#e2b98f' stroke-opacity='.55' stroke-width='1'/>
        <g fill='#ff6a3c' stroke='#3b0d03' stroke-width='.6'>
          <circle cx='176' cy='122' r='2.8'/>
          <circle cx='192' cy='154' r='2.8'/>
          <circle cx='207' cy='186' r='2.8'/>
        </g>
        ${flank}
        <path d='${green}' fill='url(#landGrain)' opacity='.3'/>
        <path d='${rock}' fill='url(#rockGrain)' opacity='.26'/>
        <path d='${cracks}' fill='none' stroke='#1c1a17' stroke-opacity='.3' stroke-width='1'/>
        <path d='M216 64L276 26' fill='none' stroke='#ece8dc' stroke-opacity='.55' stroke-width='1.6'/>
        <path d='${topD}' fill='url(#lightTop)'/>
        <path d='M298 120L358 82L402 88L450 90L390 128L342 126Z' fill='url(#castSh)'/>
        <path d='${edgeD}' transform='translate(0 -1.2)' fill='none' stroke='#fff' stroke-opacity='.4' stroke-width='1' stroke-linejoin='round'/>
        <path d='M24.8 130V260' fill='none' stroke='#fff' stroke-opacity='.3' stroke-width='1'/>
        <path d='M24 128${line(S.slice(1))}' fill='none' stroke='#1b1713' stroke-opacity='.65' stroke-width='1.4' stroke-linejoin='round'/>
        <path d='M24 128V262H390L450 224V90' fill='none' stroke='#12202f' stroke-opacity='.75' stroke-width='1.6' stroke-linejoin='round'/>
        <path d='M390 128V262' fill='none' stroke='#12202f' stroke-opacity='.6' stroke-width='1.4'/>
        ${yArrow('M62 109L134 109')}
        ${yArrow('M412 109L340 109')}
        ${yArrow('M44 190C100 192 150 196 190 220')}
        ${yArrow('M376 192C320 194 276 186 244 160')}
        <path d='M188 19L252 41' fill='none' stroke='#f4f8ff' stroke-width='1.2'/>
        ${dot(252, 41)}
        <path d='M96 190V276' fill='none' stroke='#f4f8ff' stroke-width='1.2'/>
        ${dot(96, 190)}
        <path d='M330 193V276' fill='none' stroke='#f4f8ff' stroke-width='1.2'/>
        ${dot(330, 193)}
        ${lab(90, 22, 'Mountain range')}
        ${lab(32, 157, 'Continental crust')}
        ${lab(276, 152, 'Continental crust')}
        ${lab(108, 246, 'Asthenosphere')}
        ${lab(96, 288, 'Continental mantle', 'middle')}
        ${lab(330, 288, 'Continental mantle', 'middle')}
        <g class='diagram-callout'><circle cx='284' cy='58' r='12'/><text x='284' y='62'>1</text></g>
        <g class='diagram-callout'><circle cx='222' cy='226' r='12'/><text x='222' y='230'>2</text></g>
      </g>
      <path d='M46 123H40V197H46' fill='none' stroke='#f4f8ff' stroke-width='1.5'/>
      <text transform='translate(28 160) rotate(-90)' text-anchor='middle' class='geo-label'>Lithosphere</text>
  `;
})();
/* Animated 3D seafloor-spreading diagram (divergent boundary) */
const DIV3D = (() => {
  const C = 240;
  const r1 = (v) => Math.round(v * 10) / 10;
  const persp = (d, y) => r1(C + d * (1 - ((100 - y) * 0.213) / 48));
  const crustD = 'M24 100H198Q240 124 282 100H456V134C360 134 290 134 265 128Q240 112 215 128C190 134 120 134 24 134Z';
  const lithD = 'M24 134C120 134 190 134 215 128Q240 112 265 128C290 134 360 134 456 134V172C370 172 310 168 275 152Q240 126 205 152C170 168 110 172 24 172Z';
  const asthD = 'M24 172C110 172 170 168 205 152Q240 126 275 152C310 168 370 172 456 172V262H24Z';
  const frontD = 'M24 100H198Q240 124 282 100H456V262H24Z';
  const topD = 'M24 100H198Q240 124 282 100H456L410 52H266Q240 60 214 52H70Z';
  const mohoD = 'M24 134C120 134 190 134 215 128Q240 112 265 128C290 134 360 134 456 134';
  const labD = 'M24 172C110 172 170 168 205 152Q240 126 275 152C310 168 370 172 456 172';
  const lavaD = 'M232 116Q240 122 248 116L244 56H236Z';

  // Seafloor stripes on the top surface slide outward from the ridge
  const topStripes = [1, -1].map((sgn) => {
    let s = '';
    for (let k = 0; k <= 8; k++) {
      const d0 = 6 + 28 * k;
      const d1 = d0 + 28;
      const a0 = 'M' + persp(sgn * d0, 130) + ' 130L' + persp(sgn * d0, 40) + ' 40';
      const a1 = 'M' + persp(sgn * d1, 130) + ' 130L' + persp(sgn * d1, 40) + ' 40';
      s += `<path d='${a0}' fill='none' stroke='#5a4528' stroke-opacity='.5' stroke-width='1.2'><animate attributeName='d' values='${a0};${a1}' dur='4s' repeatCount='indefinite'/>${k === 0 ? "<animate attributeName='opacity' values='0;1;1' keyTimes='0;.3;1' dur='4s' repeatCount='indefinite'/>" : ''}</path>`;
    }
    return `<g clip-path='url(#${sgn > 0 ? 'dvR' : 'dvL'})'>${s}</g>`;
  }).join('');

  // Dark red patches drift outward with the plates
  const blobSet = [[22, 80, 1.2], [52, 66, 1.5], [84, 90, 1], [102, 72, 0.9]];
  const blobs = [1, -1].map((sgn) => {
    let s = '';
    [-112, 0, 112, 224].forEach((o) => {
      blobSet.forEach((b) => {
        const x = C + sgn * (b[0] + o);
        s += `<path transform='translate(${x} ${b[1]}) scale(${b[2]})' d='M0 0L9-3L17 2L14 9L6 11L-2 7Z' fill='#8a1f1f' fill-opacity='.9'/>`;
      });
    });
    return `<g clip-path='url(#${sgn > 0 ? 'dvR' : 'dvL'})'><g><animateTransform attributeName='transform' type='translate' from='0 0' to='${sgn * 112} 0' dur='16s' repeatCount='indefinite'/>${s}</g></g>`;
  }).join('');

  // Vertical divisions in the crust of the front face
  const frontLines = [1, -1].map((sgn) => {
    let s = '';
    for (let k = -2; k <= 8; k++) {
      const x = C + sgn * (6 + 28 * k);
      s += `<path d='M${x} 96V140' stroke='#5a4528' stroke-opacity='.5' stroke-width='1.2'/>`;
    }
    return `<g clip-path='url(#${sgn > 0 ? 'dvR' : 'dvL'})'><g><animateTransform attributeName='transform' type='translate' from='0 0' to='${sgn * 28} 0' dur='4s' repeatCount='indefinite'/>${s}</g></g>`;
  }).join('');

  // Rising magma particles
  let sparks = '';
  for (let i = 0; i < 20; i++) {
    const side = ((i * 37) % 21) - 10;
    const x0 = C + side * 5.2;
    const x1 = C + side * 0.5;
    const r = 1.4 + (i % 3) * 0.7;
    const col = i % 3 === 0 ? '#ffe27a' : i % 3 === 1 ? '#ff9a3c' : '#ff4a2a';
    const dur = 3.6 + (i % 4) * 0.4;
    const begin = '-' + r1(i * 0.37) + 's';
    sparks += `<circle r='${r}' fill='${col}'><animate attributeName='cy' values='250;130' dur='${dur}s' begin='${begin}' repeatCount='indefinite'/><animate attributeName='cx' values='${r1(x0)};${r1(x1)}' dur='${dur}s' begin='${begin}' repeatCount='indefinite'/><animate attributeName='opacity' values='0;1;1;0' keyTimes='0;.15;.75;1' dur='${dur}s' begin='${begin}' repeatCount='indefinite'/></circle>`;
  }

  return `
      <defs>
        <linearGradient id='dvTopG' x2='0' y2='1'><stop stop-color='#e4d5a8'/><stop offset='1' stop-color='#c3a96f'/></linearGradient>
        <linearGradient id='dvCrustG' x2='0' y2='1'><stop stop-color='#e9dbb0'/><stop offset='1' stop-color='#c9b17b'/></linearGradient>
        <linearGradient id='dvLithG' x2='0' y2='1'><stop stop-color='#a3a233'/><stop offset='1' stop-color='#6c7425'/></linearGradient>
        <radialGradient id='dvAsthG' gradientUnits='userSpaceOnUse' cx='240' cy='196' r='210'><stop stop-color='#fff0a0'/><stop offset='.2' stop-color='#ffc23a'/><stop offset='.5' stop-color='#f0701f'/><stop offset='.8' stop-color='#c23a22'/><stop offset='1' stop-color='#6f2230'/></radialGradient>
        <linearGradient id='dvLavaG' x2='1' y2='0'><stop stop-color='#d62a1e'/><stop offset='.5' stop-color='#ffe27a'/><stop offset='1' stop-color='#d62a1e'/></linearGradient>
        <radialGradient id='dvGlowG'><stop stop-color='#ffe9a0' stop-opacity='.9'/><stop offset='.45' stop-color='#ff8a2a' stop-opacity='.4'/><stop offset='1' stop-color='#ff5a1f' stop-opacity='0'/></radialGradient>
        <linearGradient id='dvLightF' x2='0' y2='1'><stop stop-color='#fff' stop-opacity='.16'/><stop offset='.35' stop-color='#fff' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.24'/></linearGradient>
        <linearGradient id='dvLightT' x2='0' y2='1'><stop stop-color='#000' stop-opacity='.24'/><stop offset='.7' stop-color='#000' stop-opacity='0'/><stop offset='1' stop-color='#fff' stop-opacity='.1'/></linearGradient>
        <filter id='dvBlur' filterUnits='userSpaceOnUse' x='0' y='0' width='480' height='300'><feGaussianBlur stdDeviation='6'/></filter>
        <filter id='dvBlurS' filterUnits='userSpaceOnUse' x='0' y='0' width='480' height='300'><feGaussianBlur stdDeviation='3'/></filter>
        <clipPath id='dvTop'><path d='${topD}'/></clipPath>
        <clipPath id='dvCrust'><path d='${crustD}'/></clipPath>
        <clipPath id='dvFront'><path d='${frontD}'/></clipPath>
        <clipPath id='dvR'><rect x='240' y='0' width='240' height='300'/></clipPath>
        <clipPath id='dvL'><rect x='0' y='0' width='240' height='300'/></clipPath>
      </defs>
      <path d='M30 262H452L472 278H12Z' fill='#000' opacity='.5' filter='url(#dvBlur)'/>
      <path d='${asthD}' fill='url(#dvAsthG)'/>
      <path d='${asthD}' fill='url(#mantleGrain)' opacity='.25'/>
      <ellipse cx='240' cy='200' rx='74' ry='46' fill='url(#dvGlowG)'><animate attributeName='opacity' values='.65;1;.65' dur='2.4s' repeatCount='indefinite'/></ellipse>
      <g clip-path='url(#dvFront)'>
        <path d='M232 205C200 205 150 200 96 186' fill='none' stroke='#fff' stroke-opacity='.8' stroke-width='2.4' stroke-linecap='round' stroke-dasharray='4 7' marker-end='url(#ah)'><animate attributeName='stroke-dashoffset' from='0' to='-22' dur='1.6s' repeatCount='indefinite'/></path>
        <path d='M248 205C280 205 330 200 384 186' fill='none' stroke='#fff' stroke-opacity='.8' stroke-width='2.4' stroke-linecap='round' stroke-dasharray='4 7' marker-end='url(#ah)'><animate attributeName='stroke-dashoffset' from='0' to='-22' dur='1.6s' repeatCount='indefinite'/></path>
      </g>
      <path d='${lithD}' fill='url(#dvLithG)'/>
      <path d='${lithD}' fill='url(#rockGrain)' opacity='.2'/>
      <path d='${crustD}' fill='url(#dvCrustG)'/>
      <path d='${crustD}' fill='url(#rockGrain)' opacity='.2'/>
      <g clip-path='url(#dvCrust)'>${frontLines}</g>
      <g clip-path='url(#dvFront)'>
        <path d='${mohoD}' transform='translate(0 3)' fill='none' stroke='#000' stroke-opacity='.3' stroke-width='7' filter='url(#dvBlurS)'/>
        <path d='${labD}' transform='translate(0 3)' fill='none' stroke='#000' stroke-opacity='.3' stroke-width='7' filter='url(#dvBlurS)'/>
      </g>
      <path d='${mohoD}' fill='none' stroke='#3a2c14' stroke-opacity='.6' stroke-width='1.6'/>
      <path d='${mohoD}' transform='translate(0 1.6)' fill='none' stroke='#fff3cf' stroke-opacity='.4' stroke-width='1'/>
      <path d='${labD}' fill='none' stroke='#3f4310' stroke-opacity='.6' stroke-width='1.6'/>
      <path d='${labD}' transform='translate(0 1.6)' fill='none' stroke='#ffe9a0' stroke-opacity='.4' stroke-width='1'/>
      <path d='${frontD}' fill='url(#dvLightF)'/>
      <rect x='236' y='114' width='8' height='138' fill='#ff4a2a' opacity='.55' filter='url(#dvBlurS)'/>
      <path d='M240 252V114' fill='none' stroke='#e8332a' stroke-width='3.2'/>
      <path d='M240 252V114' fill='none' stroke='#ffe08a' stroke-width='1.5' stroke-dasharray='6 10'><animate attributeName='stroke-dashoffset' from='0' to='-16' dur='.9s' repeatCount='indefinite'/></path>
      <g clip-path='url(#dvFront)'>${sparks}</g>
      <path d='${topD}' fill='url(#dvTopG)'/>
      <path d='${topD}' fill='url(#rockGrain)' opacity='.22'/>
      <g clip-path='url(#dvTop)'>
        ${topStripes}
        ${blobs}
        <path d='M198 100Q222 114 240 124V60Q226 56 214 52Z' fill='#000' opacity='.22'/>
        <path d='M282 100Q258 114 240 124V60Q254 56 266 52Z' fill='#fff' opacity='.12'/>
      </g>
      <path d='${topD}' fill='url(#dvLightT)'/>
      <path d='${lavaD}' fill='#ff3b1f' opacity='.65' filter='url(#dvBlurS)'><animate attributeName='opacity' values='.45;.8;.45' dur='1.8s' repeatCount='indefinite'/></path>
      <path d='${lavaD}' fill='url(#dvLavaG)'/>
      <g transform='translate(240 82)'>
        <g><animateTransform attributeName='transform' type='scale' values='.85;1.2;.85' dur='1.8s' repeatCount='indefinite'/>
          <path d='M0-30L4-4L30 0L4 4L0 30L-4 4L-30 0L-4-4Z' fill='#ff3b2a' opacity='.85' filter='url(#softGlow)'/>
          <path d='M0-20L3-3L20 0L3 3L0 20L-3 3L-20 0L-3-3Z' fill='#fff1a8'/>
        </g>
      </g>
      <path d='M24 100H198Q240 124 282 100H456' transform='translate(0 -1.2)' fill='none' stroke='#fff' stroke-opacity='.45' stroke-width='1'/>
      <path d='M24 100L70 52H214Q240 60 266 52H410L456 100V262H24Z' fill='none' stroke='#2b2418' stroke-opacity='.7' stroke-width='1.6' stroke-linejoin='round'/>
      <path d='M24.8 102V260' fill='none' stroke='#fff' stroke-opacity='.3' stroke-width='1'/>
      ${arrow(214, 40, 140, 40, 'force-left')}
      ${arrow(266, 40, 340, 40, 'force-right')}
      ${lab(240, 22, 'Mid-ocean ridge', 'middle')}
      ${lab(30, 121, 'Oceanic crust')}
      ${lab(450, 121, 'Oceanic crust', 'end')}
      ${lab(30, 157, 'Lithospheric mantle')}
      ${lab(450, 157, 'Lithospheric mantle', 'end')}
      ${lab(30, 214, 'Asthenosphere')}
      ${lab(256, 246, 'Rising magma')}
      <text x='466' y='16' text-anchor='end' font-style='italic' class='geo-note'>(Not to scale)</text>
      <text x='14' y='277' class='geo-note'>New crust is created by intruding magmas &amp;</text>
      <text x='14' y='291' class='geo-note'>lava erupting on the ocean floor as the plates move apart.</text>
      <g class='diagram-callout'><circle cx='204' cy='84' r='12'/><text x='204' y='88'>1</text></g>
      <g class='diagram-callout'><circle cx='284' cy='222' r='12'/><text x='284' y='226'>2</text></g>
  `;
})();
const BOUNDS = {
  sub: {
    t: 'Convergent boundary · oceanic–continental subduction',
    x: 'The denser oceanic plate bends and descends beneath the lighter continental plate. Water released from the sinking slab helps generate magma, which rises to feed a volcanic arc. A deep trench, earthquakes along the descending slab, and mountain building mark this active margin.',
    s: DEF + `
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stop-color="#0c2a52"/>
          <stop offset="1" stop-color="#4f93c9"/>
        </linearGradient>
        <linearGradient id="volcano" x2="0" y2="1">
          <stop stop-color="#a07b64"/>
          <stop offset="1" stop-color="#5a4038"/>
        </linearGradient>
        <radialGradient id="meltZone">
          <stop stop-color="#ffb347" stop-opacity=".95"/>
          <stop offset="1" stop-color="#e8452c" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- sky (everything above sea level) -->
      <path d="M0 84V14Q0 0 14 0H466Q480 0 480 14V84Z" fill="url(#sky)"/>
      <path d="M40 32q6-11 18-5q9-9 20 1q12-1 10 9H36q-2-4 4-5z" fill="#fff" opacity=".16"/>
      <path d="M404 46q6-11 18-5q9-9 20 1q12-1 10 9h-52q-2-4 4-5z" fill="#fff" opacity=".14"/>
      <!-- mantle -->
      <rect x="0" y="100" width="480" height="200" fill="url(#mantle)"/>
      <rect x="0" y="100" width="480" height="200" fill="url(#mantleGrain)"/>
      <!-- ocean: surface at sea level, bounded by seafloor, trench and continental slope -->
      <path d="M0 84H196L178 104L165 126L152 148Q142 138 128 128C108 114 70 108 0 108Z" fill="url(#sea)"/>
      <path d="M0 84H196L178 104L165 126L152 148Q142 138 128 128C108 114 70 108 0 108Z" fill="url(#oceanGrain)"/>
      <path d="M0 84H196" stroke="#bff0ff" stroke-opacity=".75" stroke-width="2"/>
      <!-- melt zone in the mantle wedge -->
      <ellipse cx="298" cy="210" rx="36" ry="22" fill="url(#meltZone)" class="magma-pulse"/>
      <!-- descending oceanic plate -->
      <path d="M0 108C70 108 108 114 128 128Q142 138 152 148L330 258L314 283L136 173Q128 166 118 160C100 152 60 146 0 146Z" fill="url(#basalt)" stroke="#a8c2d3" stroke-width="2"/>
      <path d="M0 108C70 108 108 114 128 128Q142 138 152 148L330 258L314 283L136 173Q128 166 118 160C100 152 60 146 0 146Z" fill="url(#rockGrain)"/>
      <path d="M0 108C70 108 108 114 128 128Q142 138 152 148L330 258" fill="none" stroke="#d9c39a" stroke-opacity=".8" stroke-width="3"/>
      <!-- continental crust: coast at sea level, highlands, thick root -->
      <path d="M152 148L165 126L178 104L196 84L214 72L236 60L252 54L345 58Q390 61 430 63L480 66V150L420 152C370 158 335 178 290 180C250 178 215 172 186 169Z" fill="url(#continent)" stroke="#e8c99b" stroke-width="2" stroke-linejoin="round"/>
      <path d="M152 148L165 126L178 104L196 84L214 72L236 60L252 54L345 58Q390 61 430 63L480 66V150L420 152C370 158 335 178 290 180C250 178 215 172 186 169Z" fill="url(#rockGrain)"/>
      <path d="M196 84L214 72L236 60L252 54M345 58Q390 61 430 63L480 66" fill="none" stroke="#8fbf6f" stroke-width="3" stroke-linecap="round"/>
      <!-- stratovolcano standing on the continental highlands -->
      <path d="M256 55L283 38L291 26L296 31H304L309 26L318 40L342 58Z" fill="url(#volcano)" stroke="#d8b48a" stroke-width="2" stroke-linejoin="round"/>
      <path d="M256 55L283 38L291 26L296 31H304L309 26L318 40L342 58Z" fill="url(#rockGrain)"/>
      <path d="M296 31L289 44L291 52M304 31L311 42L309 52" fill="none" stroke="#ff7a30" stroke-width="2.2" stroke-linecap="round" class="magma-pulse"/>
      <ellipse cx="300" cy="30" rx="6" ry="2.5" fill="#ffb347" class="magma-pulse" filter="url(#softGlow)"/>
      <circle cx="299" cy="20" r="5" fill="#cfd8e3" opacity=".5"/>
      <circle cx="294" cy="12" r="6.5" fill="#cfd8e3" opacity=".4"/>
      <circle cx="301" cy="5" r="5" fill="#cfd8e3" opacity=".3"/>
      <!-- magma plumbing: melt zone -> chamber -> crater -->
      <path d="M295 204C292 176 297 150 294 124C296 96 295 66 296 33L304 33C305 66 306 96 306 124C308 150 306 176 303 204Z" fill="url(#magma)" class="magma-pulse" filter="url(#softGlow)"/>
      <ellipse cx="300" cy="122" rx="22" ry="12" fill="url(#magma)" class="magma-pulse" filter="url(#softGlow)"/>
      <path d="M300 198V38" fill="none" stroke="#ffe08a" stroke-width="3" stroke-linecap="round" stroke-dasharray="4 9" class="magma-rise"/>
      <!-- water released from the slab -->
      <path d="M246 201Q249 190 252 182M262 212Q265 198 268 186M280 224Q283 208 285 196" fill="none" stroke="#8de5ff" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 5"/>
      <!-- earthquake foci along the slab -->
      <path d="M168 166L296 245" fill="none" stroke="#ffd27b" stroke-width="2" stroke-dasharray="3 7" class="quake-trace"/>
      <g fill="#ffd166" stroke="#7a4a00" stroke-width=".6">
        <circle cx="170" cy="164" r="3"/>
        <circle cx="190" cy="177" r="3"/>
        <circle cx="226" cy="199" r="3"/>
        <circle cx="248" cy="213" r="3"/>
        <circle cx="270" cy="227" r="3"/>
        <circle cx="292" cy="241" r="3"/>
      </g>
      ${arrow(14, 138, 96, 138, 'force-right')}
      ${arrow(456, 118, 384, 118, 'force-left')}
      <path d="M160 171L196 193" fill="none" stroke="#f4f8ff" stroke-width="3.5" stroke-linecap="round" marker-end="url(#ah)"/>
      <text x="104" y="79" class="geo-note">sea level</text>
      ${lab(14, 100, 'Ocean')}
      ${lab(12, 127, 'Oceanic plate')}
      ${lab(356, 100, 'Continental plate')}
      ${lab(150, 102, 'Trench', 'middle')}
      ${lab(342, 20, 'Volcanic arc')}
      ${lab(346, 204, 'Mantle wedge')}
      ${lab(468, 288, 'Upper mantle', 'end')}
      <text transform="translate(204 203) rotate(32)" class="geo-label">Subducting slab</text>
      <g class="diagram-callout"><circle cx="146" cy="124" r="12"/><text x="146" y="128">1</text></g>
      <g class="diagram-callout"><circle cx="326" cy="17" r="12"/><text x="326" y="21">2</text></g>
      <g class="diagram-callout"><circle cx="304" cy="262" r="12"/><text x="304" y="266">3</text></g>
    `,
  },
  col: {
    t: 'Convergent boundary · continental collision',
    x: 'Two buoyant continental plates converge. Neither readily sinks, so the crust shortens, folds, thickens, and rises into a high mountain belt. A deep crustal root forms beneath the range. Strong earthquakes are common, while large volcanic arcs are generally absent.',
    s: DEF + `
${COL3D}
    `,
  },
  div: {
    t: 'Divergent boundary · seafloor spreading',
    x: 'Two oceanic plates move apart. Hot mantle rises beneath the gap, partially melts as pressure falls, and supplies magma that cools into new basaltic oceanic crust. The ridge system is elevated because the newly formed lithosphere is hot and buoyant.',
    s: DEF + `
${DIV3D}
    `,
  },
  tr: {
    t: 'Transform boundary · strike-slip motion (top view)',
    x: 'Two plates slide horizontally past one another along a near-vertical fault. Friction can lock sections of the fault while stress accumulates; sudden slip releases that energy as an earthquake. Crust is neither created nor consumed. The San Andreas Fault is a well-known example.',
    s: DEF + `
      <defs>
        <linearGradient id="trMantle" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff9a19"/><stop offset=".55" stop-color="#e95a12"/><stop offset="1" stop-color="#a93612"/></linearGradient>
        <linearGradient id="trSide" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#754b36"/><stop offset=".35" stop-color="#39251f"/><stop offset="1" stop-color="#211b1a"/></linearGradient>
        <linearGradient id="trGrass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7eaa45"/><stop offset=".45" stop-color="#3f782d"/><stop offset="1" stop-color="#1d5429"/></linearGradient>
        <linearGradient id="trRock" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#a49b82"/><stop offset=".5" stop-color="#655d50"/><stop offset="1" stop-color="#3c4032"/></linearGradient>
        <filter id="trShadow" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="5"/></filter>
        <clipPath id="trTop"><path d="M24 76L292 8L466 112L190 211Z"/></clipPath>
        <clipPath id="trLeft"><path d="M24 76L170 113L190 211L24 145Z"/></clipPath>
        <clipPath id="trRight"><path d="M292 8L466 112L190 211L170 113Z"/></clipPath>
      </defs>
      <!-- deep orange mantle block and exposed layered crust walls -->
      <path d="M24 76L190 211L190 326L52 204Z" fill="url(#trMantle)" stroke="#a64a12" stroke-width="1.5"/>
      <path d="M190 211L466 112L466 263L190 326Z" fill="url(#trMantle)" stroke="#a64a12" stroke-width="1.5"/>
      <path d="M24 76L292 8L466 112L190 211Z" fill="#263b25" stroke="#172b20" stroke-width="2"/>
      <path d="M24 76L190 211L190 247L52 132Z" fill="url(#trSide)"/>
      <path d="M190 211L466 112L466 148L190 247Z" fill="url(#trSide)"/>
      <path d="M24 91L190 226L190 233L30 102Z M190 226L466 127L466 134L190 233Z" fill="none" stroke="#b58b68" stroke-width="2" opacity=".8"/>
      <path d="M24 101L190 236L190 242L35 111Z M190 236L466 137L466 143L190 242Z" fill="none" stroke="#8d654d" stroke-width="2" opacity=".9"/>
      <path d="M24 112L190 247L190 326L52 204Z M190 247L466 148L466 263L190 326Z" fill="url(#trMantle)" opacity=".88"/>
      <!-- two offset continental surfaces; each plate moves along the fault in opposite directions -->
      <g class="tr-plate tr-plate-a">
        <path d="M24 76L292 8L170 113L24 145Z" fill="url(#trGrass)" stroke="#b4c98a" stroke-width="1.5"/>
        <path d="M24 76L292 8L170 113L24 145Z" fill="url(#rockGrain)" opacity=".22"/>
        <path d="M55 84L112 61L145 68L175 48L214 54L253 25L282 22" fill="none" stroke="#8d9b70" stroke-width="11" opacity=".45"/>
        <path d="M55 84L112 61L145 68L175 48L214 54L253 25L282 22" fill="none" stroke="url(#trRock)" stroke-width="6"/>
      </g>
      <g class="tr-plate tr-plate-b">
        <path d="M292 8L466 112L190 211L170 113Z" fill="url(#trGrass)" stroke="#b4c98a" stroke-width="1.5"/>
        <path d="M292 8L466 112L190 211L170 113Z" fill="url(#rockGrain)" opacity=".2"/>
        <path d="M300 36L330 48L355 41L386 68L411 75L438 96" fill="none" stroke="#8c9275" stroke-width="13" opacity=".5"/>
        <path d="M300 36L330 48L355 41L386 68L411 75L438 96" fill="none" stroke="url(#trRock)" stroke-width="7"/>
      </g>
      <!-- offset river/linear valley highlights the strike-slip fault trace -->
      <path d="M38 134L91 146L124 136L158 148L191 136L225 143L260 127L302 112L340 103L382 91L438 75" fill="none" stroke="#075d75" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/>
      <path d="M38 131L91 143L124 133L158 145L191 133L225 140L260 124L302 109L340 100L382 88L438 72" fill="none" stroke="#13a9c3" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M170 113L190 211" fill="none" stroke="#ffd166" stroke-width="3" stroke-dasharray="5 5" class="fault-line"/>
      <!-- bold opposing arrows follow the fault-parallel slip direction -->
      <g class="tr-slip tr-slip-a"><path d="M72 113L143 86" fill="none" stroke="#38250a" stroke-width="11" stroke-linecap="round"/><path d="M72 113L143 86" fill="none" stroke="#ffc12e" stroke-width="7" stroke-linecap="round" marker-end="url(#ahY)"/></g>
      <g class="tr-slip tr-slip-b"><path d="M420 88L347 115" fill="none" stroke="#38250a" stroke-width="11" stroke-linecap="round"/><path d="M420 88L347 115" fill="none" stroke="#ffc12e" stroke-width="7" stroke-linecap="round" marker-end="url(#ahY)"/></g>
      <text x="38" y="58" class="geo-label">PLATE A</text>
      <text x="438" y="44" text-anchor="end" class="geo-label">PLATE B</text>
      <text x="244" y="235" class="geo-label" text-anchor="middle">TRANSFORM FAULT</text>
      <text x="244" y="252" class="geo-note" text-anchor="middle">Opposite horizontal slip · no crust created or destroyed</text>
    `,
  },
};
function buildTransform3D() {
  const F = [190, 196], U = [276, -102], V = [-164, -68], C = 30, M = 60, SF = 0.45;
  const VL = Math.hypot(V[0], V[1]);
  const P = (s, t) => [F[0] + s * U[0] + t * V[0], F[1] + s * U[1] + t * V[1]];
  const f = n => n.toFixed(1);
  const pt = p => f(p[0]) + ',' + f(p[1]);
  const poly = (a, fill, extra) => '<polygon points="' + a.map(pt).join(' ') + '" fill="' + fill + '" ' + (extra || '') + '/>';
  const dn = (p, d) => [p[0], p[1] + d];
  const cols = ['#7a5640', '#4b3328', '#8a634a', '#3b2a22', '#5f4234'];
  const strata = (a, b) => cols.map((c, i) => poly([dn(a, i * C / 5), dn(b, i * C / 5), dn(b, (i + 1) * C / 5), dn(a, (i + 1) * C / 5)], c)).join('');
  const L = P(0, 1), R = P(1, 0), P0 = P(SF, 0), P1 = P(SF, 1);
  const peak = (s, t, w, h) => {
    const p = P(s, t);
    return poly([[p[0] - w, p[1] + 2], [p[0], p[1] - h], [p[0], p[1] + 3]], '#c4bca6') +
      poly([[p[0], p[1] + 3], [p[0], p[1] - h], [p[0] + w, p[1] + 2]], '#6a6353') +
      poly([[p[0] - w * .25, p[1] - h * .72], [p[0], p[1] - h], [p[0] + w * .22, p[1] - h * .74]], '#f2efe6', 'opacity=".85"');
  };
  const tA = s => 0.6 + 0.045 * Math.sin(s * 18 + 1);
  const riverPts = (from, to, off) => {
    const a = [];
    for (let i = 0; i <= 10; i++) { const s = from + (to - from) * i / 10; a.push(pt(P(s, tA(s) - off))); }
    return a.join(' ');
  };
  const riverA = riverPts(0, SF, 0), riverB = riverPts(SF, 1, 0.15);
  const join = pt(P(SF, tA(SF))) + ' ' + pt(P(SF, tA(SF) - 0.15));
  const river = (pts, w, col) => '<polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const aV = Math.atan2(V[1], V[0]) * 180 / Math.PI;
  const drift = (sg) => f(sg * V[0] / VL * 9) + ' ' + f(sg * V[1] / VL * 9);
  const arrow = (p, ang, len, sg, delay) => {
    const d = 'M0 -4H' + (len - 11) + 'V-11L' + len + ' 0L' + (len - 11) + ' 11V4H0Z';
    return '<g><animateTransform attributeName="transform" type="translate" values="0 0;' + drift(sg) + ';0 0" keyTimes="0;.5;1" calcMode="spline" keySplines=".4 0 .6 1;.4 0 .6 1" dur="2.6s" begin="' + delay + 's" repeatCount="indefinite"/>' +
      '<g transform="translate(' + pt(p) + ') rotate(' + f(ang) + ') scale(1 .78)">' +
      '<path d="' + d + '" transform="translate(0 5)" fill="#000" opacity=".3"/>' +
      '<path d="' + d + '" fill="url(#t3Arrow)" stroke="#9a5a00" stroke-width="1.6" stroke-linejoin="round"/></g></g>';
  };
  const ring = (begin) => '<ellipse cx="' + f(P(SF, .5)[0]) + '" cy="' + f(P(SF, .5)[1]) + '" rx="4" ry="1.7" fill="none" stroke="#ffd166" stroke-width="2" opacity="0">' +
    '<animate attributeName="rx" values="4;38" dur="3.2s" begin="' + begin + 's" repeatCount="indefinite"/>' +
    '<animate attributeName="ry" values="1.7;15" dur="3.2s" begin="' + begin + 's" repeatCount="indefinite"/>' +
    '<animate attributeName="opacity" values=".95;0" dur="3.2s" begin="' + begin + 's" repeatCount="indefinite"/></ellipse>';
  const tile = (ox) => '<ellipse cx="' + (10 + ox) + '" cy="5" rx="5" ry="2.2" fill="#2c6628" opacity=".7"/><ellipse cx="' + (30 + ox) + '" cy="12" rx="4" ry="1.8" fill="#b3d975" opacity=".55"/><circle cx="' + (22 + ox) + '" cy="4" r="1.3" fill="#d2c9a8"/><circle cx="' + (4 + ox) + '" cy="13" r="1.1" fill="#245220"/>';
  const pat = (id, to, ox) => '<pattern id="' + id + '" width="41" height="17" patternUnits="userSpaceOnUse"><animateTransform attributeName="patternTransform" type="translate" from="0 0" to="' + to + '" dur="5s" repeatCount="indefinite"/>' + tile(ox) + '</pattern>';
  const top1 = [P(0, 0), P(SF, 0), P1, L], top2 = [P0, R, P(1, 1), P1];
  return DEF + '<defs>' +
    '<linearGradient id="t3Grass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8cb94d"/><stop offset=".5" stop-color="#437f30"/><stop offset="1" stop-color="#235c2a"/></linearGradient>' +
    '<linearGradient id="t3Mantle" gradientUnits="userSpaceOnUse" x1="0" y1="150" x2="0" y2="292"><stop stop-color="#6e2a10"/><stop offset=".45" stop-color="#cf5219"/><stop offset="1" stop-color="#ffb02e"/></linearGradient>' +
    '<linearGradient id="t3Arrow" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffd35a"/><stop offset="1" stop-color="#f19a14"/></linearGradient>' +
    pat('t3TexA', '-41 -17', 0) + pat('t3TexB', '41 17', 9) + '</defs>' +
    poly([dn(L, C), dn(F, C), dn(F, C + M), dn(L, C + M)], 'url(#t3Mantle)') +
    poly([dn(F, C), dn(R, C), dn(R, C + M), dn(F, C + M)], 'url(#t3Mantle)') +
    poly([dn(F, C), dn(P0, C), dn(P0, C + M), dn(F, C + M)], '#000', 'opacity=".12"') +
    poly([F, P0, dn(P0, C), dn(F, C)], '#3b2a22') + strata(F, P0) +
    poly([P0, R, dn(R, C), dn(P0, C)], '#3b2a22') + strata(P0, R) +
    poly([L, F, dn(F, C), dn(L, C)], '#3b2a22') + strata(L, F) +
    poly([P0, P1, dn(P1, 0.01), dn(P0, 0.01)], '#000') +
    poly(top1, 'url(#t3Grass)', 'stroke="#c5dc93" stroke-width="1.2"') + poly(top1, 'url(#t3TexA)') +
    poly(top2, 'url(#t3Grass)', 'stroke="#c5dc93" stroke-width="1.2"') + poly(top2, 'url(#t3TexB)') +
    '<polyline points="' + pt(P0) + ' ' + pt(P1) + '" fill="none" stroke="#2a1c10" stroke-width="4" opacity=".7"/>' +
    '<polyline points="' + pt(P0) + ' ' + pt(P1) + '" fill="none" stroke="#ffd166" stroke-width="2" stroke-dasharray="6 5" class="fault-line"/>' +
    '<line x1="' + f(P0[0]) + '" y1="' + f(P0[1]) + '" x2="' + f(P0[0]) + '" y2="' + f(P0[1] + C) + '" stroke="#1c120c" stroke-width="2"/>' +
    river(riverA, 10, '#06566d') + river(riverB, 10, '#06566d') + river(join, 10, '#06566d') +
    river(riverA, 6, '#1aa8c7') + river(riverB, 6, '#1aa8c7') + river(join, 6, '#1aa8c7') +
    peak(.16, .86, 17, 20) + peak(.31, .8, 13, 14) + peak(.62, .9, 20, 26) + peak(.78, .78, 15, 18) + peak(.9, .9, 14, 16) +
    ring(0) + ring(1.6) +
    arrow(P(.2, .1), aV, 64, 1, 0) + arrow(P(.2, .52), aV, 46, 1, .3) +
    arrow(P(.74, .92), aV + 180, 64, -1, 0) + arrow(P(.74, .5), aV + 180, 46, -1, .3) +
    '<text x="40" y="104" class="geo-label">PLATE A</text>' +
    '<text x="456" y="62" text-anchor="end" class="geo-label">PLATE B</text>' +
    '<text x="470" y="262" text-anchor="end" class="geo-label">TRANSFORM FAULT</text>' +
    '<text x="470" y="277" text-anchor="end" class="geo-note">Plates slide sideways · no crust made or lost</text>';
}
BOUNDS.tr.s = buildTransform3D();
BOUNDS.tr.t = 'Transform boundary · plates sliding past each other';
function showBound(k) {
  const b = BOUNDS[k];
  $('#bSvg').innerHTML =
    '<svg viewBox="0 0 480 300" role="img" aria-label="' + b.t + '">' + b.s;
  $('#bTitle').textContent = b.t;
  $('#bText').textContent = b.x;
  $$('#bTabs button').forEach(x => x.classList.toggle('on', x.dataset.b === k));
}
$('#bTabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) showBound(b.dataset.b);
});
showBound('sub');

/* ---------- Section 5: hot spots globe ---------- */
const SITES = [
  ['v', 'Mt. Fuji', 35.36, 138.73, 'Japan: subduction zone volcano.'],
  [
    'v',
    'Mayon',
    13.26,
    123.69,
    'Philippines: famous near-perfect cone on the Ring of Fire.',
  ],
  ['v', 'Taal', 14.0, 120.99, 'Philippines: small but very active volcano.'],
  [
    'v',
    'Pinatubo',
    15.13,
    120.35,
    'Philippines: huge 1991 eruption cooled the planet.',
  ],
  ['v', 'Krakatoa', -6.1, 105.42, 'Indonesia: legendary 1883 eruption.'],
  ['v', 'Mt. St. Helens', 46.2, -122.18, 'USA: Cascade volcanic arc.'],
  [
    'v',
    'Cotopaxi',
    -0.68,
    -78.44,
    'Ecuador: Andean volcano above a subducting plate.',
  ],
  [
    'v',
    'Popocatepetl',
    19.02,
    -98.62,
    'Mexico: active volcano near Mexico City.',
  ],
  [
    'v',
    'Klyuchevskaya',
    56.06,
    160.64,
    'Russia: Kamchatka, tallest active volcano in Eurasia.',
  ],
  ['v', 'Villarrica', -39.42, -71.93, 'Chile: Andean volcano.'],
  ['v', 'Ruapehu', -39.28, 175.57, 'New Zealand: North Island volcano.'],
  ['v', 'Etna', 37.75, 14.99, "Italy: Europe's most active volcano."],
  [
    'v',
    'Eyjafjallajokull',
    63.63,
    -19.62,
    'Iceland: on the Mid-Atlantic Ridge, a divergent boundary.',
  ],
  [
    'v',
    'Kilauea',
    19.42,
    -155.29,
    'Hawaii: hot-spot volcano in the middle of a plate.',
  ],
  ['v', 'Nyiragongo', -1.52, 29.25, 'DR Congo: East African Rift volcano.'],
  [
    'q',
    'Tohoku 2011',
    38.3,
    142.4,
    'Japan: magnitude 9.1 megathrust earthquake and tsunami.',
  ],
  [
    'q',
    'Sumatra 2004',
    3.3,
    95.98,
    'Indonesia: magnitude 9.1, Indian Ocean tsunami.',
  ],
  [
    'q',
    'Valdivia 1960',
    -38.2,
    -73.05,
    'Chile: strongest earthquake recorded, magnitude 9.5.',
  ],
  [
    'q',
    'Alaska 1964',
    61.0,
    -147.7,
    'USA: magnitude 9.2 subduction earthquake.',
  ],
  [
    'q',
    'Luzon 1990',
    15.7,
    121.2,
    'Philippines: magnitude 7.7, along the Philippine Fault.',
  ],
  [
    'q',
    'Bohol 2013',
    9.88,
    124.07,
    'Philippines: magnitude 7.2 reverse-fault earthquake.',
  ],
  [
    'q',
    'Haiti 2010',
    18.45,
    -72.53,
    'Haiti: shallow strike-slip earthquake, magnitude 7.0.',
  ],
  [
    'q',
    'Sichuan 2008',
    31.0,
    103.3,
    'China: magnitude 7.9 at the edge of the Tibetan Plateau.',
  ],
  [
    'q',
    'Nepal 2015',
    28.2,
    84.7,
    'Nepal: magnitude 7.8 where India collides with Eurasia.',
  ],
  [
    'q',
    'Turkey 2023',
    37.2,
    37.0,
    'Turkey and Syria: magnitude 7.8 on the East Anatolian Fault.',
  ],
  [
    'q',
    'San Francisco 1906',
    37.7,
    -122.5,
    'USA: San Andreas Fault transform boundary.',
  ],
  [
    'm',
    'Himalayas',
    28.0,
    85.0,
    'Collision of India and Eurasia; includes Mt. Everest.',
  ],
  [
    'm',
    'Andes',
    -15.0,
    -72.0,
    'Longest continental mountain range, formed by subduction.',
  ],
  ['m', 'Rockies', 45.0, -112.0, 'North American mountain belt.'],
  ['m', 'Alps', 46.5, 9.0, 'Formed by collision of Africa and Europe.'],
];
const ring = [
  [-45, -75],
  [-25, -71],
  [-5, -81],
  [15, -95],
  [35, -122],
  [50, -130],
  [58, -150],
  [52, -175],
  [52, 170],
  [43, 147],
  [35, 140],
  [20, 122],
  [8, 126],
  [-6, 130],
  [-6, 150],
  [-20, 168],
  [-38, 176],
  [-45, 169],
];
const ridge = [
  [66, -18],
  [50, -30],
  [30, -42],
  [10, -40],
  [0, -15],
  [-20, -13],
  [-40, -15],
  [-55, -2],
];
const mtn = [
  [
    [28.5, 77],
    [28, 84],
    [27.5, 89],
    [28, 95],
  ],
  [
    [8, -72],
    [-5, -78],
    [-15, -72],
    [-25, -68],
    [-35, -70],
    [-45, -72],
    [-52, -72],
  ],
  [
    [59, -125],
    [50, -115],
    [40, -106],
    [33, -107],
  ],
  [
    [44, 6.5],
    [46, 8.5],
    [47, 11],
    [46.5, 14],
  ],
];
const by = t =>
  SITES.filter(s => s[0] === t).map(s => toVec(s[2], s[3], 1.012));
const LAYER_DEFS = {
  volc: { label: 'Volcanoes', color: 0xff3b1f, size: 0.06, pts: by('v') },
  quake: {
    label: 'Earthquake epicenters',
    color: 0xffe14d,
    size: 0.055,
    pts: by('q'),
  },
  mtn: {
    label: 'Mountain belts',
    color: 0xf2f2f2,
    size: 0.03,
    pts: mtn.flatMap(p => pathPts(p, 0.014)),
  },
  ring: {
    label: 'Ring of Fire',
    color: 0xff9a3c,
    size: 0.022,
    pts: pathPts(ring, 0.014),
  },
  ridge: {
    label: 'Mid-Atlantic Ridge',
    color: 0x4cf0ff,
    size: 0.022,
    pts: pathPts(ridge, 0.014),
  },
};

// Separate boundary layers for the Plates lesson globe. Traces are simplified
// educational paths following the major global plate-boundary systems.
const eastPacificRise = [
  [-55, -110], [-35, -112], [-15, -109], [5, -105], [25, -108], [35, -115],
];
const indianRidge = [
  [-42, 25], [-32, 38], [-25, 52], [-15, 68], [-5, 82], [8, 92],
];
const himalayanCollision = [
  [36, 68], [34, 75], [31, 82], [29, 89], [28, 96],
];
const sanAndreas = [
  [32, -117], [35, -119], [38, -122], [41, -124], [45, -126],
];
const anatolianFault = [
  [39, 26], [40, 31], [40, 36], [41, 42],
];
const plateBoundaryLayers = {
  convergent: {
    label: 'Convergent boundaries · subduction & collision',
    color: 0xff6b6b,
    size: 0.025,
    pts: pathPts(ring, 0.008).concat(pathPts(himalayanCollision, 0.008)),
  },
  divergent: {
    label: 'Divergent boundaries · spreading ridges',
    color: 0x4cf0ff,
    size: 0.025,
    pts: pathPts(ridge, 0.008)
      .concat(pathPts(eastPacificRise, 0.008))
      .concat(pathPts(indianRidge, 0.008)),
  },
  transform: {
    label: 'Transform boundaries · sliding faults',
    color: 0xffd166,
    size: 0.027,
    pts: pathPts(sanAndreas, 0.008).concat(pathPts(anatolianFault, 0.008)),
  },
};
const plateLabels = [
  ['Pacific Plate', -2, -155, '#ffd166', 0.62],
  ['North American Plate', 48, -105, '#ffd166', 0.7],
  ['South American Plate', -15, -60, '#ffd166', 0.68],
  ['Eurasian Plate', 54, 72, '#ffd166', 0.62],
  ['African Plate', 2, 22, '#ffd166', 0.58],
  ['Indo-Australian Plate', -25, 112, '#ffd166', 0.68],
  ['Antarctic Plate', -76, 15, '#ffd166', 0.58],
  ['Nazca Plate', -22, -95, '#ffd166', 0.48],
];
const plateGlobe = createGlobe($('#plateGlobe'), plateBoundaryLayers, plateLabels);
$('#plateLabels').addEventListener('change', e =>
  plateGlobe.setLabels('main', e.target.checked)
);
$('#plateLayerToggles').innerHTML = Object.entries(plateBoundaryLayers)
  .map(([key, layer]) =>
    '<label><input type="checkbox" data-plate-layer="' + key + '" checked> ' +
    '<i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#' +
    layer.color.toString(16).padStart(6, '0') + '"></i> ' + layer.label + '</label>'
  )
  .join('');
$('#plateLayerToggles').addEventListener('change', e => {
  const key = e.target.dataset.plateLayer;
  if (key) plateGlobe.setLayer(key, e.target.checked);
});

const LABELS_B = [
  ['Pacific Plate', -2, -165, '#ffd166', 0.6], ['North American Plate', 50, -100, '#ffd166', 0.7], ['South American Plate', -12, -52, '#ffd166', 0.7], ['Eurasian Plate', 58, 75, '#ffd166', 0.6], ['African Plate', 5, 20, '#ffd166', 0.6], ['Indo-Australian Plate', -22, 118, '#ffd166', 0.7], ['Antarctic Plate', -78, 60, '#ffd166', 0.6], ['Nazca Plate', -22, -92, '#ffd166', 0.5],
  ['Ring of Fire', 38, -152, '#ff9a3c', 0.55], ['Mid-Atlantic Ridge', 38, -38, '#4cf0ff', 0.7], ['Himalayas', 33, 86, '#fff', 0.45], ['Andes', -30, -66, '#fff', 0.35], ['Rockies', 53, -116, '#fff', 0.4], ['Alps', 49, 9, '#fff', 0.3],
].concat(SITES.map((s) => [s[1], s[2] + 2.5, s[3], s[0] === 'v' ? '#ff8a70' : s[0] === 'q' ? '#ffe14d' : '#fff', 0.36, 'sites']));
const globeB = createGlobe($('#globeB'), LAYER_DEFS, LABELS_B);
globeB.setLabels('sites', false);
$('#lblB').addEventListener('change', (e) => globeB.setLabels('main', e.target.checked));
$('#lblS').addEventListener('change', (e) => globeB.setLabels('sites', e.target.checked));
$('#layerToggles').innerHTML = Object.entries(LAYER_DEFS)
  .map(
    ([k, L]) =>
      '<label><input type="checkbox" data-l="' +
      k +
      '" checked> <i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#' +
      L.color.toString(16).padStart(6, '0') +
      '"></i> ' +
      L.label +
      '</label>'
  )
  .join('');
$('#layerToggles').addEventListener('change', e =>
  globeB.setLayer(e.target.dataset.l, e.target.checked)
);
const icon = { v: '🌋', q: '📍', m: '⛰️' };
SITES.forEach(s => {
  const b = document.createElement('button');
  b.textContent = icon[s[0]] + ' ' + s[1];
  b.onclick = () => {
    globeB.focus(s[2], s[3]);
    $('#siteInfo').innerHTML = '<b>' + s[1] + '.</b> ' + s[4];
  };
  $('#siteList').appendChild(b);
});

/* ---------- Page router (homepage and lesson pages) ---------- */
const PAGES = ['surface', 'layers', 'crust', 'plates', 'activity', 'safety', 'quiz'];
function route() {
  const id = location.hash.replace('#/', '').replace('#', '');
  const p = PAGES.includes(id) ? id : 'home';
  const isHome = p === 'home';
  document.body.classList.toggle('home-active', isHome);
  document.querySelectorAll('.home-screen').forEach((s) => s.classList.toggle('active', isHome));
  document.querySelectorAll('.page').forEach((s) => s.classList.toggle('active', s.id === p));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();

/* ---------- Offline support ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    const st = $('#offlineStatus');
    try {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const cache = await caches.open('earth-v1');
      const urls = new Set(
        performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) || u.startsWith(IMG))
      );
      urls.add(location.href.split('#')[0]);
      ['earth-blue-marble.jpg', 'earth-topology.png', 'earth-night.jpg', 'earth-water.png'].forEach((n) => urls.add(IMG + n));
      await Promise.all(
        Array.from(urls).map(async (u) => {
          if (await cache.match(u)) return;
          const res = await fetch(u, { mode: u.startsWith(location.origin) ? 'same-origin' : 'cors' });
          if (res.ok) await cache.put(u, res);
        })
      );
      if (st) st.textContent = 'Ready to use offline. Everything is saved on this device.';
    } catch (err) {
      if (st) st.textContent = 'Offline mode is not available in this browser or connection.';
    }
  });
} else {
  const st = $('#offlineStatus');
  if (st) st.textContent = 'Offline mode is not supported in this browser.';
}

/* ---------- Quiz ---------- */
(function setupFullscreen() {
  const exit = document.createElement('button');
  exit.id = 'fsExit';
  exit.type = 'button';
  exit.textContent = '✕ Exit fullscreen';
  document.body.appendChild(exit);
  let cur = null;
  const close = () => {
    if (!cur) return;
    cur.classList.remove('fs-on');
    cur = null;
    document.body.classList.remove('fs-lock');
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    try { screen.orientation.unlock(); } catch (e) {}
    window.dispatchEvent(new Event('resize'));
  };
  const open = (el, wide) => {
    cur = el;
    el.classList.add('fs-on');
    document.body.classList.add('fs-lock');
    try { const p = document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    if (wide) { try { const p = screen.orientation.lock('landscape'); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
    window.dispatchEvent(new Event('resize'));
  };
  exit.onclick = close;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && cur) close(); });
  const add = (sel, label, isGlobe) => {
    const el = document.querySelector(sel);
    if (!el) return;
    const host = isGlobe ? el : el.parentElement;
    if (!host) return;
    if (!isGlobe && getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fs-btn ' + (isGlobe ? 'in-globe' : 'in-card');
    b.textContent = '⛶';
    b.title = 'Fullscreen';
    b.setAttribute('aria-label', 'View ' + label + ' fullscreen');
    b.addEventListener('click', e => { e.stopPropagation(); open(el, !isGlobe); });
    b.addEventListener('pointerdown', e => e.stopPropagation());
    host.appendChild(b);
  };
  add('#globeA', 'Earth globe', true);
  add('#plateGlobe', 'plate boundaries globe', true);
  add('#globeB', 'plates, volcanoes and quakes globe', true);
  add('#layerSvg', 'Earth layers diagram', false);
  add('#isoSvg', 'crust diagram', false);
  add('#bSvg', 'plate boundary diagram', false);
})();
const BANK = [
  {
    q: "About what percent of Earth's surface is covered by water?",
    o: ['29%', '50%', '71%', '90%'],
    a: 2,
    w: 'Water covers about 71%; land is about 29%.',
  },
  {
    q: 'Which layer is the thin, solid outermost shell where life exists?',
    o: ['Mantle', 'Crust', 'Outer core', 'Asthenosphere'],
    a: 1,
    w: 'The crust is the only layer where life exists.',
  },
  {
    q: 'Compared with continental crust, oceanic crust is...',
    o: [
      'Thicker and less dense',
      'Thinner and denser',
      'Thicker and denser',
      'Thinner and less dense',
    ],
    a: 1,
    w: 'Oceanic crust is thin (5–10 km) and dense because it is basalt-rich.',
  },
  {
    q: 'What happens when oceanic crust collides with continental crust?',
    o: [
      'Both rise as mountains',
      'The oceanic crust is subducted',
      'Nothing',
      'The plates merge into one',
    ],
    a: 1,
    w: 'The denser oceanic plate sinks into the mantle: subduction.',
  },
  {
    q: 'The Himalayas formed mainly by...',
    o: [
      'Continent–continent collision',
      'A divergent boundary',
      'A transform fault',
      'Ocean floor spreading',
    ],
    a: 0,
    w: 'India collided with Eurasia.',
  },
  {
    q: 'Where do most earthquakes and volcanoes occur?',
    o: [
      'Random places',
      'Along plate boundaries',
      'Only in deserts',
      'Only at the poles',
    ],
    a: 1,
    w: 'Tectonic plate boundaries, such as the Pacific Ring of Fire.',
  },
  {
    q: 'During an earthquake you should...',
    o: [
      'Run outside immediately',
      'Drop, Cover, and Hold On',
      'Stand in a doorway',
      'Use the elevator',
    ],
    a: 1,
    w: 'Drop, Cover, and Hold On protects you from falling objects.',
  },
];
const k = (q, c, x, y, z, w) => ({ q, o: [c, x, y, z], a: 0, w });
BANK.push(
  k('Which layer has liquid iron and nickel that generates the magnetic field?', 'Outer core', 'Inner core', 'Mesosphere', 'Asthenosphere', "The outer core's flowing liquid metal generates Earth's magnetic field."),
  k('Why is the inner core solid even at about 5,000 °C?', 'Immense pressure', 'It is cooled by the oceans', 'It is made of rock', 'It spins very fast', 'Pressure keeps the iron-nickel ball solid.'),
  k('Which layer makes up about 84% of Earth\'s volume?', 'Mantle', 'Crust', 'Outer core', 'Lithosphere', 'The mantle is by far the largest layer by volume.'),
  k('About what share of Earth\'s volume is the crust?', '~1%', '~10%', '~30%', '~50%', 'The crust is a very thin skin, only about 1% of the volume.'),
  k('The mantle is rich in which elements?', 'Iron and magnesium', 'Gold and silver', 'Carbon and hydrogen', 'Sodium and chlorine', 'Mantle peridotite is an iron-magnesium silicate rock.'),
  k('The core is mostly made of which materials?', 'Iron and nickel', 'Granite and basalt', 'Peridotite', 'Water and ice', 'The core is a metal, unlike the rocky layers above.'),
  k('The lithosphere is made of...', 'The crust and uppermost mantle', 'The mantle and outer core', 'The oceans and atmosphere', 'Only the crust', 'It is the rigid outer shell broken into tectonic plates.'),
  k('The asthenosphere behaves like...', 'Thick putty that flows slowly', 'Brittle glass', 'Liquid water', 'Rigid steel', 'It is weak and partly soft, so plates can glide on it.'),
  k('Tectonic plates glide on which layer?', 'Asthenosphere', 'Inner core', 'Outer core', 'Mesosphere', 'The soft, ductile asthenosphere lets plates move.'),
  k('Why is the mesosphere (lower mantle) solid despite the heat?', 'Enormous pressure', 'It is very cold', 'It is made of ice', 'It has no iron', 'High pressure keeps it solid, though it creeps over millions of years.'),
  k('About how deep is the center of Earth?', '~6,371 km', '~660 km', '~2,890 km', '~5,150 km', 'Earth\'s radius is about 6,371 km.'),
  k('The outer core lies at roughly what depth?', '2,890–5,150 km', '0–70 km', '100–660 km', '5,150–6,371 km', 'It sits between the mantle and the inner core.'),
  k('Continental crust is generally...', 'Thicker (30–70 km) but less dense', 'Thinner (5–10 km) but denser', 'Thinner and less dense', 'Thicker and denser', 'Continental crust is granite-rich, thick and lighter.'),
  k('Oceanic crust is mainly made of which rock?', 'Basalt', 'Granite', 'Limestone', 'Sandstone', 'Oceanic crust is basalt-rich; continental crust is granite-rich.'),
  k('Which layer is rigid and brittle, so earthquakes happen there?', 'Lithosphere', 'Asthenosphere', 'Outer core', 'Mesosphere', 'The brittle lithosphere breaks and slips along faults.'),
  k('The asthenosphere lies at about what depth?', '~100–660 km', '0–70 km', '~660–2,890 km', '~5,150 km and below', 'It is the weak upper-mantle layer below the lithosphere.'),
  k('At a subduction zone, which plate sinks?', 'The denser oceanic plate', 'The lighter continental plate', 'Both equally', 'Neither', 'The denser oceanic plate descends beneath the continental plate.'),
  k('How does a sinking slab help make magma?', 'It releases water into the mantle above', 'It freezes the mantle', 'It adds iron to the core', 'It stops convection', 'Released water helps melt rock, and the magma feeds a volcanic arc.'),
  k('Which features mark a subduction margin?', 'Deep trench and volcanic arc', 'Mid-ocean ridge', 'Rift valley only', 'No earthquakes', 'Trenches, arcs, slab earthquakes and mountains mark active margins.'),
  k('Why do mountains rise at a continent–continent collision?', 'Neither plate readily sinks, so crust folds and thickens', 'Magma erupts continuously', 'The plates slide sideways', 'New crust forms at a ridge', 'Buoyant crust shortens, folds and rises into a mountain belt.'),
  k('Large volcanic arcs are generally absent at which boundary?', 'Continent–continent collision', 'Ocean–continent subduction', 'Ocean–ocean subduction', 'Hot spots', 'Collision zones have strong earthquakes but few large volcanic arcs.'),
  k('What forms beneath a collision mountain range?', 'A deep crustal root', 'A new ocean', 'A magma ocean', 'A transform fault', 'Thickened crust forms a deep root below the range.'),
  k('At a divergent boundary, plates...', 'Move apart', 'Collide', 'Slide past each other', 'Merge', 'Divergent plates separate and new crust forms between them.'),
  k('How does new oceanic crust form at a ridge?', 'Rising mantle partly melts and the magma cools', 'Sediment piles up', 'Old crust is pushed up', 'Continents break off', 'Pressure drops, mantle melts, and basaltic crust forms.'),
  k('Why is a mid-ocean ridge elevated?', 'New lithosphere is hot and buoyant', 'It is a pile of sediment', 'It is a collision zone', 'It is a trench', 'Hot, buoyant new lithosphere sits higher.'),
  k('At a transform boundary, plates...', 'Slide horizontally past each other', 'Move apart', 'Collide head-on', 'One sinks under the other', 'Motion is sideways along a near-vertical fault.'),
  k('What happens to crust at a transform boundary?', 'It is neither created nor destroyed', 'It is created', 'It is destroyed', 'It melts', 'Plates just slide past one another.'),
  k('What causes an earthquake on a transform fault?', 'Locked sections suddenly slip and release stress', 'Magma erupting', 'Plates colliding', 'The core cooling', 'Friction locks the fault, then sudden slip releases energy.'),
  k('The San Andreas Fault is which boundary type?', 'Transform', 'Divergent', 'Subduction', 'Collision', 'It is a well-known transform boundary in the USA.'),
  k('Eyjafjallajokull (Iceland) lies on which boundary?', 'Divergent (Mid-Atlantic Ridge)', 'Transform', 'Collision', 'Hot spot in the Pacific', 'Iceland sits on the Mid-Atlantic Ridge.'),
  k('Nyiragongo is a volcano of which feature?', 'East African Rift', 'Cascade arc', 'Ring of Fire', 'Himalayan belt', 'It is a DR Congo volcano in the East African Rift.'),
  k('Kilauea in Hawaii is what type of volcano?', 'Hot-spot volcano in mid-plate', 'Subduction arc volcano', 'Ridge volcano', 'Collision volcano', 'It is a hot-spot volcano in the middle of a plate.'),
  k('Mt. St. Helens belongs to which volcanic arc?', 'Cascade arc', 'Andean arc', 'Aleutian ridge', 'Alpine arc', 'It is in the Cascades of the USA.'),
  k('The Andes, the longest continental mountain range, formed by...', 'Subduction', 'Seafloor spreading', 'Transform faulting', 'A hot spot', 'Oceanic crust subducts beneath South America.'),
  k('The Alps formed from the collision of...', 'Africa and Europe', 'India and Eurasia', 'Asia and Australia', 'Pacific and Nazca', 'Africa and Europe converged to raise the Alps.'),
  k('The 2015 Nepal earthquake (M7.8) occurred where...', 'India collides with Eurasia', 'Plates spread apart', 'A hot spot erupts', 'Plates slide past', 'It occurred along the Himalayan collision zone.'),
  k('Which was the strongest earthquake ever recorded?', 'Valdivia, Chile 1960 (M9.5)', 'Tohoku 2011', 'Haiti 2010', 'Bohol 2013', 'Valdivia 1960 reached magnitude 9.5.'),
  k('The 2004 Sumatra earthquake (M9.1) triggered...', 'The Indian Ocean tsunami', 'A Pacific ice melt', 'The Krakatoa eruption', 'The Alps uplift', 'It happened off Indonesia and caused a huge tsunami.'),
  k('Tohoku 2011 (M9.1) was a...', 'Megathrust earthquake and tsunami in Japan', 'Strike-slip quake in Haiti', 'Ridge eruption in Iceland', 'Collision quake in Nepal', 'It struck Japan\'s subduction margin.'),
  k('The 2010 Haiti earthquake (M7.0) was...', 'A shallow strike-slip earthquake', 'A megathrust', 'A volcanic quake', 'A deep slab quake', 'Strike-slip motion is typical of transform-type faults.'),
  k('The 1990 Luzon earthquake (M7.7) happened along...', 'The Philippine Fault', 'The San Andreas Fault', 'The Mid-Atlantic Ridge', 'The Himalayan front', 'It ruptured the Philippine Fault.'),
  k('The 2013 Bohol earthquake (M7.2) was a...', 'Reverse-fault earthquake', 'Ridge earthquake', 'Hot-spot quake', 'Tsunami-only event', 'Bohol is a Philippines reverse-fault event.'),
  k('The 2023 Turkey–Syria earthquake (M7.8) was on the...', 'East Anatolian Fault', 'San Andreas Fault', 'Philippine Fault', 'Cascadia Fault', 'It struck along the East Anatolian Fault.'),
  k('The 2008 Sichuan earthquake (M7.9) was at the edge of the...', 'Tibetan Plateau', 'Andes', 'Rockies', 'Alps', 'It occurred in China at the Tibetan Plateau margin.'),
  k('The 1964 Alaska earthquake (M9.2) was a...', 'Subduction earthquake', 'Divergent quake', 'Hot-spot quake', 'Transform quake', 'It was a great subduction earthquake in the USA.'),
  k('The 1906 San Francisco earthquake was on which fault?', 'San Andreas Fault', 'Philippine Fault', 'East Anatolian Fault', 'Cascadia Fault', 'The San Andreas is a transform boundary.'),
  k('Which 1991 eruption cooled the planet?', 'Pinatubo (Philippines)', 'Mayon', 'Taal', 'Etna', 'Pinatubo\'s huge eruption cooled global temperatures.'),
  k('Krakatoa\'s legendary eruption took place in...', '1883, Indonesia', '1991, Philippines', '1980, USA', '2011, Japan', 'Krakatoa is in Indonesia.'),
  k('Which volcano is Europe\'s most active?', 'Etna (Italy)', 'Vesuvius', 'Eyjafjallajokull', 'Mt. Fuji', 'Etna in Italy is Europe\'s most active volcano.'),
  k('Mayon Volcano is famous for its...', 'Near-perfect cone', 'Flat crater lake', 'Underwater vents', 'Ice cap', 'This Philippine volcano sits on the Ring of Fire.'),
  k('Taal Volcano in the Philippines is known as...', 'Small but very active', 'The largest on Earth', 'Extinct', 'Underwater only', 'Taal is small yet very active.'),
  k('Klyuchevskaya in Kamchatka is...', 'The tallest active volcano in Eurasia', 'The tallest in Africa', 'A hot-spot island', 'An extinct cone', 'It is in Russia.'),
  k('Cotopaxi (Ecuador) sits above...', 'A subducting plate', 'A mid-ocean ridge', 'A transform fault', 'A hot spot', 'It is an Andean volcano above a subducting plate.'),
  k('Popocatepetl is an active volcano near...', 'Mexico City', 'Manila', 'Tokyo', 'Rome', 'It is in Mexico.'),
  k('Mt. Everest belongs to which range?', 'Himalayas', 'Andes', 'Alps', 'Rockies', 'The Himalayas formed by India–Eurasia collision.'),
  k('Mt. Fuji is a volcano linked to...', 'A subduction zone in Japan', 'A mid-ocean ridge', 'A transform fault', 'A rift valley', 'Fuji is a subduction-zone volcano.'),
  k('Most of Earth\'s earthquakes and volcanoes circle which region?', 'The Pacific Ring of Fire', 'The Atlantic Ring', 'The Sahara', 'The Arctic', 'The Ring of Fire traces Pacific plate boundaries.'),
  k('Which boundary produces trenches?', 'Subduction', 'Divergent', 'Transform', 'Hot spot', 'Slabs bend down to form deep trenches.')
);
const ROUND = 10;
const shuf = a => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
let QUIZ = [];
function newRound() {
  QUIZ = shuf(BANK)
    .slice(0, ROUND)
    .map(q => {
      const idx = shuf(q.o.map((_, i) => i));
      return { q: q.q, o: idx.map(i => q.o[i]), a: idx.indexOf(q.a), w: q.w };
    });
  qi = 0;
  score = 0;
}
let qi = 0,
  score = 0;
newRound();
function renderQ() {
  const box = $('#quizBox');
  if (qi >= QUIZ.length) {
    box.innerHTML =
      '<h3>Score: ' +
      score +
      ' / ' +
      QUIZ.length +
      '</h3><p>' +
      (score >= QUIZ.length * 0.8
        ? 'Outstanding! You know your planet.'
        : score >= QUIZ.length * 0.5
          ? 'Good job! Review the sections above and try again.'
          : 'Keep exploring the globes and try again.') +
      '</p><button class="btn" id="again">Try again</button>';
    $('#again').onclick = () => {
      newRound();
      qi = 0;
      score = 0;
      renderQ();
    };
    return;
  }
  const Q = QUIZ[qi];
  box.innerHTML =
    '<p class="hint">Question ' +
    (qi + 1) +
    ' of ' +
    QUIZ.length +
    '</p><h3>' +
    Q.q +
    '</h3>' +
    Q.o
      .map(
        (o, i) => '<button class="opt" data-i="' + i + '">' + o + '</button>'
      )
      .join('') +
    '<p class="info" id="fb" hidden></p>';
  $$('.opt', box).forEach(
    b =>
      (b.onclick = () => {
        const i = +b.dataset.i;
        $$('.opt', box).forEach(x => {
          x.disabled = true;
          if (+x.dataset.i === Q.a) x.classList.add('ok');
        });
        if (i === Q.a) score++;
        else b.classList.add('bad');
        const fb = $('#fb');
        fb.hidden = false;
        fb.innerHTML =
          Q.w +
          ' <br><button class="btn" id="next" style="margin-top:8px">' +
          (qi + 1 === QUIZ.length ? 'See score' : 'Next') +
          '</button>';
        $('#next').onclick = () => {
          qi++;
          renderQ();
        };
      })
  );
}
renderQ();
