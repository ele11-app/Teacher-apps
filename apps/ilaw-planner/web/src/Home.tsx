// The home screen, "Payapa": one question (what will you teach tomorrow?), how a lesson plan is made from the Budget of Work
// and what is already there for it, then every other tool.
// Each part lies on its own slab of thick glass (lib/glass.ts), over pages that drift in the wind (lib/books.ts).
import { type ReactNode, useRef, useState } from 'react';
import { ArrowRight, Coins, Download, FileText, Gamepad2, House, type LucideIcon, Menu, NotebookPen, Presentation, ShieldCheck, Sparkles, User } from 'lucide-react';
import './theme.css';
import './home.css';
import { Flame } from './components/Flame';
import { GLASS, THEME } from './lib/backdrop';
import { type Prices, priceOf, unitsOfPlan } from './lib/credits';
import { useGlassPage } from './lib/page';
import { loadBowLibrary, loadForm, loadPlans } from './lib/storage';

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

export default function Home({
    apps,
    onOpen,
    onPlan,
    name: accountName,
    credits,
    prices,
    ready = true,
}: {
    apps: HomeApp[];
    onOpen: (id: string, from: DOMRect) => void;
    onPlan: (id: string) => void;
    name?: string;
    credits?: number;
    prices?: Prices;
    /** The account and the credits are read. */
    ready?: boolean;
}) {
    const [saved] = useState(loadForm);
    const [plans] = useState(() => loadPlans().slice(0, 3));
    const [bows] = useState(loadBowLibrary);
    const bow = bows.items.find((b) => b.id === bows.active) || bows.items[0];
    const name = callName(accountName || saved?.teacher || '');
    const main = apps.find((a) => a.id === 'mugnai');
    const tools = apps.filter((a) => a !== main && LOOK[a.id]).sort((a, b) => Object.keys(LOOK).indexOf(a.id) - Object.keys(LOOK).indexOf(b.id));
    const has = (id: string) => tools.some((a) => a.id === id);
    // What the credits are enough for: lesson plans only, one session each.
    const one = prices ? priceOf(unitsOfPlan(1, false, false), prices) : 0;
    const enough = credits !== undefined && one ? Math.floor(credits / one) : 0;

    const host = useRef<HTMLDivElement>(null);
    const bar = useRef<HTMLElement>(null);
    const { live, still } = useGlassPage(host, { ready, idle: 0.55, lean: 4 }, bar);

    const press = (id: string) => (e: React.MouseEvent<HTMLElement>) => onOpen(id, e.currentTarget.getBoundingClientRect());
    const state = main && main.status !== 'idle' ? (main.status === 'busy' ? 'Ginagawa ang lesson plan mo' : main.status === 'review' ? 'Tingnan ang objectives' : 'Handa na ang lesson plan mo') : '';

    return (
        <div className="home hm" data-live={live} data-still={still}>
            <div className="hm-in" data-host ref={host}>
                <Slab thin as="header" className="hm-top" data-top="">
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

                <div className="hm-grid">
                <Slab as="section" className="hm-hero">
                    <h1>Ano ang ituturo mo bukas, {name}?</h1>
                    <p>{main ? 'Nagsisimula ang lahat sa Budget of Work mo.' : 'Pumili ng gagawin mo ngayon.'}</p>
                    {state ? (
                        <button type="button" className="hm-last" onClick={press('mugnai')}>
                            <b>{state}</b> <ArrowRight aria-hidden="true" />
                        </button>
                    ) : (
                        main &&
                        plans.length > 0 && (
                            <div className="hm-lasts">
                                <p>Mga huling plan</p>
                                {plans.map((p) => (
                                    <button key={p.id} type="button" className="hm-last" onClick={() => onPlan(p.id)}>
                                        <b>{p.title}</b>
                                    </button>
                                ))}
                            </div>
                        )
                    )}
                </Slab>

                {main && (
                    <Slab as="section" className="hm-new">
                        <h2>Mula Budget of Work hanggang lesson plan</h2>
                        <ol className="hm-steps">
                            <li>
                                <b>1</b>
                                <span>Piliin ang grade, subject at term</span>
                                {bow ? <small className="hm-ok">Nasa ILAW na: {bow.label}</small> : <small>Lalabas agad ang mga competency mula sa Budget of Work ng DepEd. Pwede ring sarili mong BOW.</small>}
                            </li>
                            <li>
                                <b>2</b>
                                <span>Piliin ang competency at ilang session</span>
                                <small>May mungkahi si ILAW kung ilang araw ang kailangan.</small>
                            </li>
                            <li>
                                <b>3</b>
                                <span>Suriin ang objectives</span>
                                <small>Baguhin mo muna bago isulat ang buong plan.</small>
                            </li>
                            <li>
                                <b>4</b>
                                <span>I-download at gamitin</span>
                                <small>Word file. Pwede ring may PowerPoint, IMs at test.</small>
                            </li>
                        </ol>
                        <div className="hm-go">
                            {prices && credits !== undefined && (
                                <p>
                                    <b>{credits}</b>
                                    <small>
                                        {credits === 1 ? 'credit' : 'credits'}
                                        <br />
                                        {enough ? 'sapat sa ' + enough + ' session' : 'kulang pa sa isang session'}
                                    </small>
                                </p>
                            )}
                            <button type="button" className="hm-make" onClick={press('mugnai')}>
                                Buksan ang <span className="home-label">MugnAi</span>
                            </button>
                        </div>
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
            </div>

            <nav className="hm-bar" ref={bar} aria-label="Mga pahina">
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
