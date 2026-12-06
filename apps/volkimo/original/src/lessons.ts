// @ts-nocheck
// Volcano shapes and Volcanic materials lessons (Grade 8, Lesson 4). Plain
// reading pages with diagrams drawn here in SVG. Facts follow the class
// textbook, retold in simple words.

const VW = 320;
const VH = 200;
const G = 128; // ground line in the cross-section diagrams
const CX = 160;

const f1 = (v) => (Math.round(v * 10) / 10).toString();

// ---------------------------------------------------------------------------
// Cross-section of a volcanic cone that can "build" itself layer by layer.
// o.hf(d): final height above ground at distance d from the centre.
// Layer k (1..N) is the cone hf - (N-k)*t, so each new layer is a skin of
// thickness t over the older ones, as when lava or ash covers the slopes.
function coneSvg(o) {
  const id = o.id;
  const xs = [];
  for (let x = 0; x <= VW; x += 2) xs.push(x);
  const Hk = (k, x) => (k <= 0 ? 0 : Math.max(0, o.hf(Math.abs(x - CX)) - (o.N - k) * o.t));
  const layers = [];
  for (let k = 1; k <= o.N; k++) {
    let a = -1;
    let b = -1;
    xs.forEach((x, i) => {
      if (Hk(k, x) > 0.01) {
        if (a < 0) a = i;
        b = i;
      }
    });
    if (a < 0) continue;
    a = Math.max(0, a - 1);
    b = Math.min(xs.length - 1, b + 1);
    const top = [];
    const bot = [];
    for (let i = a; i <= b; i++) top.push(`${xs[i]},${f1(G - Hk(k, xs[i]))}`);
    for (let i = b; i >= a; i--) bot.push(`${xs[i]},${f1(G - Hk(k - 1, xs[i]))}`);
    const d = `M${top.join(' L')} L${bot.join(' L')} Z`;
    const st = o.layer(k);
    const line =
      k < o.N
        ? `<path d="M${top.join(' L')}" fill="none" stroke="${st.line || 'rgba(0,0,0,.25)'}" stroke-width="0.8"/>`
        : '';
    layers.push(
      `<g class="ly" style="--i:${k - 1}"><path d="${d}" fill="${st.c}"/>` +
        (st.dots ? `<path d="${d}" fill="url(#${id}-dots)"/>` : '') +
        `<path class="gl" d="${d}" fill="${st.gl}"/>${line}</g>`
    );
  }
  // Crater: a bowl cut into the top of the finished cone.
  const rimY = G - o.hf(o.cr);
  const floorY = (d) => rimY + o.cd * (1 - (d / o.cr) * (d / o.cr));
  const cutTop = [];
  const cutBot = [];
  for (let x = CX - o.cr - 1; x <= CX + o.cr + 1.01; x += 1) cutTop.push(`${f1(x)},${f1(G - o.hf(Math.abs(x - CX)) - 2.5)}`);
  for (let x = CX + o.cr; x >= CX - o.cr - 0.01; x -= 1) cutBot.push(`${f1(x)},${f1(floorY(Math.abs(x - CX)))}`);
  const outline = [];
  xs.forEach((x) => {
    const d = Math.abs(x - CX);
    if (d >= o.cr) outline.push(`${x},${f1(G - o.hf(d))}`);
    else outline.push(`${x},${f1(floorY(d))}`);
  });
  const y0 = floorY(0);
  // While building, the vent grows up with the cone, from the top of the
  // first layer to the finished crater floor.
  const yStart = Math.min(G - 4, G - (o.hf(0) - (o.N - 1) * o.t));
  const f1s0 = ((176 - yStart) / (176 - y0)).toFixed(3);
  const conduit = `<path d="M${CX - 3.5},${f1(y0)} Q${CX - 5},${f1((y0 + 176) / 2)} ${CX - 7},176 L${CX + 7},176 Q${CX + 5},${f1((y0 + 176) / 2)} ${CX + 3.5},${f1(y0)} Z" fill="url(#${id}-cd)"/>`;
  const dikes = (o.dikes || [])
    .map(([y, d, w]) => {
      const ex = CX + d;
      const ey = G - o.hf(Math.abs(d)) + 4;
      const s = Math.sign(d);
      return `<path d="M${CX + s * 3},${y} Q${f1(CX + d * 0.5)},${f1(y - 4)} ${f1(ex)},${f1(ey)} L${f1(ex - s * w)},${f1(ey + 1)} Q${f1(CX + d * 0.45)},${f1(y + 1)} ${CX + s * 3},${y + w + 1} Z" fill="url(#${id}-cd)"/>`;
    })
    .join('');
  const labels = o.labels
    .map(([t, tx, ty, px, py, anc, cls]) => {
      const lines = t.split('|');
      const tl = lines
        .map((s, i) => `<tspan x="${tx}" dy="${i ? 11.5 : 0}">${s}</tspan>`)
        .join('');
      const ld = px == null ? '' : `<path d="M${px},${py} L${tx + (anc === 'end' ? 2 : anc === 'start' ? -2 : 0)},${ty + (py > ty ? 3 : -9)}" class="ld"/><circle cx="${px}" cy="${py}" r="1.6" class="ldot"/>`;
      return `${ld}<text x="${tx}" y="${ty}" text-anchor="${anc || 'middle'}" class="${cls || 'lb'}">${tl}</text>`;
    })
    .join('');
  return `
<svg class="xd" style="--n:${o.N};--s0:${f1s0};--dy:${f1(yStart - y0)}px" viewBox="0 0 ${VW} ${VH}" role="img" aria-label="${o.aria}">
  <defs>
    <linearGradient id="${id}-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${G}"><stop offset="0" stop-color="#bfe0e6"/><stop offset="1" stop-color="#eaf4ef"/></linearGradient>
    <linearGradient id="${id}-cr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a7458"/><stop offset="1" stop-color="#5c4b3d"/></linearGradient>
    <linearGradient id="${id}-cd" gradientUnits="userSpaceOnUse" x1="0" y1="${f1(y0)}" x2="0" y2="180"><stop offset="0" stop-color="#ffb13a"/><stop offset="1" stop-color="#e2461b"/></linearGradient>
    <radialGradient id="${id}-mc" cx="0.5" cy="0.45" r="0.6"><stop offset="0" stop-color="#ffd27a"/><stop offset="0.45" stop-color="#ff8a24"/><stop offset="1" stop-color="#b8341a"/></radialGradient>
    <pattern id="${id}-dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="0.95" fill="${o.dotC || 'rgba(255,255,255,.2)'}"/><circle cx="4.6" cy="4.2" r="0.75" fill="${o.dotC || 'rgba(255,255,255,.2)'}"/></pattern>
  </defs>
  <rect width="${VW}" height="${G}" fill="url(#${id}-sky)"/>
  <rect y="${G}" width="${VW}" height="${VH - G}" fill="url(#${id}-cr)"/>
  <path d="M0 ${G + 22} Q80 ${G + 18} 160 ${G + 23} T320 ${G + 21} M0 ${G + 44} Q90 ${G + 40} 170 ${G + 45} T320 ${G + 42}" stroke="rgba(255,255,255,.12)" stroke-width="1.2" fill="none"/>
  <rect y="${G - 1.5}" width="${VW}" height="3" fill="#7f8e58"/>
  <ellipse cx="${CX}" cy="186" rx="54" ry="12" fill="url(#${id}-mc)"/>
  ${layers.join('')}
  <g class="dk">${dikes}</g>
  <g class="vent">${conduit}<ellipse cx="${CX}" cy="${f1(y0)}" rx="4.5" ry="1.6" fill="#ffcf6a"/></g>
  <path d="M${cutTop.join(' L')} L${cutBot.join(' L')} Z" fill="url(#${id}-sky)"/>
  <path class="ol" d="M${outline.join(' L')}" fill="none" stroke="rgba(30,20,16,.55)" stroke-width="1.1"/>
  <g class="er">${o.erupt(CX, y0)}</g>
  <g class="lbl">${labels}</g>
</svg>`;
}

const SHAPE_DIAGRAMS = {
  shield: {
    id: 'xs-sh',
    aria: 'Cross-section of a shield volcano: a wide, gently sloping dome made of many thin layers of hardened lava over a magma chamber',
    hf: (d) => (d >= 156 ? 0 : 34 * (1 - Math.pow(d / 156, 1.6))),
    N: 7,
    t: 4.2,
    cr: 13,
    cd: 3.5,
    layer: (k) => ({ c: ['#3b2b27', '#4a3530', '#35282a'][k % 3], gl: '#ff7a1a', line: '#9a5a3c' }),
    erupt: (x, y) =>
      `<g class="pf"><path d="M${x - 2},${y} Q${x - 9},${y - 22} ${x - 17},${y - 8}" stroke="#ff8a1e" stroke-width="2.6" fill="none" stroke-linecap="round"/><path d="M${x + 1},${y} Q${x + 7},${y - 26} ${x + 16},${y - 9}" stroke="#ffb02e" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M${x},${y} L${x},${y - 20}" stroke="#ffd36a" stroke-width="3" stroke-linecap="round"/></g>`,
    labels: [
      ['Many thin layers|of hardened lava', 262, 66, 250, 120, 'middle'],
      ['Gentle slope', 58, 82, 72, 116, 'middle'],
      ['Magma chamber', 160, 189, null, null, 'middle', 'lbm'],
      ['Vent', 160, 72, 160, 92, 'middle'],
    ],
  },
  composite: {
    id: 'xs-co',
    aria: 'Cross-section of a composite volcano: a tall, steep cone of alternating layers of lava and of ash and cinders, with a central vent and side branches',
    hf: (d) => (d >= 142 ? 0 : 92 * Math.pow(1 - d / 142, 1.5)),
    N: 10,
    t: 8.4,
    cr: 8,
    cd: 6,
    layer: (k) =>
      k % 2
        ? { c: '#4a2d29', gl: '#ff7a1a', line: 'rgba(0,0,0,.3)' }
        : { c: '#8c837a', gl: '#dcd5ca', dots: true, line: 'rgba(0,0,0,.2)' },
    dikes: [
      [96, 44, 2.4],
      [80, -30, 2.2],
    ],
    erupt: (x, y) =>
      `<g class="pf"><circle cx="${x}" cy="${y - 10}" r="7" fill="#7d7b7c"/><circle cx="${x - 5}" cy="${y - 22}" r="9" fill="#6b696b"/><circle cx="${x + 6}" cy="${y - 27}" r="10" fill="#77757a"/><circle cx="${x - 2}" cy="${y - 38}" r="11" fill="#625f62"/><circle cx="${x + 12}" cy="${y - 37}" r="8" fill="#6d6b6e"/></g>`,
    labels: [
      ['Crater', 124, 30, 155, 42, 'end'],
      ['Steep slopes', 214, 38, 186, 60, 'start'],
      ['Layers of lava', 276, 92, 230, 107.5, 'middle'],
      ['Layers of ash|and cinders', 54, 60, 100, 92, 'middle'],
      ['Magma chamber', 160, 189, null, null, 'middle', 'lbm'],
    ],
  },
  cinder: {
    id: 'xs-ci',
    aria: 'Cross-section of a cinder cone: a small cone with steep, straight sides and a bowl-shaped crater, made of layers of loose cinders around a single vent',
    hf: (d) => (d >= 78 ? 0 : 54 * (1 - d / 78)),
    N: 6,
    t: 7,
    cr: 17,
    cd: 10,
    dotC: 'rgba(214,120,80,.45)',
    layer: (k) => ({ c: ['#3d2622', '#52302a'][k % 2], gl: '#e8602a', dots: true, line: 'rgba(0,0,0,.3)' }),
    erupt: (x, y) => {
      const dots = [
        [-18, -30, 2.2],
        [-28, -18, 1.8],
        [-8, -40, 1.6],
        [14, -36, 2.2],
        [26, -22, 1.9],
        [6, -48, 1.5],
        [-34, -6, 1.6],
        [36, -4, 1.8],
      ];
      return `<g class="pf"><circle cx="${x}" cy="${y - 12}" r="7" fill="rgba(120,116,118,.85)"/>${dots
        .map(([dx, dy, r], i) => `<circle cx="${x + dx}" cy="${y + dy}" r="${r}" fill="${i % 2 ? '#ff7a1a' : '#3a2622'}"/>`)
        .join('')}</g>`;
    },
    labels: [
      ['Bowl-shaped crater', 160, 42, 160, 78, 'middle'],
      ['Layers of loose|cinders and ash', 262, 76, 205, 108, 'middle'],
      ['Steep, straight|sides', 58, 70, 116, 102, 'middle'],
      ['One vent', 182, 146, 162, 132, 'start', 'lbw'],
      ['Magma chamber', 160, 189, null, null, 'middle', 'lbm'],
    ],
  },
};

const SHAPES = [
  {
    id: 'shield',
    name: 'Shield volcano',
    c: '#e8641b',
    aka: 'Broad and gently sloping, like a warrior’s shield lying on the ground',
    facts: [
      ['Looks like', 'Very wide and low, with gentle slopes. It is the largest kind of volcano.'],
      ['Made of', 'Many thin layers of hardened basaltic lava.'],
      ['How it forms', 'Runny (low-viscosity) lava pours out quietly and travels far before it cools. Flow after flow, the volcano slowly grows wider and taller.'],
      ['Eruptions', 'Frequent but gentle, non-explosive eruptions.'],
      ['Example', 'Mauna Loa in Hawaii, the largest active volcano on Earth.'],
    ],
  },
  {
    id: 'composite',
    name: 'Composite volcano',
    c: '#5a5a62',
    aka: 'Also called a stratovolcano (“strato” means layer)',
    facts: [
      ['Looks like', 'A tall, cone-shaped mountain with steep slopes near the top.'],
      ['Made of', 'Alternating layers of lava flows and of volcanic ash and rock pieces.'],
      ['How it forms', 'Thick, sticky magma traps gas until it explodes, throwing ash and rock high into the air. The ash falls on the slopes, and later lava flows cover it. Layer by layer, a steep cone builds up.'],
      ['Eruptions', 'Explosive eruptions, with lava flows in between. These volcanoes are among the most beautiful, but also the most dangerous.'],
      ['Example', 'Mayon Volcano in Albay, Philippines, and Mount Fuji in Japan.'],
    ],
  },
  {
    id: 'cinder',
    name: 'Cinder cone',
    c: '#a0442a',
    aka: 'The smallest type of volcanic cone',
    facts: [
      ['Looks like', 'A small hill with steep, straight sides and a bowl-shaped crater on top.'],
      ['Made of', 'Loose cinders, ash and small rocks piled around one vent.'],
      ['How it forms', 'Gas-rich lava is blasted into the air and breaks into small blobs. They cool into cinders and fall close to the vent, piling up into a steep cone.'],
      ['Eruptions', 'Short-lived explosive eruptions that throw out lots of ash and tephra. Many cinder cones erupt only once.'],
      ['Example', 'Sunset Crater in Arizona, USA. Parícutin in Mexico grew out of a cornfield in 1943.'],
    ],
  },
];

const FLOW = [
  { c: '#e8641b', to: 'Shield volcano', steps: ['Runny basaltic lava', 'gas escapes easily', 'gentle eruptions', 'lava spreads far', 'wide, gently sloping cone'] },
  { c: '#5a5a62', to: 'Composite volcano', steps: ['Thick, sticky magma', 'gas gets trapped', 'explosions, then lava flows', 'layers of ash and lava', 'tall, steep cone'] },
  { c: '#a0442a', to: 'Cinder cone', steps: ['Gas-rich lava', 'blasted into small pieces', 'cinders fall near the vent', 'small, steep cone'] },
];

const COMPARE = [
  ['Size', 'Largest; very wide', 'Tall', 'Smallest'],
  ['Slopes', 'Gentle', 'Steep near the top', 'Steep and straight'],
  ['Made of', 'Thin lava flows', 'Layers of lava and ash', 'Cinders and ash'],
  ['Lava', 'Runny (basaltic)', 'Thick and sticky', 'Gas-rich'],
  ['Eruptions', 'Gentle, frequent', 'Explosive', 'Short, explosive'],
  ['Example', 'Mauna Loa', 'Mayon, Fuji', 'Sunset Crater'],
];

const SAFETY = [
  { t: 'Shield volcanoes', c: '#e8641b', d: 'Lava flows usually move slowly enough for people to walk away, but they burn and bury houses, roads and farms in their path.' },
  { t: 'Composite volcanoes', c: '#5a5a62', d: 'The most hazardous. Explosive eruptions can send pyroclastic flows, ash fall and lahars far from the volcano. Around Mayon, PHIVOLCS keeps a 6-kilometer Permanent Danger Zone where no one should live.' },
  { t: 'Cinder cones', c: '#a0442a', d: 'Danger is mostly near the vent: falling cinders and bombs, ash, and lava flows that can pour out from the base of the cone.' },
];

function chipsHtml(list) {
  return `<div class="jump-chips">${list.map(([id, t]) => `<button type="button" class="jump-chip" data-go="${id}">${t}</button>`).join('')}</div>`;
}

function wireChips(root) {
  const chips = root.querySelector('.jump-chips');
  const on = (e) => {
    const b = e.target.closest('.jump-chip');
    if (!b) return;
    const el = document.getElementById(b.dataset.go);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  chips.addEventListener('click', on);
  return () => chips.removeEventListener('click', on);
}

export function renderShapesPage(app) {
  const cards = SHAPES.map((s) => {
    const o = SHAPE_DIAGRAMS[s.id];
    return `
    <div class="lesson-card" id="sh-${s.id}" style="--c:${s.c}">
      <h4>${s.name}</h4>
      <p class="aka">${s.aka}</p>
      <div class="diagram">${coneSvg(o)}</div>
      <div class="diagram-foot">
        <span class="diagram-note">Cross-section, not to scale</span>
        <button type="button" class="build-btn" data-n="${o.N}">&#9654; Watch it build</button>
      </div>
      <dl class="facts">${s.facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    </div>`;
  }).join('');
  app.innerHTML = `
  <div class="shell lesson">
    <header class="topbar">
      <a class="back" href="#/" aria-label="Back to home">&larr; Home</a>
      <div class="brand">Volcano shapes</div>
    </header>
    <p class="lead">Some volcanoes are tall and steep, while others are wide and gently sloping. A volcano’s shape depends on what it is made of and how it erupts, so scientists can use the shape to predict how a volcano may erupt and how risky it is.</p>
    ${chipsHtml([
      ['sh-types', 'Three shapes'],
      ['sh-why', 'Why shapes differ'],
      ['sh-compare', 'Compare'],
      ['sh-safety', 'Shape and safety'],
    ])}
    <section class="term-sec" id="sh-types">
      <div class="section-title">Three main types of volcanic cones</div>
      <p class="lead">Tap <b>Watch it build</b> to see how each volcano grows, layer by layer.</p>
      ${cards}
    </section>
    <section class="term-sec" id="sh-why">
      <div class="section-title">Why the shapes are different</div>
      <p class="lead">The shape of a volcano’s cone is linked to its composition: the kind of lava and other material that builds it.</p>
      <div class="flow">${FLOW.map(
        (f) => `<div class="flow-row" style="--c:${f.c}"><b>${f.to}</b><div class="flow-steps">${f.steps
          .map((s, i) => `${i ? '<i>&rarr;</i>' : ''}<span>${s}</span>`)
          .join('')}</div></div>`
      ).join('')}</div>
      <div class="key-idea"><b>Key idea:</b> Explosive eruptions build cinder cones and composite volcanoes. Non-explosive eruptions build shield volcanoes.</div>
    </section>
    <section class="term-sec" id="sh-compare">
      <div class="section-title">Compare the shapes</div>
      <div class="cmp-wrap"><table class="cmp">
        <thead><tr><th></th><th>Shield</th><th>Composite</th><th>Cinder cone</th></tr></thead>
        <tbody>${COMPARE.map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody>
      </table></div>
    </section>
    <section class="term-sec" id="sh-safety">
      <div class="section-title">Shape and safety</div>
      <p class="lead">Knowing a volcano’s shape and what it is made of helps people prepare for the dangers it can bring.</p>
      ${SAFETY.map((s) => `<div class="term" style="--c:${s.c}"><h4>${s.t}</h4><p>${s.d}</p></div>`).join('')}
      <div class="tip"><b>Be prepared:</b> Know what kind of volcano is near you and its hazards. Follow PHIVOLCS alert levels and your local officials. Keep a go-bag ready with water, food, a flashlight, face masks, a first-aid kit and important papers, and know your evacuation route.</div>
      <a class="sec-link" href="#/eruptions">See these shapes in 3D on the Eruption types island &rarr;</a>
    </section>
    <div class="footer">Volkimo</div>
  </div>`;
  const offChips = wireChips(app);
  const timers = [];
  const onBuild = (e) => {
    const b = e.target.closest('.build-btn');
    if (!b) return;
    const svg = b.closest('.lesson-card').querySelector('svg.xd');
    svg.classList.remove('play');
    void svg.getBoundingClientRect();
    svg.classList.add('play');
    b.disabled = true;
    b.textContent = 'Building…';
    const n = +b.dataset.n;
    timers.push(
      setTimeout(() => {
        b.disabled = false;
        b.innerHTML = '&#8635; Build again';
      }, (n * 0.55 + 1.2) * 1000)
    );
  };
  app.addEventListener('click', onBuild);
  return () => {
    offChips();
    app.removeEventListener('click', onBuild);
    timers.forEach(clearTimeout);
  };
}

// ---------------------------------------------------------------------------
// Volcanic materials

function lavaSvg() {
  const kinds = [
    { n: 'Basaltic', L: 94, T: 3.2, c1: '#ffb13a', c2: '#ff6a14', crust: '#8a2a10' },
    { n: 'Andesitic', L: 58, T: 7.5, c1: '#ff8a24', c2: '#d8481a', crust: '#5a2418' },
    { n: 'Rhyolitic', L: 36, T: 13, c1: '#e0602a', c2: '#a8381a', crust: '#4a3a36', dome: true },
  ];
  const panels = kinds
    .map((k, i) => {
      const x0 = 8 + i * 104;
      const sy = (s) => 50 + s * 0.36;
      const thick = (s) => {
        if (k.dome) {
          const u = s / k.L;
          return u >= 1 ? 0 : k.T * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.95 + 0.05)), 0.55) * (0.75 + 0.35 * u);
        }
        const r = k.T * 1.3;
        if (s <= k.L - r) return k.T;
        const q = (s - (k.L - r)) / r;
        return q >= 1 ? 0 : k.T * Math.sqrt(1 - q * q);
      };
      const top = [];
      const bot = [];
      for (let s = 3; s <= k.L; s += 1) top.push(`${f1(x0 + s)},${f1(sy(s) - thick(s))}`);
      for (let s = k.L; s >= 3; s -= 1) bot.push(`${f1(x0 + s)},${f1(sy(s) + 0.6)}`);
      return `
      <path d="M${x0},${sy(0)} L${x0 + 98},${f1(sy(98))} L${x0 + 98},112 L${x0},112 Z" fill="#7a6650"/>
      <path d="M${x0},${sy(0)} L${x0 + 98},${f1(sy(98))}" stroke="#5c4b3d" stroke-width="1.2"/>
      <path d="M${top.join(' L')} L${bot.join(' L')} Z" fill="url(#lv-${i})" stroke="${k.crust}" stroke-width="0.9"/>
      <rect x="${x0 - 1}" y="${sy(0) - 4}" width="6" height="8" rx="1.5" fill="#2e2a2a"/>
      <text x="${x0 + 49}" y="128" text-anchor="middle" class="lb">${k.n}</text>
      <defs><linearGradient id="lv-${i}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${k.c1}"/><stop offset="1" stop-color="${k.c2}"/></linearGradient></defs>`;
    })
    .join('');
  return `
<svg class="md" viewBox="0 0 320 136" role="img" aria-label="Three lava flows on the same slope: basaltic lava flows thin and far, andesitic lava flows a shorter distance, and rhyolitic lava piles up in a short, thick blob">
  <rect width="320" height="136" fill="#eaf4ef"/>
  <defs><linearGradient id="lv-ar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffb13a"/><stop offset="1" stop-color="#8a3a1a"/></linearGradient></defs>
  <rect x="14" y="18" width="282" height="5" rx="2.5" fill="url(#lv-ar)"/>
  <path d="M296 13 L307 20.5 L296 28 Z" fill="#8a3a1a"/>
  <text x="14" y="12" class="lbs">Runny, hotter, less silica</text>
  <text x="306" y="12" text-anchor="end" class="lbs">Thick, cooler, more silica</text>
  ${panels}
</svg>`;
}

function tephraSvg() {
  // ash: many fine dots; lapilli: pebbles; block: angular rock; bomb: spindle.
  let ash = '';
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 17;
    ash += `<circle cx="${f1(40 + Math.cos(a) * r)}" cy="${f1(52 + Math.sin(a) * r * 0.8)}" r="${f1(0.5 + rnd() * 0.8)}" fill="#6d6863"/>`;
  }
  const peb = [
    [110, 46, 5.5],
    [124, 56, 4],
    [131, 42, 3],
    [113, 62, 3.4],
    [137, 60, 6],
  ]
    .map(([x, y, r], i) => {
      const pts = [];
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2 + i;
        const rr = r * (0.8 + 0.3 * Math.sin(j * 2.3 + i));
        pts.push(`${f1(x + Math.cos(a) * rr)},${f1(y + Math.sin(a) * rr)}`);
      }
      return `<polygon points="${pts.join(' ')}" fill="${i % 2 ? '#857c74' : '#6a625c'}"/>`;
    })
    .join('');
  return `
<svg class="md" viewBox="0 0 320 126" role="img" aria-label="Kinds of tephra from smallest to largest: ash, lapilli, volcanic block and volcanic bomb">
  <rect width="320" height="126" fill="#eaf4ef"/>
  ${ash}
  ${peb}
  <g transform="translate(-6 0)">
  <polygon points="178,70 184,40 202,30 222,36 230,58 218,76 192,78" fill="#5e5852"/>
  <polygon points="184,40 202,30 206,46 190,54" fill="#7a736c"/>
  <path d="M206 46 L222 36 M190 54 L192 78 M206 46 L218 76" stroke="#46413d" stroke-width="1"/>
  </g>
  <g transform="translate(-10 0)">
  <path d="M256,54 Q261,38 282,36 Q301,36 303,52 Q301,68 282,70 Q261,70 256,54 Z" fill="#3e3431"/>
  <path d="M256,54 L248,50 M303,52 L311,48" stroke="#3e3431" stroke-width="4" stroke-linecap="round"/>
  <path d="M268 45 L277 50 L272 59 M288 42 L284 52 L293 59 M279 63 L290 61" stroke="#c0502a" stroke-width="1.2" fill="none"/>
  </g>
  <text x="38" y="94" text-anchor="middle" class="lb">Ash</text>
  <text x="38" y="107" text-anchor="middle" class="lbs">under 2 mm</text>
  <text x="120" y="94" text-anchor="middle" class="lb">Lapilli</text>
  <text x="120" y="107" text-anchor="middle" class="lbs">2–64 mm</text>
  <text x="198" y="94" text-anchor="middle" class="lb">Block</text>
  <text x="198" y="107" text-anchor="middle" class="lbs">over 64 mm</text>
  <text x="198" y="118" text-anchor="middle" class="lbs">solid rock</text>
  <text x="270" y="94" text-anchor="middle" class="lb">Bomb</text>
  <text x="270" y="107" text-anchor="middle" class="lbs">over 64 mm</text>
  <text x="270" y="118" text-anchor="middle" class="lbs">molten lava</text>
  <text x="160" y="14" text-anchor="middle" class="lbs">Not to scale</text>
</svg>`;
}

function laharSvg() {
  const rain = [];
  for (let i = 0; i < 16; i++) {
    const x = 30 + i * 7.5;
    const y = 30 + (i % 3) * 5;
    rain.push(`M${x},${y} l-3,9`);
  }
  return `
<svg class="md" viewBox="0 0 320 150" role="img" aria-label="Heavy rain falls on loose ash on a volcano's slopes, and a lahar of mud and rock rushes down a river valley toward a town">
  <defs>
    <linearGradient id="lh-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9bcc4"/><stop offset="1" stop-color="#dfe8e4"/></linearGradient>
  </defs>
  <rect width="320" height="150" fill="url(#lh-sky)"/>
  <g fill="#7d8890"><ellipse cx="62" cy="22" rx="34" ry="12"/><ellipse cx="96" cy="18" rx="28" ry="12"/><ellipse cx="124" cy="24" rx="24" ry="10"/></g>
  <path d="${rain.join(' ')}" stroke="#5a7d96" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M0 120 L40 92 L76 52 Q86 44 96 52 L136 92 L200 118 L320 124 L320 150 L0 150 Z" fill="#6a6560"/>
  <path d="M64 64 Q86 58 108 64 L120 76 Q90 70 56 76 Z" fill="#b5ada3" opacity=".9"/>
  <path d="M44 90 Q86 82 132 90 L140 96 Q90 90 38 96 Z" fill="#b5ada3" opacity=".75"/>
  <path d="M0 132 Q120 122 320 134 L320 150 L0 150 Z" fill="#7f8e58"/>
  <path d="M104 62 Q112 84 132 96 Q170 112 216 120 Q262 128 320 128 L320 140 Q262 140 214 132 Q166 124 126 104 Q102 88 98 64 Z" fill="#8a6a48"/>
  <path d="M110 74 Q122 92 140 102 M160 114 Q190 122 214 126 M240 130 Q270 133 300 133" stroke="#6a4e34" stroke-width="1.4" fill="none"/>
  <g transform="translate(236 110)">
    <rect x="0" y="6" width="14" height="10" fill="#e9dcc0"/><path d="M-2 7 L7 0 L16 7 Z" fill="#b5532e"/>
    <rect x="22" y="9" width="12" height="9" fill="#e9dcc0"/><path d="M20 10 L28 4 L36 10 Z" fill="#b5532e"/>
    <rect x="42" y="4" width="14" height="12" fill="#e9dcc0"/><path d="M40 5 L49 -2 L58 5 Z" fill="#b5532e"/>
  </g>
  <path d="M226 128 Q260 122 300 126 L300 134 Q262 134 228 134 Z" fill="#8a6a48" opacity=".95"/>
  <text x="174" y="20" class="lb" text-anchor="start">Heavy rain</text>
  <path d="M172 17 L150 26" class="ld"/>
  <text x="8" y="112" class="lb" text-anchor="start">Loose ash on</text>
  <text x="8" y="124" class="lb" text-anchor="start">the slopes</text>
  <text x="152" y="78" class="lb" text-anchor="start">Lahar rushes down</text>
  <text x="152" y="90" class="lb" text-anchor="start">the river valley</text>
  <text x="300" y="102" class="lb" text-anchor="end">Town</text>
</svg>`;
}

const LAVA_TYPES = [
  {
    n: 'Basaltic lava',
    c: '#ff8a1e',
    f: [
      ['How it flows', 'Thin and runny; flows fast and far'],
      ['Silica', 'Low (about 50%)'],
      ['Temperature', 'Hottest (about 1,000–1,200 °C)'],
      ['Eruptions', 'Usually gentle'],
      ['Builds', 'Shield volcanoes'],
      ['Example', 'Kīlauea and Mauna Loa, Hawaii'],
    ],
  },
  {
    n: 'Andesitic lava',
    c: '#d8481a',
    f: [
      ['How it flows', 'Thicker; flows more slowly'],
      ['Silica', 'Medium (about 60%)'],
      ['Temperature', 'About 800–1,000 °C'],
      ['Eruptions', 'Often explosive'],
      ['Builds', 'Composite volcanoes'],
      ['Example', 'Mayon Volcano'],
    ],
  },
  {
    n: 'Rhyolitic lava',
    c: '#8a3a1a',
    f: [
      ['How it flows', 'Thickest and stickiest; barely flows'],
      ['Silica', 'High (about 70%)'],
      ['Temperature', 'Coolest (about 650–800 °C)'],
      ['Eruptions', 'Very explosive'],
      ['Builds', 'Lava domes and huge explosive eruptions'],
      ['Example', 'Yellowstone, USA'],
    ],
  },
];

const VISC = [
  { t: 'Temperature', c: '#e8641b', d: 'Hotter lava is runnier, just as warm honey flows faster than cold honey.' },
  { t: 'Silica content', c: '#7a5a3a', d: 'Silica is the main ingredient of volcanic rock. The more silica lava has, the thicker and stickier it is.' },
  { t: 'Gas content', c: '#1f7f86', d: 'Gas dissolved in magma also changes how it moves. In thick, sticky magma, gas is trapped and builds up pressure, which leads to explosions.' },
];

const TEPHRA = [
  { t: 'Ash', c: '#8a8580', d: 'Fine bits of rock and volcanic glass, smaller than 2 mm. Wind can carry ash hundreds of kilometers away.' },
  { t: 'Lapilli', c: '#6a625c', d: 'Small rock pieces from 2 to 64 mm across. The word means “little stones” in Italian.' },
  { t: 'Volcanic blocks', c: '#5e5852', d: 'Large, solid pieces of rock (bigger than 64 mm) broken off the volcano and blasted out.' },
  { t: 'Volcanic bombs', c: '#c0502a', d: 'Blobs of molten lava (bigger than 64 mm) that cool and harden in mid-air, often into rounded or spindle shapes.' },
];

const GASES = [
  ['H<sub>2</sub>O', 'Water vapor', 'The most common volcanic gas.'],
  ['CO<sub>2</sub>', 'Carbon dioxide', 'Heavier than air, so it can collect in low places.'],
  ['SO<sub>2</sub>', 'Sulfur dioxide', 'Has a sharp, choking smell. It forms acid rain and vog.'],
  ['H<sub>2</sub>S', 'Hydrogen sulfide', 'Smells like rotten eggs.'],
];

const GAS_FX = [
  { t: 'Acid rain', c: '#3f8fb0', d: 'Sulfur gases mix with water in the air and form acids that fall as acid rain, harming crops, metal roofs and water supplies.' },
  { t: 'Air pollution', c: '#8a8580', d: 'Volcanic smog, or vog, irritates the eyes, nose, throat and lungs. Vog from Taal Volcano has drifted over nearby provinces.' },
  { t: 'Climate change', c: '#1f7f86', d: 'A very large eruption can push sulfur gas high into the stratosphere, where it forms a haze of tiny droplets that reflects sunlight. After Mount Pinatubo erupted in 1991, average global temperatures dropped by about 0.5 °C.' },
];

const term = (x) => `<div class="term" style="--c:${x.c}"><h4>${x.t}</h4><p>${x.d}</p></div>`;

export function renderMaterialsPage(app) {
  app.innerHTML = `
  <div class="shell lesson">
    <header class="topbar">
      <a class="back" href="#/" aria-label="Back to home">&larr; Home</a>
      <div class="brand">Volcanic materials</div>
    </header>
    <p class="lead">Volcanoes give out three kinds of material: molten rock, solid pieces of rock, and gases. Each one affects how a volcano erupts, what shape it builds, and the land it leaves behind.</p>
    ${chipsHtml([
      ['m-lava', 'Magma and lava'],
      ['m-tephra', 'Tephra'],
      ['m-lahar', 'Lahar'],
      ['m-gas', 'Volcanic gases'],
    ])}
    <section class="term-sec" id="m-lava">
      <div class="section-title">Magma and lava</div>
      ${term({ t: 'Magma', c: '#e8641b', d: 'Molten (melted) rock beneath Earth’s surface.' })}
      ${term({ t: 'Lava', c: '#f2641b', d: 'Magma that has come out of the volcano onto the surface. It cools and hardens into rock.' })}
      <div class="lesson-card">
        <h4>Three types of lava</h4>
        <p class="aka">They differ in viscosity: how thick and sticky they are.</p>
        <div class="diagram">${lavaSvg()}</div>
        ${LAVA_TYPES.map(
          (l) => `<div class="lava-type" style="--c:${l.c}"><b>${l.n}</b><dl class="facts">${l.f
            .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
            .join('')}</dl></div>`
        ).join('')}
      </div>
      <div class="sub-title">What makes lava thick or runny?</div>
      ${VISC.map(term).join('')}
    </section>
    <section class="term-sec" id="m-tephra">
      <div class="section-title">Tephra</div>
      <p class="lead">Tephra means all the solid pieces of volcanic material thrown into the air during an eruption.</p>
      <div class="diagram solo">${tephraSvg()}</div>
      ${TEPHRA.map(term).join('')}
      <p class="lead small">Blocks and bombs can be thrown several kilometers from the vent.</p>
      <div class="tip"><b>Stay safe in ash fall:</b> Stay indoors and close windows. Wear a face mask when you go out, and cover water containers. Clear thick ash from roofs carefully, because wet ash is heavy and can make roofs collapse.</div>
    </section>
    <section class="term-sec" id="m-lahar">
      <div class="section-title">Lahar</div>
      <div class="diagram solo">${laharSvg()}</div>
      ${term({ t: 'Lahar', c: '#8a6a48', d: 'A destructive volcanic mudflow. It forms when ash and rock debris mix with water from heavy rain, melting snow and ice, or a crater lake. Lahars rush down river valleys like wet concrete, burying land, roads and whole communities.' })}
      ${term({ t: 'Nevado del Ruiz, Colombia (1985)', c: '#5b6b6e', d: 'The eruption melted ice on the volcano’s summit. Lahars raced down the valleys and buried the town of Armero, killing about 23,000 people.' })}
      ${term({ t: 'Mount Pinatubo, Philippines (after 1991)', c: '#5b6b6e', d: 'For years after the eruption, monsoon and typhoon rains washed the loose ash into lahars that buried towns in Pampanga and Tarlac.' })}
      <div class="tip"><b>Stay safe:</b> Lahars can happen even when a volcano is quiet. During heavy rain near a volcano, stay away from river channels and low areas, and evacuate when told.</div>
    </section>
    <section class="term-sec" id="m-gas">
      <div class="section-title">Volcanic gases</div>
      <p class="lead">Volcanoes release several gases. When large amounts reach the air, they can cause acid rain, air pollution and even changes in climate.</p>
      <div class="gas-grid">${GASES.map(([f, n, d]) => `<div class="gas"><div class="f">${f}</div><div class="n">${n}</div><p>${d}</p></div>`).join('')}</div>
      ${GAS_FX.map(term).join('')}
      <div class="tip"><b>Stay safe in vog:</b> Stay indoors, close windows, wear a face mask and drink plenty of water. People with asthma or heart problems should take extra care.</div>
      <a class="sec-link" href="#/shapes">See how these materials build volcano shapes &rarr;</a>
    </section>
    <div class="footer">Volkimo</div>
  </div>`;
  return wireChips(app);
}
