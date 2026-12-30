// Interactive group activities on phones (Classroom Quiz) for chosen sessions of a lesson plan that is already written:
// uploaded in any format, or made in ILAW.
import type { GameResults, GroupActivity } from '../types';
import { AK } from './activityKit';
import { post, withRetry } from './api';
import { checkActivity } from './checkWork';
import { gameSource, normalizeGame } from './game';
import { addGameMedia } from './gameMedia';
import { PLAN_MAX_CHARS } from './planScan';
import type { PlanScan } from './planScan';

/** The expected answers to the report-out questions, when the activity has none yet (null: nothing to add). */
export const withReportAnswers = async (g: GroupActivity, f: { topic?: string; gradeLevel: string; learningArea: string; language: string }): Promise<GroupActivity | null> => {
    const qs = g.reportOut.slice(0, 2);
    if (!qs.length || (g.reportAnswers && g.reportAnswers.length >= qs.length && g.reportAnswers.slice(0, qs.length).every((a) => a.trim()))) return null;
    try {
        const r = await withRetry(() =>
            post<{ answers: string[] }>('/api/plan/report-answers', {
                questions: qs,
                tasks: g.items.map((it) => it.text + ' Answer: ' + AK.answerText(it)),
                title: g.title,
                topic: f.topic || '',
                gradeLevel: f.gradeLevel,
                learningArea: f.learningArea,
                language: f.language,
            }),
        );
        const answers = (r.answers || []).map((a) => String(a || '').trim());
        if (!answers.some(Boolean)) return null;
        return { ...g, reportOut: qs, reportAnswers: qs.map((_, i) => answers[i] || '') };
    } catch {
        return null;
    }
};

export interface ActivitySet {
    id: string;
    madeAt: number;
    scan: PlanScan;
    made: { session: number; game: GroupActivity; results?: GameResults }[];
}
const KEY = 'ilaw.activities.v1';
export const ACTIVITIES_EVENT = 'ilaw-activities-changed';

export function loadActivitySets(): ActivitySet[] {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) || '[]') as ActivitySet[];
        return Array.isArray(v) ? v.filter((x) => x && x.id && x.scan && Array.isArray(x.made)) : [];
    } catch {
        return [];
    }
}
/** False when the device's storage is full. */
function store(list: ActivitySet[]): boolean {
    try {
        localStorage.setItem(KEY, JSON.stringify(list));
        window.dispatchEvent(new Event(ACTIVITIES_EVENT));
        return true;
    } catch {
        return false;
    }
}
export const saveActivitySet = (x: ActivitySet) => store([x, ...loadActivitySets().filter((y) => y.id !== x.id)].slice(0, 30));
export const deleteActivitySet = (id: string) => store(loadActivitySets().filter((x) => x.id !== id));

/** The group activity of session k, from the plan's own text. */
export async function makeSessionActivity(text: string, c: PlanScan, k: number, use: 'main' | 'assessment', request: string, used: Set<string>, lesson = ''): Promise<GroupActivity> {
    const x = c.sessions[k - 1];
    const input = {
        gradeLevel: c.gradeLevel,
        learningArea: c.subject,
        term: c.term,
        week: c.week,
        language: c.language,
        lessonTitle: c.title,
        topic: x.title || c.title,
        competency: c.competency || c.title || x.title,
        competencyCode: c.code,
        sessions: c.sessions.length,
        minutes: x.minutes || 45,
        materialsAvailable: ["Learners' phones / tablets", 'TV or projector'],
        activityMode: 'auto',
        includeGames: true,
    };
    let last: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        const r = await withRetry(() =>
            post<{ game: unknown }>('/api/plan/activity', { lesson, input, source: gameSource(k, use, x.title || c.title, x.objectives, null), planText: text.slice(0, PLAN_MAX_CHARS), planLabel: x.label, planRequest: request, fresh: attempt > 0 }),
        );
        try {
            let g = await normalizeGame(r.game, k, use, null, c.language === 'Filipino');
            g = await checkActivity(g, { lesson, input, reference: text, session: k, focus: x.title || c.title, objectives: x.objectives });
            g = (await withReportAnswers(g, { topic: c.title, gradeLevel: c.gradeLevel, learningArea: c.subject, language: c.language })) || g;
            return await addGameMedia(g, { gradeLevel: c.gradeLevel, learningArea: c.subject, topic: c.title }, used).catch(() => g);
        } catch (e) {
            last = e as Error;
        }
    }
    throw last || new Error('The activity could not be made. Please try again.');
}
