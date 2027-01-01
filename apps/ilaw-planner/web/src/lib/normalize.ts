import type { GameUse, Assessment, BowEntry, DiffSheets, Experiment, FormState, Frame, ObjDomain, PerformanceTask, SessionMaterials, SessionPlan, Station, StrategyId, TestItem, TestSection } from '../types';
import { cleanRange, tidyWords } from './tidyPlan';
import { diagramSummary, readDiagram } from './diagram';
import type { DiagramSpec } from './diagram';
import { EVERY_SESSION, PLACED, readStrategies } from '../server/strategies';

export const KSA: ObjDomain[] = ['K', 'S', 'A'];

type Raw = Record<string, unknown>;

const o = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});

export const str = (v: unknown): string => {
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'number') return String(v);
    return '';
};

export const strs = (v: unknown): string[] => {
    if (Array.isArray(v)) return v.map(str).filter((x) => x.length > 0 && x.toLowerCase() !== 'none');
    const one = str(v);
    return one ? [one] : [];
};

const num = (v: unknown, fallback = 0): number => {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
};

export function normalizeFrame(raw: unknown, count: number, form: FormState): Frame {
    const r = o(tidyWords(raw));
    const lc = o(r.learnerContext);
    const ig = o(r.integration);
    const rawSessions = Array.isArray(r.sessions) ? r.sessions : [];
    const sessions = Array.from({ length: count }, (_, i) => {
        const s = o(rawSessions[i]);
        // One knowledge, one skills, and one affective objective per session, always in that order.
        const fallback = strs(s.objectives);
        return {
            session: i + 1,
            focus: str(s.focus) || 'Session ' + (i + 1),
            objectives: [
                str(s.objectiveKnowledge) || fallback[0] || '',
                str(s.objectiveSkills) || fallback[1] || '',
                str(s.objectiveAffective) || fallback[2] || '',
            ],
            domains: KSA.slice(),
            bowActivity: str(s.bowActivity),
            groupGame: (form.includeGames === false ? '' : s.groupGame === 'main' || s.groupGame === 'assessment' ? s.groupGame : '') as GameUse,
            placed: readStrategies(s.placedStrategies),
        };
    });
    const withStrategies = placeStrategies(sessions, readStrategies(form.strategies));
    // Every plan (one competency or one part of it) has at least one group activity: the last session's check.
    if (form.includeGames !== false && withStrategies.length && !withStrategies.some((x) => x.groupGame)) withStrategies[withStrategies.length - 1].groupGame = 'assessment';
    return {
        lessonTitle: form.lessonTitle.trim() || str(r.lessonTitle) || form.topic || 'Lesson Plan',
        intention: str(r.intention),
        // The teacher's / BoW competency is the source of truth.
        learningCompetency: form.competency.trim() || str(r.learningCompetency),
        competencyCode: form.competencyCode.trim() || str(r.competencyCode),
        contentStandard: form.contentStandard.trim() || str(r.contentStandard),
        performanceStandard: wholeText(form.performanceStandard.trim() || str(r.performanceStandard)),
        scopeIn: strs(r.scopeIn),
        scopeOut: strs(r.scopeOut),
        factSheet: strs(r.factSheet).slice(0, 16),
        sessions: withStrategies,
        learnerContext: {
            strengths: str(lc.strengths),
            interests: str(lc.interests),
            barriers: str(lc.barriers),
            accommodations: str(lc.accommodations),
        },
        preLesson: strs(r.preLesson),
        primaryMaterials: strs(r.primaryMaterials),
        emergencyAlternatives: strs(r.emergencyAlternatives),
        integration: {
            otherAreas: str(ig.otherAreas),
            specialTopics: str(ig.specialTopics),
            values: str(ig.values),
            technology: str(ig.technology),
        },
        references: strs(r.references),
    };
}

/**
 * The teacher's strategies per session: the approaches and local materials in every session; the experiment and the
 * stations where the AI placed them, and at least once each (a middle session when the AI left one out). A session
 * with an experiment or stations keeps its group activity on phones only as the check, not as the main activity.
 */
export function placeStrategies<T extends { groupGame?: GameUse; placed: StrategyId[] }>(sessions: T[], chosen: StrategyId[]): (Omit<T, 'placed'> & { strategies?: StrategyId[] })[] {
    if (!chosen.length) return sessions.map(({ placed: _p, ...rest }) => rest);
    const n = sessions.length;
    const lists = sessions.map((x) => chosen.filter((id) => EVERY_SESSION.includes(id) || (PLACED.includes(id) && x.placed.includes(id))));
    chosen
        .filter((id) => PLACED.includes(id))
        .forEach((id) => {
            if (!n || lists.some((l) => l.includes(id))) return;
            // Prefer a session without a phone game as its main activity, near the middle, and apart from the other placed one.
            const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2));
            const free = order.filter((i) => sessions[i].groupGame !== 'main');
            const apart = free.filter((i) => !lists[i].some((x) => PLACED.includes(x)));
            const at = (apart.length ? apart : free.length ? free : order)[0];
            lists[at] = chosen.filter((x) => lists[at].includes(x) || x === id);
        });
    return sessions.map(({ placed: _p, ...rest }, i) => {
        const st = lists[i];
        const gg = rest.groupGame === 'main' && st.some((x) => PLACED.includes(x)) ? ('assessment' as GameUse) : rest.groupGame;
        return { ...rest, groupGame: gg, strategies: st };
    });
}

/** Scale phase minutes so they add up to the session length exactly. */
function fitMinutes(mins: number[], total: number): number[] {
    const sum = mins.reduce((a, b) => a + b, 0);
    if (!mins.length || sum === total) return mins;
    if (sum <= 0) {
        const each = Math.floor(total / mins.length);
        const out = mins.map(() => each);
        out[out.length - 1] += total - each * mins.length;
        return out;
    }
    const scaled = mins.map((m) => Math.max(1, Math.round((m * total) / sum)));
    const diff = total - scaled.reduce((a, b) => a + b, 0);
    let idx = 0;
    scaled.forEach((m, i) => {
        if (m > scaled[idx]) idx = i;
    });
    scaled[idx] = Math.max(1, scaled[idx] + diff);
    return scaled;
}

/** The synthesis phase needs this long for its sharing and exit ticket, also on the day of the test. */
const SYNTHESIS_MIN = 6;

/** Gives a too short synthesis phase its time, a minute at a time from the longest other phase (never from the test). */
export function roomForSynthesis<T extends { phase: string; minutes: number }>(flow: T[], testIdx: number): T[] {
    const at = flow.findIndex((p, i) => i !== testIdx && isSynthesis(p.phase));
    if (at < 0) return flow;
    const m = flow.map((p) => p.minutes);
    while (m[at] < SYNTHESIS_MIN) {
        let from = -1;
        m.forEach((v, i) => {
            if (i !== at && i !== testIdx && v > 5 && (from < 0 || v > m[from])) from = i;
        });
        if (from < 0) break;
        m[from] -= 1;
        m[at] += 1;
    }
    return flow.map((p, i) => ({ ...p, minutes: m[i] }));
}

const isSynthesis = (phase: string) => /synthes|sintesis|paglalahat|pagbubuod/i.test(phase);
type FlowPhase = SessionPlan['flow'][number];

/** The day of the test always has its test phase, also when the AI forgot it (then its time had gone to the synthesis). */
export function withTestPhase(flow: FlowPhase[]): FlowPhase[] {
    const fil = (flow.flatMap((p) => p.teacher).join(' ').match(/\b(?:ang|mga|ng|sa)\b/gi) || []).length > 12;
    return [
        ...flow.map((p) => (isSynthesis(p.phase) && p.minutes > 7 ? { ...p, minutes: 7 } : p)),
        fil
            ? {
                  phase: 'Pangwakas na Pagtataya',
                  minutes: 0,
                  teacher: ['Ipamahagi ang Pangwakas na Pagtataya, o isulat ito sa pisara.', 'Basahin nang malakas ang panuto nang isang beses at ipaalala na sumagot nang mag-isa.', 'Umikot habang sumasagot ang mga mag-aaral; kolektahin ang mga papel kapag tapos na ang oras.'],
                  students: ['Isulat ang pangalan at seksiyon sa sagutang papel.', 'Sagutin nang mag-isa ang pagsusulit.', 'Suriing muli ang mga sagot at ipasa ang papel.'],
                  questions: [],
              }
            : {
                  phase: 'End-of-Lesson Assessment',
                  minutes: 0,
                  teacher: ['Distribute the End-of-Lesson Assessment, or write it on the board.', 'Read the directions aloud once and remind learners to work alone.', 'Walk around while learners answer; collect the papers when the time is up.'],
                  students: ['Write their name and section on the answer sheet.', 'Answer the test individually.', 'Review their answers and submit the paper.'],
                  questions: [],
              },
    ];
}

const ROLE = /^(?:leader|facilitator|time ?keeper|recorder|scribe|writer|secretary|reporter|presenter|speaker|(?:\w+ )?reader|(?:\w+ )?manager|(?:\w+ )?checker|observer|illustrator|artist|encourager|lider|tagapag\w+|tagasulat|tagatala|tagaulat|tagabasa|tagaguhit|tagatipon)$/i;
/** A list of group roles ("Leader, Reader, Writer, Timekeeper, and Reporter") inside a text. */
const ROLE_LIST = /[A-Z][\w-]+(?: [A-Z][\w-]+)?(?:, (?:(?:and|at) )?[A-Z][\w-]+(?: [A-Z][\w-]+)?){2,}(?:,? (?:and|at) [A-Z][\w-]+(?: [A-Z][\w-]+)?)?/g;
const rolesIn = (list: string) => list.split(/,? (?:and|at) |, (?:(?:and|at) )?/).map((x) => x.trim()).filter(Boolean);

/** The groups keep the role names of the main activity in every phase of the flow. */
export function sameRoles<T extends Pick<SessionPlan, 'mainActivity' | 'flow'>>(sp: T): T {
    const named = (t: string) => (t.match(ROLE_LIST) || []).filter((l) => rolesIn(l).filter((r) => ROLE.test(r)).length >= 3);
    const main = named(sp.mainActivity.grouping)[0];
    if (!main) return sp;
    const roles = rolesIn(main);
    const key = (l: string[]) => l.map((r) => r.toLowerCase()).sort().join();
    const fix = (t: string) =>
        named(t).reduce((now, l) => {
            if (key(rolesIn(l)) === key(roles)) return now;
            const and = (l.match(/ (and|at) /) || [])[1];
            return now.replace(l, and ? roles.slice(0, -1).join(', ') + ', ' + and + ' ' + roles[roles.length - 1] : roles.join(', '));
        }, t);
    return { ...sp, flow: sp.flow.map((p) => ({ ...p, teacher: p.teacher.map(fix), students: p.students.map(fix) })) };
}

/** When learners must find the order themselves, the texts they read must not be numbered in that order ("Stage A: ... Stage D: ..."). */
export function hideOrder(procedure: string[], texts: string[], answers: string[]): string[] {
    const label = /^(?:stage|step|phase|yugto|hakbang)\s*(?:\d+|[A-H])\s*[:.)-]\s*/i;
    const asksOrder = procedure.some((t) => /\b(?:order|sequence|arrange|pagsunud\w*|ayusin|isaayos)\b/i.test(t));
    if (!asksOrder || texts.length < 3 || !texts.every((t) => label.test(t)) || answers.some((a) => /\b(?:stage|phase|yugto)\s*[A-H]\b/.test(a) || /\b(?:Stage|Phase|Yugto) [A-H]\b/.test(a))) return texts;
    const bare = texts.map((t) => t.replace(label, ''));
    return [...bare.filter((_, i) => i % 2 === 1), ...bare.filter((_, i) => i % 2 === 0)];
}

/** A standard that stops in the middle of a sentence (the BoW continued it on its next page). */
export const isCutText = (t: string): boolean => t.trim().length > 60 && /(?:[,;:\u2014-]|\b(?:and|or|the|of|to|in|for|with|by|a|an|at|ng|sa|mga))$/i.test(t.trim());
/** Such a text without its unfinished last sentence. */
export function wholeText(t: string): string {
    if (!isCutText(t)) return t;
    const end = Math.max(t.lastIndexOf('. '), t.lastIndexOf('.\n'));
    return end > 40 ? t.slice(0, end + 1) : t;
}

/**
 * A line without what does not belong in the plan: a number of its own (the page numbers the list) and the labels ILAW
 * uses when it talks to the AI, e.g. "(teacher):", "(QC2) (quick check task (with its answer)):".
 */
export function plainLine(text: string, keepNumber = false): string {
    let t = text.trim();
    const label = /^(?:\[?\(?(?:F\d+\.[tsq]\d+|QC\d+|MA\.\w+|EX\d+|DI\.\w+|SY\.\w+|WF\.\w+|FM\.\w+|L\d*\.\w+|FR\.\w+|T\d+\.\w+|S\d+\.[a-z]\d*)\)?\]?\*?\s*:?\s*|\((?:teacher|learners(?: \/ expected response)?|expected response|guiding question|contextualized example|quick check task(?: \(with its answer\))?|exit ticket(?: \(with its expected answer\))?|step \d+|expected output|synthesis question|real-life connection|homework)\)\s*:?\s*)/i;
    for (let i = 0; i < 4 && label.test(t); i++) t = t.replace(label, '').trim();
    if (!keepNumber) t = t.replace(/^\d{1,2}[.)]\s+/, '');
    return cleanRange(t);
}

/** A cell the learners fill in is empty on the page, not "[Learner answer]" or "____". */
export const blankCell = (t: string): string => (/^(?:\[[^\]]*\]|\([^)]*(?:answer|blank|fill)[^)]*\)|[_.\u2026\s]+)$/i.test(t.trim()) ? '' : t.trim());

function resourceOf(raw: unknown): { resource?: NonNullable<SessionPlan['mainActivity']['resource']> } {
    const r = o(raw);
    const headers = strs(r.headers).slice(0, 6);
    const rows = headers.length ? (Array.isArray(r.rows) ? r.rows : []).map((x) => headers.map((_, i) => blankCell(str((Array.isArray(o(x).cells) ? (o(x).cells as unknown[]) : [])[i])))).filter((c) => c.some(Boolean)).slice(0, 14) : [];
    const texts = strs(r.texts).map((t) => plainLine(t)).filter(Boolean).slice(0, 10);
    const answers = strs(r.answers).map((t) => plainLine(t)).filter(Boolean).slice(0, 14);
    return rows.length || texts.length || answers.length ? { resource: { title: str(r.title), headers: rows.length ? headers : [], rows, texts, answers } } : {};
}

export function normalizeSession(raw: unknown, k: number, minutes: number, testMinutes: number): SessionPlan {
    const r = o(tidyWords(raw));
    const ma = o(r.mainActivity);
    const df = o(r.differentiation);
    const sy = o(r.synthesis);
    const fm = o(r.formative);
    const wf = o(r.waysForward);
    const flowRaw = Array.isArray(r.flow) ? r.flow : [];
    let flow = flowRaw.map((x) => {
        const p = o(x);
        return {
            phase: str(p.phase) || 'Activity',
            minutes: Math.max(0, Math.round(num(p.minutes))),
            teacher: strs(p.teacher).map((t) => plainLine(t)).filter(Boolean),
            students: strs(p.students).map((t) => plainLine(t)).filter(Boolean),
            questions: strs(p.questions).map((t) => plainLine(t)).filter(Boolean),
        };
    });
    if (flow.length) {
        // Keep the reserved test time fixed when present; fit the other phases around it.
        const testAt = () => flow.reduce((at, p, i) => (/assess|pagtataya|\btest|pagsusulit/i.test(p.phase) && !isSynthesis(p.phase) ? i : at), -1);
        let testIdx = testMinutes > 0 ? testAt() : -1;
        if (testMinutes > 0 && testMinutes < minutes && testIdx < 0) {
            flow = withTestPhase(flow);
            testIdx = flow.length - 1;
        }
        if (testIdx >= 0 && testMinutes < minutes) {
            const others = flow.filter((_, i) => i !== testIdx).map((p) => p.minutes);
            const fitted = fitMinutes(others, minutes - testMinutes);
            let j = 0;
            flow = flow.map((p, i) => {
                if (i === testIdx) return { ...p, minutes: testMinutes };
                const m = fitted[j];
                j += 1;
                return { ...p, minutes: m };
            });
        } else {
            const fitted = fitMinutes(flow.map((p) => p.minutes), minutes);
            flow = flow.map((p, i) => ({ ...p, minutes: fitted[i] }));
        }
        flow = roomForSynthesis(flow, testIdx);
    }
    const procedure = strs(ma.procedure).map((t) => plainLine(t)).filter(Boolean);
    const res = resourceOf(ma.resource);
    if (res.resource) res.resource.texts = hideOrder(procedure, res.resource.texts, res.resource.answers);
    return sameRoles({
        session: k,
        materials: strs(r.materials),
        mainActivity: {
            title: str(ma.title),
            grouping: str(ma.grouping),
            procedure,
            expectedOutput: plainLine(str(ma.expectedOutput)),
            ...res,
        },
        flow,
        examples: strs(r.examples),
        differentiation: { support: str(df.support), onLevel: str(df.onLevel), advanced: str(df.advanced) },
        synthesis: { closing: str(sy.closing), exitTicket: plainLine(str(sy.exitTicket), true), realLife: str(sy.realLife) },
        formative: {
            description: str(fm.description),
            tasks: strs(fm.tasks).map((t) => plainLine(t)).filter(Boolean),
            administration: str(fm.administration),
            useOfResults: str(fm.useOfResults),
            scoring: str(fm.scoring),
            accommodations: str(fm.accommodations),
        },
        waysForward: {
            homework: str(wf.homework),
            enrichment: str(wf.enrichment),
            remediation: str(wf.remediation),
            family: str(wf.family),
        },
        ...strategyParts(r, flow.length),
    });
}

/** How the session uses the teacher's strategies (only present when strategies were chosen). */
function strategyParts(r: Raw, phases: number): Pick<SessionPlan, 'strategyUse' | 'conceptOrder'> {
    const out: Pick<SessionPlan, 'strategyUse' | 'conceptOrder'> = {};
    if (Array.isArray(r.strategyUse)) {
        const seen = new Set<string>();
        out.strategyUse = r.strategyUse
            .map((x) => {
                const u = o(x);
                const id = readStrategies([u.strategy])[0];
                const nums = (Array.isArray(u.phases) ? u.phases : []).map((v) => Math.round(num(v))).filter((v) => v >= 1 && v <= phases);
                return id ? { strategy: id, phases: Array.from(new Set(nums)).sort((a, b) => a - b), how: str(u.how) } : null;
            })
            .filter((x): x is NonNullable<typeof x> => !!x && !seen.has(x.strategy) && !!seen.add(x.strategy));
    }
    const co = o(r.conceptOrder);
    if (r.conceptOrder && typeof r.conceptOrder === 'object') out.conceptOrder = { examplesPhase: Math.round(num(co.examplesPhase)), rulePhase: Math.round(num(co.rulePhase)) };
    return out;
}

export function normalizeAssessment(raw: unknown): Assessment {
    const r = o(tidyWords(raw));
    const sectionsRaw = Array.isArray(r.sections) ? r.sections : [];
    let counter = 0;
    const sections: TestSection[] = sectionsRaw.map((x) => {
        const s = o(x);
        const itemsRaw = Array.isArray(s.items) ? s.items : [];
        const items: TestItem[] = itemsRaw.map((y) => {
            const it = o(y);
            counter += 1;
            return {
                number: counter,
                format: str(it.format),
                question: str(it.question),
                choices: strs(it.choices).map((c) => c.replace(/^\s*[A-Ha-h][.)]\s+/, '')),
                statements: strs(it.statements),
                answer: str(it.answer),
                scoring: str(it.scoring),
                objective: str(it.objective),
                level: str(it.level),
            };
        });
        const rows = Array.isArray(s.tableRows) ? s.tableRows : [];
        return {
            title: str(s.title),
            directions: str(s.directions),
            context: str(s.context),
            stimulus: str(s.stimulus),
            tableHeaders: strs(s.tableHeaders),
            tableRows: rows.map((row) => ({ cells: Array.isArray(o(row).cells) ? (o(row).cells as unknown[]).map((c) => blankCell(str(c))) : [] })),
            matchingOptions: strs(s.matchingOptions).map((c) => c.replace(/^\s*[A-Za-z][.)]\s+/, '')),
            items,
        };
    }).filter((s) => s.items.length > 0);
    const tosRaw = Array.isArray(r.tos) ? r.tos : [];
    return {
        title: str(r.title) || 'End-of-Lesson Assessment',
        generalDirections: str(r.generalDirections),
        timeMinutes: Math.round(num(r.timeMinutes)),
        sections,
        tos: tosRaw.map((x) => {
            const t = o(x);
            return {
                objective: str(t.objective),
                itemNumbers: str(t.itemNumbers),
                count: Math.round(num(t.count)),
                levels: str(t.levels),
            };
        }).filter((t) => t.objective),
    };
}

/** Short summary of a session's lesson flow, sent with the second request so its checks match the activity. */
export function flowSummary(raw: unknown): { mainActivity: string; procedure: string[]; phases: string[]; materials: string[] } {
    const r = o(raw);
    const ma = o(r.mainActivity);
    const flow = Array.isArray(r.flow) ? r.flow : [];
    return {
        mainActivity: str(ma.title),
        procedure: strs(ma.procedure).slice(0, 8),
        phases: flow.map((p) => str(o(p).phase) + ' (' + Math.round(num(o(p).minutes)) + ' min)').slice(0, 8),
        materials: strs(r.materials).slice(0, 12),
    };
}

function ranges(nums: number[]): string {
    const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
    const out: string[] = [];
    let i = 0;
    while (i < sorted.length) {
        let j = i;
        while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
        out.push(j > i ? sorted[i] + '-' + sorted[j] : String(sorted[i]));
        i = j + 1;
    }
    return out.join(', ');
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Join the separately generated test parts into one test with continuous numbering and a computed TOS. */
export function assembleAssessment(rawSections: unknown[], form: FormState, frame: Frame, minutes: number): Assessment {
    const fil = form.language === 'Filipino';
    const base = normalizeAssessment({
        title: fil ? 'Pangwakas na Pagtataya' : 'End-of-Lesson Assessment',
        generalDirections: fil
            ? 'Basahin nang mabuti ang bawat aytem. Isulat ang iyong sagot sa sagutang papel o sa kuwaderno.'
            : 'Read each item carefully. Write your answers on your answer sheet or in your notebook.',
        timeMinutes: minutes,
        sections: rawSections,
    });

    // Merge consecutive parts of the same item type (except matching, which needs its own Column B).
    const merged: TestSection[] = [];
    base.sections.forEach((sec) => {
        const prev = merged[merged.length - 1];
        const same = prev && prev.title.toLowerCase() === sec.title.toLowerCase() && !sec.matchingOptions.length && !prev.matchingOptions.length && !sec.stimulus;
        if (same) prev.items = prev.items.concat(sec.items);
        else merged.push({ ...sec, items: sec.items.slice() });
    });

    let n = 0;
    const sections = merged.map((sec, i) => {
        const clean = sec.title.replace(/^(part|bahagi|unit|yunit)\s+[ivx0-9]+\s*[.:-]?\s*/i, '').trim();
        const label = form.testStyle === 'pisa'
            ? (fil ? 'Yunit ' : 'Unit ') + (i + 1) + (clean ? ': ' + clean : '')
            : (fil ? 'Bahagi ' : 'Part ') + (ROMAN[i] || String(i + 1)) + '. ' + (clean || '');
        return {
            ...sec,
            title: label,
            items: sec.items.map((it) => {
                n += 1;
                return { ...it, number: n };
            }),
        };
    });

    // Table of specifications from the objective labels (S1.2 = session 1, objective 2).
    const labelText: Record<string, string> = {};
    const domainName: Record<string, string> = fil
        ? { K: 'Kaalaman', S: 'Kasanayan', A: 'Pagpapahalaga' }
        : { K: 'Knowledge', S: 'Skills', A: 'Affective' };
    frame.sessions.forEach((s) => s.objectives.forEach((obj, i) => {
        if (!obj) return;
        const d = s.domains ? domainName[s.domains[i]] : '';
        labelText['S' + s.session + '.' + (i + 1)] = (d ? '(' + d + ') ' : '') + obj;
    }));
    const groups = new Map<string, { nums: number[]; levels: string[] }>();
    sections.forEach((sec) => sec.items.forEach((it) => {
        const m = it.objective.match(/S\d+\.\d+/i);
        const key = m ? m[0].toUpperCase() : it.objective.trim() || (fil ? 'Pangkalahatan' : 'General');
        const g = groups.get(key) || { nums: [], levels: [] };
        g.nums.push(it.number);
        const lvl = it.level.split(/[-–(]/)[0].trim();
        if (lvl && !g.levels.includes(lvl)) g.levels.push(lvl);
        groups.set(key, g);
    }));
    const tos = Array.from(groups.entries())
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
        .map(([key, g]) => ({
            objective: labelText[key] ? key + ' ' + labelText[key] : key,
            itemNumbers: ranges(g.nums),
            count: g.nums.length,
            levels: g.levels.slice(0, 4).join(', '),
        }));

    return { ...base, sections, tos };
}

/** A task without the number the AI put in front ("1. ", "Task 1: "): the sheet numbers its tasks. */
const noTask = (t: string): string => t.replace(/^\s*(?:(?:task|question|item|gawain|tanong|bilang|q)\s*\d+\s*[:.)\u2013-]\s*|\d+[.)]\s+)/i, '').trim() || t.trim();

const TABLE_TASK = /\b(?:table|chart|column|cells?|complete|fill|talahanayan|tsart|hanay|punan|punuan|kumpletuhin)\b/i;
const ROW_KEY = /^\s*(?:(?:table|data)\s+)?(?:row|scenario|trial|station|hanay|sitwasyon|pagsubok)\s*#?\d+\s*(?:answers?)?\s*[:.)\u2013-]/i;
const TASK_KEY = /^\s*(?:task|question|item|gawain|tanong|bilang|q)\s*#?(\d+)\s*(?:answers?|sagot)?\s*[:.)\u2013-]\s*/i;

/**
 * One answer for each task. The AI sometimes gives every table row its own answer ("Row 1: ...", "Row 2: ...",
 * "Task 2 Answer: ..."), so the key no longer matches the numbers of the tasks: the rows become one answer, the
 * answer of the table's task.
 */
export function pairKey(keys: string[], tasks: string[], rowCount: number): string[] {
    const n = tasks.length;
    const bare = (x: string) => x.replace(TASK_KEY, '').replace(/^\s*\d+[.)]\s+/, '').trim() || x.trim();
    if (!n || !keys.length) return keys;
    const numbered = keys.map((x) => Number((TASK_KEY.exec(x) || [])[1] || 0));
    if (keys.length <= n) {
        // "Task 2 Answer: ..." in its own place: the list already numbers the answers.
        return keys.map((x, i) => (numbered[i] === i + 1 ? bare(x) : x));
    }
    let rows = keys.filter((x) => ROW_KEY.test(x));
    let rest = keys.filter((x) => !ROW_KEY.test(x));
    if (!rows.length && rowCount > 1 && keys.length === rowCount + n - 1) {
        rows = keys.slice(0, rowCount).map((x, i) => (/^\s*\d+[.)]/.test(x) ? x : i + 1 + '. ' + x));
        rest = keys.slice(rowCount);
    }
    if (!rows.length || rest.length < n - 1 || rest.length > n) return keys;
    const at = Math.max(0, tasks.findIndex((t) => TABLE_TASK.test(t)));
    const table = rows.map((x) => x.replace(/\s*;?\s*$/, '')).join('; ');
    if (rest.length === n) {
        // The table's task has its own answer too ("See the table below"): keep it before the rows.
        return rest.map((x, i) => (i === at ? bare(x).replace(/[;.\s]*$/, '') + '. ' + table : bare(x)));
    }
    const out = rest.map(bare);
    out.splice(at, 0, table);
    return out;
}

export function normalizeMaterials(raw: unknown, k: number): SessionMaterials {
    const r = o(tidyWords(raw));
    const tn = o(r.teacherNotes);
    const rd = o(r.reading);
    const as = o(r.activitySheet);
    const va = o(r.visualAid);
    const terms = Array.isArray(rd.keyTerms) ? rd.keyTerms : [];
    const rows = Array.isArray(as.tableRows) ? as.tableRows : [];
    return {
        session: k,
        teacherNotes: {
            keyConcepts: strs(tn.keyConcepts),
            workedExamples: strs(tn.workedExamples),
            misconceptions: strs(tn.misconceptions),
        },
        reading: {
            title: str(rd.title),
            text: str(rd.text),
            keyTerms: terms
                .map((t) => ({ term: str(o(t).term), meaning: str(o(t).meaning) }))
                .filter((t) => t.term),
            checkQuestions: strs(rd.checkQuestions).map(noTask),
            checkAnswers: strs(rd.checkAnswers).map(noTask),
        },
        activitySheet: {
            title: str(as.title).replace(/^\s*(?:activity|gawain)(?:\s+sheet)?\s*(?:\d+\s*)?:\s*(?=\S)/i, ''),
            grouping: str(as.grouping),
            materialsNeeded: strs(as.materialsNeeded),
            instructions: strs(as.instructions).map((x) => x.replace(/^\s*\d+[.)]\s+/, '')),
            tableHeaders: strs(as.tableHeaders),
            tableRows: rows.map((row) => ({ cells: Array.isArray(o(row).cells) ? (o(row).cells as unknown[]).map((c) => blankCell(str(c))) : [] })),
            tasks: strs(as.tasks).map(noTask),
            answerKey: pairKey(strs(as.answerKey), strs(as.tasks), rows.length),
            answerGrid: readDiagram(as.answerGrid, true),
            answerGridKey: gridKey(as.answerGrid),
            ...sheetStrategyParts(as),
        },
        ...(Array.isArray(r.localMaterials)
            ? {
                  localMaterials: r.localMaterials
                      .map((x) => ({ material: str(o(x).material), source: str(o(x).source), use: str(o(x).use) }))
                      .filter((x) => x.material),
              }
            : {}),
        visualAid: {
            title: str(va.title),
            layout: strs(va.layout),
            wordCards: strs(va.wordCards),
            picture: { subject: str(o(va.picture).subject), search: str(o(va.picture).search), caption: str(o(va.picture).caption) },
            diagram: readDiagram(va.diagram),
        },
        factCheck: strs(r.factCheck),
    };
}

const stepText = (v: unknown) => strs(v).map((x) => x.replace(/^\s*\d+[.)]\s+/, ''));

/** The experiment, stations, rule or generalization of an activity sheet (only those the AI was asked for). */
function sheetStrategyParts(as: Raw): Partial<SessionMaterials['activitySheet']> {
    const out: Partial<SessionMaterials['activitySheet']> = {};
    if (typeof as.generalization === 'string') out.generalization = str(as.generalization);
    if (typeof as.rule === 'string') out.rule = str(as.rule);
    if (as.experiment && typeof as.experiment === 'object') {
        const e = o(as.experiment);
        const ex: Experiment = {
            question: str(e.question),
            prediction: str(e.prediction),
            materials: strs(e.materials),
            safety: strs(e.safety),
            procedure: stepText(e.procedure),
            observe: str(e.observe),
            guideQuestions: stepText(e.guideQuestions),
            conclusion: str(e.conclusion),
        };
        out.experiment = ex;
    }
    if (Array.isArray(as.stations)) {
        out.stations = as.stations
            .map((x): Station => {
                const t = o(x);
                return {
                    name: str(t.name),
                    task: str(t.task),
                    materials: strs(t.materials),
                    instructions: stepText(t.instructions),
                    output: str(t.output),
                    minutes: Math.max(0, Math.round(num(t.minutes))),
                };
            })
            .filter((t) => t.name || t.task)
            .slice(0, 6);
        out.rotation = str(as.rotation);
    }
    return out;
}

/** Compact summary of a session's materials, sent with the lesson-flow and checks requests so they use the same content. */
export function materialsSummary(m: SessionMaterials | null | undefined) {
    if (!m) return null;
    return {
        keyConcepts: m.teacherNotes.keyConcepts.slice(0, 8),
        workedExamples: m.teacherNotes.workedExamples.slice(0, 3),
        misconceptions: m.teacherNotes.misconceptions.slice(0, 3),
        readingTitle: m.reading.title,
        keyTerms: m.reading.keyTerms.map((t) => t.term).slice(0, 8),
        activityTitle: m.activitySheet.title,
        grouping: m.activitySheet.grouping,
        steps: m.activitySheet.instructions.slice(0, 10),
        tasks: m.activitySheet.tasks.slice(0, 8),
        visualTitle: m.visualAid.title,
        // Only when a picture was actually added, so the lesson flow never refers to a missing one.
        pictureCaption: visualAidPictureText(m),
        // The teacher's strategies as built into the materials.
        stations: (m.activitySheet.stations || []).map((t) => t.name + (t.task ? ' - ' + t.task : '') + (t.output ? ' (output: ' + t.output + ')' : '') + (t.minutes ? ' [' + t.minutes + ' min]' : '')),
        rotation: m.activitySheet.rotation || '',
        experiment: m.activitySheet.experiment
            ? [
                  'Question: ' + m.activitySheet.experiment.question,
                  m.activitySheet.experiment.procedure.length ? 'Procedure: ' + m.activitySheet.experiment.procedure.join('; ') : '',
                  m.activitySheet.experiment.conclusion ? 'Expected conclusion: ' + m.activitySheet.experiment.conclusion : '',
              ]
                  .filter(Boolean)
                  .join(' | ')
            : '',
        localMaterials: (m.localMaterials || []).map((x) => x.material + (x.source ? ' (from ' + x.source + ')' : '') + (x.use ? ': ' + x.use : '')),
        rule: m.activitySheet.rule || '',
        generalization: m.activitySheet.generalization || '',
    };
}

/** What the materials taught, per session, so test items assess only that content. */
export function taughtSummary(list: (SessionMaterials | null | undefined)[]): string {
    return list
        .filter((m): m is SessionMaterials => !!m)
        .map((m) =>
            'Session ' + m.session + ': ' + m.teacherNotes.keyConcepts.slice(0, 6).join(' / ') +
            (m.reading.keyTerms.length ? ' | Key terms: ' + m.reading.keyTerms.map((t) => t.term + ' = ' + t.meaning).slice(0, 6).join('; ') : ''),
        )
        .join('\n')
        .slice(0, 3900);
}

export function normalizePerformanceTask(raw: unknown, e: BowEntry, givenSession: number | null, dueSession: number | null): PerformanceTask {
    const r = o(tidyWords(raw));
    const rubric = Array.isArray(r.rubric)
        ? r.rubric
              .map((x) => {
                  const c = o(x);
                  return { criterion: str(c.criterion), excellent: str(c.excellent), good: str(c.good), fair: str(c.fair), poor: str(c.poor) };
              })
              .filter((c) => c.criterion)
              .slice(0, 6)
        : [];
    return {
        competency: e.competency,
        code: e.code,
        fromBow: e.details ? e.details.performanceTask : '',
        title: str(r.title) || 'Performance Task',
        task: str(r.task),
        output: str(r.output),
        grouping: str(r.grouping),
        materials: strs(r.materials),
        steps: strs(r.steps),
        rubric,
        givenSession,
        dueSession,
    };
}

/** The support sheet and extension task as the AI wrote them, checked; null when there is nothing usable. */
export function normalizeDiff(raw: unknown, k: number): DiffSheets | null {
    const r = o(raw);
    const su = o(r.support);
    const ex = o(r.extension);
    const noNum = (x: string) => x.replace(/^\s*\d+[.)]\s+/, '');
    const headers = strs(su.organizerHeaders).slice(0, 4);
    const width = Math.max(headers.length, 1);
    const rows = (Array.isArray(su.organizerRows) ? su.organizerRows : []).slice(0, 6).map((row) => {
        const cells = (Array.isArray(o(row).cells) ? (o(row).cells as unknown[]) : []).map((c) => (typeof c === 'string' ? c.trim() : str(c)));
        while (cells.length < width) cells.push('');
        return { cells: cells.slice(0, Math.max(width, 1)) };
    });
    const d: DiffSheets = {
        session: k,
        support: {
            title: str(su.title),
            instructions: strs(su.instructions).map(noNum).slice(0, 6),
            organizerHeaders: headers,
            organizerRows: rows,
            wordBank: strs(su.wordBank).slice(0, 12),
            sentenceStarters: strs(su.sentenceStarters).slice(0, 5),
            tasks: strs(su.tasks).map(noNum).slice(0, 5),
        },
        extension: {
            title: str(ex.title),
            task: str(ex.task),
            steps: strs(ex.steps).map(noNum).slice(0, 5),
            questions: strs(ex.questions).map(noNum).slice(0, 4),
            output: str(ex.output),
            criteria: strs(ex.criteria).slice(0, 5),
        },
        answerGuide: strs(r.answerGuide).slice(0, 10),
    };
    const supportOk = d.support.instructions.length + d.support.tasks.length + d.support.organizerRows.length > 0;
    const extensionOk = !!d.extension.task || d.extension.steps.length > 0;
    return supportOk || extensionOk ? d : null;
}

/** What the server needs about session k to make its support sheet and extension task. */
export function diffSource(lessonTitle: string, sp: SessionPlan, mats: SessionMaterials, focus: string, objectives: string[], minutes: number) {
    const a = mats.activitySheet;
    return {
        session: sp.session,
        lessonTitle,
        focus,
        objectives,
        minutes,
        differentiation: sp.differentiation,
        activity: {
            title: a.title,
            grouping: a.grouping,
            instructions: a.instructions,
            tableHeaders: a.tableHeaders,
            tableRows: a.tableRows.map((r) => r.cells),
            tasks: a.tasks,
        },
        reading: { title: mats.reading.title, keyTerms: mats.reading.keyTerms.map((t) => t.term) },
    };
}

/**
 * What the picture in a session's Visual Aid really shows, for the lesson flow and the slides ('' when it has none).
 * A diagram the app drew is described from its own data, never from the photo the AI first asked for.
 */
export function visualAidPictureText(m: SessionMaterials): string {
    if (!m.picture) return '';
    if (m.picture.source === 'diagram' && m.visualAid.diagram) return diagramSummary(m.visualAid.diagram);
    return (m.visualAid.picture && (m.visualAid.picture.caption || m.visualAid.picture.subject)) || m.picture.caption || m.picture.subject;
}

/** The plotting grid with the correct points (and their path or shape) for the answer key, or null. */
function gridKey(raw: unknown): DiagramSpec | null {
    if (!raw || typeof raw !== 'object') return null;
    const g = raw as Record<string, unknown>;
    const pts = Array.isArray(g.answerPoints) ? g.answerPoints : [];
    if (pts.length < 1) return null;
    const join = g.answerJoin === 'path' || g.answerJoin === 'closed' ? g.answerJoin : 'none';
    const all = pts.map((p) => (p && typeof p === 'object' ? String((p as Record<string, unknown>).label || '') : '')).filter((l) => l);
    // Only the points named as joined (e.g. the PAR corners, not the typhoon positions plotted inside it).
    const named = Array.isArray(g.answerJoinPoints) ? g.answerJoinPoints.map((x) => String(x)).filter((l) => all.includes(l)) : [];
    const labels = named.length >= 2 ? named : all;
    const spec = readDiagram({ ...g, points: pts, shape: join === 'none' ? [] : labels, shapeClosed: join === 'closed', shapeLabel: typeof g.answerJoinLabel === 'string' ? g.answerJoinLabel : '' }, false);
    if (spec) return spec;
    // A single point: readDiagram needs two, so draw it on the empty grid with the point added.
    const blank = readDiagram(raw, true);
    if (!blank) return null;
    const p = pts[0] as Record<string, unknown>;
    const x = Number(p && p.x);
    const y = Number(p && p.y);
    return Number.isFinite(x) && Number.isFinite(y) ? { ...blank, points: [{ label: String((p && p.label) || ''), x, y }] } : null;
}
