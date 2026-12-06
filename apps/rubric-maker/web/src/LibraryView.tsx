import { useRef, useState } from 'react';
import { Archive, FileDown, FolderOpen, Library, Pencil, Plus, ScanLine, Search, Trash2, Upload } from 'lucide-react';
import type { SavedRubric } from './library';
import { parseBackup } from './library';

interface Props {
    items: SavedRubric[];
    onOpen: (item: SavedRubric) => void;
    onGrade: (item: SavedRubric) => void;
    onDownload: (item: SavedRubric) => void;
    onDelete: (id: string) => void;
    onRestore: (items: SavedRubric[]) => void;
    onCreate: () => void;
}

function formatDate(ms: number): string {
    try {
        return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
        return '';
    }
}

export default function LibraryView({ items, onOpen, onGrade, onDownload, onDelete, onRestore, onCreate }: Props) {
    const [query, setQuery] = useState('');
    const [confirmId, setConfirmId] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const restoreRef = useRef<HTMLInputElement>(null);

    const q = query.trim().toLowerCase();
    const sorted = [...items].sort((a, b) => b.updatedAt - a.updatedAt);
    const visible = sorted.filter((it) => {
        if (!q) return true;
        const r = it.rubric;
        return `${r.title} ${r.subject} ${r.gradeLevel} ${r.taskDescription}`.toLowerCase().includes(q);
    });

    const backup = () => {
        const blob = new Blob([JSON.stringify({ app: 'DepEd Rubric Maker', version: 1, rubrics: items }, null, 2)], {
            type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `My_Rubrics_Backup_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage(`Backed up ${items.length} rubric${items.length === 1 ? '' : 's'}.`);
    };

    const restore = async (files: FileList | null) => {
        const file = files && files[0];
        if (!file) return;
        try {
            const restored = parseBackup(await file.text());
            if (restored.length === 0) {
                setMessage('No rubrics were found in that backup file.');
                return;
            }
            onRestore(restored);
            setMessage(`Restored ${restored.length} rubric${restored.length === 1 ? '' : 's'} from the backup.`);
        } catch {
            setMessage('That file is not a valid My Rubrics backup.');
        }
    };

    return (
        <section className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                    <Library className="h-6 w-6 text-blue-900" />
                    <div>
                        <h2 className="text-lg font-bold text-blue-900">My Rubrics</h2>
                        <p className="text-sm text-slate-600">
                            {items.length} saved on this device. Open, download, or grade outputs with any rubric.
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onCreate}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                    <Plus className="h-4 w-4" /> New rubric
                </button>
            </div>

            {items.length > 0 && (
                <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                        aria-label="Search my rubrics"
                        className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm shadow-sm"
                        placeholder="Search by title, subject or grade"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </div>
            )}

            {items.length === 0 && (
                <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
                    <FolderOpen className="mx-auto h-10 w-10 text-slate-400" />
                    <p className="mt-2 font-semibold text-slate-800">No saved rubrics yet</p>
                    <p className="mt-1 text-sm text-slate-600">
                        Every rubric you generate or upload is saved here automatically.
                    </p>
                    <button
                        type="button"
                        onClick={onCreate}
                        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                    >
                        <Plus className="h-4 w-4" /> Create a rubric
                    </button>
                </div>
            )}

            {items.length > 0 && visible.length === 0 && (
                <p className="rounded-xl bg-white p-4 text-sm text-slate-600 ring-1 ring-slate-200">
                    No rubrics match your search.
                </p>
            )}

            <div className="grid gap-3 md:grid-cols-2" data-testid="rubric-library">
                {visible.map((it) => {
                    const r = it.rubric;
                    const total = r.criteria.reduce((s, c) => s + (Number(c.maxPoints) || 0), 0);
                    return (
                        <article
                            key={it.id}
                            className="flex flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
                        >
                            <div className="flex items-start justify-between gap-2">
                                <h3 className="font-bold leading-snug text-slate-900">{r.title || 'Untitled rubric'}</h3>
                                <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                        r.source === 'uploaded'
                                            ? 'bg-amber-100 text-amber-900'
                                            : 'bg-blue-100 text-blue-900'
                                    }`}
                                >
                                    {r.source === 'uploaded' ? 'Uploaded' : 'Generated'}
                                </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600">
                                {[r.gradeLevel, r.subject].filter((x) => x).join(' · ')}
                            </p>
                            {r.taskDescription && (
                                <p className="mt-2 line-clamp-2 text-sm text-slate-700">{r.taskDescription}</p>
                            )}
                            <p className="mt-2 text-xs text-slate-500">
                                {r.criteria.length} criteria · {r.levelLabels.length} levels · {total} pts · Updated{' '}
                                {formatDate(it.updatedAt)}
                            </p>

                            {confirmId === it.id ? (
                                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-sm">
                                    <span className="font-medium text-red-800">Delete this rubric?</span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onDelete(it.id);
                                            setConfirmId(null);
                                        }}
                                        className="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                    >
                                        Delete
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmId(null)}
                                        className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            ) : (
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={() => onGrade(it)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-blue-950 hover:bg-amber-400"
                                    >
                                        <ScanLine className="h-4 w-4" /> Grade outputs
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onDownload(it)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                                    >
                                        <FileDown className="h-4 w-4" /> Download PDF
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => onOpen(it)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                                    >
                                        <Pencil className="h-4 w-4" /> Open &amp; edit
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmId(it.id)}
                                        aria-label={`Delete ${r.title}`}
                                        className="ml-auto inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                </div>
                            )}
                        </article>
                    );
                })}
            </div>

            <div className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200">
                <p className="text-slate-600">
                    Rubrics are saved in this phone&apos;s browser. Clearing browser data or switching phones removes
                    them, so keep a backup file.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={backup}
                        disabled={items.length === 0}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-50"
                    >
                        <Archive className="h-4 w-4" /> Back up library
                    </button>
                    <button
                        type="button"
                        onClick={() => restoreRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-50"
                    >
                        <Upload className="h-4 w-4" /> Restore from backup
                    </button>
                    <input
                        ref={restoreRef}
                        type="file"
                        accept=".json,application/json"
                        className="hidden"
                        aria-label="Restore rubrics from backup file"
                        onChange={(e) => {
                            void restore(e.target.files);
                            e.target.value = '';
                        }}
                    />
                </div>
                {message && <p className="mt-2 font-medium text-blue-900">{message}</p>}
            </div>
        </section>
    );
}
