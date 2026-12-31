// The first page a visitor of the website sees: it starts at night, lit only by the lamp (ilaw), and the sky turns to
// morning while the visitor scrolls. Every picture is a real sample made by ILAW.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './landing.css';
import { DESIGNS, designPreview } from './lib/designs';
import type { DesignId } from './lib/designs';

gsap.registerPlugin(ScrollTrigger);
// The address bar of a phone hides and shows while scrolling: that is not a new screen size.
ScrollTrigger.config({ ignoreMobileResize: true });

/** The opening scene: it stays in place while the visitor scrolls. The laptop turns to face them and lights up, the phone
 *  comes in, and what ILAW makes appears one by one. With less motion asked for, or on a very short screen, the same
 *  things are simply laid out on the page. */
function playScene(scene: HTMLElement) {
    const mm = gsap.matchMedia(scene);
    mm.add({ ok: '(prefers-reduced-motion: no-preference) and (min-height: 600px)', wide: '(min-width: 860px)' }, (ctx) => {
        const { ok, wide } = ctx.conditions as { ok: boolean; wide: boolean };
        if (!ok) return;
        scene.classList.add('lp-live');
        const vh = (n: number) => () => scene.clientHeight * n;
        const cards = gsap.utils.toArray<HTMLElement>('.lp-card', scene);
        gsap.set('.lp-laptop, .lp-phone', { xPercent: -50, yPercent: -50 });
        const t = gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: { trigger: scene, start: 'top top', end: () => '+=' + scene.clientHeight * 3, pin: true, scrub: 0.5, invalidateOnRefresh: true },
        });
        t.to('.lp-say', { y: vh(-0.28), autoAlpha: 0, duration: 0.42 }, 0)
            .fromTo('.lp-laptop', { y: vh(wide ? 0.52 : 0.33), rotationX: 62, scale: 1.06 }, { y: vh(wide ? 0.02 : -0.03), rotationX: 0, scale: 1, duration: 1.1, ease: 'power1.out' }, 0)
            .fromTo('.lp-shade', { opacity: 0.8 }, { opacity: 0, duration: 1 }, 0.1)
            .fromTo('.lp-light', { opacity: 0.75, scale: 0.7, y: vh(-0.42) }, { opacity: 1, scale: 1, y: 0, duration: 1.1 }, 0)
            .to('.lp-laptop', { scale: wide ? 0.68 : 0.98, y: vh(wide ? 0.06 : -0.12), duration: 0.7, ease: 'power1.inOut' }, 1.35)
            .fromTo('.lp-phone', { x: () => scene.clientWidth * 0.62, y: vh(0.25), rotationY: -70, rotationZ: 8 }, { x: () => (wide ? Math.min(scene.clientWidth * 0.25, 320) : 0), y: vh(wide ? 0.17 : 0.03), rotationY: 0, rotationZ: 0, duration: 0.8, ease: 'power2.out' }, 1.35)
            .fromTo('.lp-phone', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.1 }, 1.35)
            .fromTo('.lp-told', { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.4 }, 1.6);
        cards.forEach((c, i) => {
            const at = 2.1 + i * 0.7;
            t.fromTo(c, { autoAlpha: 0, y: 70, scale: 0.92 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.4, ease: 'power2.out' }, at);
            if (!wide && i < cards.length - 1) t.to(c, { autoAlpha: 0, y: -30, duration: 0.25 }, at + 0.55);
        });
        t.to({}, { duration: 0.5 });
        return () => scene.classList.remove('lp-live');
    });
    return () => mm.revert();
}

export function Flame({ className = '' }: { className?: string }) {
    return (
        <svg className={'lp-flame ' + className} viewBox="150 70 212 276" aria-hidden="true">
            <defs>
                <linearGradient id="lp-f" x1="256" y1="84" x2="256" y2="330" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#ffb347" />
                    <stop offset="1" stopColor="#f4732a" />
                </linearGradient>
            </defs>
            <path fill="url(#lp-f)" d="M256 84 C304 152 344 192 344 248 C344 300 304 332 256 332 C208 332 168 300 168 248 C168 192 208 152 256 84 Z" />
            <path className="lp-core" fill="#ffe9b0" d="M256 176 C280 212 298 234 298 264 C298 292 279 310 256 310 C233 310 214 292 214 264 C214 234 232 212 256 176 Z" />
        </svg>
    );
}

const ABOUT: Record<string, string> = {
    editorial: 'Malinis at maliwanag, malalaking titulo.',
    geometric: 'Matatapang na hugis at kulay.',
    vintage: 'Lumang papel at malalim na maroon.',
    papercraft: 'Ginupit na papel, parang storybook.',
    scrapbook: 'Kraft paper, tape at mga litrato.',
    notebook: 'Parang pahina ng notebook.',
};

export default function Landing({ onSignUp, onSignIn, onApp }: { onSignUp: () => void; onSignIn: () => void; onApp: () => void }) {
    const root = useRef<HTMLDivElement>(null);
    const scene = useRef<HTMLElement>(null);
    useLayoutEffect(() => (scene.current ? playScene(scene.current) : undefined), []);
    const [design, setDesign] = useState<DesignId>('scrapbook');
    useEffect(() => {
        document.body.style.backgroundColor = '#070d18';
        let frame = 0;
        const paint = () => {
            frame = 0;
            const all = document.documentElement.scrollHeight - window.innerHeight;
            const d = all > 0 ? Math.min(1, Math.max(0, window.scrollY / all)) : 0;
            // Dark through the opening scene, then morning comes.
            root.current?.style.setProperty('--dawn', Math.max(0, (d - 0.62) / 0.38).toFixed(3));
        };
        const on = () => {
            if (!frame) frame = window.requestAnimationFrame(paint);
        };
        paint();
        window.addEventListener('scroll', on, { passive: true });
        window.addEventListener('resize', on);
        return () => {
            window.removeEventListener('scroll', on);
            window.removeEventListener('resize', on);
            window.cancelAnimationFrame(frame);
            document.body.style.backgroundColor = '';
        };
    }, []);
    return (
        <div className="lp" ref={root}>
            <div className="lp-sky" aria-hidden="true" />
            <div className="lp-dawn" aria-hidden="true" />
            <header className="lp-nav">
                <span className="lp-brand">
                    <Flame /> ILAW Planner
                </span>
                <nav aria-label="Main">
                    <button type="button" className="lp-link lp-wide" onClick={onApp}>
                        Android app
                    </button>
                    <button type="button" className="lp-link" onClick={onSignIn}>
                        Mag-sign in
                    </button>
                </nav>
            </header>

            <main>
                <section className="lp-hero" ref={scene}>
                    <div className="lp-light" aria-hidden="true" />
                    <div className="lp-say">
                        <Flame className="lp-lamp" />
                        <h1>Lesson plan na, hindi pa umaga.</h1>
                        <p className="lp-lead">I-upload ang Budget of Work mo. Gagawin ng ILAW ang lesson plan, PowerPoint at learning materials.</p>
                        <div className="lp-actions">
                            <button type="button" className="lp-cta" onClick={onSignUp}>
                                Mag-sign up
                            </button>
                            <button type="button" className="lp-ghost" onClick={onApp}>
                                Kunin ang app
                            </button>
                        </div>
                    </div>
                    <div className="lp-stage">
                        <div className="lp-laptop">
                            <img src="./landing/laptop.webp" width={1280} height={800} alt="ILAW sa laptop: ang form para sa lesson plan, na may pagpipiliang PowerPoint at IMs" />
                            <span className="lp-shade" aria-hidden="true" />
                        </div>
                        <div className="lp-phone">
                            <img src="./landing/phone.webp" width={600} height={1240} alt="ILAW sa phone: ang home screen na may Gumawa ng lesson plan" />
                        </div>
                    </div>
                    <h2 className="lp-told">Isang topic, handa na ang buong klase.</h2>
                    <div className="lp-cards">
                        <article className="lp-card">
                            <img src="./landing/plan.webp" alt="Bahagi ng lesson plan" />
                            <div>
                                <h3>Lesson plan</h3>
                                <p>Nasa ILAW format, sunod sa Budget of Work mo.</p>
                            </div>
                        </article>
                        <article className="lp-card">
                            <img src="./designs/geometric.png" alt="Halimbawa ng PowerPoint" />
                            <div>
                                <h3>PowerPoint</h3>
                                <p>Galing sa lesson plan, isa bawat session.</p>
                            </div>
                        </article>
                        <article className="lp-card">
                            <img src="./landing/key.webp" alt="Bahagi ng answer key" />
                            <div>
                                <h3>IMs at test</h3>
                                <p>Reading, activity sheet, at test na may answer key.</p>
                            </div>
                        </article>
                    </div>
                </section>

                <section className="lp-sec lp-designs">
                    <div>
                        <h2>Anim na itsura para sa slides mo.</h2>
                        <ul>
                            {DESIGNS.filter((d) => d.ready).map((d) => (
                                <li key={d.id}>
                                    <button type="button" aria-pressed={design === d.id} onClick={() => setDesign(d.id)}>
                                        <span>{d.name}</span>
                                        <small>{ABOUT[d.id]}</small>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="lp-slide lp-lit">
                        <img key={design} src={designPreview(design)} loading="lazy" alt={'Halimbawa ng design na ' + design} />
                    </div>
                </section>

                <section className="lp-sec">
                    <h2>Tatlong hakbang lang.</h2>
                    <ol className="lp-steps">
                        <li>
                            <h3>I-upload</h3>
                            <p>Ang Budget of Work mo: PDF, Word, Excel o malinaw na litrato.</p>
                        </li>
                        <li>
                            <h3>Piliin</h3>
                            <p>Ang competency at ilang session. Lagyan ng tsek kung gusto mo rin ng PowerPoint at IMs.</p>
                        </li>
                        <li>
                            <h3>I-review at i-download</h3>
                            <p>Ikaw pa rin ang masusunod. Pwede mong i-edit sa Word at PowerPoint.</p>
                        </li>
                    </ol>
                </section>

                <section className="lp-end">
                    <Flame />
                    <h2>Matulog ka nang maaga ngayong gabi.</h2>
                    <p>Sa laptop o Android. Gumagamit ng credits.</p>
                    <div className="lp-actions">
                        <button type="button" className="lp-cta" onClick={onSignUp}>
                            Mag-sign up
                        </button>
                        <button type="button" className="lp-ghost" onClick={onApp}>
                            Kunin ang app
                        </button>
                    </div>
                </section>
            </main>
            <footer className="lp-foot">
                <p>Gawa ng isang guro para sa mga guro. Hindi ito opisyal na app ng DepEd. AI ang gumagawa ng draft, kaya suriin muna bago gamitin sa klase.</p>
            </footer>
        </div>
    );
}
