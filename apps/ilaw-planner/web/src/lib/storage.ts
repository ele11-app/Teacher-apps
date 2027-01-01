import type { BlockPacing, BowEntry, BowState, FormState, SavedPlan } from '../types';

const FORM_KEY = 'ilaw.form.v1';
const PLANS_KEY = 'ilaw.plans.v1';
/** The single BoW kept before several BoWs could be saved; moved into the library on first open. */
const BOW_KEY = 'ilaw.bow.v1';
/** The list of saved BoWs (one per subject or class) and which one is in use. */
const BOWS_KEY = 'ilaw.bows.v1';
const bowKey = (id: string) => 'ilaw.bow.item.' + id;
const MAX_PLANS = 25;

export function loadForm(): Partial<FormState> | null {
  try {
    const raw = localStorage.getItem(FORM_KEY);
    return raw ? (JSON.parse(raw) as Partial<FormState>) : null;
  } catch {
    return null;
  }
}

export function saveForm(form: FormState): void {
  try {
    localStorage.setItem(FORM_KEY, JSON.stringify(form));
  } catch {
    // storage full or blocked: ignore
  }
}

/** '' = nothing to keep, ok = kept in full, slim = kept without the BoW text, fail = not kept. */
export type BowSaveResult = '' | 'ok' | 'slim' | 'fail';

/** A saved Budget of Work, read back from browser storage. */
function parseBow(raw: string | null, id: string): BowState | null {
    try {
        if (!raw) return null;
        const b = JSON.parse(raw) as Partial<BowState> | null;
        if (!b || typeof b !== 'object') return null;
        const rawText = typeof b.rawText === 'string' ? b.rawText : '';
        const entries: BowEntry[] = Array.isArray(b.entries) ? b.entries.filter((e) => e && typeof e.id === 'string') : [];
        const fileName = typeof b.fileName === 'string' ? b.fileName : '';
        if (!fileName && !rawText && !entries.length) return null;
        const ids = new Set(entries.map((e) => e.id));
        const rf = b.readFor;
        return {
            id,
            entries,
            selectedIds: Array.isArray(b.selectedIds) ? b.selectedIds.filter((x) => ids.has(x)) : [],
            rawText,
            // The text parts are not stored; the app rebuilds them from the text (see initialBow).
            chunks: [],
            fileName: fileName || 'Budget of Work',
            method: typeof b.method === 'string' ? b.method : '',
            useRaw: !!b.useRaw && !!rawText,
            truncated: !!b.truncated,
            readFor: rf && typeof rf === 'object' ? { grade: String(rf.grade || ''), area: String(rf.area || '') } : undefined,
            pacing: readPacing(b.pacing),
            daysPerWeek: typeof b.daysPerWeek === 'number' && b.daysPerWeek >= 1 && b.daysPerWeek <= 7 ? b.daysPerWeek : undefined,
            termWeeks: readCounts(b.termWeeks, 1, 30),
            reserve: readCounts(b.reserve, 0, 20),
            reader: typeof b.reader === 'number' ? b.reader : undefined,
            deped: typeof b.deped === 'number' ? b.deped : undefined,
        };
    } catch {
        return null;
    }
}

function readCounts(v: unknown, min: number, max: number): Record<string, number> | undefined {
    if (!v || typeof v !== 'object') return undefined;
    const out: Record<string, number> = {};
    Object.entries(v as Record<string, unknown>).forEach(([k, n]) => {
        if (typeof n === 'number' && n >= min && n <= max) out[k] = Math.round(n);
    });
    return out;
}

function readPacing(v: unknown): Record<string, BlockPacing> | undefined {
    if (!v || typeof v !== 'object') return undefined;
    const out: Record<string, BlockPacing> = {};
    Object.entries(v as Record<string, unknown>).forEach(([key, raw]) => {
        const p = raw as Partial<BlockPacing> | null;
        if (!p || !Array.isArray(p.days) || !p.days.every((d) => typeof d === 'number' && d >= 1)) return;
        out[key] = {
            days: p.days.slice(),
            source: p.source === 'teacher' || p.source === 'equal' ? p.source : 'ai',
            reasons: Array.isArray(p.reasons) ? p.reasons.map(String) : undefined,
            total: typeof p.total === 'number' ? p.total : 0,
        };
    });
    return out;
}

export interface BowMeta {
    id: string;
    fileName: string;
    /** Grade and learning area the BoW was read for, e.g. "Grade 8 Science". */
    label: string;
}

export interface BowLibrary {
    active: string;
    items: BowMeta[];
}

const hasContent = (bow: BowState) => !!(bow.fileName || bow.rawText || bow.entries.length);

function metaOf(bow: BowState): BowMeta {
    const rf = bow.readFor;
    const label = rf ? [rf.grade, rf.area].filter(Boolean).join(' ') : '';
    return { id: bow.id || '', fileName: bow.fileName, label: label || bow.fileName || 'Budget of Work' };
}

function readLibrary(): BowLibrary {
    try {
        const raw = localStorage.getItem(BOWS_KEY);
        const v = raw ? (JSON.parse(raw) as Partial<BowLibrary>) : null;
        const items = v && Array.isArray(v.items) ? v.items.filter((m) => m && typeof m.id === 'string') : [];
        return { active: v && typeof v.active === 'string' ? v.active : '', items };
    } catch {
        return { active: '', items: [] };
    }
}

function writeLibrary(lib: BowLibrary): void {
    try {
        localStorage.setItem(BOWS_KEY, JSON.stringify(lib));
    } catch {
        // storage full or blocked: ignore
    }
}

/** Write one BoW; when storage is almost full, keep it without its text. */
function writeBow(bow: BowState): BowSaveResult {
    // The text parts are not stored: they are rebuilt from the text when the BoW is opened.
    const full = {
        v: 1,
        entries: bow.entries,
        selectedIds: bow.selectedIds,
        rawText: bow.rawText,
        fileName: bow.fileName,
        method: bow.method,
        useRaw: bow.useRaw,
        truncated: bow.truncated,
        readFor: bow.readFor,
        pacing: bow.pacing,
        daysPerWeek: bow.daysPerWeek,
        termWeeks: bow.termWeeks,
        reserve: bow.reserve,
        reader: bow.reader,
        deped: bow.deped,
    };
    const key = bowKey(bow.id || '');
    try {
        localStorage.setItem(key, JSON.stringify(full));
        return 'ok';
    } catch {
        // storage full: try a smaller copy below
    }
    if (bow.entries.length) {
        try {
            localStorage.setItem(key, JSON.stringify({ ...full, rawText: '', useRaw: false }));
            return 'slim';
        } catch {
            // still full
        }
    }
    return 'fail';
}

/** The saved BoWs. A BoW saved before several BoWs could be kept is moved into the list. */
export function loadBowLibrary(): BowLibrary {
    const lib = readLibrary();
    try {
        const old = parseBow(localStorage.getItem(BOW_KEY), newId());
        if (old && writeBow(old) !== 'fail') {
            lib.items.unshift(metaOf(old));
            if (!lib.active) lib.active = old.id || '';
            writeLibrary(lib);
            localStorage.removeItem(BOW_KEY);
        }
        lib.items = lib.items.filter((m) => localStorage.getItem(bowKey(m.id)) !== null);
    } catch {
        // storage blocked: use what was read
    }
    if (!lib.items.some((m) => m.id === lib.active)) lib.active = lib.items.length ? lib.items[0].id : '';
    return lib;
}

export function loadBowById(id: string): BowState | null {
    try {
        return parseBow(localStorage.getItem(bowKey(id)), id);
    } catch {
        return null;
    }
}

/** Save the BoW in use (and make it the active one). */
export function saveBowById(bow: BowState): BowSaveResult {
    if (!bow.id || !hasContent(bow)) return '';
    const result = writeBow(bow);
    if (result !== 'fail') {
        const lib = readLibrary();
        const meta = metaOf(bow);
        const i = lib.items.findIndex((m) => m.id === bow.id);
        if (i >= 0) lib.items[i] = meta;
        else lib.items.push(meta);
        lib.active = bow.id;
        writeLibrary(lib);
    }
    return result;
}

export function deleteBowById(id: string): BowLibrary {
    try {
        localStorage.removeItem(bowKey(id));
    } catch {
        // storage blocked: ignore
    }
    const lib = readLibrary();
    lib.items = lib.items.filter((m) => m.id !== id);
    if (lib.active === id) lib.active = lib.items.length ? lib.items[0].id : '';
    writeLibrary(lib);
    return lib;
}

export function setActiveBow(id: string): void {
    const lib = readLibrary();
    lib.active = id;
    writeLibrary(lib);
}

export function loadPlans(): SavedPlan[] {
  try {
    const raw = localStorage.getItem(PLANS_KEY);
    const list = raw ? (JSON.parse(raw) as SavedPlan[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(list: SavedPlan[]): boolean {
  try {
    localStorage.setItem(PLANS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Insert or update a plan. Drops the oldest plans if the browser storage is full. */
export function savePlan(plan: SavedPlan): { plans: SavedPlan[]; ok: boolean } {
  let list = [plan, ...loadPlans().filter(p => p.id !== plan.id)].slice(
    0,
    MAX_PLANS
  );
  while (list.length > 0) {
    if (write(list)) return { plans: list, ok: true };
    if (list.length === 1) break;
    list = list.slice(0, list.length - 1);
  }
  // Last resort: keep the plan without its structured data.
  const slim = [{ ...plan, data: null }];
  return { plans: slim, ok: write(slim) };
}

export function deletePlan(id: string): SavedPlan[] {
  const list = loadPlans().filter(p => p.id !== id);
  write(list);
  return list;
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
