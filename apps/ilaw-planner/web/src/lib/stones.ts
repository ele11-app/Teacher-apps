// The dark stone fragments behind the login: real 3D pieces (three.js) that float like pieces on water. A slow swell runs
// under them; a finger, the mouse or a press pushes them in, they pass the push on to their neighbors, and bob back up.
import { Delaunay } from 'd3-delaunay';
import gsap from 'gsap';
import {
    BoxGeometry,
    Color,
    DirectionalLight,
    ExtrudeGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PCFShadowMap,
    PerspectiveCamera,
    PlaneGeometry,
    PMREMGenerator,
    Raycaster,
    Scene,
    Shape,
    Vector2,
    WebGLRenderer,
    ACESFilmicToneMapping,
} from 'three';

import type { Backdrop } from './backdrop';

interface Stone {
    mesh: Mesh;
    x: number;
    y: number;
    /** How far out it rests, and how it leans at rest. */
    rest: number;
    leanX: number;
    leanY: number;
    /** How far it is pushed in (below 0) or bobs out, and how fast it moves. */
    z: number;
    v: number;
    /** Its height now, swell included. */
    h: number;
    near: Stone[];
}

/** The same numbers each time, so that the wall always looks the same. */
const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** A place where the wall is pushed: the mouse, a finger, or a press that comes by itself. */
interface Push {
    x: number;
    y: number;
    /** 0: not at all. 1: as deep as it goes. */
    k: number;
    reach: number;
}

const DEEP = 3;
const STEP = 1 / 120;
const HIGH = 10; // The wall is seen 10 units high.

export class StoneWall implements Backdrop {
    readonly canvas: HTMLCanvasElement;
    private gl: WebGLRenderer;
    private scene = new Scene();
    private camera = new PerspectiveCamera(26, 1, 1, 60);
    private lamp = new DirectionalLight('#ffffff', 5.4);
    private stones: Stone[] = [];
    private ray = new Raycaster();
    private then = 0;
    private left = 0;
    readonly rest = 3.2;
    private own: Push;
    private touch: Push;
    private pushes: Push[];
    private here = false;
    private turn = 0;
    private spots: number[][];
    private floor = new Mesh(new PlaneGeometry(80, 80), new MeshBasicMaterial({ visible: false }));

    constructor(phone: boolean) {
        const reach = phone ? 1.5 : 1.9;
        this.own = { x: 0, y: 0, k: 0, reach: reach * 1.1 };
        this.touch = { x: 0, y: 0, k: 0, reach };
        this.pushes = [this.own, this.touch];
        // Mostly at the edges, where they can be seen.
        this.spots = [[0.2, 0.08], [0.85, 0.93], [0.8, 0.1], [0.15, 0.9], [0.5, 0.5]];
        this.gl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        this.canvas = this.gl.domElement;
        this.gl.toneMapping = ACESFilmicToneMapping;
        this.gl.shadowMap.enabled = true;
        this.gl.shadowMap.type = PCFShadowMap;
        this.scene.background = new Color('#020202');
        this.scene.environment = this.studio();
        this.camera.position.set(0, 0, HIGH / 2 / Math.tan((13 * Math.PI) / 180));
        this.lamp.position.set(-7, 9, 9);
        this.lamp.castShadow = true;
        const s = this.lamp.shadow;
        s.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
        Object.assign(s.camera, { left: -13, right: 13, top: 9, bottom: -9, near: 1, far: 34 });
        s.radius = 3;
        s.bias = -0.0008;
        s.normalBias = 0.03;
        this.scene.add(this.lamp, this.floor);
        this.build(phone);
    }

    /** What the stones reflect: a dark room with a few soft lamps. Turning it makes the light slide over them. */
    private studio() {
        const room = new Scene();
        room.background = new Color('#040404');
        const lamp = (power: number, w: number, h: number, x: number, y: number, z: number) => {
            const m = new Mesh(new BoxGeometry(w, h, 0.1), new MeshBasicMaterial({ color: new Color(power, power, power) }));
            m.position.set(x, y, z);
            m.lookAt(0, 0, 0);
            room.add(m);
        };
        lamp(30, 5, 1.2, -5, 7, 5);
        lamp(16, 1, 7, 8, 2, 3);
        lamp(9, 7, 0.8, 3, -8, 3);
        // Large and soft, near the viewer: the flat tops catch it one after the other as they lean.
        lamp(1.5, 5, 5, -4, 4, 10);
        lamp(0.9, 3, 6, 6, -2, 10);
        const maker = new PMREMGenerator(this.gl);
        const map = maker.fromScene(room, 0.02).texture;
        maker.dispose();
        return map;
    }

    private build(phone: boolean) {
        const roll = dice(phone ? 11 : 29);
        const wide = phone ? 8 : 25;
        const tall = phone ? 13 : 13;
        const step = phone ? 1.9 : 2.5;
        const seeds: [number, number][] = [];
        for (let y = -tall / 2, row = 0; y <= tall / 2; y += step * 0.88, row++)
            for (let x = -wide / 2 + (row % 2 ? step / 2 : 0); x <= wide / 2; x += step) seeds.push([x + (roll() - 0.5) * step * 0.85, y + (roll() - 0.5) * step * 0.8]);
        const net = Delaunay.from(seeds);
        const made: (Stone | undefined)[] = [];
        const cells = net.voronoi([-wide / 2 - 2, -tall / 2 - 2, wide / 2 + 2, tall / 2 + 2]);
        const skins = ['#272727', '#313131', '#1d1d1d', '#3b3b3b'].map((color, i) => new MeshStandardMaterial({ color, roughness: 0.34 + i * 0.05, metalness: 0.45, envMapIntensity: 1.1 }));
        seeds.forEach((_, i) => {
            const cell = cells.cellPolygon(i);
            if (!cell) return;
            const ring = cell.slice(0, -1).map(([x, y]) => new Vector2(x, y));
            const mid = ring.reduce((a, p) => a.add(p), new Vector2()).divideScalar(ring.length);
            // Drop corners that are almost on top of each other, and leave a gap to the next stone.
            const clean = ring.filter((p, k) => p.distanceTo(ring[(k + 1) % ring.length]) > 0.16);
            if (clean.length < 3) return;
            const shape = new Shape(clean.map((p) => p.clone().sub(mid).multiplyScalar(1 - 0.03 / Math.max(0.5, p.distanceTo(mid)))));
            const body = new ExtrudeGeometry(shape, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelOffset: -0.035, bevelSegments: 2 });
            body.translate(0, 0, -2.635);
            const mesh = new Mesh(body, skins[Math.floor(roll() * skins.length)]);
            mesh.castShadow = mesh.receiveShadow = true;
            this.scene.add(mesh);
            const stone: Stone = { mesh, x: mid.x, y: mid.y, rest: (roll() - 0.5) * 1.7, leanX: (roll() - 0.5) * 0.3, leanY: (roll() - 0.5) * 0.3, z: 0, v: 0, h: 0, near: [] };
            this.stones.push((made[i] = stone));
        });
        made.forEach((s, i) => {
            if (s) for (const n of net.neighbors(i)) if (made[n]) s.near.push(made[n]);
        });
    }

    size(w: number, h: number, dots: number) {
        this.gl.setPixelRatio(dots);
        this.gl.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    }

    /** From a point on the screen (0 to 1) to a point on the wall. */
    at(x: number, y: number) {
        this.ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), this.camera);
        const { origin: o, direction: d } = this.ray.ray;
        const k = -o.z / d.z;
        return { x: o.x + d.x * k, y: o.y + d.y * k };
    }

    hand(at: { x: number; y: number } | null, down?: boolean) {
        const h = this.touch;
        const deep = (k: number, duration: number) => gsap.to(h, { k, duration, ease: 'sine.out', overwrite: 'auto' });
        if (!at) {
            this.here = false;
            return void deep(0, 0.35);
        }
        const p = this.at(at.x, at.y);
        if (this.here) gsap.to(h, { ...p, duration: 0.35, ease: 'power2.out', overwrite: 'auto' });
        // It starts where the hand is, not where it was before.
        else Object.assign(h, p);
        if (down || !this.here) deep(down ? 1.15 : 0.8, 0.4);
        this.here = true;
    }

    stir() {
        const [x, y] = this.spots[this.turn++ % this.spots.length];
        Object.assign(this.own, this.at(x, y));
        gsap.timeline()
            .to(this.own, { k: 0.85, duration: 1.1, ease: 'sine.inOut' })
            .to(this.own, { k: 0, duration: 0.9, ease: 'sine.inOut' });
        return { x, y };
    }

    /** One small step of the water: each stone is drawn to its place, slowed, pulled along by its neighbors, and pushed. */
    private flow() {
        for (const s of this.stones) {
            let aim = 0;
            for (const p of this.pushes) {
                const far = ((s.x - p.x) ** 2 + (s.y - p.y) ** 2) / (p.reach * p.reach);
                // In at the middle; the water it pushes away lifts the ring around it.
                if (p.k > 0.001 && far < 7) aim -= DEEP * p.k * (1 - far * 0.62) * Math.exp(-far);
            }
            let around = 0;
            for (const n of s.near) around += n.z;
            around = s.near.length ? around / s.near.length : 0;
            s.v += ((aim - s.z) * 15 + (around - s.z) * 10 - s.v * 2) * STEP;
        }
        for (const s of this.stones) s.z += s.v * STEP;
    }

    render(t: number, swayX: number, swayY: number) {
        this.left = Math.min(0.1, this.left + Math.max(0, t - this.then));
        this.then = t;
        for (; this.left >= STEP; this.left -= STEP) this.flow();
        // The swell: long, slow waves that cross each other.
        for (const s of this.stones)
            s.h = s.z + this.left * s.v + Math.sin(s.x * 0.42 + s.y * 0.3 - t * 0.85) * 0.2 + Math.sin(s.x * -0.27 + s.y * 0.5 - t * 0.62 + 1.7) * 0.15;
        for (const s of this.stones) {
            // It lies on the slope of the water.
            let gx = 0;
            let gy = 0;
            for (const n of s.near) {
                const dx = n.x - s.x;
                const dy = n.y - s.y;
                const k = (n.h - s.h) / (dx * dx + dy * dy);
                gx += dx * k;
                gy += dy * k;
            }
            const m = 2 / (s.near.length || 1);
            const soft = (v: number) => 0.42 * Math.tanh((v * m) / 0.42);
            const sx = soft(gx);
            const sy = soft(gy);
            // Pieces around a dip drift away from it.
            s.mesh.position.set(s.x + sx * 0.4, s.y + sy * 0.4, s.rest + s.h);
            s.mesh.rotation.set(s.leanX + sy, s.leanY - sx, 0);
        }
        // The lamps drift, so the light runs along the edges.
        this.scene.environmentRotation.set(Math.sin(t * 0.31) * 0.22 + swayY * 0.35, Math.sin(t * 0.23) * 0.5 + swayX * 0.5, 0);
        this.lamp.position.set(-7 + Math.sin(t * 0.27) * 3 + swayX * 3, 9 + Math.cos(t * 0.21) * 1.5, 9);
        this.camera.position.x = swayX * 0.5;
        this.camera.position.y = -swayY * 0.4;
        this.camera.lookAt(0, 0, 0);
        this.gl.render(this.scene, this.camera);
    }

    /** For a slow phone: no shadows. */
    lighter() {
        this.lamp.castShadow = false;
    }

    dispose() {
        gsap.killTweensOf(this.pushes);
        this.stones.forEach((s) => s.mesh.geometry.dispose());
        this.gl.dispose();
        this.gl.forceContextLoss();
    }
}
