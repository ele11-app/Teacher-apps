import { useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import type { RefDoc } from '../types';
import { REF_ACCEPTED_FILES, REF_MAX_OCR } from '../lib/fileText';
import { Notice, Spinner, inputCls } from './ui';

interface Props {
    refs: RefDoc[];
    /** What is being read now ('' when idle). */
    status: string;
    error: string;
    grade: string;
    area: string;
    onAdd: (files: File[]) => void;
    onUpdate: (id: string, patch: Partial<Pick<RefDoc, 'title' | 'use'>>) => void;
    onRemove: (id: string) => void;
}

function meta(r: RefDoc): string {
    const photos = /photo/i.test(r.method);
    const count = r.pages ? r.pages + ' ' + (photos ? 'photo' : 'page') + (r.pages > 1 ? 's' : '') : '';
    const forWhat = [r.readFor.grade, r.readFor.area].filter(Boolean).join(' ');
    return [r.method, count, forWhat].filter(Boolean).join(' · ');
}

/** References the teacher uploads (photos, PDF, Word). The plan takes its content from the parts that match. */
export default function RefsPanel(props: Props) {
    const [confirm, setConfirm] = useState('');
    const busy = !!props.status;
    const used = props.refs.filter((r) => r.use).length;
    return (
        <div className="space-y-2">
            <p className="text-sm font-semibold text-stone-800">
                Upload your own references <span className="font-normal text-stone-500">(optional)</span>
            </p>
            <p className="text-xs text-stone-600">
                Upload only the pages that match your competency: photos of textbook or module pages, PDF, or Word (.docx). The plan and its learning materials take their content from the parts that match each
                session and cite the pages. Kept on this device until you remove them.
            </p>
            <label
                className={
                    'inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-navy hover:bg-amber-100 ' +
                    (busy ? 'pointer-events-none opacity-60' : '')
                }
            >
                <Upload className="h-4 w-4" />
                Add photos, PDF, or Word
                <input
                    type="file"
                    multiple
                    accept={REF_ACCEPTED_FILES}
                    className="sr-only"
                    aria-label="Upload references"
                    disabled={busy}
                    onChange={(e) => {
                        const files: File[] = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        if (files.length) props.onAdd(files);
                    }}
                />
            </label>
            <p className="text-xs text-stone-500">
                Photos picked together are kept as one reference (up to {REF_MAX_OCR}). Scanned PDFs: the first {REF_MAX_OCR} pages are read. Pictures and diagrams are read as
                short descriptions.
            </p>
            {props.status && (
                <p role="status" className="flex items-center gap-2 text-sm text-stone-600">
                    <Spinner className="text-amber-600" />
                    {props.status}
                </p>
            )}
            {props.error && <Notice tone="warn">{props.error}</Notice>}
            {props.refs.length > 0 && (
                <>
                    <ul aria-label="Uploaded references" className="space-y-2">
                        {props.refs.map((r) => {
                            const otherGrade = !!r.readFor.grade && !!props.grade && r.readFor.grade !== props.grade;
                            const otherArea = !!r.readFor.area && !!props.area && r.readFor.area.trim().toLowerCase() !== props.area.trim().toLowerCase();
                            return (
                                <li key={r.id} className={'rounded-xl border px-3 py-2 ' + (r.use ? 'border-amber-300 bg-white' : 'border-stone-200 bg-stone-50')}>
                                    <div className="flex items-start gap-2">
                                        <input
                                            type="checkbox"
                                            className="mt-2.5 h-4 w-4 shrink-0 accent-amber-600"
                                            checked={r.use}
                                            aria-label={'Use "' + r.title + '" in this plan'}
                                            onChange={(e) => props.onUpdate(r.id, { use: e.target.checked })}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <input
                                                className={inputCls + ' !py-1.5 font-medium'}
                                                value={r.title}
                                                aria-label="Reference title"
                                                placeholder="e.g., Science 8 Learner's Material, Quarter 2"
                                                onChange={(e) => props.onUpdate(r.id, { title: e.target.value })}
                                            />
                                            <p className="mt-1 flex items-center gap-1 text-xs text-stone-500">
                                                <FileText className="h-3 w-3 shrink-0" />
                                                <span className="truncate">{meta(r)}</span>
                                            </p>
                                            {r.use && (otherGrade || otherArea) && (
                                                <p className="mt-1 text-xs text-amber-800">
                                                    Uploaded for {[r.readFor.grade, r.readFor.area].filter(Boolean).join(' ')}. Untick it if it is not for this plan.
                                                </p>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (confirm === r.id) {
                                                    setConfirm('');
                                                    props.onRemove(r.id);
                                                } else setConfirm(r.id);
                                            }}
                                            onBlur={() => setConfirm((c) => (c === r.id ? '' : c))}
                                            className={'mt-1 flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold ' + (confirm === r.id ? 'bg-red-600 text-white' : 'text-stone-600 hover:bg-stone-100')}
                                        >
                                            <X className="h-3 w-3" />
                                            {confirm === r.id ? 'Tap again to remove' : 'Remove'}
                                        </button>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    <p className="text-xs text-stone-500">
                        {used ? used + ' of ' + props.refs.length + ' will be used in this plan.' : 'None is ticked, so the plan will not use them.'} The title is how each appears
                        under References.
                    </p>
                </>
            )}
        </div>
    );
}
