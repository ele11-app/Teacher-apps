import { useState } from 'react';
import { ScanSearch, Upload, X } from 'lucide-react';

export interface PictureSlot {
    /** Session number (Visual Aid kD). */
    k: number;
    title: string;
    has: boolean;
}

/** Above the plan: add your own picture to a visual aid (e.g., made in Canva or the Gemini app), or remove one. */
export default function PicturesPanel(props: {
    slots: PictureSlot[];
    disabled: boolean;
    onChange: (k: number, file: File | null) => Promise<void>;
    onCheckAll: () => Promise<void>;
}) {
    const [busy, setBusy] = useState(0);
    const [checking, setChecking] = useState(false);
    const [confirm, setConfirm] = useState(0);
    if (!props.slots.length) return null;
    const run = async (k: number, file: File | null) => {
        setBusy(k);
        try {
            await props.onChange(k, file);
        } finally {
            setBusy(0);
            setConfirm(0);
        }
    };
    return (
        <div className="mt-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                <button
                    type="button"
                    disabled={props.disabled || checking || !!busy}
                    onClick={async () => {
                        setChecking(true);
                        try {
                            await props.onCheckAll();
                        } finally {
                            setChecking(false);
                        }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                    <ScanSearch className="h-4 w-4" />
                    {checking ? 'Checking pictures... (about a minute)' : 'Check all pictures with AI'}
                </button>
                <p className="mt-1.5 text-xs text-stone-700">
                    The AI looks at every picture from the internet in this plan and its PowerPoints. A picture that does not fit the lesson is replaced with
                    one that does, or removed. Your own pictures are not changed.
                </p>
            </div>
            <p className="font-semibold text-navy">Pictures in the visual aids</p>
            <p className="mb-2 text-xs text-stone-600">
                Add your own picture to replace one, for example a visual you made in Canva or the Gemini app and downloaded as JPG or PNG. It is saved with this plan
                and included when you print or download.
            </p>
            <ul aria-label="Visual aid pictures" className="space-y-1.5">
                {props.slots.map((s) => (
                    <li key={s.k} className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-stone-800">
                            <b>{s.k}D</b> {s.title} <span className="text-xs text-stone-500">{s.has ? '(has a picture)' : '(no picture)'}</span>
                        </span>
                        <label
                            className={
                                'inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:border-amber-400 ' +
                                (props.disabled || busy ? 'pointer-events-none opacity-50' : '')
                            }
                        >
                            <Upload className="h-3.5 w-3.5" />
                            {busy === s.k ? 'Adding...' : s.has ? 'Replace picture' : 'Add picture'}
                            <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                aria-label={'Picture for Visual Aid ' + s.k + 'D'}
                                disabled={props.disabled || !!busy || checking}
                                onChange={(e) => {
                                    const f = e.target.files && e.target.files[0];
                                    e.target.value = '';
                                    if (f) run(s.k, f);
                                }}
                            />
                        </label>
                        {s.has && (
                            <button
                                type="button"
                                disabled={props.disabled || !!busy || checking}
                                onClick={() => (confirm === s.k ? run(s.k, null) : setConfirm(s.k))}
                                onBlur={() => setConfirm((c) => (c === s.k ? 0 : c))}
                                className={
                                    'inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold disabled:opacity-50 ' +
                                    (confirm === s.k ? 'bg-red-600 text-white' : 'text-stone-600 hover:bg-stone-100')
                                }
                            >
                                <X className="h-3.5 w-3.5" />
                                {confirm === s.k ? 'Tap again to remove' : 'Remove'}
                            </button>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
