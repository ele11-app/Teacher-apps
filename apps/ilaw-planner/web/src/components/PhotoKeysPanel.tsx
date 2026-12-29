import { useState } from 'react';
import { loadPhotoKeys, savePhotoKeys } from '../lib/pictures';
import type { PhotoKeys } from '../lib/pictures';
import { inputCls } from './ui';

const SITES: { id: keyof PhotoKeys; name: string; url: string; how: string }[] = [
    {
        id: 'pixabay',
        name: 'Pixabay',
        url: 'https://pixabay.com/api/docs/',
        how: 'Sign up or log in at pixabay.com, open pixabay.com/api/docs, and copy the key shown in green under "Parameters".',
    },
    {
        id: 'pexels',
        name: 'Pexels',
        url: 'https://www.pexels.com/api/',
        how: 'Sign up or log in at pexels.com, open pexels.com/api, tap "Your API Key", fill in the short form, and copy the key.',
    },
];

/** Step 7 (optional): free keys for two more photo collections, kept only on this phone. */
export default function PhotoKeysPanel() {
    const [keys, setKeys] = useState<PhotoKeys>(loadPhotoKeys);
    const [open, setOpen] = useState<keyof PhotoKeys | ''>('');
    const [draft, setDraft] = useState('');

    const save = (id: keyof PhotoKeys, value: string) => {
        const next = { ...keys, [id]: value.trim() };
        savePhotoKeys(next);
        setKeys(next);
        setOpen('');
        setDraft('');
    };

    return (
        <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm">
            <p className="font-semibold text-stone-800">More photo sources (optional)</p>
            <p className="text-xs text-stone-600">
                Pictures come from Wikimedia Commons and Openverse. Add free keys for Pixabay and Pexels to give the AI more photos to choose from. The keys are
                kept only on this device.
            </p>
            <ul className="space-y-2">
                {SITES.map((site) => (
                    <li key={site.id} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-stone-800">{site.name}</span>
                            <span className={'text-xs ' + (keys[site.id] ? 'text-emerald-700' : 'text-stone-500')}>{keys[site.id] ? 'Key saved' : 'No key'}</span>
                            <button
                                type="button"
                                className="ml-auto text-xs font-semibold text-navy underline underline-offset-2"
                                onClick={() => {
                                    setOpen(open === site.id ? '' : site.id);
                                    setDraft('');
                                }}
                            >
                                {keys[site.id] ? 'Change' : 'Add key'}
                            </button>
                        </div>
                        {open === site.id && (
                            <div className="mt-2 space-y-2">
                                <p className="text-xs text-stone-600">
                                    {site.how}{' '}
                                    <a className="font-semibold text-navy underline underline-offset-2" href={site.url} target="_blank" rel="noreferrer">
                                        Open {site.name}
                                    </a>
                                </p>
                                <input
                                    className={inputCls}
                                    aria-label={'Your ' + site.name + ' API key'}
                                    autoComplete="off"
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    placeholder={'Paste your ' + site.name + ' key'}
                                />
                                <div className="flex flex-wrap items-center gap-3">
                                    <button
                                        type="button"
                                        className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                                        disabled={!draft.trim() && !keys[site.id]}
                                        onClick={() => save(site.id, draft)}
                                    >
                                        {draft.trim() ? 'Save key' : 'Remove key'}
                                    </button>
                                    <button type="button" className="text-xs underline" onClick={() => setOpen('')}>
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}
