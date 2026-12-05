// Splits the end-of-lesson test into small parts so each AI request finishes quickly.
import type { FormState } from '../types';
import { ITEM_TYPES } from '../options';

export interface TestPart {
    kind: 'regular' | 'pisa';
    type: string;
    count: number;
    unit: number;
    units: number;
}

const WEIGHTS: Record<string, number> = {
    'Multiple choice': 3,
    'True or False': 1.5,
    'Matching type': 1.5,
    'Identification / Fill in the blank': 1.5,
    'Short answer / Constructed response': 1,
    'Performance task (with rubric)': 1,
};

const CAPS: Record<string, number> = {
    'Short answer / Constructed response': 3,
    'Performance task (with rubric)': 1,
};

const MAX_PER_PART = 10;

/** Share the total number of items among the chosen item types. */
export function allocateItems(types: string[], total: number): Record<string, number> {
    const ordered = ITEM_TYPES.filter((t) => types.includes(t));
    const list = ordered.length ? ordered : ['Multiple choice'];
    const alloc: Record<string, number> = {};
    list.forEach((t) => {
        alloc[t] = 0;
    });
    let left = total;
    for (const t of list) {
        if (left <= 0) break;
        alloc[t] = 1;
        left -= 1;
    }
    if (alloc['Matching type'] === 1 && left >= 2) {
        alloc['Matching type'] = 3;
        left -= 2;
    }
    while (left > 0) {
        const open = list.filter((t) => alloc[t] < (CAPS[t] || Infinity));
        const pool = open.length ? open : list;
        let best = pool[0];
        pool.forEach((t) => {
            if (alloc[t] / (WEIGHTS[t] || 1) < alloc[best] / (WEIGHTS[best] || 1)) best = t;
        });
        alloc[best] += 1;
        left -= 1;
    }
    return alloc;
}

export function planTestParts(form: FormState): TestPart[] {
    if (form.testStyle === 'pisa') {
        const units = Math.min(3, Math.max(1, form.pisaUnits));
        return Array.from({ length: units }, (_, i) => ({ kind: 'pisa', type: '', count: 0, unit: i + 1, units }));
    }
    const alloc = allocateItems(form.itemTypes, form.itemCount);
    const parts: TestPart[] = [];
    ITEM_TYPES.forEach((type) => {
        let n = alloc[type] || 0;
        while (n > 0) {
            const count = Math.min(MAX_PER_PART, n);
            parts.push({ kind: 'regular', type, count, unit: 1, units: 1 });
            n -= count;
        }
    });
    return parts;
}
