// The first page a visitor of the website sees: a dark room where one lamp (ilaw) lights the app. Every picture is a real
// screen or sample of ILAW. The look follows the Kiln theme of Hallmark (MIT).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './landing.css';
import { DESIGNS, designPreview } from './lib/designs';
import type { DesignId } from './lib/designs';

gsap.registerPlugin(ScrollTrigger);
// The address bar of a phone hides and shows while scrolling: that is not a new screen size.
ScrollTrigger.config({ ignoreMobileResize: true });

/** Moves the page. When it opens, the lamp lights by itself, the laptop turns to face the visitor and the phone comes in.
 *  Further down, the three things ILAW makes slide over each other while the visitor scrolls. With less motion asked for,
 *  or on a very short screen, everything is simply laid out. */
function play(page: HTMLElement) {
    const mm = gsap.matchMedia(page);
    mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.timeline({ delay: 0.15 })
            .from('.lp-lamp', { scale: 0, duration: 0.45, ease: 'back.out(2.4)' })
            .from('.lp-light', { opacity: 0, scale: 0.2, duration: 1.5, ease: 'power2.out' }, 0.25)
            .from('.lp-laptop', { rotationX: 68, y: 90, duration: 1.5, ease: 'power3.out' }, 0.3)
            .from('.lp-shade', { opacity: 0.9, duration: 1.3, ease: 'power1.inOut' }, 0.4)
            .from('.lp-phone', { x: 120, y: 60, rotationY: -60, opacity: 0, duration: 1, ease: 'power3.out' }, 1);
    });
    mm.add('(prefers-reduced-motion: no-preference) and (min-height: 600px)', () => {
        const make = page.querySelector<HTMLElement>('.lp-make')!;
        make.classList.add('lp-live');
        const items = gsap.utils.toArray<HTMLElement>('.lp-item', make);
        const pic = (i: number) => items[i].querySelector('.lp-pic');
        const say = (i: number) => items[i].querySelector('.lp-text');
        const t = gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: { trigger: make, start: 'top top', end: () => '+=' + make.clientHeight * 1.5, pin: true, scrub: 0.4, invalidateOnRefresh: true },
        });
        for (let i = 1; i < items.length; i++) {
            const at = i - 0.75;
            t.to(say(i - 1), { autoAlpha: 0, y: -24, duration: 0.25 }, at)
                .fromTo(pic(i), { y: () => make.clientHeight * 1.05, rotationX: -28 }, { y: 0, rotationX: 0, duration: 0.7, ease: 'power1.out' }, at)
                .to(pic(i - 1), { scale: 0.93, y: -22, opacity: 0.35, duration: 0.7 }, at)
                .fromTo(say(i), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.22 }, at + 0.55);
        }
        t.to({}, { duration: 0.35 });
        return () => make.classList.remove('lp-live');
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

const MADE: { name: string; about: string; src: string; tall?: string; alt: string }[] = [
    { name: 'Lesson plan', about: 'Nasa ILAW format, at nakasunod sa competency ng Budget of Work mo.', src: './landing/plan.webp', alt: 'Bahagi ng lesson plan: learner context at learning experience' },
    { name: 'PowerPoint', about: 'Galing mismo sa lesson plan, isa para sa bawat session.', src: './designs/geometric.png', tall: './landing/decks.webp', alt: 'Halimbawa ng PowerPoint' },
    { name: 'IMs at test', about: 'Reading, activity sheet at visual aid. May test din na may answer key.', src: './landing/key.webp', alt: 'Bahagi ng answer key at scoring guide' },
];

export default function Landing({ onSignUp, onSignIn, onApp }: { onSignUp: () => void; onSignIn: () => void; onApp: () => void }) {
    const root = useRef<HTMLDivElement>(null);
    const [design, setDesign] = useState<DesignId>('scrapbook');
    useLayoutEffect(() => (root.current ? play(root.current) : undefined), []);
    useEffect(() => {
        document.body.style.backgroundColor = '#0a0504';
        return () => {
            document.body.style.backgroundColor = '';
        };
    }, []);
    const actions = (
        <div className="lp-actions">
            <button type="button" className="lp-cta" onClick={onSignUp}>
                Mag-sign up
            </button>
            <button type="button" className="lp-ghost" onClick={onApp}>
                Kunin ang app
            </button>
        </div>
    );
    return (
        <div className="lp" ref={root}>
            <header className="lp-nav">
                <span className="lp-brand">
                    <Flame /> ILAW Planner
                </span>
                <nav aria-label="Main">
                    <button type="button" className="lp-link lp-wide" onClick={onApp}>
                        Android app
                    </button>
                    <button type="button" className="lp-ghost lp-small" onClick={onSignIn}>
                        Mag-sign in
                    </button>
                </nav>
            </header>

            <main>
                <section className="lp-hero lp-box">
                    <div>
                        <h1>Lesson plan na, hindi pa umaga.</h1>
                        <p className="lp-lead">I-upload ang Budget of Work mo. Gagawin ng ILAW ang lesson plan, PowerPoint at learning materials.</p>
                        {actions}
                    </div>
                    <div className="lp-stage">
                        <div className="lp-room" aria-hidden="true">
                            <div className="lp-light" />
                            <Flame className="lp-lamp" />
                        </div>
                        <div className="lp-laptop">
                            <img src="./landing/laptop.webp" width={1280} height={800} alt="ILAW sa laptop: ang form para sa lesson plan, na may pagpipiliang PowerPoint at IMs" />
                            <span className="lp-shade" aria-hidden="true" />
                        </div>
                        <div className="lp-phone">
                            <img src="./landing/phone.webp" width={600} height={1240} alt="ILAW sa phone: ang home screen na may Gumawa ng lesson plan" />
                        </div>
                    </div>
                </section>

                <section className="lp-make">
                    <div className="lp-box">
                        <h2>Isang topic, handa na ang buong klase.</h2>
                        <div className="lp-items">
                            {MADE.map((m) => (
                                <article className="lp-item" key={m.name}>
                                    <div className="lp-text">
                                        <h3>{m.name}</h3>
                                        <p>{m.about}</p>
                                    </div>
                                    <picture>
                                        {m.tall && <source media="(max-width: 859px)" srcSet={m.tall} />}
                                        <img className="lp-pic" src={m.src} alt={m.alt} />
                                    </picture>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="lp-designs lp-box">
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
                    <div className="lp-slide">
                        <img key={design} src={designPreview(design)} loading="lazy" alt={'Halimbawa ng design na ' + design} />
                    </div>
                </section>

                <section className="lp-how lp-box">
                    <h2>Tatlong hakbang lang.</h2>
                    <ol>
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
                    <div className="lp-box">
                        <h2>Matulog ka nang maaga ngayong gabi.</h2>
                        <div>
                            <p>Sa laptop o Android. Gumagamit ng credits.</p>
                            {actions}
                        </div>
                    </div>
                </section>
            </main>
            <footer className="lp-foot lp-box">
                <p>Gawa ng isang guro para sa mga guro. Hindi ito opisyal na app ng DepEd. AI ang gumagawa ng draft, kaya suriin muna bago gamitin sa klase.</p>
            </footer>
        </div>
    );
}
