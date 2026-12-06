import { useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { geminiStatus } from './shim/gemini';
import { loadGeminiKey, saveGeminiKey } from './shim/keys';

/** The teacher's own free Gemini key (kept only on this phone), which the app uses to make and check rubrics. */
export default function GeminiKeyPanel({ onClose }: { onClose?: () => void }) {
    const [own, setOwn] = useState(loadGeminiKey);
    const [draft, setDraft] = useState('');
    const [editing, setEditing] = useState(() => !loadGeminiKey());
    const [status, setStatus] = useState<{ ok: boolean; model: string; message: string } | null>(null);
    const [checking, setChecking] = useState(false);

    const check = async () => {
        setChecking(true);
        try {
            setStatus(await geminiStatus());
        } finally {
            setChecking(false);
        }
    };
    useEffect(() => {
        check();
    }, []);

    return (
        <section className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200 sm:p-5" aria-label="Gemini key">
            <h2 className="flex items-center gap-2 text-base font-bold text-blue-900">
                <KeyRound className="h-4 w-4 text-amber-500" /> AI service: Google Gemini (free)
            </h2>
            <p className="mt-2 flex items-center gap-2 text-slate-700" role="status">
                {checking && <Loader2 className="h-4 w-4 animate-spin text-amber-500" />}
                {checking ? 'Checking...' : status ? status.message : ''}
            </p>
            {status && status.ok && (
                <p className="mt-1 text-xs text-slate-500">
                    The free tier allows a limited number of requests per minute and per day (the daily limit resets at 4:00 PM Philippine time). Making a rubric uses 1
                    request; checking one learner's output uses about 3 to 6.
                </p>
            )}
            {!editing ? (
                <p className="mt-2 text-xs text-slate-600">
                    {own ? 'Your own free Gemini key is saved on this phone. ' : 'This app needs your own free Gemini key. '}
                    <button type="button" className="font-semibold text-blue-900 underline underline-offset-2" onClick={() => setEditing(true)}>
                        {own ? 'Change or remove it' : 'Add my key'}
                    </button>
                    {onClose && (
                        <button type="button" className="ml-3 text-slate-500 underline underline-offset-2" onClick={onClose}>
                            Close
                        </button>
                    )}
                </p>
            ) : (
                <div className="mt-2 space-y-2">
                    <p className="text-xs text-slate-600">
                        Get a free key: open{' '}
                        <a className="font-semibold text-blue-900 underline underline-offset-2" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                            aistudio.google.com/apikey
                        </a>
                        , sign in with your Google account, tap <b>Create API key</b>, copy it, and paste it here. It is kept only on this phone and sent only to Google
                        Gemini. You can use the same key as in ILAW Planner.
                    </p>
                    <input
                        type="password"
                        autoComplete="off"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
                        aria-label="Your Gemini API key"
                        placeholder={own ? 'Paste a new key, or leave empty to remove yours' : 'Paste your Gemini API key'}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <div className="flex gap-3">
                        <button
                            type="button"
                            className="rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white"
                            onClick={() => {
                                saveGeminiKey(draft);
                                setOwn(draft.trim());
                                setDraft('');
                                setEditing(false);
                                check();
                            }}
                        >
                            {draft.trim() ? 'Save key' : own ? 'Remove my key' : 'Close'}
                        </button>
                        <button type="button" className="text-xs underline" onClick={() => setEditing(false)}>
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
