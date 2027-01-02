// The first page a visitor of the website sees, in the look of the whole app: boxes of thick glass over drifting pages.
// Every picture is a real screen or sample of ILAW.
import { useRef, useState } from 'react';
import './theme.css';
import './page.css';
import './landing.css';
import { Flame } from './components/Flame';
import { DESIGNS, designPreview } from './lib/designs';
import type { DesignId } from './lib/designs';
import { useGlassPage } from './lib/page';

const ABOUT: Record<string, string> = {
    editorial: 'Malinis at maliwanag, malalaking titulo.',
    geometric: 'Matatapang na hugis at kulay.',
    vintage: 'Lumang papel at malalim na maroon.',
    papercraft: 'Ginupit na papel, parang storybook.',
    scrapbook: 'Kraft paper, tape at mga litrato.',
    notebook: 'Parang pahina ng notebook.',
};

const MADE: { name: string; about: string; src: string; alt: string }[] = [
    { name: 'Lesson plan', about: 'Nasa ILAW format, at nakasunod sa competency ng Budget of Work mo.', src: './landing/plan.webp', alt: 'Bahagi ng lesson plan: learner context at learning experience' },
    { name: 'PowerPoint', about: 'Galing mismo sa lesson plan, isa para sa bawat session.', src: './designs/geometric.png', alt: 'Halimbawa ng PowerPoint' },
    { name: 'IMs at test', about: 'Reading, activity sheet at visual aid. May test din na may answer key.', src: './landing/key.webp', alt: 'Bahagi ng answer key at scoring guide' },
];

export default function Landing({ onSignUp, onSignIn, onApp }: { onSignUp: () => void; onSignIn: () => void; onApp: () => void }) {
    const host = useRef<HTMLDivElement>(null);
    const { live, still } = useGlassPage(host);
    const [design, setDesign] = useState<DesignId>('scrapbook');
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
        <div className="pg lp" data-live={live} data-still={still}>
            <div className="lp-host" data-host ref={host}>
                <header className="pane lp-nav" data-top="">
                    <span className="lp-brand">
                        <Flame /> Ilaw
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
                    <section className="lp-hero">
                        <div className="pane lp-say">
                            <h1>Lesson plan na, hindi pa umaga.</h1>
                            <p className="lp-lead">Piliin ang grade, subject at term. Gagawin ng ILAW ang lesson plan, PowerPoint at learning materials.</p>
                            {actions}
                        </div>
                        <div className="lp-stage">
                            <img className="lp-laptop" src="./landing/laptop.webp" width={1280} height={800} alt="ILAW sa laptop: ang home screen na may apat na hakbang mula Budget of Work hanggang lesson plan" />
                            <img className="lp-phone" src="./landing/phone.webp" width={600} height={1240} alt="ILAW sa phone: ang form para sa lesson plan" />
                        </div>
                    </section>

                    <section className="lp-items" aria-label="Ang nagagawa ng ILAW">
                        {MADE.map((m) => (
                            <article className="pane lp-item" key={m.name}>
                                <img src={m.src} alt={m.alt} loading="lazy" />
                                <h2>{m.name}</h2>
                                <p>{m.about}</p>
                            </article>
                        ))}
                    </section>

                    <section className="pane lp-how">
                        <h2>Mula Budget of Work hanggang lesson plan</h2>
                        <ol>
                            <li>
                                <b>1</b>
                                <h3>Piliin ang grade, subject at term</h3>
                                <p>Lalabas agad ang mga competency mula sa Budget of Work ng DepEd. Pwede ring sarili mong BOW.</p>
                            </li>
                            <li>
                                <b>2</b>
                                <h3>Piliin ang competency at ilang session</h3>
                                <p>Lagyan ng tsek kung gusto mo rin ng PowerPoint at IMs.</p>
                            </li>
                            <li>
                                <b>3</b>
                                <h3>I-review at i-download</h3>
                                <p>Ikaw pa rin ang masusunod. Pwede mong i-edit sa Word at PowerPoint.</p>
                            </li>
                        </ol>
                    </section>

                    <section className="pane lp-designs">
                        <div>
                            <h2>Anim na itsura para sa slides mo</h2>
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
                        <img key={design} src={designPreview(design)} loading="lazy" alt={'Halimbawa ng design na ' + design} />
                    </section>

                    <section className="pane lp-end">
                        <h2>Matulog ka nang maaga ngayong gabi.</h2>
                        <p>Sa laptop o Android. Gumagamit ng credits.</p>
                        {actions}
                    </section>
                </main>
                <footer className="lp-foot">
                    <p>Gawa ng isang guro para sa mga guro. Hindi ito opisyal na app ng DepEd. AI ang gumagawa ng draft, kaya suriin muna bago gamitin sa klase.</p>
                </footer>
            </div>
        </div>
    );
}
