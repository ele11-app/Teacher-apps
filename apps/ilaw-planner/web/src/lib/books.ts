// A pile of open books seen from above, in warm light (three.js). The loose pages follow the hand: they turn in the
// direction in which the mouse or the finger passes over a book, and settle when it is gone.
import {
    ACESFilmicToneMapping,
    BufferGeometry,
    CanvasTexture,
    Color,
    DirectionalLight,
    DoubleSide,
    Float32BufferAttribute,
    HemisphereLight,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshDepthMaterial,
    MeshStandardMaterial,
    PCFShadowMap,
    PerspectiveCamera,
    PlaneGeometry,
    Quaternion,
    Raycaster,
    RGBADepthPacking,
    Scene,
    SRGBColorSpace,
    Vector2,
    Vector3,
    WebGLRenderer,
    Euler,
    type WebGLProgramParametersWithUniforms,
    Fog,
    Group,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Backdrop } from './backdrop';

const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const HIGH = 10; // The pile is seen 10 units high.
const COLS = 4;
const ROWS = 2;
/** Loose pages in each book: half of them lie on each side. The lowest one of a side comes back on the other side, so a book
 *  never runs out of pages to turn. */
const MANY = 10;
/** How many pages are in the air together. */
const AIR = 1.25;

/** Our own words, so that nothing is copied from a real book. */
const LINES = [
    'The lamp on the teacher’s table was still warm when the first student came in, holding a jar of river water and a question.',
    '“Why does it turn cloudy when I shake it?” she asked, and nobody laughed, because all of them wanted to know.',
    'They wrote what they saw, then what they thought, and left a wide space for what they might learn tomorrow.',
    'Outside, the rain drew small circles on the ground, each one growing until it met another.',
    'Dahan-dahan niyang binuksan ang aklat, at sa unang pahina ay may nakasulat na pangalan ng kanyang lola.',
    'A good question, the old teacher said, is a seed. Do not pull it up every day to see if it is growing.',
    'By noon the whole class had measured the shadow of the flagpole, and by one they no longer agreed about anything.',
    'He read the page twice, and the second time it was about something else.',
    'Ang ilaw sa bintana ay hindi para sa kanya kundi para sa mga darating pa.',
    'She drew the leaf slowly, vein by vein, until the paper seemed to breathe a little.',
    '“Then we were wrong,” the boy said, and for the first time that year he sounded happy about it.',
    'The bell rang, but the chairs did not move; they were in the middle of finding out.',
    'There are nights when the lesson plan is only a promise, and mornings when the class keeps it for you.',
    'On the board someone had written the date, the weather, and the word that nobody could spell yesterday.',
];

/** Eight printed pages on one picture. */
function pages(roll: () => number) {
    const w = 512;
    const h = 768;
    const c = document.createElement('canvas');
    c.width = w * COLS;
    c.height = h * ROWS;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    for (let n = 0; n < COLS * ROWS; n++) {
        const x = (n % COLS) * w + 58;
        const wide = w - 116;
        let y = Math.floor(n / COLS) * h + 56;
        const end = Math.floor(n / COLS) * h + h - 66;
        g.fillStyle = '#1d1812';
        g.textAlign = 'center';
        g.font = 'italic 15px Georgia, "Noto Serif", serif';
        g.fillText(n % 2 ? 'The Lamp in the Window' : 'Ilaw', x + wide / 2, y);
        y += 40;
        if (n === 2 || n === 5) {
            g.font = '30px Georgia, "Noto Serif", serif';
            g.fillText('Chapter ' + (n === 2 ? 'Six' : 'Nine'), x + wide / 2, y + 60);
            y += 130;
        }
        g.textAlign = 'left';
        g.font = '23px Georgia, "Noto Serif", serif';
        while (y < end) {
            // One paragraph: two or three of the sentences, set to the full width.
            const words = Array.from({ length: 2 + Math.floor(roll() * 2) }, () => LINES[Math.floor(roll() * LINES.length)]).join(' ').split(' ');
            let line: string[] = [];
            let first = true;
            const put = (last: boolean) => {
                const from = x + (first ? 30 : 0);
                const room = wide - (first ? 30 : 0);
                const used = line.reduce((a, t) => a + g.measureText(t).width, 0);
                const gap = last || line.length < 2 ? 6 : (room - used) / (line.length - 1);
                let at = from;
                for (const t of line) {
                    g.fillText(t, at, y);
                    at += g.measureText(t).width + gap;
                }
                y += 31;
                first = false;
                line = [];
            };
            for (const t of words) {
                if (y >= end) break;
                if (g.measureText([...line, t].join(' ')).width > wide - (first ? 30 : 0)) put(false);
                line.push(t);
            }
            if (y < end && line.length) put(true);
        }
        g.textAlign = 'center';
        g.font = '15px Georgia, "Noto Serif", serif';
        g.fillText(String(41 + n * 7), x + wide / 2, Math.floor(n / COLS) * h + h - 32);
    }
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return map;
}

/** The cut side of a stack of paper. */
function edges(roll: () => number) {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d')!;
    for (let y = 0; y < 128; y++) {
        const v = 175 + Math.floor(roll() * 80) - (y % 9 === 0 ? 60 : 0);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(0, y, 4, 1);
    }
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    return map;
}

/** A sheet starts at the spine at angle a and turns by c along its width: where it is after the part s (0 to 1). */
const along = (a: number, c: number, s: number, w: number): [number, number] => {
    if (Math.abs(c) < 0.001) c = 0.001;
    return [((Math.sin(a + c * s) - Math.sin(a)) / c) * w, ((Math.cos(a) - Math.cos(a + c * s)) / c) * w];
};

interface Leaf {
    /** 0: lies on the right. 1: lies on the left. */
    p: number;
    v: number;
    /** Its number in the book. */
    n: number;
    beat: number;
}
/** A page in the air. */
interface Flying {
    /** Its number among all loose pages. */
    i: number;
    /** When it leaves its book (seconds after the wind starts). */
    go: number;
    off: boolean;
    /** It stays and drifts when the storm is over; the others are blown away. */
    stays: boolean;
    at: Vector3;
    turn: Quaternion;
    speed: Vector3;
    spin: Vector3;
    /** How deep it drifts, and its own rhythm. */
    lane: number;
    beat: number;
    w: number;
    h: number;
}
interface Book {
    at: Vector3;
    turn: number;
    /** Page width and height, and how steep the stacks leave the spine. */
    w: number;
    h: number;
    rise: number;
    place: Matrix4;
    leaves: Leaf[];
    first: number;
    /** How much the lying pages stand up. */
    fan: number;
    /** The number of the page at which the book is open, and the one it is going to. */
    flow: number;
    aim: number;
    calm: number;
    wind: number;
}

/** From 0 to 1 with a soft start and a soft end. */
const soft = (k: number) => {
    k = Math.min(1, Math.max(0, k));
    return k * k * (3 - 2 * k);
};

export class BookPile implements Backdrop {
    readonly canvas: HTMLCanvasElement;
    readonly rest = 2.4;
    private gl: WebGLRenderer;
    private scene = new Scene();
    private camera = new PerspectiveCamera(26, 1, 1, 60);
    private sun = new DirectionalLight('#fff0d6', 3.9);
    private books: Book[] = [];
    private loose!: InstancedMesh;
    private bend!: InstancedBufferAttribute;
    private ray = new Raycaster();
    private spot: Vector2 | null = null;
    private was: Vector2 | null = null;
    private then = 0;
    private left = 0;
    private turn = 0;
    private showing: Book[] = [];
    private junk: { dispose(): void }[] = [];
    private pile = new Group();
    private flying: Flying[] = [];
    /** Seconds since the wind came; below 0: the pile lies still. */
    private wind = -1;
    /** How far the flutter of the pages in the air has come. Counted step by step, so that it can slow down without a jump. */
    private beat = 0;
    private aspect = 1;
    private readonly wood = new Color('#33261a');
    private readonly sky = new Color('#fcfaf5');
    /** Light from the room. The paper keeps its color from the books to the air; only what lies behind the pages turns white.
     *  In the air some light also comes from below, or the pages would be brown on the side that is turned away. */
    private readonly ground = new HemisphereLight('#f1eee8', '#d3b993', 1.9);
    private readonly table = new Color('#d3b993');
    private readonly below = new Color('#efe6d6');
    private readonly haze = new Fog('#33261a', 60, 90);

    constructor(phone: boolean) {
        this.gl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        this.canvas = this.gl.domElement;
        this.gl.toneMapping = ACESFilmicToneMapping;
        this.gl.toneMappingExposure = 0.92;
        this.gl.shadowMap.enabled = true;
        this.gl.shadowMap.type = PCFShadowMap;
        this.scene.background = this.wood.clone();
        this.scene.fog = this.haze;
        this.scene.add(this.pile);
        this.camera.position.set(0, 0, HIGH / 2 / Math.tan((13 * Math.PI) / 180));
        this.sun.castShadow = true;
        const s = this.sun.shadow;
        s.mapSize.set(phone ? 768 : 1536, phone ? 768 : 1536);
        Object.assign(s.camera, phone ? { left: -6, right: 6, top: 8, bottom: -8, near: 1, far: 40 } : { left: -13, right: 13, top: 9, bottom: -9, near: 1, far: 40 });
        s.radius = 2.5;
        s.bias = -0.0006;
        s.normalBias = 0.045;
        this.scene.add(this.sun, this.ground);
        this.build(phone);
    }

    private build(phone: boolean) {
        const roll = dice(phone ? 34 : 77);
        const between = (a: number, b: number) => a + roll() * (b - a);
        const page = phone ? 1.14 : 1.55;
        const wide = phone ? 5.4 : 19.5;
        const tall = 11.5;
        const step = page * 1.72;
        // Four layers: the lower two cover the table, the higher ones lie here and there on top.
        const spots: { x: number; y: number; z: number }[] = [];
        [1, 1, 0.62, 0.42].forEach((full, layer) => {
            const off = layer * step * 0.45;
            for (let y = -tall / 2, row = 0; y <= tall / 2 + step / 2; y += step, row++)
                for (let x = -wide / 2 - off + (row % 2) * step * 0.6; x <= wide / 2 + step; x += step * 1.18) {
                    if (roll() > full) continue;
                    const spot = { x: x + between(-0.3, 0.3) * step, y: y + between(-0.28, 0.28) * step, z: (layer - 1) * 0.86 };
                    if (layer > 1 && spots.some((o) => o.z === spot.z && Math.hypot(o.x - spot.x, o.y - spot.y) < page * 1.75)) continue;
                    spots.push(spot);
                }
        });
        const paper = ['#f6e8c8', '#f1dcb0', '#fbf3e0', '#e9cf98', '#f8edd2', '#f3efe4'].map((c) => new Color(c));
        const tops: BufferGeometry[] = [];
        const sides: BufferGeometry[] = [];
        const tints: Color[] = [];
        let count = 0;
        for (const spot of spots) {
            const w = page * between(0.92, 1.1);
            const h = w * between(1.42, 1.55);
            const rise = between(0.62, 0.98);
            const turn = between(0, Math.PI * 2);
            const place = new Matrix4().compose(new Vector3(spot.x, spot.y, spot.z), new Quaternion().setFromEuler(new Euler(between(-0.07, 0.07), between(-0.07, 0.07), turn)), new Vector3(1, 1, 1));
            const tint = paper[Math.floor(roll() * paper.length)].clone();
            // The upper part of the pile lies in warmer light.
            tint.lerp(new Color('#f0d29a'), Math.max(0, spot.y / tall) * 0.55);
            for (const side of [1, -1]) {
                const { top, body } = this.stack(side, w, h, rise * between(0.8, 1), Math.floor(roll() * COLS * ROWS), tint);
                tops.push(top.applyMatrix4(place));
                sides.push(body.applyMatrix4(place));
            }
            // Only a book with nothing on top of it has pages that can turn.
            const free = !spots.some((o) => o.z > spot.z && Math.hypot(o.x - spot.x, o.y - spot.y) < page * 1.5);
            if (!free) continue;
            // In some books the pages stand in a fan, in others they lie almost flat.
            const fan = roll() < 0.3 ? between(0.2, 0.32) : between(0.015, 0.07);
            const book: Book = {
                at: new Vector3(spot.x, spot.y, spot.z),
                turn,
                w,
                h,
                rise,
                place,
                first: count,
                fan,
                flow: 0,
                aim: 0,
                calm: 0,
                wind: 0,
leaves: Array.from({ length: MANY }, (_, i) => ({ p: i < MANY / 2 ? 0.98 : 0.02, v: 0, n: i - MANY / 2, beat: roll() * 6.28 })),
            };
            count += MANY;
            this.books.push(book);
            book.leaves.forEach(() => tints.push(tint));
        }

        const print = pages(roll);
        const cut = edges(roll);
        const top = new MeshStandardMaterial({ map: print, vertexColors: true, roughness: 0.92, side: DoubleSide });
        const body = new MeshStandardMaterial({ map: cut, vertexColors: true, roughness: 0.95, side: DoubleSide });
        for (const [list, skin] of [[tops, top], [sides, body]] as const) {
            const all = mergeGeometries(list as BufferGeometry[])!;
            list.forEach((g) => g.dispose());
            const m = new Mesh(all, skin);
            m.castShadow = m.receiveShadow = true;
            this.pile.add(m);
            this.junk.push(all);
        }

        // All loose pages are one mesh; each has its own bend.
        const sheet = new PlaneGeometry(1, 1, 14, 1).translate(0.5, 0, 0);
        this.bend = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
        const face = new InstancedBufferAttribute(new Float32Array(count * 2), 2);
        for (let i = 0; i < count; i++) face.setXY(i, Math.floor(roll() * COLS * ROWS), Math.floor(roll() * COLS * ROWS));
        sheet.setAttribute('bend', this.bend);
        sheet.setAttribute('face', face);
        const curl = (s: WebGLProgramParametersWithUniforms) => {
            // bend: angle at the spine, turn along the width, width, height
            s.vertexShader = s.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 bend;\nattribute vec2 face;\nflat varying vec2 vFace;\nvarying vec2 vSheet;')
                .replace('#include <beginnormal_vertex>', 'float bc = abs(bend.y) < .001 ? .001 : bend.y;\nfloat ba = bend.x + bc * position.x;\nvec3 objectNormal = vec3(-sin(ba), 0., cos(ba));')
                .replace(
                    '#include <begin_vertex>',
                    'float cc = abs(bend.y) < .001 ? .001 : bend.y;\nfloat ca = bend.x + cc * position.x;\nvec3 transformed = vec3((sin(ca) - sin(bend.x)) / cc * bend.z, position.y * bend.w, (cos(bend.x) - cos(ca)) / cc * bend.z + .1);\nvFace = face;\nvSheet = uv;',
                );
        };
        const leaf = new MeshStandardMaterial({ map: print, roughness: 0.92, side: DoubleSide });
        leaf.onBeforeCompile = (s) => {
            curl(s);
            s.fragmentShader = s.fragmentShader
                .replace('#include <common>', '#include <common>\nflat varying vec2 vFace;\nvarying vec2 vSheet;')
                .replace(
                    '#include <map_fragment>',
                    `vec2 su = gl_FrontFacing ? vSheet : vec2(1. - vSheet.x, vSheet.y);
float fn = gl_FrontFacing ? vFace.x : vFace.y;
vec2 cell = vec2(mod(fn, ${COLS}.), floor(fn / ${COLS}.));
vec2 at = vec2((cell.x + su.x) / ${COLS}., 1. - (cell.y + 1. - su.y) / ${ROWS}.);
diffuseColor *= textureGrad(map, at, dFdx(vSheet) / vec2(${COLS}., ${ROWS}.), dFdy(vSheet) / vec2(${COLS}., ${ROWS}.));`,
                );
        };
        const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
        depth.onBeforeCompile = curl;
        this.loose = new InstancedMesh(sheet, leaf, count);
        this.loose.customDepthMaterial = depth;
        this.loose.castShadow = this.loose.receiveShadow = true;
        this.loose.frustumCulled = false;
        for (const b of this.books) b.leaves.forEach((_, i) => this.loose.setMatrixAt(b.first + i, b.place));
        tints.forEach((c, i) => this.loose.setColorAt(i, c));
        this.scene.add(this.loose);
        this.junk.push(sheet, leaf, depth, top, body, print, cut, this.loose);

        // How each loose page will fly. Every few pages, one stays in the air for good.
        const keep = Math.max(1, Math.floor(count / (phone ? 26 : 54)));
        this.books.forEach((b) =>
            b.leaves.forEach((l, k) => {
                const i = b.first + k;
                this.flying.push({
                    i,
                    // The wind comes from the left; the upper pages of a book go first.
                    go: 0.3 + ((b.at.x + wide / 2) / wide) * 0.75 + (Math.abs(l.n + 0.5) / MANY) * 0.9 + roll() * 0.3,
                    off: false,
                    stays: i % keep === 0,
                    at: new Vector3(),
                    turn: new Quaternion(),
                    speed: new Vector3(),
                    spin: new Vector3(between(-1, 1), between(-1, 1), between(-0.6, 0.6)),
                    lane: -11 + 11.5 * roll() ** 0.8,
                    beat: roll() * 6.28,
                    w: b.w,
                    h: b.h,
                });
            }),
        );
    }

    /** One half of an open book: the printed top and the paper edges around it. */
    private stack(side: number, w: number, h: number, rise: number, page: number, tint: Color) {
        const n = 12;
        const a = rise;
        const c = -(rise + 0.1);
        const curve = Array.from({ length: n + 1 }, (_, i) => {
            const [x, z] = along(a, c, i / n, w);
            return [x * side, z + 0.09, i / n] as const;
        });
        const make = (pos: number[], uv: number[], flip: boolean) => {
            const g = new BufferGeometry();
            g.setAttribute('position', new Float32BufferAttribute(pos, 3));
            g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
            const quads = pos.length / 12;
            const index: number[] = [];
            for (let q = 0; q < quads; q++) {
                const k = q * 4;
                index.push(...(flip ? [k, k + 2, k + 1, k + 1, k + 2, k + 3] : [k, k + 1, k + 2, k + 1, k + 3, k + 2]));
            }
            g.setIndex(index);
            g.computeVertexNormals();
            const tone = new Float32Array((pos.length / 3) * 3);
            for (let i = 0; i < tone.length; i += 3) tone.set([tint.r, tint.g, tint.b], i);
            g.setAttribute('color', new Float32BufferAttribute(tone, 3));
            return g;
        };
        const cx = page % COLS;
        const cy = Math.floor(page / COLS);
        const pos: number[] = [];
        const uv: number[] = [];
        const ePos: number[] = [];
        const eUv: number[] = [];
        for (let i = 0; i < n; i++) {
            const [x0, z0, s0] = curve[i];
            const [x1, z1, s1] = curve[i + 1];
            pos.push(x0, -h / 2, z0, x1, -h / 2, z1, x0, h / 2, z0, x1, h / 2, z1);
            for (const [s, v] of [[s0, 0], [s1, 0], [s0, 1], [s1, 1]]) uv.push((cx + (side > 0 ? s : 1 - s)) / COLS, 1 - (cy + 1 - v) / ROWS);
            for (const y of [-h / 2, h / 2]) {
                ePos.push(x0, y, 0, x1, y, 0, x0, y, z0, x1, y, z1);
                eUv.push(0, 0, 1, 0, 0, 1, 1, 1);
            }
        }
        const [xe, ze] = curve[n];
        ePos.push(xe + side * 0.03, -h / 2, 0, xe + side * 0.03, h / 2, 0, xe, -h / 2, ze, xe, h / 2, ze);
        eUv.push(0, 0, 1, 0, 0, 1, 1, 1);
        const top = make(pos, uv, side < 0);
        // The quads share no corners, so smooth the light over the curve by hand.
        const nor = top.getAttribute('normal');
        for (let i = 0; i < n; i++)
            [i, i + 1, i, i + 1].forEach((k, q) => {
                const t = a + c * (k / n);
                nor.setXYZ(i * 4 + q, -Math.sin(t) * side, 0, Math.cos(t));
            });
        return { top, body: make(ePos, eUv, false) };
    }

    size(w: number, h: number, dots: number) {
        this.gl.setPixelRatio(dots);
        this.gl.setSize(w, h, false);
        this.camera.aspect = this.aspect = w / h;
        this.camera.updateProjectionMatrix();
        const half = (HIGH / 2) * this.camera.aspect;
        this.showing = this.books.filter((b) => Math.abs(b.at.x) < half - 0.2 && Math.abs(b.at.y) < HIGH / 2 - 0.2);
    }

    hand(at: { x: number; y: number } | null) {
        if (!at) return void (this.spot = this.was = null);
        this.ray.setFromCamera(new Vector2(at.x * 2 - 1, 1 - at.y * 2), this.camera);
        const { origin: o, direction: d } = this.ray.ray;
        const k = (1.1 - o.z) / d.z;
        const to = new Vector2(o.x + d.x * k, o.y + d.y * k);
        this.was = this.spot || to;
        this.spot = to;
        const go = to.clone().sub(this.was);
        const far = go.length();
        if (far < 0.0005) return;
        if (this.wind >= 0) {
            // In the air: the hand pushes the pages near it along its way.
            for (const f of this.flying) {
                if (!f.off) continue;
                const deep = this.camera.position.z / (this.camera.position.z - f.at.z);
                const near = Math.exp(-((f.at.x * deep - to.x) ** 2 + (f.at.y * deep - to.y) ** 2) / 3.2);
                if (near < 0.03) continue;
                f.speed.x += go.x * near * 2.4;
                f.speed.y += go.y * near * 2.4;
                f.spin.x += go.y * near * 0.9;
                f.spin.y -= go.x * near * 0.9;
            }
            return;
        }
        for (const b of this.books) {
            // The middle of the way that was gone, seen from the book.
            const mx = (to.x + this.was.x) / 2 - b.at.x;
            const my = (to.y + this.was.y) / 2 - b.at.y;
            const cos = Math.cos(b.turn);
            const sin = Math.sin(b.turn);
            const x = mx * cos + my * sin;
            const y = -mx * sin + my * cos;
            if (Math.abs(x) > b.w * 1.05 + far / 2 || Math.abs(y) > b.h * 0.6 + far / 2) continue;
            // The side to which the hand goes, seen from the book; unless it goes along the spine, all of its speed counts.
            const side = go.x * cos + go.y * sin;
            const across = Math.abs(side) > far * 0.22 ? Math.sign(side) * far : side;
            // To the right: the pages turn to the right. To the left: to the left.
            b.aim = Math.min(b.flow + 4, Math.max(b.flow - 4, b.aim - (across / b.w) * 3.2));
            b.calm = 0;
            b.wind = Math.min(1, b.wind + far * 0.7);
        }
    }

    stir() {
        if (this.wind >= 0) {
            // A breath of wind.
            for (const f of this.flying) if (f.off) f.speed.x += 0.5 + 0.5 * Math.sin(f.beat * 7 + this.turn);
            this.turn++;
            return { x: 0.5 + 0.3 * Math.sin(this.turn * 2.1), y: 0.5 + 0.3 * Math.cos(this.turn * 1.3) };
        }
        const list = this.showing.length ? this.showing : this.books;
        const b = list[(this.turn++ * 5 + 2) % list.length];
        b.aim = Math.round(b.aim) + (this.turn % 2 ? 3 : -3);
        b.calm = 0;
        b.wind = 0.7;
        const p = b.at.clone().project(this.camera);
        return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
    }

    private flow(dt: number, t: number) {
        for (const b of this.books) {
            // When the hand rests or is gone, no page stays in the air.
            b.calm += dt;
            if (b.calm > 0.18) b.aim += (Math.round(b.aim) - b.aim) * Math.min(1, 5 * dt);
            b.flow += (b.aim - b.flow) * Math.min(1, 5 * dt);
            b.wind *= 1 - 1.4 * dt;
            const lie = (rank: number) => 0.012 + b.fan * Math.max(0, 1 - Math.max(0, rank) / (MANY / 2 - 1.4)) ** 1.2;
            for (const l of b.leaves) {
                const past = b.flow - l.n - 0.5;
                if (past > MANY / 2) {
                    l.n += MANY;
                    l.p = 0.012;
                    l.v = 0;
                } else if (past < -MANY / 2) {
                    l.n -= MANY;
                    l.p = 0.988;
                    l.v = 0;
                }
                const at = b.flow - l.n - 0.5;
                let k = Math.min(1, Math.max(0, at / AIR + 0.5));
                k = k * k * (3 - 2 * k);
                const right = lie(-at - 0.5);
                const left = 1 - lie(at - 0.5);
                const breeze = Math.sin(t * 1.1 + l.beat * 0.4 + b.at.x) * 0.008 + Math.sin(t * 7 + l.beat) * 0.028 * b.wind;
                const aim = right + (left - right) * k + breeze * (0.4 + 2.4 * Math.min(b.fan, 0.4) * (1 - Math.abs(at) / MANY));
                l.v += ((aim - l.p) * 48 - l.v * 9.5) * dt;
                l.p = Math.min(0.995, Math.max(0.005, l.p + l.v * dt));
            }
        }
    }

    /** The wind takes the pages out of the books. `at once`: they are already drifting. */
    blow(atOnce = false) {
        if (this.wind >= 0) return;
        this.wind = 0;
        this.hand(null);
        for (const b of this.books) b.wind = 1.6;
        if (!atOnce) return;
        this.wind = 60;
        this.pile.visible = false;
        this.shade(0);
        const half = (HIGH / 2) * this.camera.aspect;
        for (const f of this.flying) {
            f.off = true;
            if (!f.stays) continue;
            const room = (this.camera.position.z - f.lane) / this.camera.position.z;
            f.at.set(Math.sin(f.beat * 13.7) * (half + 1) * room, Math.sin(f.beat * 29.3) * (HIGH / 2 + 1) * room, f.lane);
            f.turn.setFromEuler(new Euler(Math.sin(f.beat * 3) * 0.8, Math.cos(f.beat * 5) * 0.8, f.beat));
        }
    }

    get flown() {
        return this.wind >= 0;
    }

    /** All pages are back in their books, which lie on the table again. */
    land() {
        this.wind = -1;
        this.pile.visible = true;
        this.pile.position.z = 0;
        this.shade(1);
        (this.scene.background as Color).copy(this.wood);
        this.haze.color.copy(this.wood);
        this.haze.near = 60;
        this.haze.far = 90;
        this.ground.groundColor.copy(this.table);
        this.ground.intensity = 1.9;
        for (const b of this.books) {
            b.wind = 0;
            b.leaves.forEach((_, k) => {
                const f = this.flying[b.first + k];
                f.off = false;
                f.speed.set(0, 0, 0);
                this.loose.setMatrixAt(f.i, b.place);
            });
        }
        this.loose.instanceMatrix.needsUpdate = true;
    }

    /** One step of the pages in the air. */
    private fly(dt: number, t: number) {
        this.wind += dt;
        // From storm (0) to drifting (1).
        const drift = soft((this.wind - 1.7) / 2.4);
        this.beat += (6.5 - 5.3 * drift) * dt;
        const half = (HIGH / 2) * this.aspect;
        const eye = this.camera.position.z;
        const spin = new Quaternion();
        for (const f of this.flying) {
            if (!f.off || f.at.x > 900) continue;
            // The storm goes on for the pages that do not stay, until the last one is out of sight.
            const calm = f.stays ? drift : 0;
            const haste = f.stays ? 0 : Math.max(0, this.wind - 1.8) * 3.6;
            const swirl = Math.sin(f.at.y * 0.55 + t * 1.3 + f.beat) * 2.6;
            const lift = Math.cos(f.at.x * 0.45 - t * 1.1 + f.beat * 2) * 3 + 0.8;
            const wx = (6.2 + haste + swirl) * (1 - calm) + (0.34 + 0.22 * Math.sin(f.beat * 9) + 0.12 * Math.sin(t * 0.4 + f.beat)) * calm;
            const wy = lift * (1 - calm) + (Math.sin(t * 0.35 + f.beat * 3) * 0.28 - 0.05) * calm;
            const wz = ((f.stays ? f.lane : 5) - f.at.z) * (f.stays ? 0.4 + 0.5 * calm : 0.5);
            const pull = (2.2 + 0.4 * f.beat) * (1 - calm) + 0.9 * calm;
            f.speed.x += (wx - f.speed.x) * pull * dt;
            f.speed.y += (wy - f.speed.y) * pull * dt;
            f.speed.z += (wz - f.speed.z) * pull * dt;
            f.at.addScaledVector(f.speed, dt);
            const rate = 3.4 * (1 - calm) + 0.32 * calm;
            const gone = Math.hypot(f.spin.x, f.spin.y, f.spin.z);
            if (gone > 1.2) f.spin.multiplyScalar(1 - 1.1 * dt);
            spin.set(f.spin.x * rate * dt * 0.5, f.spin.y * rate * dt * 0.5, f.spin.z * rate * dt * 0.5, 1).normalize();
            f.turn.premultiply(spin);
            // Out on one side, back in on the other.
            const room = (eye - f.at.z) / eye;
            const wide = (half + 1.6) * room;
            const tall = (HIGH / 2 + 1.6) * room;
            if (f.at.x > wide) f.stays ? (f.at.x = -wide) : f.at.setX(999);
            else if (f.at.x < -wide) f.at.x = wide;
            if (Math.abs(f.at.y) <= tall || f.at.x > 900) continue;
            if (f.stays) f.at.y = f.at.y > 0 ? -tall : tall;
            else f.at.setX(999);
        }
    }

    /** Puts the pages in the air where they are now, and takes the others out of their books when it is their time. */
    private float() {
        const calm = soft((this.wind - 1.7) / 2.4);
        // The books sink away into the light.
        const sink = Math.min(1, Math.max(0, (this.wind - 0.9) / 1.9));
        this.pile.position.z = -17 * sink * sink * (1.6 - 0.6 * sink);
        this.pile.visible = sink < 1;
        this.shade(soft((3.4 - this.wind) / 2));
        const light = soft((this.wind - 0.4) / 2.3);
        (this.scene.background as Color).copy(this.wood).lerp(this.sky, light);
        const up = soft(this.wind / 1.8);
        this.ground.groundColor.copy(this.table).lerp(this.below, up);
        this.ground.intensity = 1.9 + 0.65 * up;
        this.haze.color.copy(this.scene.background as Color);
        this.haze.near = 60 + (23.6 - 60) * light;
        this.haze.far = 90 + (37 - 90) * light;
        const m = new Matrix4();
        const off = new Matrix4();
        const one = new Vector3(1, 1, 1);
        const none = new Vector3(0, 0, 0);
        const place = new Matrix4();
        const at = new Vector3();
        const q = new Quaternion();
        const size = new Vector3();
        this.books.forEach((b) =>
            b.leaves.forEach((_, k) => {
                const f = this.flying[b.first + k];
                if (f.off) return;
                if (this.wind < f.go) {
                    if (sink > 0) this.loose.setMatrixAt(f.i, place.makeTranslation(0, 0, this.pile.position.z).multiply(b.place));
                    return;
                }
                // It leaves from exactly where it is now.
                const a = this.bend.getX(f.i);
                const c = this.bend.getY(f.i);
                const [x, z] = along(a, c, 0.5, f.w);
                b.place.decompose(at, q, size);
                f.at.set(x, 0, z + 0.1).applyQuaternion(q).add(at);
                f.at.z += this.pile.position.z;
                f.turn.copy(q).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -(a + c / 2)));
                f.speed.set(0.9, 0.4, 3.2);
                f.off = true;
            }),
        );
        for (const f of this.flying) {
            if (!f.off) continue;
            const seen = f.at.x < 900;
            const c = Math.sin(this.beat + f.beat) * (0.75 - 0.3 * calm) + 0.35 * Math.sin(f.beat * 4);
            const [cx, cz] = along(-c / 2, c, 0.5, f.w);
            this.bend.setXYZW(f.i, -c / 2, c, f.w * 0.995, f.h * 0.99);
            m.compose(f.at, f.turn, seen ? one : none).multiply(off.makeTranslation(-cx, 0, -cz - 0.1));
            this.loose.setMatrixAt(f.i, m);
        }
        this.loose.instanceMatrix.needsUpdate = true;
    }

    render(t: number, swayX: number, swayY: number) {
        const dt = 1 / 120;
        this.left = Math.min(0.1, this.left + Math.max(0, t - this.then));
        this.then = t;
        for (; this.left >= dt; this.left -= dt) {
            if (this.wind < 3) this.flow(dt, t);
            if (this.wind >= 0) this.fly(dt, t);
        }
        for (const b of this.books)
            b.leaves.forEach((l, i) => {
                if (this.flying[b.first + i].off) return;
                // Higher pages lie a little above the lower ones.
                const deep = Math.min(MANY / 2, Math.abs(b.flow - l.n - 0.5));
                // Lying pages follow the curve of the stack; a standing one is straight; a moving one trails behind.
                const up = b.rise + 0.025 + 0.013 * (MANY / 2 - deep);
                const a = up + (Math.PI - 2 * up) * l.p;
                const flat = 1 - 2 * l.p;
                const c = -(b.rise + 0.1) * flat * (0.45 + 0.55 * Math.abs(flat)) - l.v * 0.26;
                this.bend.setXYZW(b.first + i, a, c, b.w * 0.995, b.h * 0.99);
            });
        if (this.wind >= 0) this.float();
        this.bend.needsUpdate = true;
        this.sun.position.set(-7 + Math.sin(t * 0.17) * 1.2 + swayX * 2, 8, 11);
        this.camera.position.x = swayX * 0.6;
        this.camera.position.y = -swayY * 0.45;
        this.camera.lookAt(0, 0, 0);
        this.gl.render(this.scene, this.camera);
    }

    lighter() {
        this.dim = true;
        this.shade(0);
    }

    private dim = false;
    /** Shadows fade by a number. Switching them off would make the graphics card build everything again, a visible stop. */
    private shade(k: number) {
        if (this.dim) k = 0;
        this.sun.shadow.intensity = k;
        this.gl.shadowMap.autoUpdate = k > 0;
    }

    dispose() {
        this.junk.forEach((j) => j.dispose());
        this.gl.dispose();
        this.gl.forceContextLoss();
    }
}
