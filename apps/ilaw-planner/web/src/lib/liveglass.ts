// The moving login: a background that moves (books.ts or stones.ts), seen through one slab of ray-traced glass (Liquid Glass). The slab leans a
// little toward the hand or the press, so the light slides over it. The words lie on the slab and lean with it.
import gsap from 'gsap';
import { GlassStage, KIND } from '../vendor/liquid-glass/liquid-glass.js';
import type { Backdrop } from './backdrop';

export function startLiveGlass(wall: Backdrop, stageEl: HTMLElement, slab: HTMLElement, face: HTMLElement, onReady: () => void, onFail: () => void): () => void {
    const phone = window.innerWidth < 860;
    const blank = document.createElement('canvas');
    blank.width = blank.height = 1;
    // The background fills the screen. The glass is painted on a canvas of its own inside the box, so it can never come
    // apart from the words on it, however fast the page is scrolled.
    wall.canvas.className = 'lg-wall';
    stageEl.prepend(wall.canvas);
    const stage = new GlassStage(slab.parentElement!, blank, blank);
    stage.behind = wall.canvas;
    const stop = () => {
        gsap.ticker.remove(tick);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', away);
        document.documentElement.removeEventListener('pointerleave', away);
        stageEl.removeEventListener('pointerdown', down);
        face.removeEventListener('focusin', typing);
        face.removeEventListener('focusout', typing);
        gsap.killTweensOf(free);
        gsap.killTweensOf(lean);
        gsap.killTweensOf(sway);
        next.kill();
        stage.gl?.getExtension('WEBGL_lose_context')?.loseContext();
        stage.canvas.remove();
        wall.canvas.remove();
        wall.dispose();
        face.style.transform = '';
    };
    stage.src = wall.canvas;
    stage.kind = KIND.image;
    // White light only: no colors at the edge.
    Object.assign(stage.params, { disp: 0, shadow: 0, spec: 1.3 });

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
        const w = wall.canvas.clientWidth;
        const h = wall.canvas.clientHeight;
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

    // With a mouse, the background waits for it. On a touch screen something also moves by itself again and again.
    const mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const again = () => {
        const { x, y } = wall.stir();
        const max = phone ? 2.2 : 3;
        gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(lean, { x: (y - 0.5) * 2 * max, y: (x - 0.5) * 2 * max, duration: 1.2, ease: 'sine.inOut' })
            .to(lean, { x: 0, y: 0, duration: 2, ease: 'sine.inOut' });
        next = gsap.delayedCall(wall.rest, again);
    };
    let next = gsap.delayedCall(0.8, again);
    if (mouse) next.kill();

    const swayX = gsap.quickTo(sway, 'x', { duration: 1.1, ease: 'power3.out' });
    const swayY = gsap.quickTo(sway, 'y', { duration: 1.1, ease: 'power3.out' });
    let here = false;
    // Moving over the glass leaves small rings on it, like a finger over water: one for every bit of the way.
    let ring = { x: -999, y: -999, at: 0 };
    const ripple = (e: PointerEvent, down?: boolean) => {
        const r = slab.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
        const far = Math.hypot(e.clientX - ring.x, e.clientY - ring.y);
        const now = performance.now();
        if (!down && (far < 74 || now - ring.at < 130)) return;
        stage.drop(slab, e.clientX, e.clientY, down ? 1 : Math.min(0.85, 0.5 + (far / Math.max(40, now - ring.at)) * 0.3));
        ring = { x: e.clientX, y: e.clientY, at: now };
    };
    const touch = (e: PointerEvent, down?: boolean) => {
        here = true;
        const at = { x: e.clientX / window.innerWidth, y: e.clientY / window.innerHeight };
        wall.hand(at, down);
        ripple(e, down);
        swayX(at.x - 0.5);
        swayY(at.y - 0.5);
    };
    const move = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' || here) touch(e);
    };
    const down = (e: PointerEvent) => touch(e, true);
    const away = () => {
        here = false;
        wall.hand(null);
        swayX(0);
        swayY(0);
    };
    const up = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') away();
    };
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
