// How a page of ILAW comes: its boxes flow out of the drop that the last page left (glass.ts), then their words appear.
// The first page of a visit begins with a drop of its own. A device without the glass gets the same page, only still.
import { createContext, type RefObject, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { THEME } from './backdrop';
import type { Glass } from './glass';
import { glassNow, mayMove, openSky, skyNow } from './sky';

/** The address of the page that is shown. A folder inside a page is a new page too. */
export const PageAt = createContext('');

const glass = () => glassNow() as Glass | undefined;
export const wait = (ms: number) => new Promise<void>((f) => window.setTimeout(f, ms));

/** By the clock and not by painted frames: on a slow device the words must not come late. */
export function show(el: HTMLElement, late = 0) {
    window.setTimeout(() => {
        const { style } = el;
        style.transition = 'opacity 0.4s ease-out';
        style.opacity = '1';
        window.setTimeout(() => (style.transition = style.opacity = ''), 480);
    }, late * 1000);
}
/** What appears by itself: the words of each box, and everything that lies between the boxes. */
function pieces(root: HTMLElement) {
    const boxes: HTMLElement[] = [];
    const loose: HTMLElement[] = [];
    const walk = (el: Element) => {
        for (const c of el.children as unknown as HTMLElement[]) {
            if (c.tagName === 'CANVAS' || c.hidden) continue;
            if (c.matches('.pane')) boxes.push(c);
            else if (c.matches('.gl')) boxes.push(c.querySelector<HTMLElement>('.gl-face')!);
            else if (c.querySelector('.pane, .gl')) walk(c);
            else loose.push(c);
        }
    };
    walk(root);
    return { boxes, loose };
}

export interface PageWays {
    /** Shown now (MugnAi stays in the background). */
    active?: boolean;
    /** What the page needs to stand still is read. Until then the drop floats. */
    ready?: boolean;
    idle?: number;
    lean?: number;
}

/** The top bar stays on the screen. `data-stuck`: something lies under it now, so it is frosted. `data-off`: the frost is
 *  there, so the glass under it is not painted any more (it could not keep up with a fast finger). */
function useTopBar(host: RefObject<HTMLElement | null>) {
    useEffect(() => {
        let timer = 0;
        const look = () => {
            const bar = host.current?.querySelector<HTMLElement>('[data-top]');
            if (!bar || bar.offsetParent === null) return;
            const on = window.scrollY > 2 && getComputedStyle(bar).position === 'sticky';
            if (on === (bar.dataset.stuck !== undefined)) return;
            window.clearTimeout(timer);
            if (on) {
                bar.dataset.stuck = '';
                timer = window.setTimeout(() => (bar.dataset.off = ''), 280);
            } else {
                delete bar.dataset.off;
                delete bar.dataset.stuck;
            }
        };
        look();
        window.addEventListener('scroll', look, { passive: true });
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('scroll', look);
        };
    }, [host]);
}

/** `host` holds the boxes and the canvas of the glass; `bar` (if any) lies over the page. */
export function useGlassPage(host: RefObject<HTMLElement | null>, { active = true, ready = true, idle = 0, lean = 0 }: PageWays = {}, bar?: RefObject<HTMLElement | null>) {
    // live: the moving pages and the solid glass are there. still: this device gets the still picture.
    const [live, setLive] = useState(() => mayMove() && glass()?.ready === true);
    const [still, setStill] = useState(() => THEME !== 'books' || !mayMove());
    const at = useContext(PageAt);
    useTopBar(host);
    const told = useRef<(() => void) | null>(null);
    const isReady = useRef(ready);
    useEffect(() => {
        isReady.current = ready;
        if (ready) told.current?.();
    }, [ready]);

    useLayoutEffect(() => {
        const box = host.current!;
        if (!active || !box || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        if (still) {
            box.style.opacity = '0';
            const t = window.setTimeout(() => show(box), 20);
            return () => {
                window.clearTimeout(t);
                box.style.opacity = '';
            };
        }
        let gone = false;
        let shown = false;
        let g: Glass | null = null;
        const me = {};
        const known = () => (isReady.current ? Promise.resolve() : Promise.race([new Promise<void>((f) => (told.current = f)), wait(6000)]));
        const hidden = [box, bar?.current].filter(Boolean) as HTMLElement[];
        hidden.forEach((el) => (el.style.opacity = '0'));
        /** Everything comes, one shortly after the other, without water. */
        const reveal = () => {
            if (shown || gone) return;
            shown = true;
            const { boxes, loose } = pieces(box);
            const all = [...boxes, ...loose];
            all.forEach((el) => (el.style.opacity = '0'));
            box.style.opacity = '';
            void box.offsetWidth;
            all.forEach((el, i) => show(el, Math.min(i, 6) * 0.03));
            if (bar?.current) show(bar.current);
        };
        const o = { idle, lean, onReady: () => setLive(true), onFail: () => (setLive(false), setStill(true), reveal()) };
        /** The drop is there: wait for what the page needs, then let it flow to the boxes. */
        const pour = async (now: Glass) => {
            now.owner = me;
            setLive(true);
            await Promise.all([known(), document.fonts?.ready, wait(now.quick ? 300 : 1100)]);
            // One quiet moment, so that the boxes stand where they will stay.
            await Promise.race([new Promise<void>((f) => requestAnimationFrame(() => requestAnimationFrame(() => f()))), wait(200)]);
            if (gone) return;
            now.show(box, o);
            const { boxes, loose } = pieces(box);
            [...boxes, ...loose].forEach((el) => (el.style.opacity = '0'));
            box.style.opacity = '';
            shown = true;
            if (bar?.current) show(bar.current, now.quick ? 0.9 : 1.15);
            loose.forEach((el) => show(el, now.quick ? 0.9 : 1.15));
            const left = new Set(boxes);
            await now.split((words) => left.delete(words) && !gone && show(words));
            left.forEach((el) => show(el));
        };
        const now = glass();
        if (now?.state === 'drop') {
            g = now;
            void pour(now);
        } else {
            const late = window.setTimeout(reveal, 2600);
            Promise.all([import('./glass'), openSky(THEME)])
                .then(async ([m, sky]) => {
                    if (gone) return;
                    const first = !sky.flown;
                    sky.blow(true);
                    g = m.Glass.of(sky);
                    g.show(box, o);
                    if (g.ready && !first) return reveal();
                    // The glass is made ready under this page, unseen; then the drop, if this device has it in time.
                    g.veil(true);
                    while (!gone && g.waiting) await wait(50);
                    for (let i = 0; i < 16 && !gone && !g.wet; i++) await wait(50);
                    if (gone) return;
                    window.clearTimeout(late);
                    // The words are there already (a slow start), or there is no drop: the glass takes its place under them.
                    if (shown || !g.wet) {
                        g.veil(false);
                        return reveal();
                    }
                    void g.gather(null);
                    await pour(g);
                })
                .catch(() => (setStill(true), reveal()));
        }
        return () => {
            gone = true;
            const { boxes, loose } = pieces(box);
            [...hidden, ...boxes, ...loose].forEach((el) => (el.style.opacity = el.style.transition = ''));
            g?.hide(box);
            // Left while the drop was still floating: the next page takes it, or it goes.
            g?.drain(me);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, at]);
    return { live, still };
}

/** Before another page is shown: the boxes of this one run together into the drop. Null: it can be shown at once.
 *  The login lies on whole books, all other pages under drifting ones. */
export function leavePage(toLogin = false): Promise<void> | null {
    const g = glass();
    const sky = skyNow();
    if (!mayMove() || !g || !sky) return null;
    const left = g.leave();
    if (left) void (toLogin ? sky.land() : sky.blow());
    return left;
}
