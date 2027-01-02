import { ExternalLink } from 'lucide-react';
import { builtInFor } from '../lib/builtInRefs';
import type { RefLibrary } from '../lib/builtInRefs';

interface Props {
    library: RefLibrary;
    /** The competencies chosen in step 2. */
    ids: string[];
    on: boolean;
    onChange: (on: boolean) => void;
}

const link = 'inline-flex items-center gap-1 font-medium text-navy underline decoration-stone-300 underline-offset-2 hover:decoration-current';

/** The free references that are already in ILAW for the chosen competency, and links to DepEd's own lesson exemplars. */
export default function BuiltInRefs({ library, ids, on, onChange }: Props) {
    const found = builtInFor(library, ids);
    return (
        <section aria-label="References already in ILAW" className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-3 text-sm text-emerald-950">
            <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700" checked={on} onChange={(e) => onChange(e.target.checked)} />
                <span>
                    <b>Use the free references already in ILAW</b>
                    <span className="mt-0.5 block text-xs text-emerald-900">ILAW takes the facts from these books and government pages, and lists them in your plan.</span>
                </span>
            </label>
            {found.sources.length === 0 ? (
                <p className="text-xs text-emerald-900">Choose a competency in step 2 to see its references.</p>
            ) : (
                <ul className={'space-y-1.5 ' + (on ? '' : 'opacity-50')}>
                    {found.sources.map((s) => (
                        <li key={s.title}>
                            <a className={link} href={s.url} target="_blank" rel="noopener noreferrer">
                                {s.title}
                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                            </a>
                            <span className="block text-xs text-emerald-900">{s.at.join('; ')}</span>
                        </li>
                    ))}
                </ul>
            )}
            {found.exemplars.length > 0 && (
                <div className="border-t border-emerald-200 pt-2.5">
                    <p className="text-xs text-emerald-900">
                        <b>DepEd lesson exemplars you can open and read.</b> ILAW does not copy them. If you use one, type it under References below.
                    </p>
                    <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                        {found.exemplars.map((x) => (
                            <li key={x.url}>
                                <a className={link} href={x.url} target="_blank" rel="noopener noreferrer">
                                    {x.at}
                                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}
