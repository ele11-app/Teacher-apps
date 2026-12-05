import { useState } from 'react';
import { BookOpen, ClipboardList, Download, FileCheck, Image as PictureIcon, LifeBuoy, Rocket } from 'lucide-react';
import type { ImItem, ImKind } from '../lib/ims';
import { IM_NAMES } from '../lib/ims';
import { Spinner } from './ui';

const ICONS: Record<ImKind, typeof BookOpen> = { reading: BookOpen, activity: ClipboardList, support: LifeBuoy, extension: Rocket, visual: PictureIcon, test: FileCheck };

const getBtn =
    'inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:border-amber-400 disabled:opacity-50';

/** Above the plan: the learning materials (IMs) as Word files, one by one or all together. */
export default function ImsPanel(props: { items: ImItem[]; disabled: boolean; paperLabel: string; onDownload: (items: ImItem[], name: string) => Promise<void> }) {
    const [busy, setBusy] = useState('');
    if (!props.items.length) return null;
    const get = async (key: string, items: ImItem[], name: string) => {
        setBusy(key);
        try {
            await props.onDownload(items, name);
        } finally {
            setBusy('');
        }
    };
    const groups: { key: string; head: string; items: ImItem[] }[] = [];
    props.items.forEach((it) => {
        const key = it.session ? 's' + it.session : 'test';
        let g = groups.find((x) => x.key === key);
        if (!g) {
            g = { key, head: it.session ? 'Session ' + it.session : 'Assessment', items: [] };
            groups.push(g);
        }
        g.items.push(it);
    });
    return (
        <div className="mt-3 rounded-xl border border-stone-200 bg-white p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="font-semibold text-navy">Instructional materials (IMs)</p>
                    <p className="text-xs text-stone-600">Word files ({props.paperLabel}) for learners: open, edit and print them in Word, Google Docs or WPS.</p>
                </div>
                <button type="button" className={getBtn + ' !border-navy !bg-navy !text-white'} disabled={props.disabled || !!busy} onClick={() => get('all', props.items, 'IMs')}>
                    {busy === 'all' ? <Spinner className="!h-3.5 !w-3.5" /> : <Download className="h-3.5 w-3.5" />} All IMs
                </button>
            </div>
            <div className="mt-2 space-y-3">
                {groups.map((g) => (
                    <section key={g.key}>
                        <p className="mb-1 text-xs font-semibold text-stone-500">{g.head}</p>
                        <ul aria-label={g.head + ' materials'} className="divide-y divide-stone-100 rounded-lg border border-stone-200">
                            {g.items.map((it) => {
                                const Icon = ICONS[it.kind];
                                const name = IM_NAMES[it.kind] + (it.code ? ' ' + it.code : '');
                                return (
                                    <li key={it.id} className="flex items-center gap-2.5 px-2.5 py-2">
                                        <Icon className="h-4 w-4 shrink-0 text-amber-700" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block font-medium text-stone-800">{name}</span>
                                            {it.title && <span className="block truncate text-xs text-stone-500">{it.title}</span>}
                                        </span>
                                        <button
                                            type="button"
                                            className={getBtn}
                                            disabled={props.disabled || !!busy}
                                            onClick={() => get(it.id, [it], (it.session ? 'Session ' + it.session + ' - ' : '') + name)}
                                            aria-label={'Download ' + name + ' (Word)'}
                                        >
                                            {busy === it.id ? <Spinner className="!h-3.5 !w-3.5" /> : <Download className="h-3.5 w-3.5" />} Word
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>
        </div>
    );
}
