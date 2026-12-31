// The moving login: the stone wall (stones.ts), seen through one slab of ray-traced glass (Liquid Glass). The slab leans a
// little with each press, so the light slides over it. The words lie on the slab and lean with it.
import gsap from 'gsap';
import { GlassStage, KIND } from '../vendor/liquid-glass/liquid-glass.js';
import { StoneWall } from './stones';

export function startLiveGlass(stageEl: HTMLElement, slab: HTMLElement, face: HTMLElement, onReady: () => void, onFail: () => void): () => void {
    const phone = window.innerWidth < 860;
    const wall = new StoneWall(phone);
    const blank = document.createElement('canvas');
    blank.width = blank.height = 1;
    const stage = new GlassStage(stageEl, blank, blank);
    const stop = () => {
        gsap.ticker.remove(tick);
        window.removeEventListener('pointermove', move);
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

    /** Presses the wall at a point of the screen (0 to 1); the slab leans toward it. */
    const press = (x: number, y: number, force = 1) => {
        const p = wall.at(x, y);
        wall.press(p.x, p.y, force);
        const max = (phone ? 2.4 : 3.4) * force;
        gsap.timeline({ defaults: { overwrite: 'auto' } })
            .to(lean, { x: (y - 0.5) * 2 * max, y: (x - 0.5) * 2 * max, duration: 0.95, ease: 'power2.inOut' })
            .to(lean, { x: 0, y: 0, duration: 2.2, ease: 'power2.inOut' });
    };
    // The wall is pressed again and again, each time somewhere else: mostly at the sides, where it can be seen.
    const spots = phone ? [[0.2, 0.08], [0.85, 0.93], [0.8, 0.1], [0.15, 0.9], [0.5, 0.5]] : [[0.1, 0.25], [0.9, 0.7], [0.55, 0.05], [0.08, 0.85], [0.93, 0.2], [0.45, 0.95], [0.5, 0.5]];
    let turn = 0;
    const again = () => {
        const [x, y] = spots[turn++ % spots.length];
        press(x, y);
        next = gsap.delayedCall(2.3, again);
    };
    let next = gsap.delayedCall(0.9, again);

    const x = gsap.quickTo(sway, 'x', { duration: 1.1, ease: 'power3.out' });
    const y = gsap.quickTo(sway, 'y', { duration: 1.1, ease: 'power3.out' });
    const move = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        x(e.clientX / window.innerWidth - 0.5);
        y(e.clientY / window.innerHeight - 0.5);
    };
    const down = (e: PointerEvent) => press(e.clientX / window.innerWidth, e.clientY / window.innerHeight, 0.8);
    window.addEventListener('pointermove', move);
    stageEl.addEventListener('pointerdown', down);
    face.addEventListener('focusin', typing);
    face.addEventListener('focusout', typing);
    gsap.ticker.add(tick);
    return stop;
}
