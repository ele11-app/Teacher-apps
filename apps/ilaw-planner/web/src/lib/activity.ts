// Admin: who made what, what it cost and what was paid for it (supabase/activity.sql).
import { rpc } from './account';
import type { UnitKind } from './credits';

export type Period = 'today' | 'month' | 'all';
export type CostKind = UnitKind | 'check' | 'other';
export interface ActivityUser {
    id: string;
    full_name: string;
    email: string;
    school: string;
    role: string;
    /** Credits left. */
    left: number;
    paid: number;
    usd: number;
    /** Credits used (what was given back is taken off). */
    used: number;
    /** Lesson plans, and the sessions made of each kind. */
    plans: number;
    plan: number;
    ppt: number;
    ims: number;
    act: number;
    last_at: string | null;
    running: number;
    /** Pesos one of this teacher's credits was sold for; null when they never paid. */
    credit_pesos: number | null;
}
export interface ActivityJob {
    id: string;
    teacher_id: string;
    full_name: string;
    email: string;
    label: string;
    created_at: string;
    status: 'open' | 'closed';
    parts: { kind: UnitKind; session: number; credits: number; done: boolean }[] | null;
    costs: Partial<Record<CostKind, number>>;
    running: number;
    failed: number;
    last_at: string | null;
}
export interface Activity {
    since: string;
    rate: number | null;
    users: ActivityUser[];
    jobs: ActivityJob[];
}
export const adminActivity = (period: Period, teacher: string | null) => rpc<Activity>('ilaw_admin_activity', { p_period: period, p_teacher: teacher });

const NAMES: Record<CostKind, string> = { plan: 'Plan', ppt: 'PowerPoint', ims: 'IMs', act: 'Group activity', check: 'Accuracy checks', other: 'Finding photos' };
const ORDER: CostKind[] = ['plan', 'ppt', 'ims', 'act', 'check', 'other'];

/** One generation in the admin's words: what was made, its cost line by line, and what was earned with it. */
export function jobView(j: ActivityJob, creditPesos: number | null, rate: number) {
    const parts = j.parts || [];
    const kinds = Array.from(new Set(parts.map((p) => p.kind)));
    const costs: Partial<Record<CostKind, number>> = {};
    // Bought alone, its checks and photos are its own cost.
    (Object.entries(j.costs) as [CostKind, number][]).forEach(([k, v]) => {
        const to = kinds.length === 1 ? kinds[0] : k;
        costs[to] = (costs[to] || 0) + Number(v) * rate;
    });
    const done = parts.filter((p) => p.done);
    const credits = done.reduce((a, p) => a + p.credits, 0);
    const cost = Object.values(costs).reduce((a, v) => a + (v || 0), 0);
    const earned = creditPesos === null ? null : credits * creditPesos;
    return {
        made: (['plan', 'ppt', 'ims', 'act'] as UnitKind[])
            .filter((k) => kinds.includes(k))
            .map((k) => {
                const all = parts.filter((p) => p.kind === k);
                const ok = all.filter((p) => p.done).length;
                return { kind: k, name: NAMES[k], done: ok, of: all.length };
            }),
        lines: ORDER.filter((k) => (costs[k] || 0) > 0).map((k) => ({ name: NAMES[k], pesos: costs[k]! })),
        credits,
        cost,
        perCredit: credits ? cost / credits : null,
        earned,
        profit: earned === null ? null : earned - cost,
        state: j.running > 0 ? ('making' as const) : !parts.length || done.length < parts.length ? ('unfinished' as const) : ('done' as const),
    };
}
