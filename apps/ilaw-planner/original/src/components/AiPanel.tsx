import { useEffect, useState } from 'react';
import { loadOwnKey, post, saveOwnKey } from '../lib/api';
import { Spinner, inputCls } from './ui';

interface Status {
    provider: string;
    source: string;
    model: string;
    ok: boolean;
    message: string;
}

/** Step 7: which AI writes the plans, and an optional Gemini key of the teacher's own (kept on this device). */
export default function AiPanel() {
    const [status, setStatus] = useState<Status | null>(null);
    const [checking, setChecking] = useState(false);
    const [own, setOwn] = useState(loadOwnKey);
    const [draft, setDraft] = useState('');
    const [editing, setEditing] = useState(false);

    const check = async () => {
        setChecking(true);
        try {
            setStatus(await post<Status>('/api/ai/status', {}));
        } catch (e) {
            setStatus({ provider: '', source: '', model: '', ok: false, message: (e as Error).message });
        } finally {
            setChecking(false);
        }
    };

    useEffect(() => {
        check();
    }, []);

    const label = !status
        ? ''
        : status.provider === 'gemini'
          ? 'Google Gemini, free tier' + (status.source === 'teacher' ? ' (your own key)' : " (the app's key)") + (status.model ? ' · ' + status.model : '')
          : "AppDeploy's built-in AI (uses AppDeploy credits)";

    return (
        <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm">
            <p className="font-semibold text-stone-800">AI service</p>
            <p className="flex items-center gap-2 text-stone-700" role="status">
                {checking && <Spinner className="text-amber-600" />}
                {checking ? 'Checking...' : status ? (status.ok ? label : status.message) : ''}
            </p>
            {status && status.ok && status.provider === 'gemini' && (
                <p className="text-xs text-stone-500">
                    The free tier allows a limited number of requests per minute and per day (the daily limit resets at 4:00 PM Philippine time). A 5-session plan needs
                    about 20-30 requests.
                </p>
            )}
            {!editing ? (
                <p className="text-xs text-stone-600">
                    {own ? 'Your own free Gemini key is used on this device. ' : 'Teachers can use their own free Gemini key, so they get their own daily limit. '}
                    <button type="button" className="font-semibold text-navy underline underline-offset-2" onClick={() => setEditing(true)}>
                        {own ? 'Change or remove it' : 'Add my own key'}
                    </button>
                </p>
            ) : (
                <div className="space-y-1.5">
                    <p className="text-xs text-stone-600">
                        Get a free key at <b>aistudio.google.com/apikey</b> (Create API key) and paste it here. It is kept only on this device and sent only to this app's
                        server to call Gemini.
                    </p>
                    <input
                        type="password"
                        autoComplete="off"
                        className={inputCls}
                        aria-label="Your Gemini API key"
                        placeholder={own ? 'Paste a new key, or leave empty to remove yours' : 'Paste your Gemini API key'}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <div className="flex gap-2">
                        <button
                            type="button"
                            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white"
                            onClick={() => {
                                saveOwnKey(draft);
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
        </div>
    );
}
