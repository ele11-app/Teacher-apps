import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { inputCls } from './ui';

/**
 * A text box with its own list of choices: tap the arrow (or the box) to pick one,
 * or just type something else. Used instead of <datalist>, whose suggestion list
 * Android's built-in browser (and so the Android app) never shows.
 */
export default function ComboBox(props: {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    options: string[];
    placeholder?: string;
    /** Called when the teacher leaves the box or picks a choice (e.g. to remember a new entry). */
    onCommit?: (value: string) => void;
    /** Shown when the list has no choices yet. */
    emptyNote?: string;
}) {
    const [open, setOpen] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [active, setActive] = useState(-1);
    const wrapRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const listId = useId();

    const choices = useMemo(() => {
        const typed = props.value.trim().toLowerCase();
        const exact = props.options.some((o) => o.toLowerCase() === typed);
        if (showAll || !typed || exact) return props.options;
        return props.options.filter((o) => o.toLowerCase().includes(typed));
    }, [props.options, props.value, showAll]);

    useEffect(() => {
        if (!open) return;
        const close = (e: Event) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [open]);

    /** Opens the list with every choice, moving the box up so the list is not hidden by the bottom button. */
    const openAll = () => {
        setShowAll(true);
        setOpen(true);
        window.setTimeout(() => inputRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
    };

    const pick = (value: string) => {
        props.onChange(value);
        props.onCommit?.(value);
        setOpen(false);
        setActive(-1);
    };

    return (
        <div ref={wrapRef} className="relative">
            <input
                ref={inputRef}
                id={props.id}
                role="combobox"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                autoComplete="off"
                className={inputCls + ' scroll-mt-20 pr-10'}
                value={props.value}
                placeholder={props.placeholder}
                onFocus={openAll}
                onClick={() => {
                    if (!open) openAll();
                }}
                onChange={(e) => {
                    props.onChange(e.target.value);
                    setShowAll(false);
                    setOpen(true);
                    setActive(-1);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setOpen(true);
                        setActive((a) => Math.min(choices.length - 1, a + 1));
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActive((a) => Math.max(0, a - 1));
                    } else if (e.key === 'Enter' && open && active >= 0 && choices[active]) {
                        e.preventDefault();
                        pick(choices[active]);
                    } else if (e.key === 'Escape' || e.key === 'Tab') {
                        setOpen(false);
                    }
                }}
                onBlur={() => props.onCommit?.(props.value)}
            />
            <button
                type="button"
                tabIndex={-1}
                aria-label="Show choices"
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-stone-500"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                    if (open) {
                        setOpen(false);
                    } else {
                        inputRef.current?.focus();
                        openAll();
                    }
                }}
            >
                <ChevronDown size={18} className={open ? 'rotate-180 transition' : 'transition'} />
            </button>
            {open && (choices.length > 0 || props.emptyNote) && (
                <ul
                    id={listId}
                    role="listbox"
                    className="absolute left-0 right-0 z-40 mt-1 max-h-64 overflow-auto rounded-lg border border-stone-200 bg-white py-1 text-[15px] shadow-lg"
                >
                    {choices.length === 0 && <li className="px-3 py-2 text-sm text-stone-500">{props.emptyNote}</li>}
                    {choices.map((o, i) => (
                        <li
                            key={o}
                            role="option"
                            aria-selected={o === props.value}
                            className={
                                'cursor-pointer px-3 py-2.5 ' +
                                (i === active ? 'bg-amber-100 ' : o === props.value ? 'bg-amber-50 ' : '') +
                                (o === props.value ? 'font-semibold text-navy' : 'text-stone-800')
                            }
                            // Keep the box focused so the tap lands on the choice.
                            onPointerDown={(e) => e.preventDefault()}
                            onClick={() => pick(o)}
                        >
                            {o}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
