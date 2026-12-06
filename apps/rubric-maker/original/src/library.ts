import type { Rubric } from './types';

export interface SavedRubric {
    id: string;
    createdAt: number;
    updatedAt: number;
    rubric: Rubric;
}

const LIBRARY_KEY = 'deped-rubric-library-v1';

export function newSaved(rubric: Rubric): SavedRubric {
    const now = Date.now();
    return { id: `r${now}${Math.random().toString(36).slice(2, 7)}`, createdAt: now, updatedAt: now, rubric };
}

function isSaved(x: unknown): x is SavedRubric {
    const s = x as SavedRubric;
    return (
        !!s &&
        typeof s.id === 'string' &&
        !!s.rubric &&
        Array.isArray(s.rubric.criteria) &&
        Array.isArray(s.rubric.levelLabels)
    );
}

/** Loads the library. An old single saved rubric is moved in only the first time. */
export function loadLibrary(migrate: Rubric | null): SavedRubric[] {
    try {
        const raw = localStorage.getItem(LIBRARY_KEY);
        if (raw !== null) {
            const parsed = JSON.parse(raw) as unknown;
            return Array.isArray(parsed) ? parsed.filter(isSaved) : [];
        }
    } catch {
        // storage unavailable
    }
    return migrate ? [newSaved(migrate)] : [];
}

export function saveLibrary(items: SavedRubric[]): boolean {
    try {
        localStorage.setItem(LIBRARY_KEY, JSON.stringify(items));
        return true;
    } catch {
        return false;
    }
}

export function parseBackup(text: string): SavedRubric[] {
    const data = JSON.parse(text) as unknown;
    const list = Array.isArray(data)
        ? data
        : data && Array.isArray((data as { rubrics?: unknown }).rubrics)
          ? (data as { rubrics: unknown[] }).rubrics
          : [];
    return list.filter(isSaved);
}
