// Lessons in which learners plot places by latitude and longitude (typhoon tracks, the Philippine Area of
// Responsibility, earthquakes, countries). The AI writes the lesson's words; everything that can be worked out is worked
// out here: the maps, the plotting a click at a time, which points are inside the PAR, the direction of a storm.
import type { PictureRef } from '../types';
import { diagramPng } from './diagram';
import type { DiagramSpec } from './diagram';
import { PAR, aboutPar, coordText, coordsIn, distinct, fixParAnswer, isCorner, keyOf, latText, lonText, parVerdict, parWords } from './parWords';
import type { ComposedSlide, DemoPoint } from './slides';

export interface Place {
    label: string;
    lat: number;
    lon: number;
    /** Highest wind in km/h, when the table gives it. */
    wind?: number;
    /** Which table of the plan it is in. */
    table?: number;
}

const DIRS = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast', 'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
const DIRS_FIL = ['hilaga', 'hilaga-hilagang-silangan', 'hilagang-silangan', 'silangan-hilagang-silangan', 'silangan', 'silangan-timog-silangan', 'timog-silangan', 'timog-timog-silangan', 'timog', 'timog-timog-kanluran', 'timog-kanluran', 'kanluran-timog-kanluran', 'kanluran', 'kanluran-hilagang-kanluran', 'hilagang-kanluran', 'hilaga-hilagang-kanluran'];
/** The direction from a to b, among 16 compass directions. */
export function directionOf(a: Place, b: Place, fil = false): string {
    const dy = b.lat - a.lat;
    const dx = (b.lon - a.lon) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
    if (!dx && !dy) return fil ? 'hindi gumalaw' : 'did not move';
    const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
    return (fil ? DIRS_FIL : DIRS)[Math.round(((deg + 360) % 360) / 22.5) % 16];
}
/** PAGASA's category for the highest sustained wind in km/h. */
export const stormCategory = (w: number) => (w < 39 ? 'Low pressure area' : w <= 61 ? 'Tropical depression' : w <= 88 ? 'Tropical storm' : w <= 117 ? 'Severe tropical storm' : w <= 184 ? 'Typhoon' : 'Super typhoon');

/** The rows of the plan's tables that give a place's coordinates. */
export function placesInTables(text: string): Place[] {
    const out: Place[] = [];
    let head: string[] = [];
    let table = 0;
    // A saved plan's cells can end with a new line: the row is put together again first.
    text.replace(/\s*\n\s*\|/g, ' |').split('\n').forEach((line) => {
        if (!line.includes(' | ')) {
            table++;
            return;
        }
        const cells = line.replace(/(?:\s*\|)+\s*$/, '').split(' | ').map((x) => x.trim());
        if (cells.some((c) => /\blat/i.test(c)) && cells.some((c) => /\blon/i.test(c)) && !coordsIn(cells.join(', ')).length) {
            head = cells;
            table++;
            return;
        }
        if (cells.length < 2 || cells.length > 8 || cells.some((c) => c.length > 90)) return;
        let lat = NaN;
        let lon = NaN;
        cells.forEach((c, i) => {
            const both = coordsIn(c);
            if (both.length === 1 && i) {
                lat = both[0].lat;
                lon = both[0].lon;
                return;
            }
            const la = /^(\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])$/i.exec(c);
            const lo = /^(\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])$/i.exec(c);
            if (la) lat = Number(la[1]) * (/s/i.test(la[2]) ? -1 : 1);
            else if (lo) lon = Number(lo[1]) * (/w/i.test(lo[2]) ? -1 : 1);
            else if (/^\d{1,3}(?:\.\d+)?\s*°?$/.test(c) && head[i]) {
                if (/\blat/i.test(head[i])) lat = parseFloat(c);
                if (/\blon/i.test(head[i])) lon = parseFloat(c);
            }
        });
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        const wi = cells.findIndex((c, i) => /\d\s*(?:km\/h|kph|kmph)/i.test(c) || (/wind|hangin/i.test(head[i] || '') && /^\d{2,3}$/.test(c)));
        const wind = wi >= 0 ? parseFloat(cells[wi].replace(/^\D+/, '')) : NaN;
        out.push({ label: cells[0], lat, lon, wind: Number.isFinite(wind) ? wind : undefined, table });
    });
    return distinct(out);
}

/** The places written in the slides themselves ("Point A: 5°N, 115°E | Point B: …"). */
function placesInSlides(slides: ComposedSlide[]): Place[] {
    const out: Place[] = [];
    slides.forEach((s) =>
        s.bullets.forEach((b) =>
            b.split(' | ').forEach((t) => {
                const c = coordsIn(t);
                const before = c.length === 1 ? t.slice(0, c[0].at).replace(/[\s:–—(-]+$/, '').trim() : '';
                if (before && before.length <= 40 && before.split(' ').length <= 6) out.push({ label: before, lat: c[0].lat, lon: c[0].lon });
            }),
        ),
    );
    return distinct(out);
}

/** A short name for a place on the map and in the slide's table. */
function shortLabel(l: string): string {
    const pos = /\b(?:position|pos\.?|posisyon)\s*(\d+|[A-Z]\b)/i.exec(l);
    if (pos) return (/posisyon/i.test(l) ? 'Posisyon ' : 'Position ') + pos[1].toUpperCase();
    const loc = /\b(?:location|lokasyon)\s*(\d+|[A-Z])\b/i.exec(l);
    if (loc) return (/lokasyon/i.test(l) ? 'Lokasyon ' : 'Location ') + loc[1].toUpperCase();
    const par = /\b(?:point|punto|corner|sulok)\s*(\d{1,2}|[A-Z])\b/i.exec(l) || /^([A-Z])$/.exec(l.trim());
    if (par) return par[1].toUpperCase();
    return l.length > 22 ? l.slice(0, 21).trim() + '…' : l;
}

/** The map the class works on: the Philippine region when every place is there, otherwise as wide as the places need. */
function mapFor(pts: { lat: number; lon: number }[]): DiagramSpec {
    const within = (a: number, b: number, c: number, d: number) => pts.every((p) => p.lon >= a && p.lon <= b && p.lat >= c && p.lat <= d);
    let box: [number, number, number, number, number] = [105, 145, 0, 30, 5];
    // Places on both sides of the Pacific (the Ring of Fire): a map with the Pacific in the middle, not cut in two.
    if (pts.some((p) => p.lon < -60) && pts.some((p) => p.lon > 90) && !pts.some((p) => p.lon > -60 && p.lon < 60)) box = [60, 300, pts.some((p) => p.lat < -58) ? -90 : -60, 90, 30];
    else if (!within(106, 144, 1, 29)) {
        const lo = Math.min(...pts.map((p) => p.lon));
        const hi = Math.max(...pts.map((p) => p.lon));
        const a = Math.min(...pts.map((p) => p.lat));
        const b = Math.max(...pts.map((p) => p.lat));
        const wide = Math.max(hi - lo, b - a) > 45;
        const st = wide ? (Math.max(hi - lo, (b - a) * 1.5) > 120 ? 30 : 10) : 5;
        const pad = wide ? 10 : 5;
        const fl = (v: number) => Math.floor(v / st) * st;
        const ce = (v: number) => Math.ceil(v / st) * st;
        box = [Math.max(-180, fl(lo - pad)), Math.min(180, ce(hi + pad)), Math.max(-90, fl(a - pad)), Math.min(90, ce(b + pad)), st];
        // A map about 4 wide by 3 high.
        const w = box[1] - box[0];
        while ((box[3] - box[2]) * 1.5 < w && (box[2] > -90 || box[3] < 90)) {
            if (box[2] > -90) box[2] = Math.max(-90, box[2] - st);
            if ((box[3] - box[2]) * 1.5 < w && box[3] < 90) box[3] = Math.min(90, box[3] + st);
        }
    }
    return { kind: 'coordinates', title: '', xLabel: 'Longitude', yLabel: 'Latitude', xMin: box[0], xMax: box[1], xStep: box[4], yMin: box[2], yMax: box[3], yStep: box[4], xUnit: '°E', yUnit: '°N', points: [], shape: [], shapeClosed: false, shapeLabel: '', items: [], big: true };
}

const MAP_ID = 'plot-map';
const allText = (s: ComposedSlide) => [s.title, s.question, s.prompt || '', ...s.bullets, ...(s.reveal || []), ...(s.pairs || []).map((p) => p.q + ' ' + p.a)].join('\n');

/** True when the slides teach plotting places on a latitude and longitude map. */
export function isPlotLesson(slides: { title: string; question: string; bullets: string[] }[]): boolean {
    const t = slides.map((s) => [s.title, s.question, ...s.bullets].join(' ')).join('\n');
    return distinct(coordsIn(t)).length >= 3 && /\bplot|\btrac[ek]|locat|\bmap\b|i-plot|tuntun|mapa/i.test(t);
}

export interface PlotPack {
    slides: ComposedSlide[];
    spec: DiagramSpec;
}

/** The lesson's slides with the real maps in place of the slides that only talk about plotting. Null: not such a lesson. */
export function plotLesson(slides: ComposedSlide[], planText: string, fil: boolean): PlotPack | null {
    if (!isPlotLesson(slides)) return null;
    const say = (en: string, tl: string) => (fil ? tl : en);
    const text = slides.map(allText).join('\n');
    const inSlides = new Set(coordsIn(text).map(keyOf));
    // The data learners plot: the plan's own table, as far as this session's slides use it.
    // A table counts whole, also the rows whose numbers the AI left out of the slides: learners have to plot them too.
    const rowsOf = placesInTables(planText);
    const mine = new Set(rowsOf.map((p) => p.table).filter((t) => rowsOf.filter((p) => p.table === t && inSlides.has(keyOf(p))).length >= 3));
    let data = rowsOf.filter((p) => mine.has(p.table)).slice(0, 12);
    if (data.length < 3) data = placesInSlides(slides.filter((s) => s.kind !== 'title' && !s.pairs && !s.question && distinct(coordsIn(s.bullets.join('\n'))).length >= 3));
    // The slides speak of the plan's table without showing it: the table comes from the plan.
    const tableOnly = rowsOf.length >= 3 && !slides.some((s) => distinct(coordsIn(s.bullets.join('\n'))).length >= 3);
    if (tableOnly) data = rowsOf.slice(0, 12);
    const par = aboutPar(text + '\n' + planText);
    const corners = par ? data.filter(isCorner) : [];
    const storm = data.filter((p) => !(par && isCorner(p)));
    const spec = mapFor([...coordsIn(text), ...data]);
    const pic: PictureRef = { id: MAP_ID, subject: say('Map with latitude and longitude lines', 'Mapa na may mga guhit ng latitude at longitude'), caption: '', source: 'diagram', creator: '', license: '', link: '', width: 1598, height: 1270 };
    const pt = (p: Place, label = ''): DemoPoint => ({ label, x: p.lon < 0 && spec.xMax > 180 ? p.lon + 360 : p.lon, y: p.lat });
    const border = PAR.map((p) => pt(p));
    const map = (base: ComposedSlide, x: Partial<ComposedSlide>): ComposedSlide => ({ kind: 'lesson', phase: base.phase, tag: base.tag, minutes: base.minutes, layout: 'picture', title: '', bullets: [], question: '', notes: base.notes, picture: pic, ...x });
    const note = (...t: string[]) => t.filter(Boolean).join('\n');

    const linesSlide = (b: ComposedSlide, ex: Place) =>
        map(b, {
            title: say('Every place has an address', 'May address ang bawat lugar'),
            demo: { kind: 'lines', spec },
            bullets: [
                say('Latitude lines go across. They tell how far north or south of the equator.', 'Pahalang ang mga guhit ng latitude. Sinasabi nito kung gaano kalayo sa hilaga o timog ng ekwador.'),
                say('Longitude lines go up and down. They tell how far east or west.', 'Patayo ang mga guhit ng longitude. Sinasabi nito kung gaano kalayo sa silangan o kanluran.'),
                say('Write latitude first: ', 'Unahin ang latitude: ') + coordText(ex),
            ],
            bulletAt: [1, 2, 3],
            notes: note(b.notes, say('ASK first: What do the numbers on the side and at the bottom of the map mean?', 'ITANONG muna: Ano ang ibig sabihin ng mga numero sa gilid at sa ibaba ng mapa?'), say('CLICK 1: latitude lines. CLICK 2: longitude lines. CLICK 3: the order.', 'I-CLICK 1: mga guhit ng latitude. 2: mga guhit ng longitude. 3: ang ayos ng pagsulat.')),
        });
    const plotSlide = (b0: ComposedSlide, p: Place, n: number) => {
        // (The general note of a worked example would say the opposite of "watch first".)
        const b = { ...b0, notes: b0.notes.split('\n').filter((t) => !/^(?:Let learners try first|Hayaang subukan muna)/.test(t)).join('\n') };
        const steps = [
            say('Find ' + latText(p.lat) + ' on the side. Go across.', 'Hanapin ang ' + latText(p.lat) + ' sa gilid. Sundan nang pahalang.'),
            say('Find ' + lonText(p.lon) + ' at the bottom. Go up.', 'Hanapin ang ' + lonText(p.lon) + ' sa ibaba. Sundan pataas.'),
            say('Put a dot where the two lines meet.', 'Maglagay ng tuldok kung saan nagtatagpo ang dalawang guhit.'),
        ];
        return n === 0
            ? map(b, { title: say('Watch: plot ', 'Panoorin: i-plot ang ') + coordText(p), demo: { kind: 'plot', spec, point: pt(p, coordText(p)), steps }, bullets: steps, bulletAt: [1, 2, 3], numbered: true, notes: note(b.notes, say('I DO. Do each step slowly and say it aloud. One click for each step.', 'AKO MUNA. Gawin nang dahan-dahan ang bawat hakbang at sabihin nang malakas. Isang click bawat hakbang.')) })
            : map(b, {
                  title: say('You try: ', 'Kayo naman: ') + coordText(p),
                  demo: { kind: 'plot', spec, point: pt(p, coordText(p)), steps },
                  bullets: [say('Plot it on your own map first.', 'I-plot muna ito sa sariling mapa.'), say('Then point to the place on the screen.', 'Pagkatapos, ituro ang lugar sa screen.'), say('Check: is your dot where the two lines meet?', 'Suriin: nasa pinagtagpuan ba ng dalawang guhit ang tuldok mo?')],
                  bulletAt: [0, 0, 3],
                  notes: note(b.notes, say('WE DO. Give learners 1 minute to plot BEFORE you click. Call one learner to point to the place. Then click three times to check.', 'TAYO. Bigyan ng 1 minuto ang mga mag-aaral bago mag-click. Tumawag ng isang magtuturo sa lugar. Saka mag-click nang tatlong beses para suriin.')),
              });
    };
    const used = new Set([...Array.from(inSlides), ...data.map(keyOf)]);
    const free = (lats: number[], lons: number[]): Place | null => {
        for (const lat of lats) for (const lon of lons) if (!used.has(keyOf({ lat, lon })) && lat > spec.yMin && lat < spec.yMax && lon > spec.xMin && lon < spec.xMax) return { label: '', lat, lon };
        return null;
    };
    const grid = (a: number, b: number, st: number) => Array.from({ length: Math.round((b - a) / st) - 1 }, (_, i) => a + st * (i + 1));
    const home = spec.xMin === 105 && spec.yMax === 30;
    const readPoint = home ? free([20, 10, 15], [125, 130, 110]) : free(grid(spec.yMin, spec.yMax, spec.yStep).reverse(), grid(spec.xMin, spec.xMax, spec.xStep).slice(1));
    const readSlide = (b: ComposedSlide, p: Place) =>
        map(b, {
            title: say('What are the coordinates of this point?', 'Ano ang coordinates ng puntong ito?'),
            demo: { kind: 'read', spec, point: pt(p) },
            bullets: [say('Write them in your notebook.', 'Isulat sa inyong kuwaderno.'), say('Answer: ', 'Sagot: ') + coordText(p), say('Latitude comes first. It never goes above 90°.', 'Nauuna ang latitude. Hindi ito lumalampas sa 90°.')],
            bulletAt: [0, 1, 2],
            notes: say('WE DO. Wait until everyone has written an answer. CLICK 1: the answer. CLICK 2: a reminder about the order.', 'TAYO. Hintaying makasulat ang lahat. I-CLICK 1: ang sagot. 2: paalala sa ayos.'),
            minutes: undefined,
        });

    // Positions of one storm, one after the other; not places A to D that have nothing to do with each other.
    const inOrder = storm.some((p) => p.wind) || storm.every((p) => /posi|\bpos\b|\bday\b|hour|time|araw|oras|\d{1,2}[:.]\d\d|\b(?:am|pm|utc)\b|^\W*\d+\W*$/i.test(p.label));
    const moves = inOrder && storm.length >= 2 && /direction|\bpath\b|\btrack|trace|direksiyon|direksyon|landas|tuntun/i.test(text);
    const isStorm = /storm|cyclone|typhoon|bagyo/i.test(text);
    const activity = (b: ComposedSlide, own: string[]) => {
        const rows = data;
        const names = storm.map((p) => shortLabel(p.label));
        // "locations A, B, C and D", "positions 1 and 2", or the places' own names.
        const kinds = new Set(names.map((n) => n.replace(/ \S+$/, '')));
        const same = kinds.size === 1 && names.every((n) => / (?:\d+|[A-Z])$/.test(n));
        const join = (l: string[]) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + (fil ? ' at ' : ' and ') + l[l.length - 1]);
        const them = same ? Array.from(kinds)[0].toLowerCase() + (names.length > 1 && !fil ? 's ' : ' ') + join(names.map((n) => n.replace(/^.* /, ''))) : join(names);
        const first = rows.filter((p) => corners.includes(p)).map((p) => shortLabel(p.label));
        const steps = corners.length >= 4
            ? [
                  say('Plot points ' + first[0] + ' to ' + first[first.length - 1] + ' on your group map.', 'I-plot ang mga puntong ' + first[0] + ' hanggang ' + first[first.length - 1] + ' sa mapa ng pangkat.'),
                  say('Connect them in order with a ruler: ' + first.join(', ') + ', then back to ' + first[0] + '.', 'Pagdugtungin nang sunod-sunod gamit ang ruler: ' + first.join(', ') + ', at pabalik sa ' + first[0] + '.'),
                  ...(storm.length ? [say('Plot ' + them + '. Mark ' + (storm.length > 1 ? 'each' : 'it') + ' with an X.', 'I-plot ang ' + them + '. Markahan ng X.'), say('Write “inside” or “outside” beside each X.', 'Isulat ang “loob” o “labas” sa tabi ng bawat X.')] : []),
              ]
            : moves
              ? [
                    say('Plot each position in order. Write its number beside the dot.', 'I-plot nang sunod-sunod ang bawat posisyon. Isulat ang numero sa tabi ng tuldok.'),
                    say('Connect the dots in order with a ruler.', 'Pagdugtungin ang mga tuldok nang sunod-sunod gamit ang ruler.'),
                    say('Write the direction of each movement beside the line.', 'Isulat ang direksiyon ng bawat paggalaw sa tabi ng guhit.'),
                    ...(storm.some((p) => p.wind) ? [say('Write the storm category beside each dot.', 'Isulat ang kategorya ng bagyo sa tabi ng bawat tuldok.')] : []),
                ]
              : own.filter((t) => !coordsIn(t).length && !/^(?:groups? of|materials?|time|pangkat|kagamitan|oras)\b/i.test(t)).slice(0, 5);
        const winds = rows.some((p) => p.wind);
        const extra = own.filter((t) => /^(?:groups? of|materials?|time|pangkat|kagamitan|oras)\b/i.test(t));
        return {
            ...b,
            layout: 'steps' as const,
            kind: 'lesson' as const,
            title: b.title,
            question: '',
            numbered: true,
            demo: undefined,
            reveal: undefined,
            picture: null,
            bullets: steps.length >= 2 ? steps : [say('Plot each place on your map.', 'I-plot ang bawat lugar sa inyong mapa.'), say('Write its name beside the dot.', 'Isulat ang pangalan nito sa tabi ng tuldok.')],
            table: { headers: [say('Point', 'Punto'), 'Latitude', 'Longitude', ...(winds ? [say('Wind (km/h)', 'Hangin (km/h)')] : [])], rows: rows.map((p) => [(corners.includes(p) ? 'PAR ' : '') + shortLabel(p.label), latText(p.lat), lonText(p.lon), ...(winds ? [p.wind ? String(p.wind) : ''] : [])]), widths: winds ? [0.34, 0.2, 0.22, 0.24] : [0.4, 0.3, 0.3] },
            notes: note(b.notes, ...extra, say('Leave this slide on the screen during the whole activity. Give each group one printed map (the last slide of this file). Walk around and check the first point of every group.', 'Iwanang nakabukas ang slide na ito habang gumagawa. Bigyan ang bawat pangkat ng isang naka-print na mapa (nasa huling slide). Umikot at suriin ang unang punto ng bawat pangkat.'), /\bsample\b/i.test(text + data.map((p) => p.label).join(' ')) ? say('The positions are sample data, not a real storm.', 'Halimbawang datos lamang ang mga posisyon, hindi totoong bagyo.') : ''),
        };
    };
    const after = (b0: ComposedSlide): ComposedSlide[] => {
        const b = { ...b0, notes: '', minutes: undefined };
        const out: ComposedSlide[] = [];
        if (corners.length >= 4) {
            const pts = (corners.length === 6 ? corners : PAR).map((p) => pt(p, shortLabel(p.label) + ': ' + coordText(p)));
            out.push(
                map(b, {
                    title: say('Check your PAR', 'Suriin ang inyong PAR'),
                    demo: { kind: 'border', spec, points: pts },
                    bullets: [say('Say the coordinates before each click.', 'Sabihin ang coordinates bago ang bawat click.'), say('One side is slanted. It does not go straight up.', 'May isang gilid na pahilis. Hindi ito diretsong pataas.'), say('Fix your map if it looks different.', 'Ayusin ang inyong mapa kung iba ang itsura.')],
                    bulletAt: [0, 3, pts.length + 1],
                    notes: say('CHECK. The class says each pair of coordinates BEFORE you click. Most mistakes are on the slanted side. Let groups correct their maps.', 'SURIIN. Sasabihin ng klase ang coordinates BAGO ka mag-click. Karaniwan ang mali sa pahilis na gilid. Ipaayos sa mga pangkat ang kanilang mapa.'),
                }),
            );
        }
        if (par && storm.length) {
            const tricky: Place = { label: '', lat: 18, lon: 116 };
            // The tricky point only beside one or two positions, so its number is not taken for a position of a longer track.
            const list = [...storm.slice(0, 5), ...(used.has(keyOf(tricky)) || storm.length > 2 ? [] : [tricky])];
            out.push(
                map(b, {
                    title: say('Inside or outside the PAR?', 'Nasa loob o labas ng PAR?'),
                    demo: { kind: 'check', spec, border, points: list.map((p) => ({ ...pt(p, coordText(p)), ...parVerdict(p.lat, p.lon, fil), tag: tagOf(p, list) })) },
                    notes: say('For each number: thumbs up for inside, thumbs down for outside. Then click.' + (list.includes(tricky) ? ' The last one is tricky: it is between 115°E and 135°E, but it is west of the slanted side.' : ''), 'Sa bawat numero: thumbs up kung nasa loob, thumbs down kung nasa labas. Saka mag-click.' + (list.includes(tricky) ? ' Mapanlinlang ang huli: nasa pagitan ito ng 115°E at 135°E, pero nasa kanluran ito ng pahilis na gilid.' : '')),
                }),
            );
        }
        if (storm.length >= 3 || (moves && corners.length < 4 && storm.length >= 2)) {
            const t = storm.slice(0, 7);
            const labels = t.map((p, i) => (/\d/.test(shortLabel(p.label)) || p.label.length > 14 ? String(i + 1) : shortLabel(p.label)));
            if (moves) {
                out.push(
                    map(b, {
                        title: say('Check the path', 'Suriin ang landas'),
                        demo: { kind: 'track', spec, points: t.map((p, i) => pt(p, labels[i])) },
                        bullets: t.map((p, i) => (i ? labels[i - 1] + ' → ' + labels[i] + ': ' + directionOf(t[i - 1], p, fil) : say('Start: ', 'Simula: ') + coordText(p)) + (p.wind && isStorm ? (i ? ', ' : ' (') + stormCategory(p.wind).toLowerCase() + (i ? '' : ')') : '')),
                        bulletAt: t.map((_, i) => i),
                        notes: say('Learners say the direction before each click. The directions are worked out from the coordinates.', 'Sasabihin ng mga mag-aaral ang direksiyon bago ang bawat click. Kinuwenta ang mga direksiyon mula sa coordinates.'),
                    }),
                );
            } else if (!par) {
                out.push(
                    map(b, {
                        title: say('Check your map', 'Suriin ang inyong mapa'),
                        demo: { kind: 'points', spec, points: t.map((p) => pt(p, shortLabel(p.label))) },
                        bullets: t.map((p) => shortLabel(p.label) + ': ' + coordText(p)),
                        bulletAt: t.map((_, i) => i + 1),
                        notes: say('Learners say where each point goes before you click.', 'Sasabihin ng mga mag-aaral kung saan ilalagay ang bawat punto bago ka mag-click.'),
                    }),
                );
            }
        }
        return out;
    };

    /** The short name on the map: "B" for Location B, when all have one; else the number in the list. */
    const tagOf = (p: Place, list: Place[]) => {
        const t = list.map((q) => (/ (\d+|[A-Z])$/.exec(shortLabel(q.label)) || [])[1] || '');
        return new Set(t).size === list.length && t.every(Boolean) ? t[list.indexOf(p)] : undefined;
    };
    const out: ComposedSlide[] = [];
    let plots = 0;
    let lines = false;
    let did = false;
    let ruled = false;
    const example: Place = { label: '', lat: 12, lon: 125 };
    const firstPlot = (() => {
        for (const s of slides) {
            const c = distinct(coordsIn([s.title, s.prompt || '', s.question, ...s.bullets].join('\n')));
            if (c.length === 1 && s.kind !== 'title' && !s.pairs) return { label: '', ...c[0] };
        }
        return home ? example : data[0];
    })();
    const isData = (s: ComposedSlide) => !s.pairs && s.kind !== 'title' && (distinct(coordsIn(s.bullets.join('\n'))).length >= 3 || (!!s.table && distinct(coordsIn(s.table.rows.map((r) => r.join(', ')).join('\n'))).length >= 3));
    const GOALS = /^(?:i can|i will|learners|naka|nakik|nai|natu|napa)/im;
    const isWork = (s: ComposedSlide) => s.kind === 'lesson' && !s.question && !GOALS.test(s.bullets.join('\n')) && /\bplot|connect|i-plot|pagdugtung/i.test(s.bullets.join(' ')) && distinct(coordsIn(s.bullets.join('\n'))).length < 2;
    // A plotting step without any practice before the group work gets one worked point and one to try.
    const practice = (b: ComposedSlide) => {
        if (plots || !home) return;
        const b2 = { ...b, notes: '', minutes: undefined };
        if (!lines) {
            out.push(linesSlide(b2, example));
            lines = true;
        }
        if (!used.has(keyOf(example))) out.push(plotSlide(b2, example, plots++));
    };
    for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const t = allText(s);
        const own = distinct(coordsIn([s.title, s.prompt || '', s.question, ...s.bullets].join('\n')));
        if (s.kind === 'title' || s.pairs) {
            // Without a fitting photo, the cover shows the map the class will work on.
            out.push(s.kind === 'title' && !s.picture ? { ...s, picture: pic } : s);
            continue;
        }
        // What latitude and longitude are: shown on the map.
        if (!lines && !s.question && /latitude/i.test(t) && /longitude/i.test(t) && own.length === 0 && (s.layout === 'terms' || /\b(?:lines?|guhit)\b/i.test(t)) && !/^i can\b|^naka|^nakik/im.test(s.bullets.join('\n'))) {
            out.push(linesSlide(s, firstPlot));
            lines = true;
            continue;
        }
        // The data and the instructions of the activity, on one slide that stays on the screen.
        if (!did && data.length >= 3 && (isData(s) || (isWork(s) && ((tableOnly && !own.length && (s.layout === 'steps' || /group|activity|task|gawain|pangkat/i.test(s.title))) || slides.slice(i + 1, i + 3).some(isData))))) {
            const before = plots ? out[out.length - 1] : s;
            practice(s);
            if (plots && readPoint && !out.some((x) => x.demo && x.demo.kind === 'read')) out.push(readSlide(before, readPoint));
            let j = i;
            const ownLines = [...s.bullets];
            let title = s.title;
            let notes = s.notes;
            let home2 = s;
            while (j + 1 < slides.length && ((slides[j + 1].tag === s.tag && isData(slides[j + 1])) || isWork(slides[j + 1]))) {
                j++;
                // The data first, the activity after it (also in the next part of the lesson): one slide, in the activity.
                if (isData(s) && !isWork(s)) {
                    title = slides[j].title;
                    home2 = slides[j];
                }
                ownLines.push(...slides[j].bullets);
                notes = note(notes, slides[j].notes);
            }
            const base = { ...home2, title, notes };
            out.push(activity(base, ownLines), ...after(base));
            did = true;
            i = j;
            continue;
        }
        if (did && isData(s) && s.tag === out[out.length - 1].tag) continue;
        // One point to plot: watch the teacher, then try.
        if (own.length === 1 && plots < 3 && !/inside|outside|loob|labas/i.test(t) && /\bplot|\blocate|\bfind\b|\bmark\b|i-plot|hanapin|tukuyin/i.test(t) && (s.layout === 'answer' || s.layout === 'steps' || s.layout === 'bullets' || s.layout === 'question' || s.layout === 'example')) {
            if (plots && did) {
                out.push(s);
                continue;
            }
            if (!lines) {
                out.push({ ...linesSlide(s, firstPlot), notes: say('CLICK 1: latitude lines. CLICK 2: longitude lines. CLICK 3: the order.', 'I-CLICK 1: mga guhit ng latitude. 2: mga guhit ng longitude. 3: ang ayos.') });
                lines = true;
            }
            const prev = out[out.length - 1];
            const same = prev.demo && prev.demo.kind === 'plot' && prev.demo.point.x === own[0].lon && prev.demo.point.y === own[0].lat;
            if (!same) out.push(plotSlide(s, { label: '', ...own[0] }, plots++));
            continue;
        }
        // Answered by the map itself a slide before or after.
        if (s.reveal && /where do .*(?:lines?|guhit).*(?:meet|cross|intersect)|saan nagta?tagpo/i.test(s.question)) continue;
        if (did && s.reveal && corners.length >= 4 && /inside/i.test(s.question) && /outside/i.test(s.question) && /position|point|posisyon|punto/i.test(s.question) && !own.length) continue;
        // What the PAR is, in words: with the real PAR beside them.
        if (did && par && !ruled && !s.question && !s.reveal && !s.numbered && (s.layout === 'bullets' || s.layout === 'statement') && s.bullets.length >= 1 && s.bullets.length <= 4 && aboutPar(t) && !/homework|takdang|family|assignment/i.test(t)) {
            ruled = true;
            out.push({ ...map(s, { title: s.title, bullets: [
                say('PAGASA watches this area closely for storms.', 'Binabantayan nang mabuti ng PAGASA ang lugar na ito para sa mga bagyo.'),
                say('Six points form its border. One side is slanted.', 'Anim na punto ang bumubuo sa hangganan nito. Pahilis ang isang gilid.'),
                say('It is much bigger than the country. A storm inside it can still be far from land.', 'Mas malaki ito kaysa sa bansa. Maaaring malayo pa sa lupa ang bagyong nasa loob nito.'),
                say('It is not the same as Philippine territory. It is an area for watching the weather.', 'Hindi ito ang teritoryo natin. Lugar ito para sa pagbabantay ng panahon.'),
            ], demo: { kind: 'mark', spec, border, points: [] } }), notes: note(s.notes, ...s.bullets), minutes: s.minutes });
            continue;
        }
        out.push(s);
    }
    // For the teacher to print, after the last slide; they do not show during the lesson.
    const last = out[out.length - 1];
    const page = { phase: last.phase, tag: say('For the teacher', 'Para sa guro'), notes: '' } as ComposedSlide;
    out.push(map(page, { title: say('Map to print: one for each group', 'Mapang ipi-print: isa bawat pangkat'), demo: { kind: 'mark', spec, points: [] }, hidden: true, notes: say('This slide does not show during the lesson. In PowerPoint: File, Print, choose this slide only.', 'Hindi ito lumalabas sa klase. Sa PowerPoint: File, Print, piliin lamang ang slide na ito.') }));
    if (data.length >= 3) out.push(map(page, { title: say('Answer key: the finished map', 'Susi: ang tapos na mapa'), demo: { kind: 'mark', spec, border: corners.length >= 4 ? border : undefined, points: [...corners, ...storm].map((p) => pt(p, shortLabel(p.label).replace(/^(?:Position|Posisyon|Location|Lokasyon) /, ''))) }, hidden: true, notes: say('For the teacher. This slide does not show during the lesson.', 'Para sa guro. Hindi ito lumalabas sa klase.') }));
    return { slides: out.map((s) => (par ? { ...s, title: parWords(s.title), bullets: s.bullets.map(parWords), question: parWords(s.question), reveal: s.reveal && s.reveal.length === 1 ? [fixParAnswer(s.question, parWords(s.reveal[0]), fil)] : s.reveal, pairs: s.pairs && s.pairs.map((p) => ({ q: parWords(p.q), a: fixParAnswer(p.q, parWords(p.a), fil) })) } : s)), spec };
}

/** Draws the lesson's map once and keeps it with the other pictures. */
export async function addPlotMap(pack: PlotPack, pics: Record<string, string>): Promise<void> {
    const d = await diagramPng(pack.spec);
    pics[MAP_ID] = d.dataUrl;
    pack.slides.forEach((s) => {
        if (s.picture && s.picture.id === MAP_ID) s.picture = { ...s.picture, width: d.width, height: d.height };
    });
}
