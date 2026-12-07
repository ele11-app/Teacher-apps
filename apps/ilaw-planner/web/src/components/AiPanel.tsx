import { useEffect, useState } from 'react';
import { loadOwnKey, post, saveOwnKey } from '../lib/api';
import { Spinner, inputCls } from './ui';
import { accountsOn, cachedAccount } from '../lib/account';

interface Status {
    provider: string;
    source: string;
    model: string;
    ok: boolean;
    message: string;
}

/** Step 7: the teacher's own free Gemini key (kept only on this phone), which the AI uses to write the plans. */
export default function AiPanel() {
    const [status, setStatus] = useState<Status | null>(null);
    const [checking, setChecking] = useState(false);
    const [own, setOwn] = useState(loadOwnKey);
    const [draft, setDraft] = useState('');
    const [editing, setEditing] = useState(() => !loadOwnKey());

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

    // With ILAW accounts the admin may give a key, or allow only theirs.
    const acct = accountsOn() ? cachedAccount() : null;
    const given = !!(acct && acct.assigned_key);
    const ownOff = !!(acct && !acct.own_key_allowed && !acct.assigned_key);
    const label = !status
        ? ''
        : status.provider === 'gemini'
          ? 'Google Gemini' + (given ? ' (the key your ILAW admin gave you)' : ', free tier (your own key)') + (status.model ? ' · ' + status.model : '')
          : status.message;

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
            {given || ownOff ? (
                <p className="text-xs text-stone-600">
                    {given ? 'Your ILAW admin gave you an AI key, so there is nothing to add here.' : 'Your ILAW admin has not given you an AI key yet, and using your own key is turned off. Please contact your admin.'}
                </p>
            ) : !editing ? (
                <p className="text-xs text-stone-600">
                    {own ? 'Your own free Gemini key is saved on this phone. ' : 'This app needs your own free Gemini key to write plans. '}
                    <button type="button" className="font-semibold text-navy underline underline-offset-2" onClick={() => setEditing(true)}>
                        {own ? 'Change or remove it' : 'Add my own key'}
                    </button>
                </p>
            ) : (
                <div className="space-y-1.5">
                    <p className="text-xs text-stone-600">
                        Get a free key: open{' '}
                        <a className="font-semibold text-navy underline underline-offset-2" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                            aistudio.google.com/apikey
                        </a>
                        , sign in with your Google account, tap <b>Create API key</b>, copy it, and paste it here. It is kept only on this phone and sent only to Google
                        Gemini.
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
