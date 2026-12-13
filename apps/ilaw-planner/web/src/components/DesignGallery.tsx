// The PowerPoint designs as pictures to choose from (MugnAi's plan form and PanindutAi).
import { Check } from 'lucide-react';
import { DESIGNS, designPreview } from '../lib/designs';
import type { DesignId } from '../lib/designs';

export default function DesignGallery(props: { value: string; onChange: (id: DesignId) => void; compact?: boolean }) {
    const value = DESIGNS.some((d) => d.id === props.value && d.ready) ? props.value : 'editorial';
    return (
        <ul className={'grid gap-3 ' + (props.compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')} role="radiogroup" aria-label="PowerPoint design">
            {DESIGNS.map((d) => {
                const on = value === d.id;
                return (
                    <li key={d.id} className="min-w-0">
                        <button
                            type="button"
                            role="radio"
                            aria-checked={on}
                            disabled={!d.ready}
                            onClick={() => props.onChange(d.id)}
                            className={
                                'design-card group block w-full overflow-hidden rounded-2xl border-2 bg-white text-left shadow-sm transition ' +
                                (on ? 'border-navy ring-2 ring-navy/20' : 'border-stone-200 hover:border-stone-400') +
                                (d.ready ? '' : ' cursor-not-allowed opacity-60')
                            }
                        >
                            <span className="relative block aspect-[16/9] w-full overflow-hidden bg-stone-100">
                                <img src={designPreview(d.id)} alt={d.name + ' design preview'} className="h-full w-full object-cover" loading="lazy" draggable={false} />
                                {on && (
                                    <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-navy text-white shadow">
                                        <Check className="h-4 w-4" />
                                    </span>
                                )}
                                {!d.ready && <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">Coming soon</span>}
                            </span>
                            <span className="block px-3 py-2.5">
                                <span className="block text-sm font-bold text-navy">{d.name}</span>
                                {!props.compact && <span className="mt-0.5 block text-xs leading-snug text-stone-600">{d.about}</span>}
                            </span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}
