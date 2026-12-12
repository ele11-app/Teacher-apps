import { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { Spinner } from './ui';

export interface SlideSlot {
    /** Session number. */
    k: number;
    focus: string;
    /** ready = can be downloaded; making = being written; failed = could not be made; none = not made for this plan. */
    status: 'ready' | 'making' | 'failed' | 'none';
    count: number;
}

/** Above the plan: download each session's PowerPoint (.pptx), or make one again. */
export default function SlidesPanel(props: {
    slots: SlideSlot[];
    disabled: boolean;
    onDownload: (k: number) => Promise<void>;
    onMake: (k: number) => void;
}) {
    const [busy, setBusy] = useState(0);
    const [confirm, setConfirm] = useState(0);
    if (!props.slots.length) return null;
    const ready = props.slots.filter((s) => s.status === 'ready');
    const get = async (k: number) => {
        setBusy(k);
        try {
            await props.onDownload(k);
        } finally {
            setBusy(0);
        }
    };
    const getAll = async () => {
        for (const s of ready) {
            await get(s.k);
            await new Promise((r) => setTimeout(r, 900));
        }
    };
    return (
        <div className="mt-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
            <p className="font-semibold text-navy">PowerPoint for each session</p>
            <p className="mb-2 text-xs text-stone-600">
                The slides are cards along a route across one big photo of the topic (found online, checked by the AI, with its credit), so the class travels
                through the topic. In PowerPoint (phone or computer), press Play: Morph turns and glides the camera to each slide, which flies in whole with its
                text. Before each part of the lesson, the camera stops on a signpost with the part's name and time. Only one slide is on the screen at a time. In the editor, the slides before and after wait
                outside the slide's edges. Google Slides, WPS and Canva show the same slides with a fade. The slide numbers are shown in the flow as "(Slide n)". The
                check, exit ticket, test and performance task are in the phase where they are given, and the answer key is at the end. Speaker notes have the
                teacher's steps and expected answers.
            </p>
            <ul aria-label="PowerPoint files" className="space-y-1.5">
                {props.slots.map((s) => (
                    <li key={s.k} className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-stone-800">
                            <b>Session {s.k}</b> {s.focus}{' '}
                            <span className="text-xs text-stone-500">
                                {s.status === 'ready' ? '(' + s.count + ' slides)' : s.status === 'making' ? '(making the slides...)' : s.status === 'failed' ? '(could not be made)' : '(not made)'}
                            </span>
                        </span>
                        {s.status === 'ready' && (
                            <button
                                type="button"
                                disabled={props.disabled || !!busy}
                                onClick={() => get(s.k)}
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:border-amber-400 disabled:opacity-50"
                            >
                                {busy === s.k ? <Spinner className="!h-3.5 !w-3.5" /> : <Download className="h-3.5 w-3.5" />} Download .pptx
                            </button>
                        )}
                        {s.status === 'making' && <Spinner className="!h-4 !w-4 text-amber-600" />}
                        {(s.status === 'failed' || s.status === 'none' || s.status === 'ready') && (
                            <button
                                type="button"
                                disabled={props.disabled || !!busy}
                                onClick={() => {
                                    if (confirm === s.k) {
                                        setConfirm(0);
                                        props.onMake(s.k);
                                    } else setConfirm(s.k);
                                }}
                                onBlur={() => setConfirm((c) => (c === s.k ? 0 : c))}
                                className={
                                    'inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold disabled:opacity-50 ' +
                                    (confirm === s.k ? 'bg-navy text-white' : 'text-stone-600 hover:bg-stone-100')
                                }
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {confirm === s.k ? 'Tap again (text edits in the plan are replaced)' : s.status === 'ready' ? 'Make again' : 'Make it'}
                            </button>
                        )}
                    </li>
                ))}
            </ul>
            {ready.length > 1 && (
                <button
                    type="button"
                    disabled={props.disabled || !!busy}
                    onClick={getAll}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                    <Download className="h-3.5 w-3.5" /> Download all ({ready.length} files)
                </button>
            )}
        </div>
    );
}
