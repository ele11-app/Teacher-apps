// The wall of dark stone fragments behind the login: real 3D pieces (three.js) that are pressed in and come back (GSAP).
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

interface Stone {
    mesh: Mesh;
    x: number;
    y: number;
    /** How far out it rests, and how it leans at rest. */
    rest: number;
    leanX: number;
    leanY: number;
    /** What the press adds. */
    z: number;
    tx: number;
    ty: number;
    beat: number;
    pace: number;
}

/** The same numbers each time, so that the wall always looks the same. */
const dice = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const HIGH = 10; // The wall is seen 10 units high.

export class StoneWall {
    readonly canvas: HTMLCanvasElement;
    private gl: WebGLRenderer;
    private scene = new Scene();
    private camera = new PerspectiveCamera(26, 1, 1, 60);
    private lamp = new DirectionalLight('#ffffff', 4.4);
    private stones: Stone[] = [];
    private ray = new Raycaster();
    private floor = new Mesh(new PlaneGeometry(80, 80), new MeshBasicMaterial({ visible: false }));

    constructor(phone: boolean) {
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
        const cells = Delaunay.from(seeds).voronoi([-wide / 2 - 2, -tall / 2 - 2, wide / 2 + 2, tall / 2 + 2]);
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
            this.stones.push({ mesh, x: mid.x, y: mid.y, rest: (roll() - 0.5) * 1.7, leanX: (roll() - 0.5) * 0.3, leanY: (roll() - 0.5) * 0.3, z: 0, tx: 0, ty: 0, beat: roll() * 6.28, pace: 0.5 + roll() * 0.45 });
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

    /** Presses the wall at a point: the stones there go in, the ones around them come out a little, then all spring back. */
    press(px: number, py: number, force = 1, reach = 4.6) {
        for (const s of this.stones) {
            const dx = s.x - px;
            const dy = s.y - py;
            const far = Math.hypot(dx, dy);
            if (far > reach) continue;
            const k = far / reach;
            const push = Math.cos(k * Math.PI * 0.98) * (1 - k * 0.62) * force;
            const tip = Math.sin(k * Math.PI) * 0.2 * force;
            gsap.timeline({ defaults: { overwrite: 'auto' }, delay: k * 0.42 })
                .to(s, { z: -1.3 * push, tx: (dy / (far || 1)) * -tip, ty: (dx / (far || 1)) * tip, duration: 0.85, ease: 'power2.inOut' })
                .to(s, { z: 0, tx: 0, ty: 0, duration: 2.1, ease: 'elastic.out(1, 0.55)' });
        }
    }

    render(t: number, swayX: number, swayY: number) {
        for (const s of this.stones) {
            const beat = Math.sin(t * s.pace + s.beat);
            s.mesh.position.set(s.x, s.y, s.rest + s.z + beat * 0.16);
            s.mesh.rotation.set(s.leanX + s.tx + Math.sin(t * s.pace * 0.8 + s.beat * 2) * 0.03, s.leanY + s.ty + beat * 0.035, 0);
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
        this.stones.forEach((s) => {
            gsap.killTweensOf(s);
            s.mesh.geometry.dispose();
        });
        this.gl.dispose();
        this.gl.forceContextLoss();
    }
}
