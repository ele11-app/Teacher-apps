// The glass of one screen. Each `.gl` box in it is a slab of thick, ray-traced glass (Liquid Glass) with its words lying on
// it (`.gl-face`). All slabs are painted on one canvas that is part of the page, so scrolling cannot pull them apart from
// their words. A slab leans toward the hand, and the hand leaves rings on it, as on water.
import gsap from 'gsap';
import { GlassStage, KIND } from '../vendor/liquid-glass/liquid-glass.js';
import { type Sky, giveUp } from './sky';

export interface GlassOptions {
    /** How far a slab leans, in degrees: always a little, and toward the hand when it is on it. */
    idle: number;
    lean: number;
    onReady(): void;
    onFail(): void;
}

export function startGlass(sky: Sky, box: HTMLElement, o: GlassOptions): () => void {
    const blank = document.createElement('canvas');
    blank.width = blank.height = 1;
    const stage = new GlassStage(box, blank, blank);
    stage.behind = sky.canvas;
    stage.src = sky.canvas;
    stage.kind = KIND.image;
    // White light only: no colors at the edge.
    Object.assign(stage.params, { disp: 0, shadow: 0, spec: 1.3 });
    const pull = { x: 0, y: 0 };
    // 1: slabs lean freely. 0: someone is typing, so they lie still.
    const free = { k: 1 };
    let hand: { x: number; y: number } | null = null;
    let ring = { x: -999, y: -999, at: 0 };

    const typing = (e: FocusEvent) =>
        gsap.to(free, { k: e.type === 'focusin' && (e.target as Element).matches('input:not([type=checkbox]):not([type=radio]), select, textarea') ? 0 : 1, duration: 0.6, ease: 'power2.out', overwrite: true });
    const move = (e: PointerEvent, down?: boolean) => {
        hand = { x: e.clientX, y: e.clientY };
        if (!(e.target as Element).closest?.('.gl')) return;
        const far = Math.hypot(e.clientX - ring.x, e.clientY - ring.y);
        const now = performance.now();
        if (!down && (far < 74 || now - ring.at < 130)) return;
        stage.drop(e.clientX, e.clientY, down ? 1 : Math.min(0.85, 0.5 + (far / Math.max(40, now - ring.at)) * 0.3));
        ring = { x: e.clientX, y: e.clientY, at: now };
    };
    const onMove = (e: PointerEvent) => move(e);
    const onDown = (e: PointerEvent) => move(e, true);
    const gone = (e: Event) => {
        if (!(e instanceof PointerEvent) || e.pointerType !== 'mouse' || e.type === 'pointerleave') hand = null;
    };
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerdown', onDown);
    box.addEventListener('pointerleave', gone);
    box.addEventListener('pointerup', gone);
    box.addEventListener('pointercancel', gone);
    box.addEventListener('focusin', typing);
    box.addEventListener('focusout', typing);

    const layer = {
        dots: (n: number) => void (stage.cap = n),
        ready: o.onReady,
        fail: () => {
            giveUp();
            o.onFail();
            stop();
        },
        lean: (at: { x: number; y: number }) =>
            void gsap
                .timeline({ defaults: { overwrite: 'auto' } })
                .to(pull, { x: (at.y - 0.5) * 2, y: (at.x - 0.5) * 2, duration: 1.2, ease: 'sine.inOut' })
                .to(pull, { x: 0, y: 0, duration: 2, ease: 'sine.inOut' }),
        frame(t: number, sway: { x: number; y: number }) {
            if (!stage.gl) return layer.fail();
            const all = [...box.querySelectorAll<HTMLElement>('.gl > [data-glass]')];
            all.forEach((slab, i) => {
                const r = slab.getBoundingClientRect();
                // Large slabs lean less, so that their edges do not move too far.
                const big = Math.min(1, 520 / Math.max(r.width, r.height, 1));
                let x = Math.sin(t * 0.52 + i * 1.9) * o.idle + pull.x * o.idle * 1.6 + sway.y * o.idle;
                let y = Math.sin(t * 0.41 + 1 + i * 2.7) * o.idle * 1.25 + pull.y * o.idle * 1.6 + sway.x * o.idle;
                if (hand && hand.x > r.left && hand.x < r.right && hand.y > r.top && hand.y < r.bottom) {
                    x += ((hand.y - r.top) / r.height - 0.5) * 2 * o.lean * big;
                    y += ((hand.x - r.left) / r.width - 0.5) * 2 * o.lean * big;
                }
                slab.dataset.rx = (x * free.k).toFixed(3);
                slab.dataset.ry = (y * free.k).toFixed(3);
            });
            stage.render(t);
            const deg = 180 / Math.PI;
            all.forEach((slab) => {
                const s = stage.stateOf(slab);
                const face = slab.nextElementSibling as HTMLElement | null;
                if (face) face.style.transform = `perspective(${2.5 * Math.max(slab.offsetWidth, slab.offsetHeight)}px) rotateY(${(s.ry * deg).toFixed(3)}deg) rotateX(${(-s.rx * deg).toFixed(3)}deg)`;
            });
        },
    };
    let stopped = false;
    const stop = () => {
        if (stopped) return;
        stopped = true;
        sky.leave(layer);
        gsap.killTweensOf([free, pull]);
        box.removeEventListener('pointermove', onMove);
        box.removeEventListener('pointerdown', onDown);
        for (const n of ['pointerleave', 'pointerup', 'pointercancel']) box.removeEventListener(n, gone);
        box.removeEventListener('focusin', typing);
        box.removeEventListener('focusout', typing);
        stage.gl?.getExtension('WEBGL_lose_context')?.loseContext();
        stage.canvas.remove();
        box.querySelectorAll<HTMLElement>('.gl-face').forEach((f) => (f.style.transform = ''));
    };
    sky.join(layer);
    return stop;
}
