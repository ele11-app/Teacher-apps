import './build-atom.css';

type Challenge = { symbol: string; name: string; z: number; neutrons: number; charge: number };

// Stable ground-state nuclides (mass numbers) for the 50 elements used in this game.
// Evaluated nuclear properties are based on NUBASE2020; nuclides not listed here
// are treated as radioactive for this educational visualization.
const STABLE_MASS_NUMBERS: Record<number, readonly number[]> = {
  1: [1, 2], 2: [3, 4], 3: [6, 7], 4: [9], 5: [10, 11],
  6: [12, 13], 7: [14, 15], 8: [16, 17, 18], 9: [19], 10: [20, 21, 22],
  11: [23], 12: [24, 25, 26], 13: [27], 14: [28, 29, 30], 15: [31],
  16: [32, 33, 34, 36], 17: [35, 37], 18: [36, 38, 40], 19: [39, 41],
  20: [40, 42, 43, 44, 46], 21: [45], 22: [46, 47, 48, 49, 50], 23: [51],
  24: [50, 52, 53, 54], 25: [55], 26: [54, 56, 57, 58], 27: [59],
  28: [58, 60, 61, 62, 64], 29: [63, 65], 30: [64, 66, 67, 68, 70],
  31: [69, 71], 32: [70, 72, 73, 74], 33: [75], 34: [74, 76, 77, 78, 80],
  35: [79, 81], 36: [78, 80, 82, 83, 84, 86], 37: [85],
  38: [84, 86, 87, 88], 39: [89], 40: [90, 91, 92, 94], 41: [93],
  42: [92, 94, 95, 96, 97, 98], 43: [],
  44: [96, 98, 99, 100, 101, 102, 104], 45: [103],
  46: [102, 104, 105, 106, 108, 110], 47: [107, 109],
  48: [106, 108, 110, 111, 112, 114], 49: [113],
  50: [112, 114, 115, 116, 117, 118, 119, 120, 122, 124]
};

function isStableNuclide(protons: number, neutrons: number): boolean {
  if (protons < 1 || neutrons < 0) return false;
  const stableMasses = STABLE_MASS_NUMBERS[protons];
  return !!stableMasses && stableMasses.includes(protons + neutrons);
}
const CHALLENGES: Challenge[] = [
  { symbol: 'H', name: 'Hydrogen', z: 1, neutrons: 0, charge: 0 },
  { symbol: 'He', name: 'Helium', z: 2, neutrons: 2, charge: 0 },
  { symbol: 'Li', name: 'Lithium', z: 3, neutrons: 4, charge: 1 },
  { symbol: 'Be', name: 'Beryllium', z: 4, neutrons: 5, charge: 2 },
  { symbol: 'B', name: 'Boron', z: 5, neutrons: 6, charge: 0 },
  { symbol: 'C', name: 'Carbon', z: 6, neutrons: 6, charge: 0 },
  { symbol: 'N', name: 'Nitrogen', z: 7, neutrons: 7, charge: -3 },
  { symbol: 'O', name: 'Oxygen', z: 8, neutrons: 8, charge: -2 },
  { symbol: 'F', name: 'Fluorine', z: 9, neutrons: 10, charge: -1 },
  { symbol: 'Ne', name: 'Neon', z: 10, neutrons: 10, charge: 0 },
  { symbol: 'Na', name: 'Sodium', z: 11, neutrons: 12, charge: 1 },
  { symbol: 'Mg', name: 'Magnesium', z: 12, neutrons: 12, charge: 2 },
  { symbol: 'Al', name: 'Aluminum', z: 13, neutrons: 14, charge: 3 },
  { symbol: 'Si', name: 'Silicon', z: 14, neutrons: 14, charge: 0 },
  { symbol: 'P', name: 'Phosphorus', z: 15, neutrons: 16, charge: -3 },
  { symbol: 'S', name: 'Sulfur', z: 16, neutrons: 16, charge: -2 },
  { symbol: 'Cl', name: 'Chlorine', z: 17, neutrons: 18, charge: -1 },
  { symbol: 'Ar', name: 'Argon', z: 18, neutrons: 22, charge: 0 },
  { symbol: 'K', name: 'Potassium', z: 19, neutrons: 20, charge: 1 },
  { symbol: 'Ca', name: 'Calcium', z: 20, neutrons: 20, charge: 2 },
  { symbol: 'Sc', name: 'Scandium', z: 21, neutrons: 24, charge: 0 },
  { symbol: 'Ti', name: 'Titanium', z: 22, neutrons: 26, charge: 4 },
  { symbol: 'V', name: 'Vanadium', z: 23, neutrons: 28, charge: 5 },
  { symbol: 'Cr', name: 'Chromium', z: 24, neutrons: 28, charge: 3 },
  { symbol: 'Mn', name: 'Manganese', z: 25, neutrons: 30, charge: 2 },
  { symbol: 'Fe', name: 'Iron', z: 26, neutrons: 30, charge: 2 },
  { symbol: 'Co', name: 'Cobalt', z: 27, neutrons: 32, charge: 2 },
  { symbol: 'Ni', name: 'Nickel', z: 28, neutrons: 30, charge: 2 },
  { symbol: 'Cu', name: 'Copper', z: 29, neutrons: 34, charge: 2 },
  { symbol: 'Zn', name: 'Zinc', z: 30, neutrons: 34, charge: 2 },
  { symbol: 'Ga', name: 'Gallium', z: 31, neutrons: 38, charge: 3 },
  { symbol: 'Ge', name: 'Germanium', z: 32, neutrons: 42, charge: 4 },
  { symbol: 'As', name: 'Arsenic', z: 33, neutrons: 42, charge: -3 },
  { symbol: 'Se', name: 'Selenium', z: 34, neutrons: 46, charge: -2 },
  { symbol: 'Br', name: 'Bromine', z: 35, neutrons: 44, charge: -1 },
  { symbol: 'Kr', name: 'Krypton', z: 36, neutrons: 48, charge: 0 },
  { symbol: 'Rb', name: 'Rubidium', z: 37, neutrons: 48, charge: 1 },
  { symbol: 'Sr', name: 'Strontium', z: 38, neutrons: 50, charge: 2 },
  { symbol: 'Y', name: 'Yttrium', z: 39, neutrons: 50, charge: 3 },
  { symbol: 'Zr', name: 'Zirconium', z: 40, neutrons: 50, charge: 4 },
  { symbol: 'Nb', name: 'Niobium', z: 41, neutrons: 52, charge: 5 },
  { symbol: 'Mo', name: 'Molybdenum', z: 42, neutrons: 54, charge: 6 },
  { symbol: 'Tc', name: 'Technetium', z: 43, neutrons: 55, charge: 0 },
  { symbol: 'Ru', name: 'Ruthenium', z: 44, neutrons: 58, charge: 3 },
  { symbol: 'Rh', name: 'Rhodium', z: 45, neutrons: 58, charge: 3 },
  { symbol: 'Pd', name: 'Palladium', z: 46, neutrons: 60, charge: 2 },
  { symbol: 'Ag', name: 'Silver', z: 47, neutrons: 61, charge: 1 },
  { symbol: 'Cd', name: 'Cadmium', z: 48, neutrons: 66, charge: 2 },
  { symbol: 'In', name: 'Indium', z: 49, neutrons: 66, charge: 3 },
  { symbol: 'Sn', name: 'Tin', z: 50, neutrons: 70, charge: 2 } ];
const ELEMENT_SYMBOLS = 'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
const SHELLS = ['K', 'L', 'M', 'N', 'O', 'P', 'Q'];
const SHELL_CAPACITY = [2, 8, 18, 32, 50, 72, 98];
const SHELL_RADIUS = [48, 78, 108, 138, 168, 188, 204];
const SHELL_RADIUS_FRACTIONS = [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6, 1];
const ORBIT_OUTER_RADIUS = 204;

function adaptiveShellRadii(nucleusParticles: number): number[] {
  // The spiral-packed nucleus grows with each added proton/neutron. Keep the K shell
  // outside its visible edge, then spread all shells proportionally to the available area.
  const nucleusEdge = nucleusParticles > 0 ? 5.5 * Math.sqrt(nucleusParticles - 1) + 5.4 : 0;
  const minimumKRadius = Math.max(SHELL_RADIUS[0], nucleusEdge + 17);
  const inner = Math.min(minimumKRadius, ORBIT_OUTER_RADIUS - 7);
  const span = ORBIT_OUTER_RADIUS - inner;
  return SHELL_RADIUS_FRACTIONS.map(fraction => Math.round(inner + span * fraction));
}
const SVG_NS = 'http://www.w3.org/2000/svg';

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function initBuildAtom(): void {
  if (document.getElementById('build-atom-game')) return;
  const game = document.createElement('section');
  game.id = 'build-atom-game';
  game.className = 'atom-game';
  game.hidden = true;
  game.innerHTML = `
    <section class="atom-mode-select" id="atom-mode-select" aria-label="Choose Build an Atom mode">
      <div class="atom-mode-card">
        <p class="atom-mode-kicker">CHEMISTRY GAME</p>
        <h2>Build an Atom</h2>
        <p>Choose how you want to build your atom.</p>
        <button type="button" id="atom-explore-mode" class="atom-mode-choice">
          <strong>Explore</strong><span>Build freely and watch the isotope notation update as you add or remove particles.</span>
        </button>
        <button type="button" id="atom-challenge-mode" class="atom-mode-choice challenge">
          <strong>Challenge</strong><span>Build the atom shown, check your answer, and progress through the existing levels.</span>
        </button>
        <button type="button" id="atom-mode-home" class="atom-mode-home">← Home</button>
      </div>
    </section>
    <header class="atom-top">
      <button type="button" id="atom-exit">← Back</button>
      <div class="atom-heading"><small>CHEMISTRY GAME</small><h1>Build an Atom</h1></div>
      <button type="button" id="atom-modes" class="atom-modes-button">Explore Mode</button>
      <div class="atom-score"><span id="atom-level">Level 1 / 5</span><b id="atom-points">0 pts</b></div>
    </header>
    <p class="atom-instruction" id="atom-prompt">Drag the particles into the atom.</p>
    <div class="atom-model-wrap">
      <div class="atom-model" id="atom-model">
        <svg id="atom-orbit-svg" viewBox="0 0 420 420" role="img" aria-label="Planetary model with nucleus at the center and K through Q energy levels">
          <g id="atom-orbit-rings"></g>
          <g id="atom-nucleus-backdrop"></g>
          <g id="atom-electron-dots"></g>
          <g id="atom-nucleus-dots"></g>
        </svg>
        <div class="atom-center-label" id="atom-symbol">?</div>
        <div class="atom-shell-key" id="atom-shell-key"></div>
      </div>
    </div>
    <div class="atom-legend" aria-label="Particle color legend">
      <span><i class="legend-dot proton-dot"></i>Proton</span>
      <span><i class="legend-dot neutron-dot"></i>Neutron</span>
      <span><i class="legend-dot electron-dot"></i>Electron</span>
    </div>
    <div class="atom-trays">
      <div class="atom-tray"><h3>PROTONS <span id="atom-proton-count">0 / 0</span></h3><div class="atom-particle-source" id="tray-proton"><button draggable="true" data-particle="p" aria-label="Drag a proton"><i class="source-dot proton-dot"></i></button></div></div>
      <div class="atom-tray"><h3>NEUTRONS <span id="atom-neutron-count">0 / 0</span></h3><div class="atom-particle-source" id="tray-neutron"><button draggable="true" data-particle="n" aria-label="Drag a neutron"><i class="source-dot neutron-dot"></i></button></div></div>
      <div class="atom-tray"><h3>ELECTRONS <span id="atom-electron-count">0 / 0</span></h3><div class="atom-particle-source" id="tray-electron"><button draggable="true" data-particle="e" aria-label="Drag an electron"><i class="source-dot electron-dot"></i></button></div></div>
    </div>
    <p class="atom-feedback" id="atom-feedback" aria-live="polite">Drag blue and green particles into the nucleus; red particles go on the energy levels.</p>
    <div class="atom-footer"><button type="button" id="atom-check" class="atom-primary">Check Atom</button><button id="atom-reset" type="button">Reset</button><button id="atom-next" class="atom-primary" hidden>Next Challenge →</button><button id="atom-restart">Restart</button></div>
    <div class="atom-help">Energy-level maximum capacities: K 2 · L 8 · M 18 · N 32 · O 50 · P 72 · Q 98.</div>
    <div class="atom-result" id="atom-result" hidden><div><h2 id="atom-result-title">Great work!</h2><p id="atom-result-text"></p><button id="atom-result-next" class="atom-primary">Continue</button></div></div>`;
  document.body.append(game);

  const $ = <T extends HTMLElement>(id: string) => game.querySelector('#' + id) as T;
  let level = 0, round = 0, score = 0, gameOrder: Challenge[] = shuffle(CHALLENGES), current = gameOrder[0];
  let activeMode: 'challenge' | 'explore' = 'challenge';
  let modeHistoryActive = false;
  let placed: { p: number; n: number; e: number } = { p: 0, n: 0, e: 0 };
  let completed = false;
  const totalRounds = CHALLENGES.length;
  const electronTarget = (challenge: Challenge) => challenge.z - challenge.charge;
  const massNumber = (challenge: Challenge) => challenge.z + challenge.neutrons;
  function notation(challenge: Challenge): string {
    const charge = '<sup class="notation-charge">' + (challenge.charge === 0 ? '0' : Math.abs(challenge.charge) + (challenge.charge > 0 ? '+' : '-')) + '</sup>';
    return '<span class="isotope-notation"><span class="notation-left"><sup>' + massNumber(challenge) + '</sup><sub>' + challenge.z + '</sub></span><strong>' + challenge.symbol + '</strong>' + charge + '</span>';
  }

  function exploreNotation(): string {
    if (placed.p < 1) return '';
    const symbol = ELEMENT_SYMBOLS[placed.p - 1];
    if (!symbol) return '';
    const mass = placed.p + placed.n;
    const netCharge = placed.p - placed.e;
    const chargeText = netCharge === 0 ? '0' : Math.abs(netCharge) + (netCharge > 0 ? '+' : '-');
    return '<span class="isotope-notation"><span class="notation-left"><sup>' + mass + '</sup><sub>' + placed.p + '</sub></span><strong>' + symbol + '</strong><sup class="notation-charge">' + chargeText + '</sup></span>';
  }

  function shellCounts(): number[] {
    // Display capacity is independent of the target element. Extra electrons
    // placed during practice must still occupy the next available shell.
    return [...SHELL_CAPACITY];
  }

  function svgCircle(parent: SVGGElement, x: number, y: number, radius: number, className: string): void {
    const type = className === 'proton-marker' ? 'p' : className === 'neutron-marker' ? 'n' : 'e';
    const particle = document.createElementNS(SVG_NS, 'g');
    particle.setAttribute('data-particle', type);
    particle.setAttribute('draggable', 'true');

    // A larger transparent circle makes the particle easier to pick up.
    // The visible colored circle remains at its original radius and size.
    const hitArea = document.createElementNS(SVG_NS, 'circle');
    hitArea.setAttribute('cx', String(x));
    hitArea.setAttribute('cy', String(y));
    hitArea.setAttribute('r', String(radius + 13));
    hitArea.setAttribute('fill', 'transparent');
    hitArea.setAttribute('pointer-events', 'all');
    particle.append(hitArea);

    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', String(x));
    circle.setAttribute('cy', String(y));
    circle.setAttribute('r', String(radius));
    circle.setAttribute('class', className);
    circle.setAttribute('pointer-events', 'none');
    particle.append(circle);
    parent.append(particle);
  }

  function renderModel(): void {
    const rings = $('atom-orbit-rings') as unknown as SVGGElement;
    const electronLayer = $('atom-electron-dots') as unknown as SVGGElement;
    const nucleusLayer = $('atom-nucleus-dots') as unknown as SVGGElement;
    rings.replaceChildren();
    electronLayer.replaceChildren();
    nucleusLayer.replaceChildren();

    const shellRadii = adaptiveShellRadii(placed.p + placed.n);
    const caps = shellCounts();
    let remainingPlaced = placed.e;
    const placedPerShell = caps.map(count => {
      const visible = Math.min(remainingPlaced, count);
      remainingPlaced -= visible;
      return visible;
    });

    shellRadii.forEach((radius, index) => {
      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', '210');
      circle.setAttribute('cy', '210');
      circle.setAttribute('r', String(radius));
      circle.setAttribute('class', 'energy-orbit');
      rings.append(circle);
      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', '210');
      label.setAttribute('y', String(210 - radius - 4));
      label.setAttribute('class', 'energy-label');
      label.textContent = caps[index] > 0
        ? SHELLS[index] + ' ' + placedPerShell[index] + '/' + caps[index]
        : SHELLS[index];
      rings.append(label);
    });

    // Render every placed electron in its assigned shell. Dot size scales down
    // slightly on crowded outer shells so all 18 M-shell and 32 N-shell electrons
    // remain individually distinguishable instead of visually merging.
    caps.forEach((count, shellIndex) => {
      const visible = placedPerShell[shellIndex];
      if (!visible) return;
      const radius = shellRadii[shellIndex];
      const spacing = (2 * Math.PI * radius) / Math.max(1, visible);
      const dotRadius = Math.max(4.2, Math.min(7, spacing * 0.22));
      for (let i = 0; i < visible; i++) {
        const angle = (-Math.PI / 2) + (2 * Math.PI * i / visible);
        const x = 210 + radius * Math.cos(angle);
        const y = 210 + radius * Math.sin(angle);
        svgCircle(electronLayer, x, y, dotRadius, 'electron-marker');
      }
    });

    const nucleusTotal = placed.p + placed.n;
    // Determine stability from the particles currently in the nucleus, not the challenge target.
    // Only nucleus particles are animated; electron rendering is in a separate SVG layer.
    const nucleusIsPresent = placed.p > 0 && nucleusTotal > 0;
    $('atom-model').classList.toggle('unstable-nucleus', nucleusIsPresent && !isStableNuclide(placed.p, placed.n));
    if (nucleusTotal > 0) {
      for (let i = 0; i < nucleusTotal; i++) {
        const angle = i * 2.399963229728653;
        const radius = i === 0 ? 0 : 5.5 * Math.sqrt(i);
        const x = 210 + radius * Math.cos(angle);
        const y = 210 + radius * Math.sin(angle);
        const isProton = i < placed.p;
        svgCircle(nucleusLayer, x, y, 5.4, isProton ? 'proton-marker' : 'neutron-marker');
      }
    }
    $('atom-shell-key').textContent = caps.map((count, index) => SHELLS[index] + ': ' + Math.min(count, Math.max(0, placed.e - caps.slice(0, index).reduce((a, b) => a + b, 0))) + '/' + count).join('  ·  ');
  }

  function render(): void {
    $('atom-level').textContent = activeMode === 'challenge'
      ? 'Level ' + (Math.floor(round / 5) + 1) + ' / 10 · Challenge ' + (round + 1) + ' / 50'
      : 'Explore Mode';
    const modesButton = $('atom-modes') as HTMLButtonElement;
    modesButton.textContent = 'Modes';
    modesButton.hidden = activeMode === 'explore';
    modesButton.disabled = activeMode === 'explore';
    const pointsDisplay = $('atom-points') as HTMLElement;
    pointsDisplay.hidden = activeMode === 'explore';
    if (activeMode === 'challenge') pointsDisplay.textContent = score + ' pts';
    $('atom-symbol').textContent = activeMode === 'challenge' ? current.symbol : (ELEMENT_SYMBOLS[placed.p - 1] || '');
    $('atom-prompt').innerHTML = activeMode === 'challenge'
      ? '<span class="atom-prompt-label">Build the atom shown:</span><span class="atom-prompt-notation">' + notation(current) + '</span>'
      : '<span class="atom-prompt-label">Your atom:</span><span class="atom-prompt-notation">' + exploreNotation() + '</span>';
    $('atom-proton-count').textContent = String(placed.p) + ' placed';
    $('atom-neutron-count').textContent = String(placed.n) + ' placed';
    $('atom-electron-count').textContent = String(placed.e) + ' placed';
    renderModel();
    $('atom-check').hidden = activeMode !== 'challenge' || completed;
    $('atom-reset').hidden = activeMode === 'challenge' && completed;
    $('atom-next').hidden = activeMode !== 'challenge' || !completed;
    $('atom-restart').hidden = activeMode !== 'challenge';
  }

  function nextChallenge(): void {
    round++;
    if (round >= totalRounds) {
      $('atom-result-title').textContent = 'Atom builder champion!';
      $('atom-result-text').textContent = 'You completed all five levels and earned ' + score + ' points.';
      $('atom-result-next').textContent = 'Play again';
      $('atom-result').hidden = false;
      return;
    }
    level = Math.floor(round / 5);
    current = gameOrder[round];
    placed = { p: 0, n: 0, e: 0 };
    completed = false;
    $('atom-feedback').textContent = 'New atom! Drag the particles into place.';
    render();
  }

  function drop(type: string, target: HTMLElement): void {
    if (completed) return;
    if (type === 'p' && target.id === 'atom-model') placed.p++;
    else if (type === 'n' && target.id === 'atom-model') placed.n++;
    else if (type === 'e' && target.id === 'atom-model') placed.e++;
    else {
      $('atom-feedback').textContent = 'Place each particle on the atom model. Check the color legend.';
      return;
    }
    $('atom-feedback').textContent = 'Particle placed. Keep building!';
    render();
  }

  function removeParticle(type: string): void {
    if (completed) return;
    if (type === 'p' && placed.p > 0) placed.p--;
    else if (type === 'n' && placed.n > 0) placed.n--;
    else if (type === 'e' && placed.e > 0) placed.e--;
    else return;
    $('atom-feedback').textContent = 'Particle returned to its container.';
    render();
  }

  function trayType(target: Element | null): string {
    // The full visible particle tile is the return target, not only its button.
    const tile = target?.closest('.atom-tray');
    if (!tile) return '';
    const source = tile.querySelector('.atom-particle-source');
    return source?.id === 'tray-proton' ? 'p' : source?.id === 'tray-neutron' ? 'n' : source?.id === 'tray-electron' ? 'e' : '';
  }

  $('atom-model').addEventListener('dragstart', event => {
    const particle = (event.target as Element).closest('[data-particle]') as HTMLElement | null;
    if (!particle) return;
    event.dataTransfer?.setData('text/plain', 'remove:' + (particle.dataset.particle || ''));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  });

  game.querySelectorAll<HTMLElement>('.atom-tray').forEach(tile => {
    // Native mouse drag-and-drop also accepts release anywhere inside the tile.
    tile.addEventListener('dragover', event => event.preventDefault());
    tile.addEventListener('drop', event => {
      event.preventDefault();
      const payload = event.dataTransfer?.getData('text/plain') || '';
      const type = trayType(tile);
      if (payload.startsWith('remove:') && payload.slice(7) === type) removeParticle(type);
    });
  });

  game.querySelectorAll<HTMLButtonElement>('[data-particle]').forEach(button => {
    button.addEventListener('dragstart', event => {
      event.dataTransfer?.setData('text/plain', button.dataset.particle || '');
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
    });
  });

  const model = $('atom-model');
  model.addEventListener('dragover', event => {
    event.preventDefault();
    model.classList.add('drop-ready');
  });
  model.addEventListener('dragleave', () => model.classList.remove('drop-ready'));
  model.addEventListener('drop', event => {
    event.preventDefault();
    model.classList.remove('drop-ready');
    drop(event.dataTransfer?.getData('text/plain') || '', model);
  });

  let touchType = '';
  let touchMode: 'add' | 'remove' = 'add';
  let ghost: HTMLElement | null = null;
  let hiddenMarker: HTMLElement | null = null;
  let activePointer = -1;
  function clearDrag(restoreMarker = true): void {
    if (ghost) ghost.remove();
    ghost = null;
    if (restoreMarker && hiddenMarker) hiddenMarker.style.visibility = '';
    hiddenMarker = null;
    touchType = '';
    touchMode = 'add';
    activePointer = -1;
  }
  function beginTouchDrag(type: string, mode: 'add' | 'remove', event: PointerEvent, marker?: HTMLElement): void {
    if (event.pointerType === 'mouse') return;
    event.preventDefault();
    clearDrag();
    touchType = type;
    touchMode = mode;
    activePointer = event.pointerId;
    if (mode === 'remove' && marker) {
      // Hide the original SVG particle as soon as it is picked up. The moving
      // drag ghost is its only visible representation until it is returned.
      hiddenMarker = marker;
      hiddenMarker.style.visibility = 'hidden';
    }
    ghost = document.createElement('div');
    ghost.className = 'atom-drag-ghost ' + (type === 'p' ? 'proton-dot' : type === 'n' ? 'neutron-dot' : 'electron-dot');
    document.body.append(ghost);
    ghost.style.left = event.clientX + 'px';
    ghost.style.top = event.clientY + 'px';
  }
  game.querySelectorAll<HTMLButtonElement>('.atom-particle-source [data-particle]').forEach(button => {
    button.addEventListener('pointerdown', event => beginTouchDrag(button.dataset.particle || '', 'add', event));
  });
  model.addEventListener('pointerdown', event => {
    const marker = (event.target as Element).closest('[data-particle]') as HTMLElement | null;
    if (marker) beginTouchDrag(marker.dataset.particle || '', 'remove', event, marker);
  });
  document.addEventListener('pointermove', event => {
    if (!ghost || event.pointerId !== activePointer) return;
    ghost.style.left = event.clientX + 'px';
    ghost.style.top = event.clientY + 'px';
  });
  function finishTouchDrag(event: PointerEvent): void {
    if (!ghost || event.pointerId !== activePointer) return;
    const type = touchType;
    const mode = touchMode;
    const pointTarget = document.elementFromPoint(event.clientX, event.clientY);
    if (mode === 'remove' && trayType(pointTarget) === type) {
      clearDrag(false);
      removeParticle(type);
      return;
    }
    clearDrag(true);
    if (mode === 'add') {
      const target = pointTarget?.closest('#atom-model') as HTMLElement | null;
      if (target) drop(type, target);
    }
  }
  document.addEventListener('pointerup', finishTouchDrag);
  document.addEventListener('pointercancel', () => clearDrag());
  window.addEventListener('blur', () => clearDrag());

  function checkAtom(): void {
    if (completed) return;
    if (placed.p === current.z && placed.n === current.neutrons && placed.e === electronTarget(current)) {
      completed = true;
      score += 100;
      $('atom-feedback').textContent = 'Correct! You built ' + current.name + ' successfully.';
      render();
    } else {
      $('atom-feedback').textContent = 'Not quite yet. Use the isotope notation to check your particle counts, or tap Reset to return all particles to their containers.';
    }
  }

  function bindImmediateTap(button: HTMLButtonElement, action: () => void): void {
    // Run on pointerdown so mobile taps do not wait for the delayed synthesized click.
    // Keep click support only for keyboard and assistive-technology activation.
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      event.stopPropagation();
      action();
    });
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (event.detail === 0) action();
    });
  }

  // Check on the completed click/release, not pointerdown. On success render() swaps
  // Check Atom for Next Challenge; doing that during pointerdown lets the same physical
  // tap land on the newly revealed Next button and accidentally advance the round.
  const checkButton = $('atom-check') as HTMLButtonElement;
  checkButton.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    checkAtom();
  });
  function resetAtom(): void {
    if (completed) return;
    const particleLayers: Array<{ type: 'p' | 'n' | 'e'; layer: string; tray: string; color: string }> = [
      { type: 'p', layer: '#atom-nucleus-dots', tray: '#tray-proton', color: 'proton-dot' },
      { type: 'n', layer: '#atom-nucleus-dots', tray: '#tray-neutron', color: 'neutron-dot' },
      { type: 'e', layer: '#atom-electron-dots', tray: '#tray-electron', color: 'electron-dot' }
    ];
    const returnFlights: Array<{ flyer: HTMLElement; x: number; y: number; delay: number }> = [];
    let sequence = 0;
    particleLayers.forEach(({ type, layer, tray, color }) => {
      const destination = game.querySelector(tray) as HTMLElement | null;
      const destinationRect = destination?.getBoundingClientRect();
      if (!destination || !destinationRect) return;
      const targetX = destinationRect.left + destinationRect.width / 2;
      const targetY = destinationRect.top + destinationRect.height / 2;
      const markers = Array.from(game.querySelectorAll<SVGGElement>(layer + ' [data-particle="' + type + '"]'));
      markers.forEach(marker => {
        const rect = marker.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const startX = rect.left + rect.width / 2;
        const startY = rect.top + rect.height / 2;
        const flyer = document.createElement('span');
        flyer.className = 'atom-reset-flyer ' + color;
        flyer.style.left = startX + 'px';
        flyer.style.top = startY + 'px';
        game.append(flyer);
        returnFlights.push({ flyer, x: targetX - startX, y: targetY - startY, delay: sequence++ * 12 });
      });
    });
    placed = { p: 0, n: 0, e: 0 };
    $('atom-feedback').textContent = 'All particles returned to their containers. Build the same atom again.';
    render();
    returnFlights.forEach(({ flyer, x, y, delay }) => {
      const animation = flyer.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: 'translate(calc(-50% + ' + x * .58 + 'px), calc(-50% + ' + y * .58 + 'px)) scale(.82)', opacity: 1, offset: .72 },
        { transform: 'translate(calc(-50% + ' + x + 'px), calc(-50% + ' + y + 'px)) scale(.28)', opacity: .15 }
      ], { duration: 460, delay, easing: 'cubic-bezier(.2,.72,.25,1)', fill: 'forwards' });
      animation.finished.catch(() => undefined).then(() => flyer.remove());
    });
  }
  const resetButton = $('atom-reset') as HTMLButtonElement;
  resetButton.addEventListener('pointerdown', event => {
    event.preventDefault();
    event.stopPropagation();
    resetAtom();
  });
  resetButton.addEventListener('click', event => {
    event.stopPropagation();
    if (event.detail === 0) resetAtom();
  });
  $('atom-next').addEventListener('click', nextChallenge);
  bindImmediateTap($('atom-restart') as HTMLButtonElement, startGame);

  function startExplore(): void {
    if (!modeHistoryActive) {
      history.pushState({ buildAtomView: true, buildAtomMode: true }, '', '#build-atom-explore');
      modeHistoryActive = true;
    }
    activeMode = 'explore';
    level = 0;
    round = 0;
    score = 0;
    placed = { p: 0, n: 0, e: 0 };
    completed = false;
    $('atom-result').hidden = true;
    $('atom-feedback').textContent = 'Add protons, neutrons, and electrons. The isotope notation updates from your placed particles.';
    game.classList.remove('mode-select');
    render();
  }

  function showModeSelect(): void {
    clearDrag();
    game.classList.add('mode-select');
  }

  function startGame(): void {
    if (!modeHistoryActive) {
      history.pushState({ buildAtomView: true, buildAtomMode: true }, '', '#build-atom-challenge');
      modeHistoryActive = true;
    }
    game.classList.remove('mode-select');
    activeMode = 'challenge';
    level = 0;
    round = 0;
    score = 0;
    gameOrder = shuffle(CHALLENGES);
    current = gameOrder[0];
    placed = { p: 0, n: 0, e: 0 };
    completed = false;
    $('atom-result').hidden = true;
    $('atom-feedback').textContent = 'Drag blue and green particles into the nucleus; red particles go on the energy levels.';
    render();
  }

  function open(): void {
    // Do not request device fullscreen; keep Android system bars visible.
    document.getElementById('home-screen')!.hidden = true;
    document.getElementById('app-workspace')!.hidden = true;
    document.getElementById('history-screen')!.hidden = true;
    game.hidden = false;
    document.body.classList.add('atom-playing');
    history.pushState({ buildAtomView: true }, '', '#build-atom');
    showModeSelect();
  }

  function close(fromPop = false): void {
    clearDrag();
    game.hidden = true;
    document.body.classList.remove('atom-playing');
    document.getElementById('home-screen')!.hidden = false;
    if (!fromPop) history.back();
    window.scrollTo(0, 0);
  }

  $('atom-exit').addEventListener('click', showModeSelect);
  $('atom-modes').addEventListener('click', showModeSelect);
  $('atom-explore-mode').addEventListener('click', startExplore);
  $('atom-challenge-mode').addEventListener('click', startGame);
  $('atom-mode-home').addEventListener('click', () => close());
  $('atom-result-next').addEventListener('click', () => {
    if (round >= totalRounds) startGame();
    else nextChallenge();
    $('atom-result').hidden = true;
  });
  window.addEventListener('popstate', event => {
    if (game.hidden) return;
    if (event.state?.buildAtomMode) {
      // Back from Explore or Challenge returns to the mode chooser.
      modeHistoryActive = false;
      showModeSelect();
    } else {
      // Back from the mode chooser exits the game to the app home screen.
      modeHistoryActive = false;
      close(true);
    }
  });
  document.addEventListener('open-build-atom-game', open);
  render();
}
