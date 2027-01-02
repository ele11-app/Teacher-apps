// The PowerPoints just made, each with its Open button.
import { Check, Download, Presentation } from 'lucide-react';
import { deckData, downloadFile, sizeText } from '../lib/deckLibrary';
import type { DeckEntry } from '../lib/deckLibrary';
import { DESIGNS } from '../lib/designs';

export default function MadeDecks(props: { made: DeckEntry[]; openLibrary: () => void; note?: string }) {
    const { made } = props;
    if (!made.length) return null;
    return (
        <section className="pane rounded-3xl bg-emerald-50/70 p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-emerald-900">
                <Check className="h-5 w-5" /> {made.length > 1 ? 'Your ' + made.length + ' PowerPoints are ready' : 'Your PowerPoint is ready'}
            </h2>
            {made.map((m) => (
                <div key={m.id} className="mt-3 flex items-center gap-3 rounded-xl bg-white px-3 py-2.5">
                    <Presentation className="h-5 w-5 shrink-0 text-emerald-700" />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-navy">{m.name}</span>
                        <span className="block text-xs text-stone-600">{m.slides + (m.slides === 1 ? ' slide' : ' slides') + ' · ' + (DESIGNS.find((d) => d.id === m.design) || DESIGNS[0]).name + ' · ' + sizeText(m.size)}</span>
                    </span>
                    <button
                        type="button"
                        onClick={async () => {
                            const d = await deckData(m.id);
                            if (d) downloadFile(d, m.name);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-2 text-xs font-semibold text-white"
                    >
                        <Download className="h-4 w-4" /> Open
                    </button>
                </div>
            ))}
            {props.note && <p className="mt-3 text-sm text-emerald-950">{props.note}</p>}
            <button type="button" onClick={props.openLibrary} className="mt-3 text-sm font-semibold text-emerald-900 underline">
                See it in My PowerPoints
            </button>
        </section>
    );
}
