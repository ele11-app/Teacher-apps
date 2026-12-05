// The instructional materials (IMs) of a plan, found in the rendered plan: each session's reading, activity sheet,
// support sheet, extension task and visual aid, and the test paper. Each can be downloaded as its own Word file, or all of them in one.
import { downloadDocx } from './docxExport';
import type { PaperKey } from './exportDoc';

export type ImKind = 'reading' | 'activity' | 'support' | 'extension' | 'visual' | 'test';

export interface ImItem {
    id: string;
    /** Session number (0 for the test). */
    session: number;
    kind: ImKind;
    /** e.g. "1B". */
    code: string;
    title: string;
}

export const IM_NAMES: Record<ImKind, string> = {
    reading: 'Reading',
    activity: 'Activity Sheet',
    support: 'Support Sheet',
    extension: 'Extension Task',
    visual: 'Visual Aid',
    test: 'Test Paper',
};

const ORDER: Record<ImKind, number> = { reading: 0, activity: 1, support: 2, extension: 3, visual: 4, test: 5 };

/** Text after the first "–" or "-" of a heading ("Material 1C: Activity Sheet – What Fuels a Typhoon?"). */
function after(text: string): string {
    const m = text.match(/\s[–-]\s(.+)$/);
    return m ? m[1].trim() : '';
}

/**
 * Finds the IMs in the plan and marks where each starts (data-im), so they can be copied into a Word file.
 * Works for older saved plans too: the parts are found by their "Material 1B / 1C / 1D" headings.
 */
export function findIms(root: HTMLElement): ImItem[] {
    const items: ImItem[] = [];
    root.querySelectorAll('.materials-sheet').forEach((el) => {
        const h3 = el.querySelector('h3');
        const t = (h3 && h3.textContent) || '';
        const m = t.match(/(\d+)\s*([BCEF])\s*:/);
        if (!m) return;
        const kind: ImKind = m[2] === 'B' ? 'reading' : m[2] === 'C' ? 'activity' : m[2] === 'E' ? 'support' : 'extension';
        const id = 'im-' + m[1] + m[2];
        el.setAttribute('data-im', id);
        const h4 = el.querySelector('h4');
        items.push({ id, session: Number(m[1]), kind, code: m[1] + m[2], title: kind === 'reading' ? (h4 && h4.textContent) || '' : after(t) });
    });
    root.querySelectorAll('.mat-teacher h3').forEach((h3) => {
        const t = h3.textContent || '';
        const m = t.match(/(\d+)\s*D\s*:/);
        if (!m) return;
        const id = 'im-' + m[1] + 'D';
        h3.setAttribute('data-im', id);
        items.push({ id, session: Number(m[1]), kind: 'visual', code: m[1] + 'D', title: after(t) });
    });
    const test = root.querySelector('.test-sheet');
    if (test) {
        test.setAttribute('data-im', 'im-test');
        const h1 = test.querySelector('h1');
        items.push({ id: 'im-test', session: 0, kind: 'test', code: '', title: (h1 && h1.textContent) || '' });
    }
    return items.sort((a, b) => (a.session || 99) - (b.session || 99) || ORDER[a.kind] - ORDER[b.kind]);
}

/** A copy of one IM: the sheet itself, or for a visual aid its heading and what follows it (not the answer key above). */
function copyOf(root: HTMLElement, item: ImItem): HTMLElement | null {
    const start = root.querySelector('[data-im="' + item.id + '"]');
    if (!start) return null;
    if (item.kind !== 'visual') return start.cloneNode(true) as HTMLElement;
    const box = document.createElement('div');
    for (let n: Element | null = start; n; n = n.nextElementSibling) box.appendChild(n.cloneNode(true));
    return box;
}

/** Downloads the chosen IMs as one Word file, each starting on a new page. */
export async function downloadIms(root: HTMLElement, items: ImItem[], fileTitle: string, paper: PaperKey): Promise<void> {
    const doc = document.createElement('div');
    items.forEach((it, i) => {
        const c = copyOf(root, it);
        if (!c) return;
        if (i === 0 || !doc.childElementCount) c.classList.remove('page-break');
        else c.classList.add('page-break');
        doc.appendChild(c);
    });
    if (!doc.childElementCount) throw new Error('No learning materials to download');
    await downloadDocx(doc, fileTitle, paper);
}
