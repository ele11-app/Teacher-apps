// The moving login: the stone wall (stones.ts), seen through one slab of ray-traced glass (Liquid Glass). The slab leans a
// little toward the hand or the press, so the light slides over it. The words lie on the slab and lean with it.
import gsap from 'gsap';
import { GlassStage, KIND } from '../vendor/liquid-glass/liquid-glass.js';
import { StoneWall, type Push } from './stones';

export function startLiveGlass(stageEl: HTMLElement, slab: HTMLElement, face: HTMLElement, onReady: () => void, onFail: () => void): () => void {
    const phone = window.innerWidth < 860;
    const wall = new StoneWall(phone);
    const blank = document.createElement('canvas');
    blank.width = blank.height = 1;
    const stage = new GlassStage(stageEl, blank, blank);
    const stop = () => {
        gsap.ticker.remove(tick);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', away);
        document.documentElement.removeEventListener('pointerleave', away);
        gsap.killTweensOf([own, hand]);
        stageEl.removeEventListener('pointerdown', down);
        face.removeEventListener('focusin', typing);
        face.removeEventListener('focusout', typing);
        gsap.killTweensOf(free);
        gsap.killTweensOf(lean);
        gsap.killTweensOf(sway);
        next.kill();
        stage.gl?.getExtension('WEBGL_lose_context')?.loseContext();
        stage.canvas.remove();
        wall.dispose();
        face.style.transform = '';
    };
    stage.src = wall.canvas;
    stage.kind = KIND.image;
    // White light only: no colors at the edge.
    Object.assign(stage.params, { disp: 0, shadow: 0.62, spec: 1.3 });

    // How the slab leans (degrees), and where the mouse is (-0.5 to 0.5).
    const lean = { x: 0, y: 0 };
    const sway = { x: 0, y: 0 };
    // 1: the slab leans freely. 0: someone is typing, so the slab lies still (the stones go on).
    const free = { k: 1 };
    const typing = (e: FocusEvent) => gsap.to(free, { k: e.type === 'focusin' && (e.target as Element).matches('input, select') ? 0 : 1, duration: 0.6, ease: 'power2.out', overwrite: true });
    let dots = Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 1.35);
    let size = '';
    let frames = 0;
    let slow = 0;
    let last = 0;
    let level = 0;

    const tick = (t: number) => {
        if (!stage.gl) return stop(), onFail();
        const w = stage.canvas.clientWidth;
        const h = stage.canvas.clientHeight;
        if (size !== w + 'x' + h + 'x' + dots) {
            size = w + 'x' + h + 'x' + dots;
            wall.size(w, h, dots);
            stage.cap = dots;
        }
        wall.render(t, sway.x, sway.y);
        const max = phone ? 2.2 : 3;
        slab.dataset.rx = ((lean.x + Math.sin(t * 0.52) * max * 0.35 + sway.y * max) * free.k).toFixed(3);
        slab.dataset.ry = ((lean.y + Math.sin(t * 0.41 + 1) * max * 0.45 + sway.x * max) * free.k).toFixed(3);
        stage.render(t);
        const s = stage.stateOf(slab);
        const deg = 180 / Math.PI;
        face.style.transform = `perspective(${2.5 * Math.max(slab.offsetWidth, slab.offsetHeight)}px) rotateY(${(s.ry * deg).toFixed(3)}deg) rotateX(${(-s.rx * deg).toFixed(3)}deg)`;
        const now = performance.now();
        if (++frames === 3) onReady();
        // Too slow for this device? Fewer dots, then no shadows, then the still picture.
        if (frames > 20) {
            slow = slow * 0.96 + Math.min(200, now - last) * 0.04;
            if (frames > 90 && slow > (level < 3 ? 27 : 60)) {
                level++;
                frames = 21;
                slow = 0;
                if (level === 1) dots = Math.min(dots, 1);
                else if (level === 2) wall.lighter();
                else if (level === 3) dots = 0.7;
                else if (level === 4) return stop(), onFail();
            }
        }
        last = now;
    };

    const reach = phone ? 1.5 : 1.9;
    // With a mouse, the stones wait for it. On a touch screen they are also pressed again and again by themselves, each
    // time somewhere else: mostly at the edges, where they can be seen.
    const mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const spots = [[0.2, 0.08], [0.85, 0.93], [0.8, 0.1], [0.15, 0.9], [0.5, 0.5]];
    const own: Push = { x: 0, y: 0, k: 0, reach: reach * 1.1 };
    let turn = 0;
    const again = () => {
        const [x, y] = spots[turn++ % spots.length];
        Object.assign(own, wall.at(x, y));
        const max = phone ? 2.2 : 3;
        gsap.timeline()
            .to(own, { k: 0.85, duration: 1.1, ease: 'sine.inOut' })
            .to(own, { k: 0, duration: 0.9, ease: 'sine.inOut' });
        gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(lean, { x: (y - 0.5) * 2 * max, y: (x - 0.5) * 2 * max, duration: 1.2, ease: 'sine.inOut' })
            .to(lean, { x: 0, y: 0, duration: 2, ease: 'sine.inOut' });
        next = gsap.delayedCall(3.2, again);
    };
    let next = gsap.delayedCall(0.8, again);
    if (mouse) next.kill();

    // The mouse or the finger: the stones under it go in, and bob back up when it moves on.
    const hand: Push = { x: 0, y: 0, k: 0, reach };
    wall.pushes.push(own, hand);
    const handX = gsap.quickTo(hand, 'x', { duration: 0.35, ease: 'power2.out' });
    const handY = gsap.quickTo(hand, 'y', { duration: 0.35, ease: 'power2.out' });
    const swayX = gsap.quickTo(sway, 'x', { duration: 1.1, ease: 'power3.out' });
    const swayY = gsap.quickTo(sway, 'y', { duration: 1.1, ease: 'power3.out' });
    let here = false;
    const deep = (k: number, time: number) => gsap.to(hand, { k, duration: time, ease: 'sine.out', overwrite: 'auto' });
    const touch = (e: PointerEvent) => {
        const x = e.clientX / window.innerWidth;
        const y = e.clientY / window.innerHeight;
        const p = wall.at(x, y);
        if (here) {
            handX(p.x);
            handY(p.y);
        } else {
            // It starts where the hand is, not where it was before.
            here = true;
            handX(p.x, p.x);
            handY(p.y, p.y);
            deep(0.8, 0.5);
        }
        swayX(x - 0.5);
        swayY(y - 0.5);
    };
    const move = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' || here) touch(e);
    };
    const down = (e: PointerEvent) => {
        touch(e);
        deep(1.15, 0.3);
    };
    const away = () => {
        here = false;
        deep(0, 0.35);
        swayX(0);
        swayY(0);
    };
    const up = (e: PointerEvent) => (e.pointerType === 'mouse' ? void deep(0.8, 0.4) : away());
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', away);
    document.documentElement.addEventListener('pointerleave', away);
    stageEl.addEventListener('pointerdown', down);
    face.addEventListener('focusin', typing);
    face.addEventListener('focusout', typing);
    gsap.ticker.add(tick);
    return stop;
}
