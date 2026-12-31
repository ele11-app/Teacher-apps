// The glass of ILAW. Two kinds of boxes are slabs of thick, ray-traced glass (Liquid Glass):
//   .gl     its words lie on it (`.gl-face`) and lean with it (the login, Home, the first page);
//   .pane   any card of the other pages: it lies still, because people read and type in it.
// There is one glass for the whole visit: it is made once and goes with the teacher from page to page.
//
// At rest, the slabs that can be seen are painted on one canvas inside the page, so scrolling cannot pull them apart from
// their words. On a long page the canvas covers a little more than the screen and follows. The hand leaves rings, as on water.
//
// Between two screens the glass is water: the boxes draw together into a drop that floats in the middle of the screen
// (`gather` for the login, `leave` for all other pages) and waits there; when the next page is ready, the drop splits and
// each part flows to its box (`split`).
import gsap from 'gsap';
import { type Flying, GlassStage } from '../vendor/liquid-glass/slab';
import { GLASS, THEME } from './backdrop';
import { type Layer, type Sky, giveUp } from './sky';

export interface GlassOptions {
    /** How far a slab leans, in degrees: always a little, and toward the hand when it is on it. */
    idle: number;
    lean: number;
    /** The first time that this screen's glass is on the screen. */
    onReady?(): void;
    onFail?(): void;
}
type Hand = { x: number; y: number };
/** A box on its way into the drop: where it was, and its glass. */
interface Leaving {
    p: HTMLElement;
    r: DOMRect;
    look: { refract: number; bezel: number; frost: number };
    rad: number;
}
/** The slabs of a screen. A card inside a card is not glass. */
const SLABS = '.gl > [data-glass], .pane:not(.pane .pane)';
/** Without a top bar that is frosted now (`data-off`, see page.ts). */
const PAINTED = '.gl:not([data-off]) > [data-glass], .pane:not(.pane .pane):not([data-off])';
/** The words of a slab. */
export const wordsOf = (slab: HTMLElement) => (slab.dataset.glass ? (slab.nextElementSibling as HTMLElement) : slab);

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => {
    k = Math.min(1, Math.max(0, k));
    return k * k * (3 - 2 * k);
};
type Drop = { x: number; y: number; w: number; h: number; size: number };
/** Part k of the way, when it starts at a and ends at b. */
const part = (k: number, a: number, b: number) => Math.min(1, Math.max(0, (k - a) / (b - a)));

export class Glass implements Layer {
    private stage: GlassStage;
    private box: HTMLElement | null = null;
    private o: GlassOptions = { idle: 0, lean: 0 };
    private told = false;
    private pull = { x: 0, y: 0 };
    /** 1: slabs lean freely. 0: someone is typing (or the glass is water), so they lie still. */
    private free = { k: 1 };
    private hand: Hand | null = null;
    private ring = { x: -999, y: -999, at: 0 };
    /** The water between two screens. */
    state: 'rest' | 'drop' | 'split' = 'rest';
    private bead = document.createElement('i');
    private from: DOMRect | null = null;
    /** formed: from the login box (0) to the drop (1). go: seconds since the split. */
    private run = { formed: 0, go: 0 };
    private parts: HTMLElement[] = [];
    private going: Leaving[] = [];
    private gone$: Promise<void> | null = null;
    /** Between two pages of the app the water is quicker than after signing in. */
    quick = false;
    /** The page that waits for the drop. */
    owner: object | null = null;
    private get fly() {
        return this.quick ? 1 : 1.35;
    }
    /** Where the canvas lies on a long page (px from the top of `box`), and how high it is. */
    private strip = { top: 0, high: 0 };
    private lastRing = 0;
    private limit = 0;
    private onEnd: (() => void) | null = null;

    /** The glass of this background, made when it is first needed. */
    static of(sky: Sky): Glass {
        return (sky.glass as Glass) || (sky.glass = new Glass(sky));
    }

    constructor(private sky: Sky) {
        this.stage = new GlassStage(sky.canvas);
        this.bead.dataset.glass = 'thick';
        this.bead.dataset.tint = GLASS[THEME].tint;
        this.stage.slabs = PAINTED;
        this.stage.plain = { refract: 34, bezel: 15, mag: 1, frost: GLASS[THEME].frost + 0.8, tint: GLASS[THEME].tint };
    }

    /** Whether it can be on the screen in the next frame. */
    get ready() {
        return !!this.stage.painted && !!this.stage.gl;
    }

    dots(n: number) {
        this.stage.cap = n;
    }
    fail() {
        giveUp();
        this.o.onFail?.();
        this.onEnd?.();
        this.end();
    }
    end() {
        this.hide(this.box);
        gsap.killTweensOf([this.free, this.pull, this.run]);
        this.stage.end();
    }
    /** What this device does, in a few words (for the check line on the login). */
    get report() {
        const s = this.stage;
        return `${s.trouble || (s.painted ? 'glass on' : 'glass being prepared')}, ${s.wet ? 'drop on' : 'no drop yet'}, ${s.running} rings`;
    }
    /** Prepared, but not to be seen yet. */
    veil(on: boolean) {
        this.stage.canvas.style.opacity = on ? '0' : '';
    }
    /** Whether the glass can turn into water now. */
    get wet() {
        return this.stage.wet;
    }
    get waiting() {
        return !!this.stage.gl && !this.stage.painted;
    }

    /** The slabs of this screen. Its canvas lies in `box`, under the words. */
    show(box: HTMLElement, o: GlassOptions) {
        if (this.box && this.box !== box) this.hide(this.box, true);
        this.box = box;
        this.o = o;
        this.told = false;
        this.stage.el = box;
        this.strip = { top: 0, high: 0 };
        if (this.state === 'rest') box.prepend(this.stage.canvas);
        box.addEventListener('pointermove', this.onMove);
        box.addEventListener('pointerdown', this.onDown);
        for (const n of ['pointerleave', 'pointerup', 'pointercancel']) box.addEventListener(n, this.gone);
        box.addEventListener('focusin', this.typing);
        box.addEventListener('focusout', this.typing);
        this.sky.join(this);
    }

    /** That screen is gone. As a drop, the glass stays. */
    hide(box: HTMLElement | null, next = false) {
        if (!box || box !== this.box) return;
        this.veil(false);
        box.removeEventListener('pointermove', this.onMove);
        box.removeEventListener('pointerdown', this.onDown);
        for (const n of ['pointerleave', 'pointerup', 'pointercancel']) box.removeEventListener(n, this.gone);
        box.removeEventListener('focusin', this.typing);
        box.removeEventListener('focusout', this.typing);
        box.querySelectorAll<HTMLElement>('.gl-face').forEach((f) => (f.style.transform = ''));
        delete box.dataset.away;
        this.box = null;
        this.hand = null;
        if (this.state === 'split') this.settle();
        if (next || this.state === 'drop') return;
        this.stage.canvas.remove();
        this.sky.leave(this);
    }

    /** From here on the glass is water, over the whole screen. */
    private melt() {
        this.state = 'drop';
        this.veil(false);
        this.sky.hold = true;
        this.sky.join(this);
        Object.assign(this.stage.canvas.style, { top: '', height: '' });
        this.sky.canvas.after(this.stage.canvas);
    }

    /** All boxes on the screen run together into the drop, their words gone first. Null: this device or this moment cannot,
     *  so the next page simply comes. */
    leave(): Promise<void> | null {
        if (this.gone$) return this.gone$;
        const box = this.box;
        if (!box || this.state !== 'rest' || !this.ready || !this.wet || document.hidden) return null;
        const h = window.innerHeight;
        this.going = this.visible(box)
            .slice(0, 16)
            .map((p) => ({ p, r: p.getBoundingClientRect(), look: this.stage.look(p), rad: parseFloat(getComputedStyle(p).borderTopLeftRadius) || 20 }));
        if (!this.going.length || !h) return null;
        box.dataset.away = 'true';
        this.quick = true;
        this.owner = null;
        this.from = null;
        this.melt();
        this.stage.only = this.going.map((g) => g.p);
        this.stage.at = new Map();
        this.stage.fluid = { k: 0, land: 1 };
        this.run.formed = 0;
        gsap.killTweensOf([this.free, this.pull, this.run]);
        return (this.gone$ = new Promise((done) => {
            const end = () => {
                window.clearTimeout(this.limit);
                gsap.killTweensOf(this.run);
                this.run.formed = 1;
                this.going = [];
                this.stage.only = [this.bead];
                this.gone$ = null;
                // If no page takes the drop, it does not hang there.
                this.limit = window.setTimeout(() => this.state === 'drop' && !this.owner && this.cancel(), 6000);
                done();
            };
            window.clearTimeout(this.limit);
            this.limit = window.setTimeout(end, 1500);
            gsap.to(this.run, { formed: 1, duration: 0.72, ease: 'none', onComplete: end });
        }));
    }
    private visible(box: HTMLElement) {
        const h = window.innerHeight;
        return [...box.querySelectorAll<HTMLElement>(SLABS)].filter((p) => {
            const r = p.getBoundingClientRect();
            return r.width && r.top < h && r.bottom > 0;
        });
    }

    /** The slab of the login (or, without one, nothing at all) draws together into a drop in the middle of the screen. */
    gather(slab: HTMLElement | null): Promise<void> {
        this.from = slab ? slab.getBoundingClientRect() : null;
        this.going = [];
        this.quick = false;
        this.melt();
        this.stage.only = [this.bead];
        this.stage.at = new Map();
        this.stage.fluid = { k: 0, land: 0 };
        this.run.formed = 0;
        gsap.killTweensOf([this.free, this.pull, this.run]);
        return new Promise((done) => {
            // A slow device takes longer to paint it, but the teacher does not wait longer for Home.
            window.clearTimeout(this.limit);
            this.limit = window.setTimeout(() => {
                gsap.killTweensOf(this.run);
                this.run.formed = 1;
                done();
            }, 2600);
            gsap.to(this.run, { formed: 1, duration: slab ? 1.15 : 0.8, ease: 'none', onComplete: () => (window.clearTimeout(this.limit), done()) });
        });
    }

    /** Its page went away before the drop was used: the next page takes it, or it goes. */
    drain(owner: object) {
        window.setTimeout(() => this.state === 'drop' && this.owner === owner && this.cancel(), 80);
    }

    /** Not needed after all. */
    cancel() {
        window.clearTimeout(this.limit);
        gsap.killTweensOf(this.run);
        this.state = 'rest';
        this.stage.only = this.stage.at = this.stage.fluid = undefined;
        this.sky.hold = false;
        this.stage.canvas.remove();
        if (!this.box) return this.sky.leave(this);
        // Still the same page: its glass and its words come back.
        this.strip = { top: 0, high: 0 };
        delete this.box.dataset.away;
        this.box.prepend(this.stage.canvas);
    }

    /** The drop splits, and each part flows to its box. `land` is called for each box when its words may come. */
    split(land: (words: HTMLElement, i: number) => void): Promise<void> {
        const box = this.box!;
        this.parts = this.visible(box).slice(0, 16);
        box.querySelectorAll<HTMLElement>(SLABS).forEach((p) => this.parts.includes(p) || land(wordsOf(p), -1));
        this.state = 'split';
        this.stage.fluid = { k: 0, land: 0 };
        this.stage.only = this.parts;
        this.stage.at = new Map();
        this.run.go = 0;
        const all = this.fly + LATER * Math.max(0, this.parts.length - 1);
        const told = new Set<number>();
        return new Promise((done) => {
            this.onEnd = done;
            window.clearTimeout(this.limit);
            this.limit = window.setTimeout(() => {
                if (this.state !== 'split') return;
                this.parts.forEach((p, i) => told.has(i) || land(wordsOf(p), i));
                this.settle();
            }, 4500);
            gsap.to(this.run, {
                go: all,
                duration: all,
                ease: 'none',
                onUpdate: () =>
                    this.parts.forEach((p, i) => {
                        if (told.has(i) || this.run.go < i * LATER + this.fly * 0.8) return;
                        told.add(i);
                        land(wordsOf(p), i);
                    }),
                onComplete: () => this.settle(),
            });
        });
    }

    /** From water to glass again, on the canvas of the page. */
    private settle() {
        if (this.state !== 'split') return;
        gsap.killTweensOf(this.run);
        window.clearTimeout(this.limit);
        this.state = 'rest';
        this.stage.only = this.stage.at = this.stage.fluid = undefined;
        this.strip = { top: 0, high: 0 };
        this.box?.prepend(this.stage.canvas);
        this.sky.hold = false;
        this.free.k = 0;
        gsap.to(this.free, { k: 1, duration: 1.2, ease: 'sine.inOut' });
        this.onEnd?.();
        this.onEnd = null;
    }

    private typing = (e: FocusEvent) => {
        const still = e.type === 'focusin' && (e.target as Element).matches('input:not([type=checkbox]):not([type=radio]), select, textarea');
        gsap.to(this.free, { k: still ? 0 : 1, duration: 0.6, ease: 'power2.out', overwrite: true });
    };
    private move(e: PointerEvent, down?: boolean) {
        this.hand = { x: e.clientX, y: e.clientY };
        if (this.state !== 'rest' || !(e.target as Element).closest?.('.gl, .pane')) return;
        const far = Math.hypot(e.clientX - this.ring.x, e.clientY - this.ring.y);
        const now = performance.now();
        if (!down && (far < 74 || now - this.ring.at < 130)) return;
        this.stage.drop(e.clientX, e.clientY, down ? 1 : Math.min(0.85, 0.5 + (far / Math.max(40, now - this.ring.at)) * 0.3));
        this.ring = { x: e.clientX, y: e.clientY, at: now };
    }
    private onMove = (e: PointerEvent) => this.move(e);
    private onDown = (e: PointerEvent) => this.move(e, true);
    private gone = (e: Event) => {
        if ((e as PointerEvent).pointerType !== 'mouse' || e.type === 'pointerleave') this.hand = null;
    };

    lean(at: Hand) {
        gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(this.pull, { x: (at.y - 0.5) * 2, y: (at.x - 0.5) * 2, duration: 1.2, ease: 'sine.inOut' })
            .to(this.pull, { x: 0, y: 0, duration: 2, ease: 'sine.inOut' });
    }

    /** Where the drop floats, and how large it is. */
    private drop(t: number) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const size = Math.min(210, Math.max(148, Math.min(w, h) * 0.25));
        // It breathes: wider, then taller, as water does when nothing holds it.
        const s = Math.sin(t * 2.6) * 0.055 + Math.sin(t * 4.1 + 1) * 0.02;
        return { x: w / 2 + Math.sin(t * 0.9) * 7, y: h * 0.47 + Math.sin(t * 1.35) * 9, w: size * (1 + s), h: size * (1 - s), size };
    }

    private water(t: number) {
        const d = this.drop(t);
        const at = this.stage.at!;
        if (this.state === 'drop') {
            const k = this.run.formed;
            if (this.going.length) return this.flow(d, k);
            // The box pulls its corners in first, then falls together, swings past its size and back.
            const go = smooth(part(k, 0.05, 0.8));
            const swing = k > 0.62 ? Math.exp(-(k - 0.62) * 9) * Math.sin((k - 0.62) * 26) * 0.16 : 0;
            const f = this.from;
            const w = f ? mix(f.width, d.w, go) * (1 + swing) : d.w * (smooth(k) + Math.sin(Math.PI * k) * 0.12);
            const h = f ? mix(f.height, d.h, go) * (1 - swing) : d.h * (smooth(k) + Math.sin(Math.PI * k) * 0.12);
            const x = f ? mix(f.left + f.width / 2, d.x, go) : d.x;
            const y = f ? mix(f.top + f.height / 2, d.y, go) : d.y;
            const round = f ? mix(Math.min(60, f.height / 2), Math.min(w, h) / 2, smooth(part(k, 0, 0.55))) : Math.min(w, h) / 2;
            const wet = f ? smooth(part(k, 0.15, 0.7)) : 1;
            at.set(this.bead, { left: x - w / 2, top: y - h / 2, width: w, height: h, rad: round, seed: 0, wob: wet * Math.min(w, h) * 0.055, frost: GLASS[THEME].frost * (1 - wet), tint: 1 - 0.82 * wet, bezel: mix(54, d.size * 0.36, wet), refract: mix(110, 96, wet) });
            // Rings run over the drop while it waits.
            if (wet === 1 && t - this.lastRing > 0.85) {
                this.lastRing = t;
                this.stage.drop(x + Math.sin(t * 7) * d.size * 0.2, y + Math.cos(t * 5) * d.size * 0.2, 0.55);
            }
            return;
        }
        const go = this.run.go;
        const all = this.fly + LATER * Math.max(0, this.parts.length - 1);
        // They hold on to each other when they part, and let go when they arrive.
        this.stage.fluid!.k = 74 * smooth(part(go, 0, 0.3)) * (1 - smooth(part(go, all * 0.5, all * 0.86)));
        this.stage.fluid!.land = smooth(part(go, all * 0.84, all));
        this.parts.forEach((p, i) => {
            const k = part(go, i * LATER, i * LATER + this.fly);
            const rad = parseFloat(getComputedStyle(p).borderTopLeftRadius) || 26;
            at.set(p, this.pose(d, p.getBoundingClientRect(), this.stage.look(p), rad, k, i));
        });
    }

    /** The way of the split, backward: all boxes at once, into the drop. */
    private flow(d: Drop, k: number) {
        this.stage.fluid!.k = 74 * smooth(part(k, 0.12, 0.45)) * (1 - smooth(part(k, 0.82, 1)));
        this.stage.fluid!.land = 1 - smooth(part(k, 0, 0.2));
        const late = Math.min(0.16, 0.03 * this.going.length);
        this.going.forEach((g, i) => {
            const own = part(k, (i / this.going.length) * late, 1 - late + (i / this.going.length) * late);
            this.stage.at!.set(g.p, this.pose(d, g.r, g.look, g.rad, 1 - own, i));
        });
    }

    /** One part between the drop (k = 0) and its box (k = 1). */
    private pose(d: Drop, r: DOMRect, look: Leaving['look'], rad: number, k: number, i: number): Flying {
        const small = d.size * 0.52;
        // First the small part leaves; near its place it spreads out to the box and settles.
        const way = 1 - (1 - smooth(part(k, 0, 0.82))) ** 1.5;
        const grow = smooth(part(k, 0.34, 0.88));
        const settle = k > 0.8 && k < 1 ? Math.exp(-(k - 0.8) * 16) * Math.sin((k - 0.8) * 40) * 0.02 : 0;
        const near = smooth(part(k, 0, 0.26));
        const w = mix(mix(d.w, small, near), r.width, grow) * (1 + settle);
        const h = mix(mix(d.h, small, near), r.height, grow) * (1 - settle);
        const x = mix(d.x, r.left + r.width / 2, way);
        const y = mix(d.y, r.top + r.height / 2, way);
        return {
            left: x - w / 2,
            top: y - h / 2,
            width: w,
            height: h,
            rad: mix(Math.min(w, h) / 2, Math.min(rad, h / 2), smooth(part(k, 0.55, 0.95))),
            // In the drop they all move as one.
            seed: i * 1.7 * near,
            wob: (1 - smooth(part(k, 0.5, 0.92))) * Math.min(w, h, 210) * 0.055,
            frost: look.frost * smooth(part(k, 0.4, 0.9)),
            tint: mix(0.18, 1, smooth(part(k, 0.35, 0.9))),
            bezel: mix(mix(d.size * 0.36, small * 0.33, near), look.bezel, grow),
            refract: mix(96, look.refract, grow),
        };
    }

    /** On a long page the canvas covers the screen and a part above and below it; it moves only when that part runs out. */
    private follow(box: HTMLElement) {
        if (box.dataset.host === undefined) return;
        const r = box.getBoundingClientRect();
        const h = window.innerHeight;
        const more = Math.round(h * 0.35);
        const high = r.height <= h + more * 2.4 ? Math.ceil(r.height) : h + more * 2;
        const most = Math.max(0, Math.ceil(r.height) - high);
        const want = Math.min(most, Math.max(0, Math.round(-r.top) - more));
        const s = this.strip;
        const far = Math.abs(want - s.top);
        if (high === s.high && (far < more * 0.4 || s.top > most) && !(far && (want === 0 || want === most)) && s.top <= most) return;
        if (high === s.high) this.stage.shift(want - s.top);
        this.strip = { top: want, high };
        Object.assign(this.stage.canvas.style, { top: want + 'px', height: high + 'px' });
    }

    frame(t: number, sway: Hand) {
        const { stage, box, o } = this;
        if (!stage.gl) return this.fail();
        if (this.state !== 'rest') {
            this.water(t);
            stage.render(t);
            return;
        }
        if (!box) return;
        this.follow(box);
        const all = [...box.querySelectorAll<HTMLElement>('.gl > [data-glass]')];
        all.forEach((slab, i) => {
            const r = slab.getBoundingClientRect();
            // Large slabs lean less, so that their edges do not move too far.
            const big = Math.min(1, 520 / Math.max(r.width, r.height, 1));
            let x = Math.sin(t * 0.52 + i * 1.9) * o.idle + this.pull.x * o.idle * 1.6 + sway.y * o.idle;
            let y = Math.sin(t * 0.41 + 1 + i * 2.7) * o.idle * 1.25 + this.pull.y * o.idle * 1.6 + sway.x * o.idle;
            const hand = this.hand;
            if (hand && hand.x > r.left && hand.x < r.right && hand.y > r.top && hand.y < r.bottom) {
                x += ((hand.y - r.top) / r.height - 0.5) * 2 * o.lean * big;
                y += ((hand.x - r.left) / r.width - 0.5) * 2 * o.lean * big;
            }
            slab.dataset.rx = (x * this.free.k).toFixed(3);
            slab.dataset.ry = (y * this.free.k).toFixed(3);
        });
        stage.render(t);
        if (!this.told && stage.painted) {
            this.told = true;
            o.onReady?.();
        }
        const deg = 180 / Math.PI;
        all.forEach((slab) => {
            const s = stage.leanOf(slab);
            const face = slab.nextElementSibling as HTMLElement | null;
            // A bar that stays does not lean: its words would swim over what moves under it.
            if (slab.parentElement!.dataset.stuck !== undefined) {
                if (face) face.style.transform = '';
                return;
            }
            if (face) face.style.transform = `perspective(${2.5 * Math.max(slab.offsetWidth, slab.offsetHeight)}px) rotateY(${(s.ry * deg).toFixed(3)}deg) rotateX(${(-s.rx * deg).toFixed(3)}deg)`;
        });
    }
}

/** By how many seconds each next part starts later. */
const LATER = 0.055;
