import { useState } from 'react';
import { FileText, Trash2, X } from 'lucide-react';
import type { SavedPlan } from '../types';

interface Props {
  plans: SavedPlan[];
  onOpen: (p: SavedPlan) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export default function SavedDrawer(props: Props) {
  const [confirmId, setConfirmId] = useState('');
  return (
    <div
      className="no-print fixed inset-0 z-40 flex justify-end bg-black/30"
      onClick={props.onClose}
    >
      <aside
        role="dialog"
        aria-label="Saved lesson plans"
        className="flex h-full w-full max-w-md flex-col bg-paper shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-navy">
              Saved lesson plans
            </h2>
            <p className="text-xs text-stone-500">
              Stored in this browser only. Download a Word copy to keep a
              backup.
            </p>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <ul className="flex-1 space-y-2 overflow-y-auto p-4">
          {!props.plans.length && (
            <li className="text-sm text-stone-500">
              No saved plans yet. Plans are saved automatically when they
              finish.
            </li>
          )}
          {props.plans.map(p => (
            <li
              key={p.id}
              className="rounded-xl border border-stone-200 bg-white p-3"
            >
              <div className="flex items-start gap-3">
                <FileText className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-stone-900">{p.title}</p>
                  <p className="text-xs text-stone-500">{p.subtitle}</p>
                  <p className="text-xs text-stone-400">
                    {new Date(p.savedAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => props.onOpen(p)}
                  className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white"
                >
                  Open
                </button>
                {confirmId === p.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        props.onDelete(p.id);
                        setConfirmId('');
                      }}
                      className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white"
                    >
                      Confirm delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId('')}
                      className="text-sm text-stone-600 underline"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmId(p.id)}
                    className="flex items-center gap-1 rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-700 hover:border-red-300 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" /> Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
