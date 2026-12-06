import { RotateCcw, ShieldCheck } from 'lucide-react';
import type { SessionReview } from '../types';

export interface CheckSlot extends SessionReview {
    k: number;
    focus: string;
}

/** What the final check of each session found and corrected, with a way to check a session again. */
export default function ChecksPanel({ slots, disabled, onCheck }: { slots: CheckSlot[]; disabled: boolean; onCheck: (k: number) => void }) {
    return (
        <div className="mt-3 rounded-xl border border-stone-200 bg-white p-3 text-sm">
            <p className="flex items-start gap-2 text-stone-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <span>
                    After each session is written, the AI checks it like a master teacher: the lesson flow, IMs, picture, PowerPoint and sheets must agree, every answer must be
                    correct, and the facts must be right. What it corrected is listed here. Still read the plan before you use it.
                </span>
            </p>
            <ul className="mt-3 space-y-3">
                {slots.map((s) => (
                    <li key={s.k} className="rounded-lg border border-stone-200 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-navy">
                                Session {s.k}
                                <span className="font-normal text-stone-500"> · {s.fixes.length ? s.fixes.length + (s.fixes.length === 1 ? ' correction' : ' corrections') : 'no problems found'}</span>
                            </span>
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => onCheck(s.k)}
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2 py-1 text-xs font-medium text-stone-700 hover:border-amber-400 hover:bg-amber-50 disabled:opacity-50"
                            >
                                <RotateCcw className="h-3.5 w-3.5" /> Check again
                            </button>
                        </div>
                        {s.focus && <p className="mt-0.5 text-xs text-stone-500">{s.focus}</p>}
                        {s.summary && <p className="mt-2 text-stone-700">{s.summary}</p>}
                        {s.fixes.length > 0 && (
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-700">
                                {s.fixes.map((f, j) => (
                                    <li key={j}>
                                        <span className="font-medium text-stone-800">{f.where}:</span> {f.problem || 'corrected'}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
