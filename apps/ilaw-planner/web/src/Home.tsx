// The home screen: an app gallery like a phone's. Each tool of the app is an icon (MugnAi, Lesson Plans).
import { useEffect, useState } from 'react';
import { Coins } from 'lucide-react';
import { loadForm } from './lib/storage';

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

export default function Home({ apps, onOpen, name: accountName, credits }: { apps: HomeApp[]; onOpen: (id: string, from: DOMRect) => void; name?: string; credits?: number }) {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const t = window.setInterval(() => setNow(new Date()), 30000);
        return () => window.clearInterval(t);
    }, []);
    const name = callName(accountName || loadForm()?.teacher || '');

    return (
        <div className="home">
            <div className="home-inner">
                <header className="home-hello">
                    <h1 className="home-greet">
                        {greeting(now)}, {name}!
                    </h1>
                    <p className="home-date">{dateText(now)}</p>
                    {credits !== undefined && (
                        <button type="button" className="home-credits" onClick={(e) => onOpen('store', e.currentTarget.getBoundingClientRect())}>
                            <Coins className="h-4 w-4" aria-hidden="true" /> {credits} {credits === 1 ? 'credit' : 'credits'}
                        </button>
                    )}
                </header>

                <nav className="home-grid" aria-label="Apps">
                    {apps.map((a) => (
                        <button
                            key={a.id}
                            type="button"
                            className="home-app"
                            title={a.about}
                            aria-label={a.name + ': ' + a.about + (a.status === 'busy' ? ' (working on your plan)' : a.status === 'review' ? ' (objectives ready to review)' : a.status === 'ready' ? ' (plan ready)' : '')}
                            onClick={(e) => onOpen(a.id, e.currentTarget.getBoundingClientRect())}
                        >
                            <span className="home-icon">
                                <img src={a.icon} alt="" width={64} height={64} draggable={false} />
                                {a.status !== 'idle' && <span className={'home-badge ' + (a.status === 'busy' ? 'busy' : 'ready')} />}
                            </span>
                            <span className="home-label">{a.name}</span>
                        </button>
                    ))}
                </nav>
            </div>
        </div>
    );
}
