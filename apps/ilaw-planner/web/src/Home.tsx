// The home screen: where to start (a lesson plan, in MugnAi) under the lamp, then the tools that work from a plan, then the rest.
import { useEffect, useState } from 'react';
import { ChevronRight, Coins, FileText } from 'lucide-react';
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

function greeting(d: Date): string {
    const h = d.getHours();
    if (h >= 5 && h < 12) return 'Magandang umaga';
    if (h === 12) return 'Magandang tanghali';
    if (h > 12 && h < 18) return 'Magandang hapon';
    return 'Magandang gabi';
}

function dateText(d: Date): string {
    try {
        return d.toLocaleDateString('fil-PH', { weekday: 'long', month: 'long', day: 'numeric' });
    } catch {
        return d.toDateString();
    }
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

/** What each tool makes, in a few words. */
const SHORT: Record<string, string> = { panindutai: 'PowerPoint', ims: 'IMs para sa klase', activities: 'Laro sa phone' };

export default function Home({ apps, onOpen, onPlan, name: accountName, credits }: { apps: HomeApp[]; onOpen: (id: string, from: DOMRect) => void; onPlan: (id: string) => void; name?: string; credits?: number }) {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const t = window.setInterval(() => setNow(new Date()), 30000);
        return () => window.clearInterval(t);
    }, []);
    const name = callName(accountName || loadForm()?.teacher || '');
    const main = apps.find((a) => a.id === 'mugnai');
    const tools = apps.filter((a) => SHORT[a.id]);
    const rest = apps.filter((a) => a !== main && !SHORT[a.id]);
    const last = main ? loadPlans()[0] : undefined;
    const say = (a: HomeApp) => a.name + ': ' + a.about + (a.status === 'busy' ? ' (working on your plan)' : a.status === 'review' ? ' (objectives ready to review)' : a.status === 'ready' ? ' (plan ready)' : '');
    const icon = (a: HomeApp) => (
        <span className="home-icon">
            <img src={a.icon} alt="" width={64} height={64} draggable={false} />
            {a.status !== 'idle' && <span className={'home-badge ' + (a.status === 'busy' ? 'busy' : 'ready')} />}
        </span>
    );
    const press = (a: HomeApp) => (e: React.MouseEvent<HTMLButtonElement>) => onOpen(a.id, e.currentTarget.getBoundingClientRect());

    return (
        <div className="home">
            <div className="home-inner">
                <header className="home-hello">
                    <div>
                        <h1 className="home-greet">
                            {greeting(now)}, {name}!
                        </h1>
                        <p className="home-date">{dateText(now)}</p>
                    </div>
                    {credits !== undefined && (
                        <button type="button" className="home-credits" onClick={(e) => onOpen('store', e.currentTarget.getBoundingClientRect())}>
                            <Coins className="h-4 w-4" aria-hidden="true" /> {credits} {credits === 1 ? 'credit' : 'credits'}
                        </button>
                    )}
                </header>

                <nav aria-label="Apps">
                    {main && (
                        <button type="button" className="home-app home-main" aria-label={say(main)} onClick={press(main)}>
                            {icon(main)}
                            <span className="home-main-text">
                                <span className="home-main-title">
                                    {main.status === 'busy' ? 'Ginagawa ang lesson plan mo' : main.status === 'review' ? 'Tingnan ang objectives' : main.status === 'ready' ? 'Handa na ang lesson plan mo' : 'Gumawa ng lesson plan'}
                                </span>
                                <span className="home-main-note">{main.status === 'idle' ? 'MugnAi. Pwedeng may kasamang PowerPoint at IMs.' : 'Buksan ang MugnAi'}</span>
                            </span>
                            <ChevronRight className="home-go" aria-hidden="true" />
                        </button>
                    )}
                    {last && (
                        <button type="button" className="home-last" onClick={() => onPlan(last.id)}>
                            <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
                            <span>
                                <b>{last.title}</b>
                                <small>Huling lesson plan mo</small>
                            </span>
                            <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
                        </button>
                    )}
                    {tools.length > 0 && (
                        <div className="home-tools">
                            {tools.map((a) => (
                                <button key={a.id} type="button" className={'home-app home-tool home-' + a.id} title={a.about} aria-label={say(a)} onClick={press(a)}>
                                    {icon(a)}
                                    <span className="home-tool-name">{a.name}</span>
                                    <span className="home-tool-note">{SHORT[a.id]}</span>
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="home-grid">
                        {rest.map((a) => (
                            <button key={a.id} type="button" className="home-app" title={a.about} aria-label={say(a)} onClick={press(a)}>
                                {icon(a)}
                                <span className="home-label">{a.name}</span>
                            </button>
                        ))}
                    </div>
                </nav>
            </div>
        </div>
    );
}
