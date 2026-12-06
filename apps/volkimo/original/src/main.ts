// @ts-nocheck
import './styles.css';
import { mountVolcano, mountHero } from './volcano';
import { mountActivity, mountActHero, VOLC } from './activity';
import { mountStyle, SVOLC } from './eruptstyle';
import { mountLocation } from './location';
import { renderShapesPage, renderMaterialsPage } from './lessons';

const app = document.getElementById('app');
let cleanup = null;

const heroSvg = `
<svg viewBox="0 0 400 220" role="img" aria-label="Poster illustration of an erupting volcano island">
  <rect width="400" height="220" fill="#48a8a6"/>
  <g fill="#f6e4bd">
    <ellipse cx="60" cy="40" rx="34" ry="12"/><ellipse cx="84" cy="34" rx="22" ry="12"/>
    <ellipse cx="330" cy="58" rx="36" ry="12"/><ellipse cx="352" cy="50" rx="20" ry="11"/>
  </g>
  <g fill="#3a3a3e">
    <circle cx="214" cy="40" r="26"/><circle cx="244" cy="30" r="22"/><circle cx="186" cy="34" r="18"/>
    <circle cx="230" cy="62" r="18"/><circle cx="266" cy="50" r="16"/>
  </g>
  <path d="M70 170 L178 82 Q200 72 222 82 L330 170 Z" fill="#34343b"/>
  <path d="M190 84 Q196 120 176 168 L186 168 Q204 122 200 84 Z" fill="#f2641b"/>
  <path d="M212 84 Q222 116 244 168 L254 168 Q232 112 220 84 Z" fill="#e8641b"/>
  <path d="M182 82 Q200 60 218 82 Z" fill="#ffb02e"/>
  <g fill="#ff8a2a"><circle cx="196" cy="58" r="4"/><circle cx="210" cy="52" r="3"/><circle cx="184" cy="64" r="3"/></g>
  <path d="M0 172 Q60 150 120 168 Q200 150 280 166 Q340 152 400 168 L400 190 L0 190 Z" fill="#3f8a3a"/>
  <path d="M0 186 Q120 178 220 186 Q320 180 400 186 L400 196 L0 196 Z" fill="#e9b44c"/>
  <rect y="194" width="400" height="26" fill="#1fa2b4"/>
  <path d="M30 206 h40 M150 212 h50 M290 204 h44" stroke="#8fd8d4" stroke-width="3" stroke-linecap="round"/>
</svg>`;

const volcanoIcon = `
<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="17" cy="10" r="5" fill="#8a8a90"/><circle cx="24" cy="8" r="4" fill="#8a8a90"/>
  <path d="M4 34 L16 18 Q20 15 24 18 L36 34 Z" fill="#5a5a62"/>
  <path d="M18 18 Q19 26 15 34 L18 34 Q22 26 21 18 Z" fill="#f2641b"/>
</svg>`;

const activityIcon = `
<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
  <path d="M1 33 L8 22 Q10 20 12 22 L19 33 Z" fill="#5a5a62"/>
  <path d="M9 22 L8 28 L10 28 Z" fill="#f2641b"/>
  <circle cx="10" cy="16" r="3" fill="#8a8a90"/>
  <path d="M12 33 L20 18 Q22 16 24 18 L32 33 Z" fill="#7a6a50"/>
  <path d="M20 18 Q22 15 24 18 L22 20 Z" fill="#f5f2ea"/>
  <path d="M24 33 L30 25 Q32 23 34 25 L39 33 Z" fill="#3a9a5a"/>
</svg>`;

const styleIcon = `
<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
  <path d="M0 33 Q9 25 18 33 Z" fill="#3a3a40"/>
  <path d="M7 29 Q9 22 11 29 Z" fill="#ff8a1e"/>
  <path d="M9 30 Q12 31 16 33 L13 33 Z" fill="#f2641b"/>
  <circle cx="30" cy="9" r="5" fill="#6a6a72"/><circle cx="25" cy="12" r="4" fill="#7a7a82"/><circle cx="34" cy="13" r="4" fill="#5a5a62"/>
  <path d="M21 33 L28 19 Q30 17 32 19 L40 33 Z" fill="#5a5a62"/>
</svg>`;

const globeIcon = `
<svg width='40' height='40' viewBox='0 0 40 40' aria-hidden='true'>
  <circle cx='20' cy='20' r='14' fill='#2f87a6'/>
  <path d='M11 12 Q15 9 19 11 Q21 15 17 17 Q13 18 12 22 Q9 18 11 12 Z' fill='#79a865'/>
  <path d='M23 9 Q29 10 31 15 Q29 19 25 18 Q23 14 23 9 Z' fill='#79a865'/>
  <path d='M22 24 Q27 23 29 27 Q27 31 23 31 Q21 28 22 24 Z' fill='#79a865'/>
  <circle cx='20' cy='20' r='17' fill='none' stroke='#ff6a1f' stroke-width='2' stroke-dasharray='3 3'/>
  <circle cx='29' cy='11' r='2.4' fill='#ff3d9a'/>
</svg>`;

const prepIcon = `<svg viewBox='0 0 36 36' aria-hidden='true'><path d='M13 11 V8.5 a5 5 0 0 1 10 0 V11' fill='none' stroke='#9a3a0a' stroke-width='2.5'/><rect x='7' y='11' width='22' height='20' rx='5' fill='#e8641b'/><rect x='16' y='15' width='4' height='12' rx='1' fill='#fff'/><rect x='12' y='19' width='12' height='4' rx='1' fill='#fff'/></svg>`;
const mapIcon = `<svg viewBox='0 0 36 36' aria-hidden='true'><path d='M4 9 L13 6 L23 9 L32 6 V27 L23 30 L13 27 L4 30 Z' fill='#f6ecd6' stroke='#1f7f86' stroke-width='2' stroke-linejoin='round'/><circle cx='18' cy='18' r='9' fill='#ffd23f' opacity='0.85'/><circle cx='18' cy='18' r='6' fill='#ff9a2a'/><circle cx='18' cy='18' r='3' fill='#d62828'/></svg>`;
const monitorIcon = `<svg viewBox='0 0 36 36' aria-hidden='true'><rect x='4' y='7' width='28' height='22' rx='4' fill='#1d2b2f'/><path d='M7 19 H12 L14 13 L17 25 L20 10 L23 22 L25 17 H29' fill='none' stroke='#4fd1c5' stroke-width='2' stroke-linejoin='round' stroke-linecap='round'/></svg>`;

const termsIcon = `<svg width='40' height='40' viewBox='0 0 40 40' aria-hidden='true'><path d='M5 9 Q12.5 6 20 10 V33 Q12.5 29 5 32 Z' fill='#f6ecd6'/><path d='M35 9 Q27.5 6 20 10 V33 Q27.5 29 35 32 Z' fill='#fbf5e8'/><path d='M20 10 V33' stroke='#9a8a6a' stroke-width='1.2'/><path d='M8.5 16 h8 M8.5 20 h7 M8.5 24 h8' stroke='#9a8a6a' stroke-width='1.6' stroke-linecap='round'/><path d='M22.5 27 L27 19 Q28 17.8 29 19 L33 27 Z' fill='#5a5a62'/><path d='M27.4 19.2 Q28.1 22 27 27 L28.4 27 Q29.2 22 28.6 19.2 Z' fill='#f2641b'/><circle cx='27' cy='14.5' r='1.8' fill='#8a8a90'/><circle cx='29.5' cy='13' r='1.5' fill='#8a8a90'/></svg>`;

// Words to know: simple meanings of the important terms in these lessons
// (for Grade 8 learners). Eruption-type meanings and causes use the same
// wording as the Eruption types lesson.
const TERMS = [
  {
    id: 'basics',
    chip: 'Volcano basics',
    title: 'Volcano basics',
    c: '#e8641b',
    link: ['#/eruptions', 'See inside a volcano with the 3D cross-section'],
    items: [
      { t: 'Volcano', d: 'An opening in Earth’s crust where magma, gases, ash and rock come out. The hill or mountain built up around this opening by erupted material is also called a volcano.' },
      { t: 'Magma', d: 'Hot, melted (molten) rock below the ground. It also holds dissolved gases and tiny crystals.' },
      { t: 'Lava', d: 'Magma that has come out onto Earth’s surface. It cools and hardens into rock.' },
      { t: 'Magma chamber', d: 'A large zone deep underground where magma collects and is stored before an eruption.' },
      { t: 'Conduit', d: 'The pipe-like passage that carries magma up from the magma chamber to the surface.' },
      { t: 'Vent', d: 'The opening on Earth’s surface where lava, gases and ash come out.' },
      { t: 'Crater', d: 'The bowl-shaped hollow at the top of a volcano, around the vent.' },
      {
        t: 'Caldera',
        d: 'A very large, bowl-shaped hollow that forms when the top of a volcano collapses into its emptied magma chamber after a huge eruption.',
        more: [['Example', 'Taal Lake fills an old caldera, and Lake Pinatubo formed in the caldera made by the 1991 eruption.']],
      },
      { t: 'Eruption', d: 'The release of lava, gases, ash, rock or steam from a volcano.' },
      { t: 'Volcanic gases', d: 'Gases that escape from magma, mostly water vapor, with carbon dioxide and sulfur dioxide. As magma rises, they form bubbles that expand and push the magma out.' },
      { t: 'Viscosity', d: 'How thick and sticky a liquid is. Runny (low-viscosity) magma lets gas escape easily, so it flows out gently. Thick, sticky (high-viscosity) magma traps gas, which can lead to explosions.' },
      {
        t: 'Tephra',
        d: 'Pieces of rock of any size thrown into the air by an eruption.',
        more: [['Kinds', 'From smallest to largest: volcanic ash, lapilli, and volcanic blocks and bombs. See their meanings under Volcanic materials.']],
      },
      { t: 'Pyroclastic flow', d: 'A fast-moving current of hot gas, ash and rock that races down a volcano’s slopes. It is one of the deadliest volcanic hazards.' },
      { t: 'Lava dome', d: 'A rounded mound of very thick, sticky lava that piles up over a vent instead of flowing away.' },
      {
        t: 'Lahar',
        d: 'A fast-moving mudflow of volcanic ash, rock and water, often set off by heavy rain on fresh ash.',
        more: [['Example', 'Lahars buried many towns around Mount Pinatubo in the years after its 1991 eruption.']],
      },
    ],
  },
  {
    id: 'activity',
    chip: 'Active, dormant, extinct',
    title: 'Active, dormant and extinct volcanoes',
    intro: 'Volcanoes are grouped by how likely they are to erupt again. In the Philippines, PHIVOLCS (the Philippine Institute of Volcanology and Seismology) uses three similar groups: active, potentially active and inactive.',
    c: '#e8641b',
    link: ['#/activity', 'See examples in 3D in Volcano activity'],
    items: [
      {
        t: 'Active volcano',
        c: '#e8641b',
        d: 'A volcano that has erupted in recent times and can erupt again. It does not have to be erupting right now.',
        more: [
          ['In the Philippines', 'PHIVOLCS calls a volcano active if it erupted within historical times (written or spoken records from about the last 600 years), or within about the last 10,000 years based on the age of its young volcanic deposits.'],
          ['Examples', 'Mayon, Taal and Pinatubo.'],
        ],
      },
      {
        t: 'Dormant volcano',
        c: '#d49a1c',
        d: 'A volcano that is not erupting now and has been quiet for a long time, but could still wake up and erupt again. It is “sleeping.”',
        more: [
          ['In the Philippines', 'PHIVOLCS uses a similar group, potentially active: volcanoes that still look young (not worn down by erosion) but have no record of erupting.'],
          ['Examples', 'Mount Malinao and Mount Apo (potentially active).'],
        ],
      },
      {
        t: 'Extinct volcano',
        c: '#3a9a5a',
        d: 'A volcano that is not expected to erupt ever again, because it no longer has a supply of magma.',
        more: [
          ['In the Philippines', 'PHIVOLCS calls these inactive: volcanoes with no record of eruptions, whose shapes have been worn down by weathering and erosion and cut by deep gullies.'],
          ['Examples', 'Mount Arayat and Mount Batulao (inactive).'],
        ],
      },
      {
        t: 'Be careful with the labels',
        c: '#5b6b6e',
        d: 'Scientists cannot always be sure which group a volcano belongs to. Pinatubo had been quiet for about 500 years before its huge eruption in 1991, so even a quiet volcano must be watched.',
      },
    ],
  },
  {
    id: 'plates',
    chip: 'Where volcanoes form',
    title: 'Where volcanoes form',
    intro: 'Earth’s outer shell is broken into huge, slowly moving pieces called tectonic plates. Most volcanoes form along the edges of plates; some form over hot spots.',
    c: '#1f7f86',
    link: ['#/location', 'Explore them on the 3D globe'],
    items: [
      { t: 'Tectonic plates', d: 'Huge slabs of Earth’s crust and the top part of the mantle. They fit together like puzzle pieces and move a few centimeters each year.' },
      { t: 'Crust', d: 'Earth’s thin, rocky outer layer. It is thinner under the oceans and thicker under the continents.' },
      { t: 'Mantle', d: 'The thick layer of hot rock under the crust. It is mostly solid but moves very slowly; where part of it melts, magma forms.' },
      {
        t: 'Subduction zone',
        d: 'A place where one plate sinks under another. Water released from the sinking plate helps the mantle above it melt, and the magma rises to form a chain of volcanoes. This magma is usually thick and full of gas, so eruptions tend to be explosive.',
        more: [
          ['Examples', 'Most Philippine volcanoes, such as Mayon, Taal and Pinatubo.'],
          ['In the Eruption types lesson', 'Strombolian (Stromboli), Vulcanian (Sakurajima), Pelean (Mount Pelée), Plinian (Pinatubo) and phreatic (Taal).'],
        ],
      },
      {
        t: 'Hot spot',
        d: 'A place where a plume of very hot mantle rises from deep inside Earth and melts the plate above it, even far from any plate edge. As the plate slides over the hot spot, a chain of volcanoes forms.',
        more: [['Example', 'Kīlauea in Hawaii, in the middle of the Pacific Plate. Its runny basalt magma gives gentle Hawaiian eruptions.']],
      },
      {
        t: 'Spreading ridge (divergent boundary)',
        d: 'A place where two plates pull apart. Hot mantle rises into the gap and melts, making runny basalt magma.',
        more: [['Example', 'Iceland, which sits on the Mid-Atlantic Ridge (and also over a hot spot). Surtsey formed there.']],
      },
      {
        t: 'Why the setting matters',
        c: '#5b6b6e',
        d: 'The setting changes the kind of magma: subduction zones usually make thick, gassy magma, while hot spots and ridges make runny basalt. But what really decides the eruption type is how sticky and gassy the magma is, and whether it meets water. Surtsey was explosive even with runny basalt, because seawater flooded its vent.',
      },
    ],
  },
  {
    id: 'styles',
    chip: 'Eruption styles',
    title: 'Eruption styles',
    c: '#7a5a3a',
    link: ['#/style', 'Compare them in 3D in Eruption style'],
    items: [
      { t: 'Effusive eruption', c: '#e8641b', d: 'A gentle eruption in which runny lava pours or fountains out and flows away, with few explosions.', more: [['Examples', 'Kīlauea and Mauna Loa in Hawaii.']] },
      { t: 'Explosive eruption', c: '#5a5a62', d: 'A violent eruption in which gas trapped in thick, sticky magma blasts out ash, rock and gas, often in tall columns.', more: [['Examples', 'Pinatubo in 1991 and Vesuvius in AD 79.']] },
      { t: 'Volcanic Explosivity Index (VEI)', c: '#1f7f86', d: 'A scale from 0 (gentle) to 8 (most explosive) that rates an eruption by how much material it throws out and how high its ash column rises. Each step up the scale means about ten times more material.' },
    ],
  },
  {
    id: 'types',
    chip: 'Eruption types',
    title: 'Types of eruptions by cause',
    intro: 'Volcanic eruptions can be grouped by what causes them: steam, magma meeting water, or gas escaping from the magma itself.',
    c: '#e8641b',
    link: ['#/eruptions', 'Watch each type erupt in 3D'],
    items: [
      {
        t: 'Phreatic eruption',
        c: '#3f8fb0',
        d: 'A steam-driven eruption. Magma and hot rocks heat water underground until it suddenly flashes to steam, causing explosions of steam, ash and rock. No new magma comes out.',
        more: [['Cause', 'Water heated by magma and hot rocks flashes to steam'], ['Example', 'Taal Volcano, 2020 eruption']],
      },
      {
        t: 'Phreatomagmatic eruption',
        c: '#4f6f9a',
        d: 'An eruption caused when rising magma meets water, such as the sea, a lake or groundwater. The water flashes to steam and shatters the magma, producing violent explosions of fine ash and steam.',
        more: [['Cause', 'Magma meeting water'], ['Example', 'Surtsey eruption in Iceland (1963–1967)']],
      },
      {
        t: 'Magmatic eruption',
        c: '#e8641b',
        d: 'Driven by gas escaping from rising magma. As magma rises the pressure on it drops (decompression), so its gas forms bubbles and expands, a bit like opening a shaken bottle of soda. Depending on the type of magma, this makes gentle lava flows or violent explosions.',
        more: [['Example', 'Mount Etna in Italy'], ['Kinds', 'Hawaiian, Strombolian, Vulcanian, Pelean and Plinian, from the gentlest to the most explosive.']],
      },
      {
        t: 'Hawaiian',
        c: '#f2641b',
        d: 'A type of effusive magmatic eruption characterized by lava fountains and steady lava flows.',
        more: [['Cause', 'Continuous release of magma from hotspots'], ['Volcano shape', 'Shield volcano: wide and gently sloped'], ['Example', 'Kīlauea Volcano in Hawaii'], ['Explosivity', 'VEI 0–1']],
      },
      {
        t: 'Strombolian',
        c: '#f2641b',
        d: 'Moderate eruptions involving bursts of lava blobs ejected into the air, usually at regular intervals.',
        more: [['Cause', 'Bursting of lava bubbles'], ['Volcano shape', 'Cinder cone: small, steep and straight-sided'], ['Example', 'Stromboli Volcano in Italy'], ['Explosivity', 'VEI 1–2']],
      },
      {
        t: 'Vulcanian',
        c: '#f2641b',
        d: 'Short but violent eruptions that release dense clouds of ash, gas, and volcanic bombs.',
        more: [['Cause', 'High pressure due to build-up of gas'], ['Volcano shape', 'Stratovolcano: tall with steep, curved sides'], ['Example', 'Sakurajima Volcano in Japan'], ['Explosivity', 'VEI 2–3']],
      },
      {
        t: 'Pelean',
        c: '#f2641b',
        d: 'Explosive eruptions that produce pyroclastic flows, which are fast-moving currents of hot gas and volcanic matter.',
        more: [['Cause', 'Collapse of a lava dome'], ['Volcano shape', 'Stratovolcano with a lava dome in the crater'], ['Example', 'Mount Pelée in Martinique'], ['Explosivity', 'VEI 3–4']],
      },
      {
        t: 'Plinian',
        c: '#f2641b',
        d: 'The most explosive type of eruption, characterized by columns of gas and ash rising high into the atmosphere.',
        more: [['Cause', 'Long-time build-up of gas and magma'], ['Volcano shape', 'Large stratovolcano: tallest and steepest'], ['Example', 'Mount Pinatubo in 1991'], ['Explosivity', 'VEI 4–6+']],
      },
    ],
  },
  {
    id: 'shapes',
    chip: 'Volcano shapes',
    title: 'Volcano shapes',
    c: '#5a5a62',
    link: ['#/shapes', 'Watch the shapes build in Volcano shapes'],
    items: [
      { t: 'Volcanic cone', d: 'The hill or mountain built around a vent as lava, ash and rock pile up during eruptions. Its shape depends on what the volcano is made of and how it erupts.' },
      { t: 'Composition', d: 'What something is made of. A volcano’s composition, the kind of lava, ash and rock that builds it, helps decide its shape.' },
      { t: 'Cross-section', d: 'A view of the inside of something as if it were cut straight through, like slicing a cake to see its layers.' },
      {
        t: 'Shield volcano',
        c: '#e8641b',
        d: 'A very wide volcano with gentle slopes, shaped like a warrior’s shield lying on the ground. It is built by many thin flows of runny basaltic lava from frequent, gentle eruptions, and it is the largest kind of volcano.',
        more: [['Example', 'Mauna Loa in Hawaii']],
      },
      {
        t: 'Composite volcano (stratovolcano)',
        c: '#5a5a62',
        d: 'A tall, cone-shaped volcano with steep slopes, built from alternating layers of lava flows and of ash and rock pieces (“strato” means layer). Its thick, sticky magma causes explosive eruptions, so it is among the most dangerous kinds of volcano.',
        more: [['Examples', 'Mayon Volcano in Albay and Mount Fuji in Japan']],
      },
      {
        t: 'Cinder cone',
        c: '#a0442a',
        d: 'The smallest type of volcanic cone: a steep, straight-sided hill of loose cinders piled around one vent by short-lived explosive eruptions. Many cinder cones erupt only once.',
        more: [['Examples', 'Sunset Crater in Arizona, USA, and Parícutin in Mexico']],
      },
      { t: 'Cinders', c: '#a0442a', d: 'Small, rough, pebble-sized pieces of lava full of gas holes. They form when blobs of gas-rich lava cool and harden as they fly through the air, then fall around the vent.' },
    ],
  },
  {
    id: 'materials',
    chip: 'Volcanic materials',
    title: 'Volcanic materials',
    intro: 'Volcanoes give out molten rock, solid pieces of rock, and gases.',
    c: '#e8641b',
    link: ['#/materials', 'See the diagrams in Volcanic materials'],
    items: [
      { t: 'Molten', d: 'Melted by great heat. Molten rock is called magma while it is underground and lava once it reaches the surface.' },
      { t: 'Silica', d: 'A compound of silicon and oxygen (SiO<sub>2</sub>) and the main ingredient of volcanic rock. The more silica magma has, the thicker and stickier it is.' },
      {
        t: 'Basaltic lava',
        c: '#ff8a1e',
        d: 'Thin, runny lava that flows fast and far. It has the least silica (about 50%) and is the hottest (about 1,000–1,200 °C). It usually erupts gently and builds shield volcanoes.',
        more: [['Examples', 'Kīlauea and Mauna Loa in Hawaii']],
      },
      {
        t: 'Andesitic lava',
        c: '#d8481a',
        d: 'Thicker lava that flows more slowly. It has a medium amount of silica (about 60%) and is about 800–1,000 °C. It often erupts explosively and builds composite volcanoes.',
        more: [['Example', 'Mayon Volcano']],
      },
      {
        t: 'Rhyolitic lava',
        c: '#8a3a1a',
        d: 'The thickest, stickiest lava, which barely flows. It has the most silica (about 70%) and is the coolest (about 650–800 °C). It erupts very explosively and can form lava domes.',
        more: [['Example', 'Yellowstone, USA']],
      },
      { t: 'Volcanic ash', c: '#8a8580', d: 'Fine bits of rock and volcanic glass smaller than 2 mm, blasted into the air by an eruption. Wind can carry ash hundreds of kilometers away.' },
      { t: 'Volcanic glass', c: '#8a8580', d: 'Natural glass that forms when lava cools so quickly that crystals have no time to grow. Obsidian is a volcanic glass, and much of volcanic ash is made of tiny bits of it.' },
      { t: 'Lapilli', c: '#6a625c', d: 'Small rock pieces 2 to 64 mm across, thrown out by an eruption. The word means “little stones” in Italian.' },
      { t: 'Volcanic block', c: '#5e5852', d: 'A large, solid piece of rock bigger than 64 mm, broken off the volcano and blasted out. Blocks can be thrown several kilometers from the vent.' },
      { t: 'Volcanic bomb', c: '#c0502a', d: 'A blob of molten lava bigger than 64 mm that cools and hardens in mid-air, often into a rounded or spindle shape. Bombs can be thrown several kilometers from the vent.' },
      { t: 'Water vapor (H<sub>2</sub>O)', c: '#1f7f86', d: 'Water in the form of a gas. It is the most common volcanic gas.' },
      { t: 'Carbon dioxide (CO<sub>2</sub>)', c: '#1f7f86', d: 'A colorless gas that is heavier than air, so it can collect in low places and make it hard to breathe.' },
      { t: 'Sulfur dioxide (SO<sub>2</sub>)', c: '#1f7f86', d: 'A gas with a sharp, choking smell. It forms acid rain and vog.' },
      { t: 'Hydrogen sulfide (H<sub>2</sub>S)', c: '#1f7f86', d: 'A poisonous gas that smells like rotten eggs.' },
      { t: 'Acid rain', c: '#3f8fb0', d: 'Rain made acidic when sulfur gases from a volcano mix with water in the air. It can harm crops, metal roofs and water supplies.' },
      {
        t: 'Vog',
        c: '#8a8580',
        d: 'Short for volcanic smog: a haze of volcanic gases and tiny droplets that irritates the eyes, nose, throat and lungs.',
        more: [['Example', 'Vog from Taal Volcano has drifted over nearby provinces.']],
      },
      { t: 'Stratosphere', c: '#1f7f86', d: 'The layer of the atmosphere above the one where weather happens, beginning about 8 to 18 km above the ground. Sulfur gas blasted this high by a huge eruption can spread around the world and cool the climate, as it did after Pinatubo erupted in 1991.' },
    ],
  },
  {
    id: 'safety',
    chip: 'Staying safe',
    title: 'Staying safe',
    c: '#9a3a0a',
    items: [
      { t: 'Volcanic hazard', d: 'Anything from a volcano that can harm people or property, such as lava flows, pyroclastic flows, ash fall, lahars and volcanic gases.' },
      { t: 'Ash fall', d: 'Volcanic ash raining down from an eruption cloud. It makes breathing hard, damages crops and machines, and its weight, especially when wet, can make roofs collapse.' },
      { t: 'PHIVOLCS alert levels', d: 'A scale from 0 to 5 that PHIVOLCS uses to tell people how restless a volcano is. Alert Level 0 means the volcano is quiet, and higher levels mean an eruption is more likely. Alert Level 5 means a hazardous eruption is happening.' },
      {
        t: 'Permanent Danger Zone (PDZ)',
        d: 'An area around a volcano where no one should live, even when the volcano is quiet, because sudden explosions, rockfalls and other hazards can happen there.',
        more: [['Example', 'Around Mayon Volcano, the PDZ is the area within 6 kilometers of the crater.']],
      },
      { t: 'Evacuation', d: 'Moving people out of a dangerous area to a safer place, such as an evacuation center, before or during an eruption.' },
      { t: 'Go-bag', d: 'An emergency bag packed ahead of time, ready to grab when you must leave quickly. It holds water, food, a flashlight, face masks, a first-aid kit and important papers.' },
      { t: 'Preparedness', d: 'Planning and getting ready before a disaster happens, so that people stay safe and recover faster.' },
    ],
  },
];

function renderTerms() {
  const sections = TERMS.map(
    (s) => `
    <section class='term-sec' id='t-${s.id}'>
      <div class='section-title'>${s.title}</div>
      ${s.intro ? `<p class='lead'>${s.intro}</p>` : ''}
      ${s.items
        .map(
          (it) => `
      <div class='term' style='--c:${it.c || s.c}'>
        <h4>${it.t}</h4>
        <p>${it.d}</p>
        ${(it.more || []).map(([k, v]) => `<p class='term-more'><b>${k}:</b> ${v}</p>`).join('')}
      </div>`
        )
        .join('')}
      ${s.link ? `<a class='sec-link' href='${s.link[0]}'>${s.link[1]} &rarr;</a>` : ''}
    </section>`
  ).join('');
  app.innerHTML = `
  <div class='shell'>
    <header class='topbar'>
      <a class='back' href='#/' aria-label='Back to home'>&larr; Home</a>
      <div class='brand'>Words to know</div>
    </header>
    <p class='lead'>Simple meanings of the important words in these volcano lessons. Tap a topic to jump to it.</p>
    <div class='jump-chips'>${TERMS.map((s) => `<button type='button' class='jump-chip' data-go='t-${s.id}'>${s.chip}</button>`).join('')}</div>
    ${sections}
    <div class='footer'>Volkimo</div>
  </div>`;
  const chips = app.querySelector('.jump-chips');
  const onChip = (e) => {
    const b = e.target.closest('.jump-chip');
    if (!b) return;
    const el = document.getElementById(b.dataset.go);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  chips.addEventListener('click', onChip);
  cleanup = () => chips.removeEventListener('click', onChip);
}

const shapesIcon = `<svg width='40' height='40' viewBox='0 0 40 40' aria-hidden='true'><path d='M0 33 Q11 25 25 33 Z' fill='#7a6a50'/><path d='M8 33 Q15.5 29 18.2 14 Q20 12.4 21.8 14 Q24.5 29 32 33 Z' fill='#5a5a62'/><path d='M18.7 14.4 Q20 13.3 21.3 14.4 L20.9 16.6 L19.1 16.6 Z' fill='#f2641b'/><path d='M27 33 L31.4 26.5 L34.6 26.5 L39 33 Z' fill='#8a4a32'/></svg>`;

const materialsIcon = `<svg width='40' height='40' viewBox='0 0 40 40' aria-hidden='true'><path d='M12 6 Q18.5 14.5 18.5 20 A6.5 6.5 0 0 1 5.5 20 Q5.5 14.5 12 6 Z' fill='#f2641b'/><path d='M9.5 18 Q8.6 21 10.6 23.2' stroke='#ffd27a' stroke-width='1.6' fill='none' stroke-linecap='round'/><polygon points='20,33 23,25 30,23 35,28 33,34 24,35' fill='#7a7a82'/><polygon points='23,25 30,23 29,28 24,29' fill='#9a9aa2'/><circle cx='9' cy='31' r='2.6' fill='#8a8a90'/><circle cx='14' cy='33.5' r='1.6' fill='#8a8a90'/><circle cx='5.5' cy='35' r='1.2' fill='#8a8a90'/><path d='M27 18 Q24 14 28 11 Q32 8 29 4' stroke='#c9c9cf' stroke-width='2' fill='none' stroke-linecap='round'/></svg>`;

// Home page topics: the buttons down the red strip, top to bottom. The one
// in the middle (main) is round, like the special icon in the middle of the
// reference design.
const HM_TOPICS = [
  {
    h: '#/location',
    id: 'location',
    lb: 'Location',
    name: 'Location of volcanoes',
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><circle cx='12' cy='12' r='8.6' fill='none' stroke='currentColor' stroke-width='1.9'/><path d='M3.6 12h16.8M12 3.4c2.5 2.4 3.7 5.3 3.7 8.6s-1.2 6.2-3.7 8.6M12 3.4C9.5 5.8 8.3 8.7 8.3 12s1.2 6.2 3.7 8.6' fill='none' stroke='currentColor' stroke-width='1.5'/></svg>",
  },
  {
    h: '#/activity',
    id: 'activity',
    lb: 'Activity',
    name: 'Volcano activity',
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M2 21 L9 11.5 Q10 10.4 11 11.4 L12.8 13.4 L14.6 11.6 Q15.4 10.9 16.2 11.7 L22 21 Z' fill='currentColor'/><path d='M2.5 6.5 H7 L8.6 3.2 L10.8 9.6 L12.6 5.2 L13.6 6.5 H21.5' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/></svg>",
  },
  {
    h: '#/shapes',
    id: 'shapes',
    lb: 'Shapes',
    name: 'Volcano shapes',
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M1 21 Q5 15.5 10 21 Z' fill='currentColor' opacity='0.7'/><path d='M6.5 21 L11.3 6.6 Q12 5.6 12.7 6.6 L17.5 21 Z' fill='currentColor'/><path d='M15.5 21 L18.6 15.6 H20 L23 21 Z' fill='currentColor' opacity='0.7'/></svg>",
  },
  {
    h: '#/eruptions',
    id: 'eruptions',
    lb: 'Eruption types',
    name: 'Eruption types',
    main: true,
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M2.5 21.5 L9.2 12 H14.8 L21.5 21.5 Z' fill='currentColor'/><path d='M12 9.6 V2.8 M8.6 9.4 L5.6 5 M15.4 9.4 L18.4 5' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'/></svg>",
  },
  {
    h: '#/style',
    id: 'style',
    lb: 'Eruption style',
    name: 'Eruption style',
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><circle cx='7.6' cy='8.2' r='3.3' fill='currentColor'/><circle cx='12.4' cy='5.8' r='4' fill='currentColor'/><circle cx='16.8' cy='8.6' r='3' fill='currentColor'/><path d='M11 11.5 h2 v3 h-2 z' fill='currentColor'/><path d='M3.5 21.5 L9.6 14 H14.4 L20.5 21.5 Z' fill='currentColor'/></svg>",
  },
  {
    h: '#/materials',
    id: 'materials',
    lb: 'Materials',
    name: 'Volcanic materials',
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M8.2 2.6 C11.3 6.6 12.9 9.4 12.9 11.6 A4.7 4.7 0 0 1 3.5 11.6 C3.5 9.4 5.1 6.6 8.2 2.6 Z' fill='currentColor'/><path d='M12.6 21.4 L14.7 15.9 L19.6 14.4 L22.6 18.3 L21.2 21.4 Z' fill='currentColor'/><circle cx='5.6' cy='19.6' r='1.9' fill='currentColor'/><circle cx='9.8' cy='20.6' r='1.2' fill='currentColor'/></svg>",
  },
  {
    h: '#/terms',
    id: 'terms',
    lb: 'Words to know',
    name: 'Words to know',
    ic: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 6.4 C9.2 4.7 6.2 4.4 2.8 5.4 V19 C6.2 18 9.2 18.3 12 20 C14.8 18.3 17.8 18 21.2 19 V5.4 C17.8 4.4 14.8 4.7 12 6.4 Z M12 6.4 V20' fill='none' stroke='currentColor' stroke-width='1.7' stroke-linejoin='round'/></svg>",
  },
];
// which topics have been opened on this device (for the ring on the home page)
function hmSeen() {
  try {
    const s = JSON.parse(localStorage.getItem('ve-seen') || '[]');
    return HM_TOPICS.filter((t) => s.indexOf(t.h) >= 0).length;
  } catch (e) {
    return 0;
  }
}
function hmMarkSeen(h) {
  if (!HM_TOPICS.some((t) => t.h === h)) return;
  try {
    const s = JSON.parse(localStorage.getItem('ve-seen') || '[]');
    if (s.indexOf(h) < 0) {
      s.push(h);
      localStorage.setItem('ve-seen', JSON.stringify(s));
    }
  } catch (e) {}
}
function hmHtml(stage) {
  const n = hmSeen(),
    pct = Math.round((100 * n) / HM_TOPICS.length);
  return `
  <div class="hm">
    <div class="hm-phone">
      <section class="hm-slab">
        <div class="hm-text">
          <h1 class="hm-title" aria-label="Volkimo, Volcano Explorer"><span class="hm-t1">VOLKIMO</span><span class="hm-t2">Volcano Explorer</span></h1>
          <p class="hm-credit">Created by: Kim A. Amor</p>
          <p class="hm-meta"><span>Grade 8 Science</span><span>Volcanoes in 3D</span></p>
          <div class="hm-ring" data-testid="topics-explored">
            <div class="hm-ring-c">
              <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="trk" cx="22" cy="22" r="19"/><circle class="arc" cx="22" cy="22" r="19" style="stroke-dashoffset:${(119.4 * (1 - n / HM_TOPICS.length)).toFixed(1)}${n ? '' : ';stroke:none'}"/></svg>
              <b>${pct}<small>%</small></b>
            </div>
            <span class="hm-ring-t">of topics<br>explored</span>
          </div>
          <p class="hm-by">Pick a topic on the right</p>
        </div>
        <div class="hm-stage">${stage}</div>
      </section>
      <nav class="hm-strip" aria-label="Topics">
        ${HM_TOPICS.map((t) => `<a class="hm-app${t.main ? ' main' : ''}" href="${t.h}" data-testid="feature-${t.id}" aria-label="${t.name}" title="${t.name}"><span class="hm-ic">${t.ic}</span><span class="hm-lb">${t.lb}</span></a>`).join('')}
      </nav>
    </div>
  </div>`;
}
// The volcano on the home page: a different one, picked at random each time
// the app is opened, from all the volcanoes in the app (the island of the
// Eruption types lesson in each of its eruptions, and the real volcanoes of
// the Volcano activity and Eruption style lessons), never the same one twice
// in a row
const HERO_POOL = [
  ...['hawaiian', 'strombolian', 'vulcanian', 'pelean', 'plinian', 'phreatic', 'phreatomagmatic'].map((m) => ({ k: 'island', id: m })),
  ...Object.keys(VOLC).map((id) => ({ k: 'act', id })),
  ...Object.keys(SVOLC).map((id) => ({ k: 'style', id })),
];
const HERO_PICK = (() => {
  const key = (h) => h.k + ':' + h.id;
  let last = '';
  try {
    last = localStorage.getItem('ve-hero') || '';
  } catch (e) {}
  const pool = HERO_POOL.filter((h) => key(h) !== last);
  const h = pool[Math.floor(Math.random() * pool.length)];
  try {
    localStorage.setItem('ve-hero', key(h));
  } catch (e) {}
  return h;
})();
// (home page, landscape) how much of the 3D view's left part the text beside
// it takes up, so the volcano is centred in the space between the text and
// the red strip; 0 when the text is above the view (portrait)
function heroFocus(el) {
  return () => {
    const st = el.getBoundingClientRect(),
      tx = app.querySelector('.hm-text');
    if (!tx || !st.width) return 0;
    let right = 0,
      bottom = 0;
    const add = (r) => {
      if (r.width && r.height) {
        right = Math.max(right, r.right);
        bottom = Math.max(bottom, r.bottom);
      }
    };
    const rg = document.createRange(),
      tw = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      rg.selectNodeContents(n);
      add(rg.getBoundingClientRect());
    }
    tx.querySelectorAll('svg').forEach((s) => add(s.getBoundingClientRect()));
    if (bottom < st.top + st.height * 0.2) return 0;
    return Math.max(0, right - st.left + 16);
  };
}
function mountHeroPick(el) {
  const h = HERO_PICK,
    focus = heroFocus(el);
  if (h.k === 'island') return mountHero(el, h.id, focus);
  return h.k === 'act' ? mountActHero(el, VOLC, h.id, undefined, focus) : mountActHero(el, SVOLC, h.id, 'erupt', focus);
}
function renderHome() {
  document.documentElement.classList.add('hm-on');
  // the browser bar matches the dark page
  const bar = document.querySelector('meta[name="theme-color"]'),
    bar0 = bar && bar.getAttribute('content');
  if (bar) bar.setAttribute('content', '#2c2c2e');
  // the page may also run under the phone's navigation bar at the bottom,
  // where it shows a dark band like the status bar (see styles.css)
  const vp = document.querySelector('meta[name="viewport"]'),
    vp0 = vp && vp.getAttribute('content');
  if (vp && vp0 && vp0.indexOf('viewport-fit') < 0) vp.setAttribute('content', vp0 + ', viewport-fit=cover');
  app.innerHTML = hmHtml('<div class="hm-3d" id="hero3d" aria-hidden="true"></div>');
  const el = app.querySelector('#hero3d');
  let stop = null,
    gone = false,
    t = 0;
  // the 3D island comes in just after the page is shown, so the page itself
  // appears at once, then the island fades in
  const r1 = requestAnimationFrame(() => {
    t = setTimeout(() => {
      if (gone) return;
      stop = mountHeroPick(el);
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    }, 30);
  });
  cleanup = () => {
    gone = true;
    cancelAnimationFrame(r1);
    clearTimeout(t);
    if (stop) stop();
    document.documentElement.classList.remove('hm-on');
    if (bar && bar0) bar.setAttribute('content', bar0);
    if (vp && vp0) vp.setAttribute('content', vp0);
  };
}

// Custom page scroll bar for the 3D page. It sits in its own column on the
// right, outside the 3D view, so the page can be scrolled even though
// touches on the 3D view only move the camera.
function setupRail() {
  const rail = document.getElementById('rail');
  const thumb = document.getElementById('thumb');
  let dragging = null;
  const metrics = () => {
    const doc = document.documentElement;
    const max = Math.max(0, doc.scrollHeight - window.innerHeight);
    const track = rail.clientHeight;
    const th = Math.max(48, Math.min(track, (track * window.innerHeight) / doc.scrollHeight));
    return { max, track, th };
  };
  const update = () => {
    const { max, track, th } = metrics();
    rail.style.display = max > 4 ? 'block' : 'none';
    thumb.style.height = th + 'px';
    const top = max > 0 ? ((track - th) * window.scrollY) / max : 0;
    thumb.style.transform = 'translateY(' + top + 'px)';
  };
  const scrollToThumbTop = (top) => {
    const { max, track, th } = metrics();
    const f = Math.min(1, Math.max(0, top / Math.max(1, track - th)));
    window.scrollTo(0, f * max);
  };
  const onDown = (e) => {
    e.preventDefault();
    rail.setPointerCapture(e.pointerId);
    const rect = rail.getBoundingClientRect();
    const { max, track, th } = metrics();
    const thumbTop = max > 0 ? ((track - th) * window.scrollY) / max : 0;
    const y = e.clientY - rect.top;
    if (y < thumbTop || y > thumbTop + th) {
      scrollToThumbTop(y - th / 2);
      dragging = { offset: th / 2 };
    } else {
      dragging = { offset: y - thumbTop };
    }
    thumb.classList.add('active');
  };
  const onMove = (e) => {
    if (!dragging) return;
    e.preventDefault();
    const rect = rail.getBoundingClientRect();
    scrollToThumbTop(e.clientY - rect.top - dragging.offset);
  };
  const onUp = () => {
    dragging = null;
    thumb.classList.remove('active');
  };
  rail.addEventListener('pointerdown', onDown);
  rail.addEventListener('pointermove', onMove);
  rail.addEventListener('pointerup', onUp);
  rail.addEventListener('pointercancel', onUp);
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  const ro = new ResizeObserver(update);
  ro.observe(document.body);
  update();
  return () => {
    window.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    ro.disconnect();
  };
}

const fsEnterIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
const fsExitIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>';

// Full-screen button for a 3D viewer. Uses the browser's full-screen mode
// when it can; otherwise (e.g. on iPhone) the viewer fills the screen and
// the back gesture closes it.
function setupFullscreen(viewer) {
  if (!viewer) return () => {};
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fs-btn';
  btn.setAttribute('data-testid', 'fullscreen-btn');
  viewer.appendChild(btn);
  let on = false,
    pushed = false,
    down = false;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const show = (v) => {
    on = v;
    viewer.classList.toggle('vfull', v);
    document.documentElement.classList.toggle('fs-lock', v);
    btn.innerHTML = v ? fsExitIcon : fsEnterIcon;
    btn.setAttribute('aria-label', v ? 'Exit full screen' : 'Full screen');
  };
  show(false);
  const fallback = () => {
    if (on && !fsEl() && !pushed) {
      history.pushState({ vfull: 1 }, '');
      pushed = true;
    }
  };
  const enter = () => {
    show(true);
    const req = viewer.requestFullscreen || viewer.webkitRequestFullscreen;
    if (!req) return fallback();
    try {
      const p = req.call(viewer);
      if (p && p.catch) p.catch(fallback);
    } catch (e) {
      fallback();
    }
  };
  const exitNative = () => {
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    try {
      const r = ex && ex.call(document);
      if (r && r.catch) r.catch(() => {});
    } catch (e) {}
  };
  const exit = () => {
    if (fsEl()) exitNative();
    if (!on) return;
    show(false);
    if (pushed) {
      pushed = false;
      history.back();
    }
  };
  const toggle = () => (on ? exit() : enter());
  // pointer events, because the viewer blocks touch events to stop scrolling
  const onDown = (e) => {
    e.stopPropagation();
    down = true;
  };
  const onUp = (e) => {
    e.stopPropagation();
    if (down) toggle();
    down = false;
  };
  const onCancel = () => (down = false);
  const onClick = (e) => {
    if (e.detail === 0) toggle(); // keyboard
  };
  const onFs = () => {
    if (!fsEl() && on) exit();
  };
  const onPop = () => {
    if (!pushed) return;
    pushed = false;
    exit();
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && on && !fsEl()) exit();
  };
  btn.addEventListener('pointerdown', onDown);
  btn.addEventListener('pointerup', onUp);
  btn.addEventListener('pointercancel', onCancel);
  btn.addEventListener('click', onClick);
  document.addEventListener('fullscreenchange', onFs);
  document.addEventListener('webkitfullscreenchange', onFs);
  window.addEventListener('popstate', onPop);
  window.addEventListener('keydown', onKey);
  return () => {
    if (fsEl()) exitNative();
    pushed = false;
    if (on) show(false);
    document.removeEventListener('fullscreenchange', onFs);
    document.removeEventListener('webkitfullscreenchange', onFs);
    window.removeEventListener('popstate', onPop);
    window.removeEventListener('keydown', onKey);
    btn.remove();
  };
}

// On the page, a one-finger up/down swipe over a 3D view scrolls the page,
// a sideways swipe spins the model and two fingers pinch to zoom. In full
// screen, every touch controls the model as before.
function setupTouchScroll(viewer) {
  if (!viewer) return () => {};
  let track = false,
    mode = 0,
    x0 = 0,
    y0 = 0,
    lastX = 0,
    lastY = 0,
    lastT = 0,
    sy0 = 0,
    yTurn = 0,
    manual = false,
    vy = 0,
    glide = 0;
  const full = () => viewer.classList.contains('vfull');
  const onStart = (e) => {
    cancelAnimationFrame(glide);
    if (full() || e.touches.length !== 1) {
      track = false;
      return;
    }
    // keep one-finger touches away from the 3D controls so the page can scroll
    e.stopPropagation();
    track = true;
    mode = 0;
    manual = false;
    vy = 0;
    x0 = lastX = e.touches[0].clientX;
    y0 = lastY = e.touches[0].clientY;
    lastT = e.timeStamp;
  };
  const onMove = (e) => {
    if (!track || full() || e.touches.length !== 1) return;
    e.stopPropagation();
    const t = e.touches[0];
    if (!mode) {
      const dx = t.clientX - x0,
        dy = t.clientY - y0;
      if (Math.hypot(dx, dy) < 6) return;
      mode = Math.abs(dx) > Math.abs(dy) ? 1 : 2; // 1 = spin, 2 = scroll
      sy0 = window.scrollY;
      yTurn = t.clientY;
    }
    if (mode === 1) {
      if (e.cancelable) e.preventDefault();
      if (viewer.__spin) viewer.__spin(t.clientX - lastX);
    } else {
      // If the browser is not scrolling the page by itself, scroll it here
      if (!manual && e.cancelable && Math.abs(t.clientY - yTurn) > 16 && Math.abs(window.scrollY - sy0) < 1) manual = true;
      if (manual) {
        if (e.cancelable) e.preventDefault();
        const d = lastY - t.clientY;
        window.scrollBy(0, d);
        vy = 0.7 * vy + 0.3 * (d / Math.max(1, e.timeStamp - lastT));
      }
    }
    lastX = t.clientX;
    lastY = t.clientY;
    lastT = e.timeStamp;
  };
  const onEnd = (e) => {
    if (!track) return;
    e.stopPropagation();
    if (e.touches.length) return;
    track = false;
    // keep gliding after a quick flick, like normal page scrolling
    if (manual && Math.abs(vy) > 0.1) {
      let v = vy * 16;
      const step = () => {
        window.scrollBy(0, v);
        v *= 0.94;
        if (Math.abs(v) > 0.4) glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    }
  };
  viewer.addEventListener('touchstart', onStart, { capture: true, passive: true });
  viewer.addEventListener('touchmove', onMove, { capture: true, passive: false });
  viewer.addEventListener('touchend', onEnd, true);
  viewer.addEventListener('touchcancel', onEnd, true);
  return () => {
    cancelAnimationFrame(glide);
    viewer.removeEventListener('touchstart', onStart, true);
    viewer.removeEventListener('touchmove', onMove, true);
    viewer.removeEventListener('touchend', onEnd, true);
    viewer.removeEventListener('touchcancel', onEnd, true);
  };
}

function renderEruptions() {
  app.innerHTML = `
  <div class="shell with-rail">
    <header class="topbar">
      <a class="back" href="#/" aria-label="Back to home">&larr; Home</a>
      <div class="brand">Eruption types</div>
    </header>
    <p class="lead">Volcanic eruptions can be classified by what causes them. Pick a cause to watch it erupt in 3D.</p>
    <div class="cat-tabs cause-tabs" id="causes">
      <button class="cat-btn" data-c="phreatic"><span class="dot" style="background:#3f8fb0"></span>Phreatic</button>
      <button class="cat-btn" data-c="phreatomagmatic"><span class="dot" style="background:#4f6f9a"></span>Phreato&shy;magmatic</button>
      <button class="cat-btn on" data-c="magmatic"><span class="dot" style="background:#e8641b"></span>Magmatic</button>
    </div>
    <div class="section-title" id="subhead">Kinds of magmatic eruption</div>
    <div class="types" id="types">
      <button class="type-btn on" data-m="hawaiian">Hawaiian</button>
      <button class="type-btn" data-m="strombolian">Strombolian</button>
      <button class="type-btn" data-m="vulcanian">Vulcanian</button>
      <button class="type-btn" data-m="pelean">Pelean</button>
      <button class="type-btn" data-m="plinian">Plinian</button>
    </div>
    <div class="viewer" id="viewer" style="margin-top:12px"></div>
    <p class="hint">Swipe sideways to spin and pinch to zoom. Use full screen to move the view freely.</p>
    <div class="cat-card">
      <div class="cat-name" id="cname"></div>
      <p class="cat-desc" id="cdesc"></p>
      <p class="cause-line" id="cex"></p>
    </div>
    <div class="info">
      <div class="info-head">
        <span class="info-name" id="nm">Hawaiian</span>
        <span class="info-vei" id="vei">VEI 0–1</span>
      </div>
      <p class="cause-line" id="cause"></p>
      <p class="cause-line" id="exm"></p>
      <p class="info-shape" id="sh"></p>
      <p class="info-desc" id="ds"></p>
    </div>
  </div>
  <div class="scroll-rail" id="rail" data-testid="page-scrollbar" aria-hidden="true">
    <div class="scroll-thumb" id="thumb"></div>
  </div>`;
  const stopVolcano = mountVolcano(app);
  const stopRail = setupRail();
  const stopFs = setupFullscreen(app.querySelector('#viewer'));
  const stopTouch = setupTouchScroll(app.querySelector('#viewer'));
  cleanup = () => {
    stopTouch();
    stopFs();
    stopRail();
    stopVolcano();
  };
}

function renderLocation() {
  app.innerHTML = `
  <div class='shell with-rail'>
    <header class='topbar'>
      <a class='back' href='#/' aria-label='Back to home'>&larr; Home</a>
      <div class='brand'>Location of volcanoes</div>
    </header>
    <p class='lead'>Volcanoes are not found just anywhere. Pick where they form, then spin the globe to explore.</p>
    <div class='cat-tabs two' id='cats'>
      <button class='cat-btn on' data-c='boundary'><span class='dot' style='background:#e8641b'></span>Plate boundaries</button>
      <button class='cat-btn' data-c='hotspot'><span class='dot' style='background:#d6336c'></span>Hot spots</button>
    </div>
    <div class='cat-card'>
      <div class='cat-name' id='catname'></div>
      <p class='cat-desc' id='catdesc'></p>
    </div>
    <div class='section-title'>Examples</div>
    <div class='ex-chips' id='ex'></div>
    <div class='viewer globe-view' id='viewer'></div>
    <p class='hint'>Swipe sideways to spin the globe and pinch to zoom. Tap a volcano to learn about it.</p>
    <div class='layer-chips' id='layers' aria-label='Show or hide map layers'></div>
    <div class='info'>
      <div class='info-head'>
        <span class='info-name' id='vname'></span>
        <span class='badge' id='vbadge'></span>
      </div>
      <p class='info-shape' id='vplace'></p>
      <ul class='facts' id='vfacts'></ul>
    </div>
    <div class='section-title' id='diagtitle'></div>
    <figure class='diagram'>
      <div id='diagram'></div>
      <figcaption id='diagcap'></figcaption>
    </figure>
    <div class='section-title'>Why volcano locations matter</div>
    <div class='cat-card'>
      <p class='cat-desc'>Understanding volcano locations is crucial for disaster preparedness, hazard mapping, and monitoring volcanic activity to protect communities.</p>
      <div class='why-grid'>
        <div class='why-tile'>${prepIcon}<div><b>Disaster preparedness</b><span>Families and towns near volcanoes plan evacuation routes and keep emergency kits ready.</span></div></div>
        <div class='why-tile'>${mapIcon}<div><b>Hazard mapping</b><span>Maps show which areas lava, ash and mudflows could reach, so people know where it is safe.</span></div></div>
        <div class='why-tile'>${monitorIcon}<div><b>Monitoring volcanic activity</b><span>Scientists, like PHIVOLCS in the Philippines, track earthquakes, gases and ground swelling to warn people early.</span></div></div>
      </div>
    </div>
  </div>
  <div class='scroll-rail' id='rail' aria-hidden='true'>
    <div class='scroll-thumb' id='thumb'></div>
  </div>`;
  const stopLocation = mountLocation(app);
  const stopRail = setupRail();
  const stopFs = setupFullscreen(app.querySelector('#viewer'));
  const stopTouch = setupTouchScroll(app.querySelector('#viewer'));
  cleanup = () => {
    stopTouch();
    stopFs();
    stopRail();
    stopLocation();
  };
}

function renderActivity() {
  app.innerHTML = `
  <div class="shell with-rail">
    <header class="topbar">
      <a class="back" href="#/" aria-label="Back to home">&larr; Home</a>
      <div class="brand">Volcano activity</div>
    </header>
    <p class="lead">Volcanoes are grouped into three types based on their eruption history. Pick a type, then an example to explore it in 3D.</p>
    <div class="cat-tabs" id="cats">
      <button class="cat-btn on" data-c="active"><span class="dot" style="background:#e8641b"></span>Active</button>
      <button class="cat-btn" data-c="potential"><span class="dot" style="background:#d49a1c"></span>Potentially active</button>
      <button class="cat-btn" data-c="inactive"><span class="dot" style="background:#3a9a5a"></span>Inactive</button>
    </div>
    <div class="cat-card">
      <div class="cat-name" id="catname"></div>
      <p class="cat-desc" id="catdesc"></p>
      <ul class="cat-signs" id="catsigns"></ul>
    </div>
    <div class="section-title">Examples</div>
    <div class="ex-chips" id="ex"></div>
    <div class="viewer" id="viewer"></div>
    <p class="hint">Swipe sideways to spin and pinch to zoom. Use full screen to move the view freely.</p>
    <div class="info">
      <div class="info-head">
        <span class="info-name" id="vname"></span>
        <span class="badge" id="vbadge"></span>
      </div>
      <p class="info-shape" id="vplace"></p>
      <ul class="facts" id="vfacts"></ul>
    </div>
  </div>
  <div class="scroll-rail" id="rail" aria-hidden="true">
    <div class="scroll-thumb" id="thumb"></div>
  </div>`;
  const stopActivity = mountActivity(app);
  const stopRail = setupRail();
  const stopFs = setupFullscreen(app.querySelector('#viewer'));
  const stopTouch = setupTouchScroll(app.querySelector('#viewer'));
  cleanup = () => {
    stopTouch();
    stopFs();
    stopRail();
    stopActivity();
  };
}

function renderStyle() {
  app.innerHTML = `
  <div class="shell with-rail">
    <header class="topbar">
      <a class="back" href="#/" aria-label="Back to home">&larr; Home</a>
      <div class="brand">Eruption style</div>
    </header>
    <p class="lead">Volcanoes can also be classified by how they erupt: gently (effusive) or violently (explosive). Pick a style, then an example to watch it in 3D.</p>
    <div class="cat-tabs two" id="cats">
      <button class="cat-btn on" data-c="effusive"><span class="dot" style="background:#e8641b"></span>Effusive</button>
      <button class="cat-btn" data-c="explosive"><span class="dot" style="background:#5b5f8a"></span>Explosive</button>
    </div>
    <div class="cat-card">
      <div class="cat-name" id="catname"></div>
      <p class="cat-desc" id="catdesc"></p>
      <ul class="cat-signs" id="catsigns"></ul>
    </div>
    <div class="section-title">Examples</div>
    <div class="ex-chips" id="ex"></div>
    <div class="mode-tabs" id="modes"></div>
    <div class="viewer" id="viewer"></div>
    <p class="hint">Swipe sideways to spin and pinch to zoom. Use full screen to move the view freely.</p>
    <div class="info">
      <div class="info-head">
        <span class="info-name" id="vname"></span>
        <span class="badge" id="vbadge"></span>
      </div>
      <p class="info-shape" id="vplace"></p>
      <ul class="facts" id="vfacts"></ul>
    </div>
  </div>
  <div class="scroll-rail" id="rail" aria-hidden="true">
    <div class="scroll-thumb" id="thumb"></div>
  </div>`;
  const stopStyle = mountStyle(app);
  const stopRail = setupRail();
  const stopFs = setupFullscreen(app.querySelector('#viewer'));
  const stopTouch = setupTouchScroll(app.querySelector('#viewer'));
  cleanup = () => {
    stopTouch();
    stopFs();
    stopRail();
    stopStyle();
  };
}

function route() {
  if (cleanup) {
    cleanup();
    cleanup = null;
  }
  // (for the ring on the home page)
  hmMarkSeen(location.hash);
  if (location.hash === '#/eruptions') {
    renderEruptions();
  } else if (location.hash === '#/activity') {
    renderActivity();
  } else if (location.hash === '#/style') {
    renderStyle();
  } else if (location.hash === '#/location') {
    renderLocation();
  } else if (location.hash === '#/terms') {
    renderTerms();
  } else if (location.hash === '#/shapes') {
    cleanup = renderShapesPage(app);
  } else if (location.hash === '#/materials') {
    cleanup = renderMaterialsPage(app);
  } else {
    renderHome();
  }
  window.scrollTo(0, 0);
}

// Going between pages. The home page is always the first page of the app in
// the browser's history, and each page opened after it is one more step on
// (d: how many steps from the home page). So the phone's back button goes
// back page by page to the home page, and on the home page it leaves the
// app. The Home buttons go back to the home page instead of adding it again.
function navDepth() {
  const s = history.state;
  return s && typeof s.d === 'number' ? s.d : 0;
}
function goHome() {
  const d = navDepth();
  if (d > 0) history.go(-d);
  else if (location.hash && location.hash !== '#/') {
    history.replaceState({ d: 0 }, '', '#/');
    route();
  }
}
function goTo(h) {
  if (!h || h === '#/' || h === '#') return goHome();
  if (h === location.hash) return;
  history.pushState({ d: navDepth() + 1 }, '', h);
  route();
}
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target && e.target.closest ? e.target.closest('a[href^="#/"]') : null;
  if (!a) return;
  e.preventDefault();
  goTo(a.getAttribute('href'));
});
// a page opened directly (not from the home page): put the home page before
// it, so back goes to the home page first
if (!history.state || typeof history.state.d !== 'number') {
  const h = location.hash;
  if (h && h !== '#/' && h !== '#') {
    history.replaceState({ d: 0 }, '', '#/');
    history.pushState({ d: 1 }, '', h);
  } else history.replaceState({ d: 0 }, '');
}

window.addEventListener('hashchange', route);
route();

// Offline support: register the service worker, then ask it to cache
// every file this page has already loaded (scripts, styles, icons).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        const urls = [
          location.href.split('#')[0],
          ...performance.getEntriesByType('resource').map((e) => e.name),
        ];
        const target = navigator.serviceWorker.controller || reg.active;
        if (target) target.postMessage({ type: 'cache-urls', urls });
      })
      .catch((err) => console.warn('Offline mode unavailable', err));
  });
}
