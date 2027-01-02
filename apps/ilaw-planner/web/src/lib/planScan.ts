// Reads any uploaded lesson plan (its text) and tells which sessions it has, so the teacher can choose the ones to
// make a PowerPoint or learning materials for. The AI finds them; the teacher can correct everything before generating.
import type { PlanData } from '../types';
import { pickedOf } from './picked';
import { post, withRetry } from './api';

/** The most text of one plan sent to the AI (a whole-week plan is usually 10,000-30,000 characters). */
export const PLAN_MAX_CHARS = 60000;
/** The most sessions of one plan. */
export const MAX_SESSIONS = 10;

export interface ScanSession {
    /** Planned, but not written yet (a plan made in parts). */
    unmade?: boolean;
    /** This session was asked for, but could not be written: it has no lesson flow yet. */
    failed?: boolean;
    /** As the plan calls it: "Day 1", "Monday", "Session 2". */
    label: string;
    title: string;
    objectives: string[];
    /** The plan's main activity of this session, in short. */
    activity: string;
    minutes: number;
}

export interface PlanScan {
    title: string;
    subject: string;
    gradeLevel: string;
    term: string;
    week: string;
    language: 'English' | 'Filipino';
    competency: string;
    code: string;
    sessions: ScanSession[];
}

const s = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const isNone = (v: string) => /^(none|n\/a|wala|not (stated|given|specified))\.?$/i.test(v);
const clean = (v: unknown, n: number) => {
    const t = s(v, n);
    return isNone(t) ? '' : t;
};

/** The lines as one paragraph, each ended once (no "..") and never cut inside a sentence. */
function sentences(lines: string[], max: number): string {
    let out = '';
    for (const x of lines) {
        const t = (x || '').trim();
        if (!t) continue;
        const next = (out ? out + ' ' : '') + (/[.!?:]["')\]]*$/.test(t) ? t : t + '.');
        if (out && next.length > max) break;
        out = next;
    }
    return out.slice(0, max);
}

export function blankSession(k: number, language: string): ScanSession {
    return { label: (language === 'Filipino' ? 'Sesyon ' : 'Session ') + k, title: '', objectives: [], activity: '', minutes: 0 };
}

/** The AI's answer, checked. Throws when the text is not a lesson plan. */
export function readScan(raw: unknown): PlanScan {
    const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (o.isLessonPlan === false) throw new Error('This file does not look like a lesson plan. Choose another file, or clearer photos of every page.');
    const language = s(o.language, 20) === 'Filipino' ? 'Filipino' : 'English';
    const sessions = (Array.isArray(o.sessions) ? o.sessions : []).slice(0, MAX_SESSIONS).map((r, i) => {
        const x = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
        const m = Math.round(Number(x.minutes));
        return {
            label: clean(x.label, 40) || blankSession(i + 1, language).label,
            title: clean(x.title, 160),
            objectives: (Array.isArray(x.objectives) ? x.objectives : []).map((v) => clean(v, 300)).filter(Boolean).slice(0, 5),
            activity: clean(x.activity, 600),
            minutes: Number.isFinite(m) && m >= 10 && m <= 240 ? m : 0,
        };
    });
    return {
        title: clean(o.title, 160),
        subject: clean(o.subject, 80),
        gradeLevel: clean(o.gradeLevel, 40),
        term: clean(o.term, 30),
        week: clean(o.week, 30),
        language,
        competency: clean(o.competency, 1200),
        code: clean(o.code, 120),
        sessions: sessions.length ? sessions : [blankSession(1, language)],
    };
}

export async function scanPlan(text: string): Promise<PlanScan> {
    const r = await withRetry(() => post<{ scan: unknown }>('/api/plan/scan', { text: text.slice(0, PLAN_MAX_CHARS) }));
    return readScan(r.scan);
}

/** Session count corrected by the teacher: extra ones are cut from the end, missing ones added blank. */
export function withCount(scan: PlanScan, count: number): PlanScan {
    const n = Math.max(1, Math.min(MAX_SESSIONS, count));
    return { ...scan, sessions: Array.from({ length: n }, (_, i) => scan.sessions[i] || blankSession(i + 1, scan.language)) };
}

/** What the AI is told about the one session to make. */
export function sessionBrief(scan: PlanScan, k: number) {
    const x = scan.sessions[k - 1];
    return { number: k, count: scan.sessions.length, label: x.label, title: x.title, objectives: x.objectives };
}

/** The session to start with: chosen by itself when there is only one. */
export function onlySession(scan: PlanScan): number[] {
    const made = scan.sessions.flatMap((x, i) => (x.unmade ? [] : [i + 1]));
    return made.length === 1 ? made : [];
}

/** A plan made in ILAW needs no reading by the AI: its sessions are known. */
export function scanOfSaved(d: PlanData): PlanScan {
    const made = pickedOf(d, d.frame.sessions.length);
    return {
        title: d.frame.lessonTitle || d.form.lessonTitle || d.form.topic,
        subject: d.form.learningArea,
        gradeLevel: d.form.gradeLevel,
        term: d.form.term,
        week: d.form.week,
        language: d.form.language === 'Filipino' ? 'Filipino' : 'English',
        competency: d.frame.learningCompetency || d.form.competency,
        code: d.frame.competencyCode || d.form.competencyCode,
        sessions: d.frame.sessions.map((x, i) => {
            const sp = d.sessions[i];
            return {
                label: blankSession(i + 1, d.form.language).label,
                title: x.focus,
                objectives: x.objectives.filter(Boolean),
                activity: sp ? sentences([sp.mainActivity.title, ...sp.mainActivity.procedure], 600) : '',
                minutes: d.form.minutes,
                // A session without its lesson flow has nothing to make slides or materials from.
                ...(made.includes(i + 1) ? (sp && sp.flow.length ? {} : { unmade: true, failed: true }) : { unmade: true }),
            };
        }),
    };
}

/** The text of a plan made in ILAW, without its own appendix of materials (new ones are made). */
export function textOfSaved(html: string): string {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('.materials-sheet, .mat-teacher, .test-sheet, figure, style').forEach((x) => x.remove());
    doc.querySelectorAll('.mx').forEach((x) => x.replaceWith(x.getAttribute('data-m') || ''));
    doc.querySelectorAll('td, th').forEach((x) => x.append(' | '));
    doc.querySelectorAll('p, li, tr, h1, h2, h3, h4, div').forEach((x) => x.append('\n'));
    return (doc.body.textContent || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}
