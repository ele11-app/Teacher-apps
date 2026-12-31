// The home screen, "Payapa": one question (what will you teach tomorrow?) and the box to begin it, then every other tool.
// Each part lies on its own slab of thick glass (lib/glass.ts), over pages that drift in the wind (lib/books.ts).
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ArrowRight, Coins, Download, FileText, Gamepad2, House, type LucideIcon, Menu, NotebookPen, Presentation, ShieldCheck, Sparkles, User } from 'lucide-react';
import './home.css';
import { Flame } from './components/Flame';
import { GLASS, THEME } from './lib/backdrop';
import { type Prices, priceOf, unitsOfPlan } from './lib/credits';
import { mayMove, openSky } from './lib/sky';
import { DEFAULT_FORM, sessionCountOf } from './options';
import { loadForm, loadPlans } from './lib/storage';

/** idle = nothing to show; busy = still working; review / ready = objectives or a plan finished while the teacher was here. */
export type AppStatus = 'idle' | 'busy' | 'review' | 'ready';

export interface HomeApp {
    id: string;
    name: string;
    icon: string;
    /** What the app does, in a few words (read by screen readers and shown when the mouse rests on it). */
    about: string;
    status: AppStatus;
}
/** A lesson begun here; MugnAi goes on with it. */
export interface NewLesson {
    topic: string;
    sessions: number;
    slides: boolean;
    ims: boolean;
}

/** The name to greet the teacher by: the first name typed in step 1 (e.g., "Maria Santos" → "Maria"), else "Teacher". */
export function callName(full: string): string {
    let s = (full || '').trim();
    if (s.includes(',')) s = s.slice(s.indexOf(',') + 1).trim() || s.replace(/,/g, '');
    const t = s.split(/\s+/).filter(Boolean);
    if (!t.length) return 'Teacher';
    let name = t[0].endsWith('.') && t.length > 1 ? t[0] + ' ' + t[1] : t[0];
    if (name === name.toUpperCase()) name = name.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
    return name;
}

const LOOK: Record<string, { icon: LucideIcon; name: string; note: string }> = {
    panindutai: { icon: Presentation, name: 'PanindutAi', note: 'PowerPoint mula sa lesson plan' },
    ims: { icon: NotebookPen, name: 'Materials', note: 'IMs para sa klase' },
    activities: { icon: Gamepad2, name: 'Activities', note: 'Laro ng grupo sa phone' },
    plans: { icon: FileText, name: 'Mga plan', note: 'Lahat ng nagawa mo' },
    store: { icon: Coins, name: 'Credits', note: 'Presyo at top up' },
    account: { icon: User, name: 'Account', note: 'Detalye mo at sign out' },
    admin: { icon: ShieldCheck, name: 'Admin', note: 'Mga guro at bayad' },
    app: { icon: Download, name: 'Get the app', note: 'Para sa Android phone' },
    creator: { icon: Sparkles, name: 'Creator', note: 'Ang gumawa ng ILAW' },
};

/** One slab of thick glass with its words on it. */
function Slab({ children, className = '', thin, as: Tag = 'div', ...rest }: { children: ReactNode; className?: string; thin?: boolean; as?: 'div' | 'section' | 'header' | 'nav' } & React.HTMLAttributes<HTMLElement>) {
    return (
        <Tag className={'gl ' + className} {...rest}>
            <i data-glass="thick" data-ripple="0.1" data-refract={thin ? 30 : 54} data-bezel={thin ? 13 : 22} data-mag="1.08" data-tint={GLASS[THEME].tint} data-frost={GLASS[THEME].frost} aria-hidden="true" />
            <div className="gl-face">{children}</div>
        </Tag>
    );
}

function Switch({ on, set, title, note }: { on: boolean; set: (v: boolean) => void; title: string; note: string }) {
    return (
        <button type="button" role="switch" aria-checked={on} className="hm-switch" onClick={() => set(!on)}>
            <span>
                {title}
                <small>{note}</small>
            </span>
            <i aria-hidden="true" />
        </button>
    );
}

export default function Home({
    apps,
    onOpen,
    onPlan,
    onMake,
    name: accountName,
    credits,
    prices,
}: {
    apps: HomeApp[];
    onOpen: (id: string, from: DOMRect) => void;
    onPlan: (id: string) => void;
    onMake: (w: NewLesson) => void;
    name?: string;
    credits?: number;
    prices?: Prices;
}) {
    const [saved] = useState(loadForm);
    const [last] = useState(() => loadPlans()[0]);
    const name = callName(accountName || saved?.teacher || '');
    const main = apps.find((a) => a.id === 'mugnai');
    const tools = apps.filter((a) => a !== main && LOOK[a.id]).sort((a, b) => Object.keys(LOOK).indexOf(a.id) - Object.keys(LOOK).indexOf(b.id));
    const has = (id: string) => tools.some((a) => a.id === id);

    const [topic, setTopic] = useState('');
    // As in the last lesson.
    const [sessions, setSessions] = useState(() => sessionCountOf({ ...DEFAULT_FORM, ...(saved || {}) }));
    const [slides, setSlides] = useState(!!saved?.withSlides);
    const [ims, setIms] = useState(!!saved?.withIms);
    const total = prices ? priceOf(unitsOfPlan(sessions, slides, ims), prices) : 0;
    const klase = saved ? [saved.learningArea, (saved.gradeLevel || '').replace(/^Grade\s+/i, '')].filter(Boolean).join(' ') : '';

    const page = useRef<HTMLDivElement>(null);
    const [live, setLive] = useState(false);
    useLayoutEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        let gone = false;
        let stop: (() => void) | undefined;
        const from = '.hm-top, .hm-in > .gl, .hm-tools > .gl, .hm-bar';
        // All boxes wait out of sight; they come in when the pages are in the air.
        const ctx = gsap.context(() => gsap.set(from, { opacity: 0 }), page);
        const enter = (wait: number) =>
            !gone && ctx.add(() => void gsap.fromTo(from, { opacity: 0, y: 34 }, { opacity: 1, y: 0, duration: 0.95, stagger: 0.075, delay: wait, ease: 'power3.out', clearProps: 'opacity,transform' }));
        if (THEME !== 'books' || !mayMove()) enter(0.05);
        else
            Promise.all([import('./lib/glass'), openSky(THEME)])
                .then(([m, sky]) => {
                    if (gone) return;
                    const stormy = sky.flown && performance.now() - sky.since < 2500;
                    sky.blow(true);
                    stop = m.startGlass(sky, page.current!.querySelector<HTMLElement>('.hm-in')!, { idle: 0.55, lean: 4, onReady: () => setLive(true), onFail: () => setLive(false) });
                    enter(stormy ? 1.15 : 0.15);
                })
                .catch(() => enter(0));
        return () => {
            gone = true;
            stop?.();
            ctx.revert();
        };
    }, []);

    // The price steps when it changes.
    const price = useRef<HTMLElement>(null);
    const first = useRef(true);
    useEffect(() => {
        if (first.current) return void (first.current = false);
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.fromTo(price.current, { opacity: 0.3, y: 7 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out' });
    }, [total]);

    const press = (id: string) => (e: React.MouseEvent<HTMLElement>) => onOpen(id, e.currentTarget.getBoundingClientRect());
    const state = main && main.status !== 'idle' ? (main.status === 'busy' ? 'Ginagawa ang lesson plan mo' : main.status === 'review' ? 'Tingnan ang objectives' : 'Handa na ang lesson plan mo') : '';

    return (
        <div className="home hm" ref={page} data-live={live}>
            <div className="hm-in">
                <Slab thin as="header" className="hm-top">
                    <span className="hm-brand">
                        <Flame /> Ilaw
                    </span>
                    <nav aria-label="Main">
                        {has('plans') && (
                            <button type="button" className="hm-wide" onClick={press('plans')}>
                                Mga plan
                            </button>
                        )}
                        {has('account') && (
                            <button type="button" className="hm-wide" onClick={press('account')}>
                                Account
                            </button>
                        )}
                        {credits !== undefined && (
                            <button type="button" className="home-credits" onClick={press('store')}>
                                {credits} {credits === 1 ? 'credit' : 'credits'}
                            </button>
                        )}
                    </nav>
                </Slab>

                <Slab as="section" className="hm-hero">
                    <h1>Ano ang ituturo mo bukas, {name}?</h1>
                    <p>{main ? 'Ibigay ang topic. Si ILAW na ang susulat.' : 'Pumili ng gagawin mo ngayon.'}</p>
                    {state ? (
                        <button type="button" className="hm-last" onClick={press('mugnai')}>
                            <b>{state}</b> <ArrowRight aria-hidden="true" />
                        </button>
                    ) : (
                        main &&
                        last && (
                            <button type="button" className="hm-last" onClick={() => onPlan(last.id)}>
                                Huling plan: <b>{last.title}</b>
                            </button>
                        )
                    )}
                </Slab>

                {main && (
                    <Slab as="section" className="hm-new">
                        <form
                            aria-label="Bagong lesson"
                            onSubmit={(e) => {
                                e.preventDefault();
                                onMake({ topic, sessions, slides, ims });
                            }}
                        >
                            <h2>
                                Bagong lesson <span>{klase || <span className="home-label">MugnAi</span>}</span>
                            </h2>
                            <label htmlFor="hm-topic">Topic</label>
                            <input id="hm-topic" value={topic} maxLength={200} placeholder="Hal. Paano nabubuo ang bagyo" autoComplete="off" onChange={(e) => setTopic(e.target.value)} />
                            <fieldset>
                                <legend>Ilang session</legend>
                                {[1, 2, 3, 4, 5].map((n) => (
                                    <button key={n} type="button" aria-pressed={n === sessions} onClick={() => setSessions(n)}>
                                        {n}
                                    </button>
                                ))}
                            </fieldset>
                            <Switch on={slides} set={setSlides} title="PowerPoint" note="Isa bawat session" />
                            <Switch on={ims} set={setIms} title="IMs at test" note="May answer key" />
                            <div className="hm-go">
                                {prices && (
                                    <p>
                                        <b ref={price}>{total}</b> {total === 1 ? 'credit' : 'credits'}
                                    </p>
                                )}
                                <button type="submit" className="hm-make">
                                    Gumawa
                                </button>
                            </div>
                        </form>
                    </Slab>
                )}

                <nav className="hm-tools" id="hm-tools" aria-label="Iba pang gamit">
                    {tools.map((a) => {
                        const { icon: Icon, name: label, note } = LOOK[a.id];
                        return (
                            <Slab thin key={a.id} className="hm-tool">
                                <button type="button" className="home-app" title={a.about} aria-label={label + ': ' + a.about} onClick={press(a.id)}>
                                    <Icon aria-hidden="true" />
                                    <span className="home-label">{label}</span>
                                    <small>{note}</small>
                                </button>
                            </Slab>
                        );
                    })}
                </nav>
            </div>

            <nav className="hm-bar" aria-label="Mga pahina">
                <button type="button" aria-current="page" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
                    <House aria-hidden="true" />
                    Home
                </button>
                {(['plans', 'store', 'account'] as const).filter(has).map((id) => {
                    const Icon = LOOK[id].icon;
                    return (
                        <button key={id} type="button" onClick={press(id)}>
                            <Icon aria-hidden="true" />
                            {LOOK[id].name}
                        </button>
                    );
                })}
                <button type="button" onClick={() => document.getElementById('hm-tools')!.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                    <Menu aria-hidden="true" />
                    Iba pa
                </button>
            </nav>
        </div>
    );
}
