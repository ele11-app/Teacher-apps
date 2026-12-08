import { useEffect, useState } from 'react';
import { KEY_PARTS, claudeOn, loadClaudeKey, loadOwnKey, loadPartKeys, post, saveClaudeKey, saveOwnKey, savePartKey, setClaudeOn } from '../lib/api';
import type { KeyPart } from '../lib/api';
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
          ? 'Google Gemini' + (given ? ' (the key your ILAW admin gave you)' : ' (your own key)') + (status.model ? ' · ' + status.model : '')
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
                    {own ? 'Your own Gemini key (…' + own.slice(-4) + ') is saved on this phone. ' : 'This app needs your own free Gemini key to write plans. '}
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
            {!given && !ownOff && <PartKeys />}
            {!ownOff && (!acct || acct.own_key_allowed) && <ClaudeKey hasGemini={given || !!own} />}
        </div>
    );
}

/**
 * Optional: write the plans with Claude Haiku 5.5 (the teacher's own paid key from platform.claude.com). The Gemini key
 * stays as the backup: when Claude cannot answer (credits used up, busy, an error), that part is made with Gemini.
 */
function ClaudeKey(props: { hasGemini: boolean }) {
    const [saved, setSaved] = useState(loadClaudeKey);
    const [on, setOn] = useState(claudeOn);
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState('');
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    const [checking, setChecking] = useState(false);
    const test = async () => {
        setChecking(true);
        setResult(null);
        try {
            const st = await post<Status>('/api/ai/status', { claude: true, aiClaudeKey: loadClaudeKey() });
            setResult({ ok: st.ok, text: st.ok ? 'Works · Claude Haiku 5.5' : st.message });
        } catch (e) {
            setResult({ ok: false, text: (e as Error).message });
        } finally {
            setChecking(false);
        }
    };
    return (
        <div className="space-y-1.5 border-t border-stone-200 pt-2">
            <p className="text-xs font-semibold text-stone-800">Claude (optional, paid)</p>
            <p className="text-xs text-stone-600">
                Write plans with <b>Claude Haiku 5.5</b> using your own Claude key (about ₱3 for a 3-session plan, from your Claude credits).{' '}
                {props.hasGemini
                    ? 'Your Gemini key stays as the backup: a part Claude cannot make (credits used up, busy, an error) is made with Gemini.'
                    : 'Add a Gemini key too, as a backup for when Claude cannot answer.'}
            </p>
            {!editing ? (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                    <span>{saved ? 'Claude key saved (…' + saved.slice(-4) + ')' : 'No Claude key'}</span>
                    <button type="button" className="font-semibold text-navy underline underline-offset-2" onClick={() => setEditing(true)} aria-label={saved ? 'Change Claude key' : 'Add Claude key'}>
                        {saved ? 'Change or remove' : 'Add a Claude key'}
                    </button>
                    {saved && (
                        <button type="button" className="font-semibold text-navy underline underline-offset-2" onClick={test} disabled={checking} aria-label="Check Claude key">
                            {checking ? 'Checking...' : 'Check'}
                        </button>
                    )}
                    {result && (
                        <span className={result.ok ? 'text-emerald-700' : 'text-red-700'} role="status">
                            {result.text}
                        </span>
                    )}
                </p>
            ) : (
                <div className="space-y-1.5">
                    <p className="text-xs text-stone-600">
                        Get a key: open{' '}
                        <a className="font-semibold text-navy underline underline-offset-2" href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noreferrer">
                            platform.claude.com
                        </a>{' '}
                        (Claude Console), buy credits, then tap <b>Create key</b> and copy it. It is kept only on this phone and sent only to Claude.
                    </p>
                    <input
                        type="password"
                        autoComplete="off"
                        className={inputCls}
                        aria-label="Your Claude API key"
                        placeholder={saved ? 'Paste a new key, or leave empty to remove yours' : 'Paste your Claude API key (sk-ant-...)'}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <div className="flex gap-2">
                        <button
                            type="button"
                            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white"
                            onClick={() => {
                                const v = draft.trim();
                                saveClaudeKey(v);
                                setSaved(v);
                                // A new key turns Claude on; removing the key turns it off.
                                setClaudeOn(!!v);
                                setOn(!!v);
                                setDraft('');
                                setEditing(false);
                                setResult(null);
                                if (v) test();
                            }}
                        >
                            {draft.trim() ? 'Save key' : saved ? 'Remove my key' : 'Close'}
                        </button>
                        <button type="button" className="text-xs underline" onClick={() => setEditing(false)}>
                            Cancel
                        </button>
                    </div>
                </div>
            )}
            {saved && (
                <label className="flex items-center gap-2 text-xs text-stone-700">
                    <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => {
                            setClaudeOn(e.target.checked);
                            setOn(e.target.checked);
                        }}
                    />
                    Write my plans with Claude Haiku 5.5
                </label>
            )}
        </div>
    );
}

/**
 * Optional separate keys for the parts of a plan. Google counts the free limit per Cloud project, so each key
 * should come from its own project; a part with no key of its own uses the main key.
 */
function PartKeys() {
    const [keys, setKeys] = useState(loadPartKeys);
    const [open, setOpen] = useState(() => Object.keys(loadPartKeys()).length > 0);
    const count = Object.keys(keys).length;
    return (
        <div className="border-t border-stone-200 pt-2">
            <button type="button" className="text-xs font-semibold text-navy underline underline-offset-2" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
                {open ? 'Hide separate keys' : 'Separate keys for each part of the plan (optional)' + (count ? ' · ' + count + ' saved' : '')}
            </button>
            {open && (
                <div className="mt-2 space-y-2">
                    <p className="text-xs text-stone-600">
                        Each part below can use its own key, so it gets its own free limit. Google counts the limit per <b>project</b>, so make each key in a{' '}
                        <b>separate project</b>: at aistudio.google.com/apikey, tap <b>Create API key</b> and choose <b>Create a new project</b>. A part without its own
                        key uses your main key (which also reads your Budget of Work and photos). When a key's limit runs out, only its part waits; ILAW does not switch
                        it to another key.
                    </p>
                    {KEY_PARTS.map((p) => (
                        <PartKeyRow
                            key={p.id}
                            part={p.id}
                            label={p.label}
                            uses={p.uses}
                            saved={keys[p.id] || ''}
                            onSave={(v) => {
                                savePartKey(p.id, v);
                                setKeys(loadPartKeys());
                            }}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

function PartKeyRow(props: { part: KeyPart; label: string; uses: string; saved: string; onSave: (v: string) => void }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState('');
    const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
    const [checking, setChecking] = useState(false);
    const test = async () => {
        setChecking(true);
        setResult(null);
        try {
            const st = await post<Status>('/api/ai/status', {}, props.part);
            setResult({ ok: st.ok, text: st.ok ? 'Works' + (st.model ? ' · ' + st.model : '') : st.message });
        } catch (e) {
            setResult({ ok: false, text: (e as Error).message });
        } finally {
            setChecking(false);
        }
    };
    return (
        <div className="rounded-lg border border-stone-200 bg-white px-2.5 py-2">
            <p className="text-xs">
                <b className="text-stone-800">{props.label}</b> <span className="text-stone-500">({props.uses})</span>
            </p>
            {!editing ? (
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                    <span>{props.saved ? 'Own key saved (…' + props.saved.slice(-4) + ')' : 'Uses your main key'}</span>
                    <button type="button" className="font-semibold text-navy underline underline-offset-2" onClick={() => setEditing(true)} aria-label={(props.saved ? 'Change ' : 'Add ') + props.label + ' key'}>
                        {props.saved ? 'Change or remove' : 'Add a key'}
                    </button>
                    {props.saved && (
                        <button type="button" className="font-semibold text-navy underline underline-offset-2" onClick={test} disabled={checking} aria-label={'Check ' + props.label + ' key'}>
                            {checking ? 'Checking...' : 'Check'}
                        </button>
                    )}
                    {result && <span className={result.ok ? 'text-emerald-700' : 'text-red-700'} role="status">{result.text}</span>}
                </p>
            ) : (
                <div className="mt-1.5 space-y-1.5">
                    <input
                        type="password"
                        autoComplete="off"
                        className={inputCls}
                        aria-label={props.label + ' Gemini API key'}
                        placeholder={props.saved ? 'Paste a new key, or leave empty to remove it' : 'Paste a key from a separate project'}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                    />
                    <div className="flex gap-2">
                        <button
                            type="button"
                            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white"
                            onClick={() => {
                                props.onSave(draft);
                                setDraft('');
                                setEditing(false);
                                setResult(null);
                                if (draft.trim()) setTimeout(test, 0);
                            }}
                        >
                            {draft.trim() ? 'Save key' : props.saved ? 'Remove key' : 'Close'}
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
