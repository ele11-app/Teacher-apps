// The one moving background behind the login and Home. It belongs to neither of them, so the pages that the wind takes out
// of the books at the end of the login are the same ones that drift behind Home.
import gsap from 'gsap';
import { type Backdrop, type Theme, makeBackdrop } from './backdrop';

/** What is painted on top of the background in each frame: the glass of a screen. */
export interface Layer {
    frame(t: number, sway: { x: number; y: number }): void;
    /** Something moved by itself at this place of the screen (0 to 1). */
    lean?(at: { x: number; y: number }): void;
    dots(n: number): void;
    fail(): void;
    /** Still being prepared: a slow moment now says nothing about the device. */
    readonly waiting?: boolean;
    /** The background is let go for good. */
    end?(): void;
}

class Sky {
    readonly canvas: HTMLCanvasElement;
    private layers = new Set<Layer>();
    private sway = { x: 0, y: 0 };
    private phone = window.innerWidth < 860;
    private dots = Math.min(window.devicePixelRatio || 1, this.phone ? 1.4 : 1.15);
    private size = '';
    private frames = 0;
    private slow = 0;
    private last = 0;
    private level = 0;
    private on = false;
    private here = false;
    private mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    private next?: gsap.core.Tween;
    private away = 0;
    dead = false;
    /** While something is on its way, the quality stays as it is: a change would show as a jump. */
    hold = false;
    /** The glass that belongs to this background (glass.ts). */
    glass?: Layer;

    constructor(
        private wall: Backdrop,
        private end: () => void,
    ) {
        this.canvas = wall.canvas;
        this.canvas.className = 'ilaw-sky';
        this.canvas.setAttribute('aria-hidden', 'true');
        document.body.prepend(this.canvas);
        this.resize();
    }

    get flown() {
        return !!this.wall.flown;
    }
    /** When the wind came (performance.now). */
    since = -1e9;
    blow(atOnce?: boolean) {
        if (this.flown) return;
        this.since = atOnce ? -1e9 : performance.now();
        this.wall.blow?.(atOnce);
    }

    /** The books again, for the login: the light goes over from one picture to the other. */
    async land() {
        if (!this.flown || !this.wall.land) return;
        delete this.canvas.dataset.on;
        await new Promise((f) => window.setTimeout(f, 420));
        this.wall.land();
        this.canvas.dataset.on = 'true';
    }

    join(layer: Layer) {
        if (this.layers.has(layer)) return;
        this.layers.add(layer);
        layer.dots(this.dots);
        window.clearTimeout(this.away);
        this.frames = Math.min(this.frames, 20);
        this.run(true);
    }
    leave(layer: Layer) {
        this.layers.delete(layer);
        // The next screen joins at once; if none does, the background rests, and after a while it is let go.
        if (!this.layers.size)
            this.away = window.setTimeout(() => {
                this.run(false);
                this.away = window.setTimeout(() => this.close(), 90000);
            }, 1500);
    }

    private run(on: boolean) {
        this.canvas.hidden = !on;
        if (on === this.on) return;
        this.on = on;
        const w = on ? 'addEventListener' : 'removeEventListener';
        window[w]('pointermove', this.move as EventListener);
        window[w]('pointerdown', this.down as EventListener);
        window[w]('pointerup', this.up as EventListener);
        window[w]('pointercancel', this.gone);
        document.documentElement[w]('pointerleave', this.gone);
        if (on) gsap.ticker.add(this.tick);
        else gsap.ticker.remove(this.tick);
        this.next?.kill();
        // With a mouse, the background waits for it. On a touch screen something also moves by itself.
        if (on && !this.mouse) this.next = gsap.delayedCall(0.8, this.again);
    }

    private resize() {
        const w = this.canvas.clientWidth || window.innerWidth;
        const h = this.canvas.clientHeight || window.innerHeight;
        const size = w + 'x' + h + 'x' + this.dots;
        if (size === this.size) return;
        this.size = size;
        this.wall.size(w, h, this.dots);
        this.layers.forEach((l) => l.dots(this.dots));
    }

    private tick = (t: number) => {
        this.resize();
        this.wall.render(t, this.sway.x, this.sway.y);
        this.layers.forEach((l) => l.frame(t, this.sway));
        const now = performance.now();
        this.frames++;
        if (this.frames === 2) this.canvas.dataset.on = 'true';
        if (this.hold || this.glass?.waiting) this.frames = Math.min(this.frames, 10);
        // Too slow for this device? Fewer dots, no shadows, still fewer dots; the still picture only when nothing helps.
        if (this.frames > 25) {
            this.slow = this.slow * 0.96 + Math.min(200, now - this.last) * 0.04;
            if (this.frames > 95 && this.slow > (this.level < 3 ? 27 : this.level < 4 ? 45 : 110)) {
                this.level++;
                this.frames = 26;
                this.slow = 0;
                if (this.level === 1) this.dots = Math.min(this.dots, 1);
                else if (this.level === 2) this.wall.lighter();
                else if (this.level === 3) this.dots = 0.7;
                else if (this.level === 4) this.dots = 0.5;
                else if (this.level === 5) {
                    this.layers.forEach((l) => l.fail());
                    this.close();
                }
            }
        }
        this.last = now;
    };

    private again = () => {
        const at = this.wall.stir();
        this.layers.forEach((l) => l.lean?.(at));
        this.next = gsap.delayedCall(this.wall.rest, this.again);
    };

    private touch(e: PointerEvent, down?: boolean) {
        this.here = true;
        const at = { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight };
        this.wall.hand(at, down);
        gsap.to(this.sway, { x: at.x - 0.5, y: at.y - 0.5, duration: 1.1, ease: 'power3.out', overwrite: true });
    }
    private move = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' || this.here) this.touch(e);
    };
    private down = (e: PointerEvent) => this.touch(e, true);
    private up = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') this.gone();
    };
    private gone = () => {
        this.here = false;
        this.wall.hand(null);
        gsap.to(this.sway, { x: 0, y: 0, duration: 1.1, ease: 'power3.out', overwrite: true });
    };

    /** What this device does, in a few words. */
    get report() {
        const gl = this.canvas.getContext('webgl2');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return `${this.slow ? Math.round(this.slow) + ' ms' : 'measuring'}, level ${this.level}, ${this.mouse ? 'mouse' : 'touch'}, ${info ? gl!.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''}`;
    }

    close() {
        if (this.dead) return;
        this.dead = true;
        this.glass?.end?.();
        window.clearTimeout(this.away);
        this.run(false);
        gsap.killTweensOf(this.sway);
        this.canvas.remove();
        this.wall.dispose();
        this.end();
    }
}
export type { Sky };

let sky: Promise<Sky> | null = null;
let current: Sky | null = null;
let failed = false;

/** The glass looks for its boxes with this kind of selector (Chrome 88 and newer). */
const knows = typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('selector(:not(a b))');

/** Old phones, and people who ask for less motion, get the still picture. */
export function mayMove(): boolean {
    const memory = (navigator as { deviceMemory?: number }).deviceMemory;
    return !failed && knows && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !(memory && memory < 3);
}
/** The background, made when it is first needed. `still`: for the login, whose books are still whole. */
export async function openSky(theme: Theme, still = false): Promise<Sky> {
    if (still && sky) {
        const old = await sky;
        await old.land();
        if (old.flown) old.close();
    }
    if (!sky)
        sky = makeBackdrop(theme, window.innerWidth < 860).then(
            (wall) => (current = new Sky(wall, () => (sky = current = null))),
            (e) => {
                sky = null;
                failed = true;
                throw e;
            },
        );
    return sky;
}
/** The glass, when there is one already. */
export const glassNow = () => current?.glass;
export const skyNow = () => current;
export const giveUp = () => (failed = true);
