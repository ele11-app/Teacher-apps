// Runs inside the app (see src/lib/api.ts) with the teacher's own key, or on ILAW's server with ILAW's key when
// credits are on (see edge.ts).
import { json, error } from './sdk';
import { wrongMath } from '../lib/mathCheck';
import { AiBusyError, AiQuotaError, AiSetupError, aiClaudeStatus, aiImage, aiJson, aiJsonParts, aiOcr, aiStatus } from './llm';
import type { JsonOpts } from './llm';
import type { RouterContext, RouterResponse } from './sdk';
import {
    BOW_SCHEMA,
    FRAME_EXTRAS_SCHEMA,
    PACE_SCHEMA,
    PTASK_SCHEMA,
    SESSION_SUPPORT_SCHEMA,
    frameCoreSchema,
    materialsSchema,
    sessionFlowSchema,
    SLIDES_SCHEMA,
    DIFF_SCHEMA,
    STANDARDS_SCHEMA,
    TEST_PART_SCHEMA,
    REVIEW_SCHEMA,
    GAME_SCHEMA,
    REPORT_ANSWERS_SCHEMA,
    FREE_DECK_SCHEMA,
    PLAN_SCAN_SCHEMA,
    LOCATE_SCHEMA,
} from './schemas';
import {
    bowPrompt,
    frameCorePrompt,
    frameExtrasPrompt,
    materialsPrompt,
    scanPrompt,
    pacePrompt,
    ptaskPrompt,
    readFlowSummary,
    readMaterialsSummary,
    readFrame,
    readInput,
    readSlidesSource,
    readDiffSource,
    diffPrompt,
    readStdContext,
    readTestPart,
    s,
    sessionFlowPrompt,
    sessionStrategies,
    sessionSupportPrompt,
    slidesPrompt,
    standardsPrompt,
    systemPrompt,
    testPartPrompt,
    readReviewSource,
    reviewPrompt,
    gamePrompt,
    freeDeckPrompt,
    locatePrompt,
    readGameSummary,
    readGameSource,
    sa,
} from './prompts';
import { PLACED } from './strategies';
import type { PlanInput } from './prompts';

function failure(err: unknown, label: string): RouterResponse {
    if (err instanceof AiQuotaError) {
        return json({ error: err.message, retryAfter: err.retryAfter, daily: err.daily }, 429);
    }
    if (err instanceof AiBusyError) {
        return json({ error: err.message, retryAfter: err.retryAfter, busy: true }, 503);
    }
    if (err instanceof AiSetupError) {
        return json({ error: err.message, setup: true }, 400);
    }
    const e = err as { statusCode?: number; responseText?: string; message?: string; aiName?: string } | null;
    console.error(label + ' failed', e && (e.message || e.statusCode));
    // Which AI it was (Claude or Gemini), so the teacher and the speed report agree.
    const by = e && e.aiName ? ' (' + e.aiName + ')' : '';
    if (e && /failed to fetch|networkerror|network request failed|load failed/i.test(e.message || '')) {
        return json({ error: 'The AI could not be reached. Please check your internet connection and try again.', retryAfter: 5 }, 503);
    }
    if (e && e.message === 'TIMEOUT') {
        return error('The AI' + by + ' took too long to answer. Please check your internet connection and try again.', 504);
    }
    if (e && e.statusCode === 429) {
        return error('The AI service is busy right now. Please wait a few seconds and try again.', 429);
    }
    if (e && e.statusCode != null) {
        return error('The AI service' + by + ' returned an error (' + e.statusCode + '). Please try again.', 502);
    }
    return error(((e && e.message) || 'The AI request failed. Please try again.') + by, 502);
}

/** The teacher's own Gemini key, saved on this phone (never logged or returned). */
function keyOf(body: Record<string, unknown>): string {
    return typeof body.aiKey === 'string' ? body.aiKey.trim().slice(0, 200) : '';
}

/** The Gemini model the teacher chose (and the admin allows); the usual models are the backup. */
function modelOf(body: Record<string, unknown>): string {
    return typeof body.aiModel === 'string' && /^gemini-[a-z0-9.-]+$/.test(body.aiModel) ? body.aiModel : '';
}

/** The teacher's main Gemini key is on a paid plan (billing on): no need to save the free limit for the main parts. */
function paidOf(body: Record<string, unknown>): boolean {
    return body.aiPaid === true;
}

/** The teacher's own Claude key, when they chose Claude in step 7 (never logged or returned). */
function claudeOf(body: Record<string, unknown>): string {
    return typeof body.aiClaudeKey === 'string' ? body.aiClaudeKey.trim().slice(0, 300) : '';
}

/** Which key and model a request uses; on ILAW's server also whose request it is and until when it may run (see edge.ts). */
function aiOf(body: Record<string, unknown>): { key: string; claudeKey: string; model: string; run?: string; until?: number } {
    return {
        key: keyOf(body),
        claudeKey: claudeOf(body),
        model: modelOf(body),
        ...(typeof body.aiRun === 'string' ? { run: body.aiRun } : {}),
        ...(typeof body.aiUntil === 'number' ? { until: body.aiUntil } : {}),
    };
}

/** A structured answer from the app's AI (Gemini when a key is set; see llm.ts). */
async function generateJson(opts: JsonOpts): Promise<unknown> {
    const t0 = Date.now();
    const first = await aiJson(opts);
    if (!opts.stack) return first;
    // Lessons with calculations or chemical equations: what does not come out right is solved again, once.
    const wrong = wrongMath(first);
    if (!wrong.length) return first;
    // On ILAW's server: only when a second answer of the same length still fits in the time.
    if (opts.until && opts.until - Date.now() < (Date.now() - t0) * 1.2 + 5000) return first;
    try {
        const second = await aiJson({
            ...opts,
            fresh: true,
            prompt:
                opts.prompt +
                '\n\nCHECK YOUR MATH: your last draft had lines that do not come out right when computed or balanced again:\n' +
                wrong.map((x) => '- ' + x).join('\n') +
                '\nSolve every problem again step by step and write the whole answer again with correct values everywhere (question, steps, answer key). Only a line that is wrong on purpose (a misconception, an error to find, an equation learners must balance) stays as it is.',
        });
        return wrongMath(second).length < wrong.length ? second : first;
    } catch {
        return first;
    }
}

function bodyOf(ctx: RouterContext): Record<string, unknown> {
    const b = ctx.body;
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
}

function inputOr400(body: Record<string, unknown>): PlanInput | RouterResponse {
    try {
        return readInput(body.input);
    } catch (e) {
        return error((e as Error).message || 'Invalid input.', 400);
    }
}

/** Excerpts of the teacher's uploaded references chosen for this request (see src/lib/references.ts). */
function refsOf(body: Record<string, unknown>): string {
    return s(body.refs, 9000);
}

/** What the app found missing in the last draft (the teacher's strategies), for a second try. */
function fixOf(body: Record<string, unknown>): string[] {
    return sa(body.fix, 10, 300);
}

function isResponse(x: unknown): x is RouterResponse {
    return !!x && typeof x === 'object' && 'statusCode' in (x as Record<string, unknown>);
}

export async function handleFrame(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    try {
        const frame = await generateJson({
            system: systemPrompt(input.language),
            prompt: frameCorePrompt(input, refsOf(body)),
            schema: frameCoreSchema(input.strategies.filter((id) => PLACED.includes(id))),
            maxTokens: 4500,
            temperature: 0.2,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ frame });
    } catch (e) {
        return failure(e, 'frame');
    }
}

export async function handleFrameExtras(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    try {
        const extras = await generateJson({
            system: systemPrompt(input.language),
            prompt: frameExtrasPrompt(input, refsOf(body)),
            schema: FRAME_EXTRAS_SCHEMA,
            maxTokens: 2500,
            temperature: 0.5,
            fresh: body.fresh === true,
            ...aiOf(body),
            // With a paid key, the learner context, resources and references are written by full Flash (better).
            prefer: paidOf(body) ? undefined : 'lite',
        });
        return json({ extras });
    } catch (e) {
        return failure(e, 'frame extras');
    }
}

export async function handleSession(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const frame = readFrame(body.frame);
    if (!frame.sessions.length) return error('The lesson frame is missing. Generate the intentions first.', 400);
    const k = Math.round(Number(body.session));
    if (!Number.isFinite(k) || k < 1 || k > frame.sessions.length) return error('Invalid session number.', 400);
    const support = body.step === 'support';
    try {
        const session = await generateJson({
            system: systemPrompt(input.language),
            prompt: support
                ? sessionSupportPrompt(input, frame, k, readFlowSummary(body.flow), readMaterialsSummary(body.materials), readGameSummary(body.game))
                : sessionFlowPrompt(input, frame, k, readMaterialsSummary(body.materials), refsOf(body), readGameSummary(body.game), fixOf(body)),
            schema: support ? SESSION_SUPPORT_SCHEMA : sessionFlowSchema(sessionStrategies(input, frame, k)),
            stack: true,
            maxTokens: support ? 2500 : (sessionStrategies(input, frame, k).length ? 4800 : 4000) + (readMaterialsSummary(body.materials) ? 0 : 2200),
            temperature: 0.35,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ session });
    } catch (e) {
        return failure(e, 'session ' + k + (support ? ' support' : ' flow'));
    }
}

/** One part of a session's PowerPoint: the slides of some lesson flow phases (see src/lib/slides.ts). */
export async function handleSlides(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const src = readSlidesSource(body.source);
    if (!src.flow.length) return error('The lesson flow of this session is missing. Generate the session first.', 400);
    try {
        const deck = await generateJson({
            system: systemPrompt(input.language),
            prompt: slidesPrompt(input, src),
            schema: SLIDES_SCHEMA,
            stack: true,
            maxTokens: 4600,
            temperature: 0.5,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ deck });
    } catch (e) {
        return failure(e, 'slides ' + src.session + ' part ' + src.part.index);
    }
}

/** Session k's support sheet and extension task, made to match the plan's differentiated instruction. */
export async function handleDifferentiate(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const src = readDiffSource(body.source);
    const df = src.differentiation;
    if (!src.activity.title && !src.activity.tasks.length && !src.activity.instructions.length && !df.support && !df.advanced) {
        return error('Session ' + src.session + ' has no activity or differentiation yet. Generate the session first.', 400);
    }
    try {
        const sheets = await generateJson({
            system: systemPrompt(input.language),
            prompt: diffPrompt(input, src),
            schema: DIFF_SCHEMA,
            stack: true,
            maxTokens: 2600,
            temperature: 0.5,
            fresh: body.fresh === true,
            ...aiOf(body),
            // With a paid key, the support and extension sheets (learners read them) are written by full Flash.
            prefer: paidOf(body) ? undefined : 'lite',
        });
        return json({ sheets });
    } catch (e) {
        return failure(e, 'differentiate ' + src.session);
    }
}

export async function handleMaterials(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const frame = readFrame(body.frame);
    if (!frame.sessions.length) return error('The lesson frame is missing. Generate the intentions first.', 400);
    const k = Math.round(Number(body.session));
    if (!Number.isFinite(k) || k < 1 || k > frame.sessions.length) return error('Invalid session number.', 400);
    // A plan that is already written (uploaded, or made in ILAW): the materials follow it.
    const planText = typeof body.planText === 'string' ? body.planText.trim().slice(0, 60000) : '';
    const given = planText.length >= 80 ? { text: planText, label: s(body.planLabel, 40), request: s(body.planRequest, 1000) } : null;
    try {
        const materials = await generateJson({
            system: systemPrompt(input.language),
            prompt: materialsPrompt(input, frame, k, refsOf(body), fixOf(body), given),
            schema: materialsSchema(sessionStrategies(input, frame, k)),
            stack: true,
            maxTokens: sessionStrategies(input, frame, k).some((id) => id === 'stations' || id === 'experiment') || given ? 6500 : 4500,
            temperature: 0.4,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ materials });
    } catch (e) {
        return failure(e, 'materials ' + k);
    }
}

const PICK_SCHEMA = {
    type: 'object',
    properties: {
        picks: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    item: { type: 'string', description: 'The item id' },
                    best: { type: 'integer', description: 'Number of the image that fits, or 0 if none fits' },
                    reason: { type: 'string', description: 'A few words' },
                },
                required: ['item', 'best'],
            },
        },
    },
    required: ['picks'],
};

/**
 * Looks at the photos found online for each picture the plan needs and picks the one that really shows it,
 * or none. Without this the top search result was used, which was often unrelated to the lesson.
 */
export async function handlePictureChoose(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const raw = Array.isArray(body.items) ? body.items.slice(0, 8) : [];
    const items = raw
        .map((x) => {
            const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
            const images = (Array.isArray(o.images) ? o.images.slice(0, 8) : [])
                .map((im) => {
                    const i = (im && typeof im === 'object' ? im : {}) as Record<string, unknown>;
                    return { data: typeof i.data === 'string' ? i.data : '', mimeType: typeof i.mimeType === 'string' ? i.mimeType : 'image/jpeg' };
                })
                .filter((i) => i.data.length > 100);
            return { id: s(o.id, 40), subject: s(o.subject, 300), context: s(o.context, 300), images };
        })
        .filter((i) => i.id && i.subject && i.images.length);
    if (!items.length) return json({ picks: [] });
    const lesson = [s(body.gradeLevel, 60), s(body.learningArea, 120)].filter(Boolean).join(' ');
    const topic = s(body.topic, 300);
    const parts: Record<string, unknown>[] = [
        {
            text:
                'You choose pictures for a ' + (lesson || 'school') + ' lesson' + (topic ? ' on "' + topic + '"' : '') + ' in the Philippines. ' +
                'For each item below, look at its numbered candidate images and pick the ONE that clearly and correctly shows the item\'s subject, ' +
                'so that a learner looking at it would learn something true about the subject. Answer 0 when none does. ' +
                'Answer 0 for: pictures of something else that only shares a word with the subject; buildings, rooms, art, decorations or scenery that do not show the subject itself; ' +
                'crowds or portraits of people; logos, screenshots, or pictures mostly made of small text; and maps or diagrams of a different place or idea. ' +
                'A map, chart, or diagram is good when the subject is that map or diagram. When unsure, answer 0: no picture is better than a wrong one.',
        },
    ];
    items.forEach((it) => {
        parts.push({ text: '\nITEM ' + it.id + ' - subject: ' + it.subject + (it.context ? ' (used for: ' + it.context + ')' : '') + '. Candidates:' });
        it.images.forEach((im, i) => {
            parts.push({ text: 'Image ' + (i + 1) + ' of item ' + it.id + ':' });
            parts.push({ inlineData: { mimeType: im.mimeType, data: im.data } });
        });
    });
    try {
        const out = (await aiJsonParts({
            system: 'You are a careful teacher who checks that every picture in a lesson is accurate and on topic.',
            parts,
            schema: PICK_SCHEMA,
            maxTokens: 900,
            ...aiOf(body),
            prefer: 'lite',
        })) as Record<string, unknown>;
        const picks = (Array.isArray(out.picks) ? out.picks : [])
            .map((x) => {
                const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
                const it = items.find((i) => i.id === s(o.item, 40));
                const best = Math.round(Number(o.best)) || 0;
                return it && best >= 1 && best <= it.images.length ? { item: it.id, best } : null;
            })
            .filter(Boolean);
        return json({ picks });
    } catch (e) {
        return failure(e, 'picture check');
    }
}

/** The BoW's suggested performance task as a ready-to-give task with a rubric (done outside the sessions). */
export async function handlePerformanceTask(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const frame = readFrame(body.frame);
    const code = s(body.code, 80);
    const competency = s(body.competency, 800);
    const entry = input.bow.selected.find((e) => (code && e.code === code) || e.competency === competency);
    if (!entry || !entry.performanceTask) return error('The Budget of Work gives no performance task for this competency.', 400);
    try {
        const ptask = await generateJson({
            system: systemPrompt(input.language),
            prompt: ptaskPrompt(input, frame, entry, s(body.timing, 200), refsOf(body)),
            schema: PTASK_SCHEMA,
            stack: true,
            maxTokens: 2200,
            temperature: 0.4,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ ptask });
    } catch (e) {
        return failure(e, 'performance task');
    }
}

export async function handleAssessment(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const frame = readFrame(body.frame);
    if (!frame.sessions.length) return error('The lesson frame is missing. Generate the intentions first.', 400);
    const part = readTestPart(body.part);
    try {
        const out = (await generateJson({
            system: systemPrompt(input.language),
            prompt: testPartPrompt(input, frame, part, s(body.taught, 4000)),
            schema: TEST_PART_SCHEMA,
            stack: true,
            maxTokens: 5000,
            temperature: 0.2,
            fresh: body.fresh === true,
            ...aiOf(body),
        })) as Record<string, unknown>;
        return json({ sections: Array.isArray(out.sections) ? out.sections : [] });
    } catch (e) {
        return failure(e, 'assessment part');
    }
}

const BOW_CHUNK_MAX = 9000;

export async function handleBowParse(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const text = typeof body.text === 'string' ? body.text.slice(0, BOW_CHUNK_MAX) : '';
    if (text.replace(/\s/g, '').length < 20) return json({ entries: [] });
    const part = Math.max(1, Math.round(Number(body.part)) || 1);
    const parts = Math.max(part, Math.round(Number(body.parts)) || 1);
    try {
        const data = (await aiJson({
            system: 'You read DepEd Budget of Work (BoW) documents precisely and never invent rows.',
            prompt: bowPrompt(s(body.gradeLevel, 60), s(body.learningArea, 120), part, parts),
            content: text,
            schema: BOW_SCHEMA,
            maxTokens: 3500,
            temperature: 0.1,
            fresh: false,
            ...aiOf(body),
        })) as Record<string, unknown>;
        const rawEntries = Array.isArray(data.entries) ? data.entries : [];
        const entries = rawEntries
            .map((x) => {
                const e = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
                const days = Number(e.days);
                return {
                    period: s(e.period, 120),
                    topic: s(e.topic, 300),
                    competency: s(e.competency, 800),
                    code: s(e.code, 80),
                    days: Number.isFinite(days) && days > 0 ? Math.min(60, Math.round(days)) : 0,
                };
            })
            .filter((e) => e.competency.length > 3)
            .slice(0, 80);
        return json({ entries });
    } catch (e) {
        return failure(e, 'bow parse part ' + part);
    }
}

export async function handleBowStandards(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const excerpt = typeof body.excerpt === 'string' ? body.excerpt.slice(-15000) : '';
    const competency = s(body.competency, 800);
    if (!excerpt.trim() || !competency) return json({ contentStandard: '', performanceStandard: '' });
    try {
        const data = (await aiJson({
            system: 'You read DepEd Budget of Work (BoW) documents precisely and copy text verbatim.',
            prompt: standardsPrompt(competency, s(body.code, 80), readStdContext(body.context)),
            content: excerpt,
            schema: STANDARDS_SCHEMA,
            maxTokens: 1600,
            temperature: 0,
            fresh: false,
            ...aiOf(body),
        })) as Record<string, unknown>;
        // Standards the AI itself says belong to another term or topic are not used (the plan drafts them instead).
        const fits = data.standardsMatch !== false;
        return json({
            contentStandard: fits ? s(data.contentStandard, 2500) : '',
            performanceStandard: fits ? s(data.performanceStandard, 2500) : '',
            activities: s(data.activities, 1500),
            resources: s(data.resources, 400),
            assessment: s(data.assessment, 600),
            performanceTask: s(data.performanceTask, 1200),
        });
    } catch (e) {
        return failure(e, 'bow standards');
    }
}

/** Estimate how many days each competency of a BoW block needs, within the block's school days. */
export async function handleBowPace(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const total = Math.round(Number(body.totalDays));
    const perWeek = Math.round(Number(body.daysPerWeek)) || 5;
    const raw = Array.isArray(body.competencies) ? body.competencies.slice(0, 40) : [];
    const items = raw.map((x) => {
        const e = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
        const days = Number(e.days);
        return {
            competency: s(e.competency, 600),
            code: s(e.code, 80),
            topic: s(e.topic, 200),
            days: Number.isFinite(days) && days > 0 ? Math.min(60, Math.round(days)) : 0,
        };
    });
    if (!items.length || items.some((x) => !x.competency) || !(total >= items.length && total <= 150)) {
        return error('Send the competencies and the total number of school days.', 400);
    }
    try {
        const out = (await generateJson({
            system: 'You are an experienced DepEd curriculum planner. You pace competencies realistically for public school classes.',
            prompt: pacePrompt(s(body.gradeLevel, 60), s(body.learningArea, 120), s(body.span, 80) || 'these weeks', total, perWeek, items),
            schema: PACE_SCHEMA,
            maxTokens: 1800,
            temperature: 0.2,
            fresh: body.fresh === true,
            ...aiOf(body),
        })) as Record<string, unknown>;
        const days = Array.isArray(out.days) ? out.days.map((d) => Math.round(Number(d)) || 0) : [];
        const reasons = Array.isArray(out.reasons) ? out.reasons.map((r) => s(r, 120)) : [];
        return json({ days: days.slice(0, items.length), reasons: reasons.slice(0, items.length) });
    } catch (e) {
        return failure(e, 'bow pace');
    }
}

export async function handleOcr(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const list = Array.isArray(body.images) ? body.images.slice(0, 3) : [];
    const images = list
        .map((x) => {
            const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
            const data = typeof o.data === 'string' ? o.data : '';
            const mimeType = typeof o.mimeType === 'string' && o.mimeType.startsWith('image/') ? o.mimeType : 'image/jpeg';
            return { data, mimeType };
        })
        .filter((i) => i.data.length > 100);
    if (!images.length) return error('No readable image was received.', 400);
    const bytes = images.reduce((sum, i) => sum + Math.floor(i.data.length * 0.75), 0);
    if (bytes > 5.8 * 1024 * 1024) return error('The pages are too large to read at once. Upload fewer pages.', 413);
    try {
        const text = await aiOcr({
            images,
            ...aiOf(body),
            prompt:
                body.kind === 'reference'
                    ? 'Transcribe all text on this page of a textbook, learner\'s material, or module in reading order: headings, paragraphs, definitions, examples, activities, questions, captions, and the printed page number (write it as "Printed page: N" on its own line). For tables, write one row per line with the cells separated by " | ". For each picture, diagram, map, or chart, write one line in square brackets describing it and its labels, e.g. [Figure: parts of a volcano labelled crater, vent, magma chamber]. Do not add anything that is not on the page.'
                    : 'Transcribe all text on these Budget of Work pages in reading order. For tables, write one table row per line with the cells separated by " | ". Copy competency codes exactly as printed.',
            maxTokens: 4000,
        });
        return json({ text: text || '' });
    } catch (e) {
        return failure(e, 'ocr');
    }
}

/** Which AI the app uses and whether the Gemini key works (GET: the app's key; POST with aiKey: a teacher's key). */
export async function handleAiStatus(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    // { claude: true }: check the teacher's Claude key instead.
    if (body.claude === true) return json(await aiClaudeStatus(claudeOf(body)));
    return json(await aiStatus(keyOf(body)));
}

/** The final check of one finished session: the AI returns corrected texts for the parts that are wrong or do not agree. */
export async function handleReview(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const src = readReviewSource(body.source);
    if (!src.groups.length) return error('Session ' + src.session + ' has nothing to check yet.', 400);
    try {
        const review = await generateJson({
            system: systemPrompt(input.language),
            prompt: reviewPrompt(input, src),
            schema: REVIEW_SCHEMA,
            // The first look works everything out again; the second only follows up on what the first one changed.
            careful: !src.changed.length && !src.quick,
            stack: true,
            maxTokens: 6000,
            temperature: 0.2,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ review });
    } catch (e) {
        return failure(e, 'review ' + src.session);
    }
}

/**
 * The expected answers to an activity's report-out questions, for activities made before the app asked for them:
 * answered from the activity's own tasks and answers, in the plan's language, as learners can say them.
 */
export async function handleReportAnswers(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const qs = (Array.isArray(body.questions) ? body.questions : []).map((x) => (typeof x === 'string' ? x.slice(0, 300) : '')).filter(Boolean).slice(0, 3);
    const tasks = (Array.isArray(body.tasks) ? body.tasks : []).map((x) => (typeof x === 'string' ? x.slice(0, 500) : '')).filter(Boolean).slice(0, 10);
    if (!qs.length) return error('No report-out questions.', 400);
    const fil = body.language === 'Filipino';
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    try {
        const out = (await aiJson({
            system: 'You are an experienced Filipino ' + str(body.learningArea, 80) + ' teacher. You write short, correct, expected learner answers' + (fil ? ', in Filipino.' : ', in simple English.'),
            prompt: [
                'Lesson: "' + str(body.topic, 200) + '" (' + str(body.gradeLevel, 40) + ').',
                'The groups just finished this activity on their phones: "' + str(body.title, 200) + '". Its tasks and correct answers:',
                ...tasks.map((t, i) => '  ' + (i + 1) + '. ' + t),
                '',
                'Write the expected answer to each report-out question below, in the same order: 1-2 short sentences each that a Grade-level learner can say, correct, based on the tasks above, with the key numbers or facts.',
                ...qs.map((q, i) => (i + 1) + '. ' + q),
            ].join('\n'),
            schema: REPORT_ANSWERS_SCHEMA,
            maxTokens: 1200,
            temperature: 0.3,
            fresh: false,
            ...aiOf(body),
        })) as { answers?: unknown };
        const answers = (Array.isArray(out.answers) ? out.answers : []).map((x) => (typeof x === 'string' ? x.slice(0, 400) : ''));
        return json({ answers: qs.map((_, i) => answers[i] || '') });
    } catch (e) {
        return failure(e, 'report-out answers');
    }
}

/** The sessions of an uploaded lesson plan, for the teacher to choose from. */
export async function handlePlanScan(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 60000) : '';
    if (text.length < 80) return error('The lesson plan has too little text to read. Upload a clearer file or photos.', 400);
    try {
        const scan = await generateJson({
            system: 'You read lesson plans of Filipino teachers in any format and report exactly what they contain. Return only JSON that matches the schema.',
            prompt: scanPrompt(text),
            schema: PLAN_SCAN_SCHEMA,
            maxTokens: 4000,
            temperature: 0,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ scan });
    } catch (e) {
        return failure(e, 'plan scan');
    }
}

/** PanindutAi: a presentation from any uploaded lesson plan (its text) or from the teacher's own request. */
export async function handleFreeDeck(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const mode = body.mode === 'prompt' ? 'prompt' : 'plan';
    const text = typeof body.text === 'string' ? body.text.slice(0, 60000) : '';
    const request = typeof body.request === 'string' ? body.request.slice(0, 2000) : '';
    if (mode === 'plan' && text.trim().length < 80) return error('The lesson plan has too little text to read. Upload a clearer file or photos.', 400);
    if (mode === 'prompt' && request.trim().length < 5) return error('Write what the presentation is about.', 400);
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
    const x = body.session && typeof body.session === 'object' ? (body.session as Record<string, unknown>) : null;
    const session = x && Number(x.number) >= 1 ? { number: Math.round(Number(x.number)), count: Math.round(Number(x.count)) || 1, label: s(x.label, 40), title: s(x.title, 160), objectives: sa(x.objectives, 5, 300) } : null;
    try {
        const deck = await generateJson({
            system: 'You are an expert Filipino teacher and presentation designer. You turn lesson plans and requests into clear, accurate classroom slides.',
            prompt: freeDeckPrompt({ mode, text, request, language: str(body.language, 20), grade: str(body.gradeLevel, 40), subject: str(body.subject, 80), slides: typeof body.slides === 'number' ? body.slides : 0, session }),
            schema: FREE_DECK_SCHEMA,
            stack: true,
            maxTokens: 16000,
            temperature: 0.4,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ deck });
    } catch (e) {
        return failure(e, 'the presentation');
    }
}

/** The interactive group activity on phones of one session (Classroom Quiz). */
export async function handleGame(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const input = inputOr400(body);
    if (isResponse(input)) return input;
    const src = readGameSource(body.source);
    const planText = typeof body.planText === 'string' ? body.planText.trim().slice(0, 60000) : '';
    const given = planText.length >= 80 ? { text: planText, label: s(body.planLabel, 40), request: s(body.planRequest, 1000) } : null;
    if (!given && !src.focus && !src.keyConcepts.length) return error('Session ' + src.session + ' has nothing to build a group activity from.', 400);
    try {
        const game = await generateJson({
            system: systemPrompt(input.language),
            prompt: gamePrompt(input, src, given),
            schema: GAME_SCHEMA,
            maxTokens: 9000,
            temperature: 0.5,
            fresh: body.fresh === true,
            ...aiOf(body),
        });
        return json({ game });
    } catch (e) {
        return failure(e, 'group activity ' + src.session);
    }
}

/** Finds named parts on a photo (for labeling or tapping a real photo in a group activity). */
export async function handleLocate(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const img = (body.image && typeof body.image === 'object' ? body.image : {}) as Record<string, unknown>;
    const data = typeof img.data === 'string' ? img.data : '';
    const names = (Array.isArray(body.names) ? body.names : []).map((x) => s(x, 80)).filter(Boolean).slice(0, 10);
    if (data.length < 100 || !names.length) return error('Nothing to look for.', 400);
    try {
        const out = await aiJsonParts({
            system: 'You locate parts of objects in photos for a science teacher. You are exact and honest about what is visible.',
            parts: [{ text: locatePrompt(s(body.subject, 300), names) }, { inlineData: { mimeType: typeof img.mimeType === 'string' ? img.mimeType : 'image/jpeg', data } }],
            schema: LOCATE_SCHEMA,
            maxTokens: 800,
            ...aiOf(body),
        });
        return json({ located: out });
    } catch (e) {
        return failure(e, 'finding parts on a photo');
    }
}

/** How each design draws a lesson's picture (the same subject, in the design's own art style). */
const ART_STYLES: Record<string, string> = {
    editorial: 'a striking, high-quality documentary photograph with natural light and rich colour, like a magazine feature',
    geometric: 'a bold flat geometric illustration built from triangles and angular facets, clean vector shapes with subtle gradients',
    vintage: 'a vintage hand-coloured engraving, like a plate from a 19th-century science book: fine line hatching on aged parchment, muted sepia, deep maroon and ochre tones',
    papercraft: 'a layered paper-cut diorama: many stacked layers of handmade textured paper, each layer casting a soft shadow on the one behind it, visible paper fibres, slightly irregular hand-cut edges, real 3D depth like a shadow box, soft natural light',
    scrapbook: 'a warm scrapbook collage photographed from above: printed photographs, torn paper pieces, washi tape and pressed leaves on kraft paper, with soft natural shadows',
    notebook: 'a lively hand-drawn illustration in ink and coloured markers on lined notebook paper, doodle style with cross-hatching and highlighter accents',
};

/** The picture of a lesson's topic for its PowerPoint, drawn in the chosen design's style (needs a paid Gemini key). */
export async function handleDeckArt(ctx: RouterContext): Promise<RouterResponse> {
    const body = bodyOf(ctx);
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
    const title = str(body.title, 200);
    if (title.length < 3) return error('The lesson has no title to draw.', 400);
    const design = str(body.design, 20);
    const style = ART_STYLES[design] || ART_STYLES.editorial;
    const wide = body.kind === 'wide';
    const subject = str(body.subject, 80);
    const grade = str(body.grade, 40);
    const prompt =
        'Create ' + style + '.\n' +
        'Subject: the topic of a ' + [grade, subject].filter(Boolean).join(' ') + ' lesson titled "' + title + '". ' +
        'Show that topic itself, clearly and accurately, as one scene (for example, a lesson on typhoons shows a typhoon swirling over the sea near islands; a lesson on cells shows cells). ' +
        (wide
            ? 'Composition: a very wide panoramic scene with the subject spread across the whole width and calm, simple areas throughout (it moves slowly behind slides). '
            : 'Composition: the main subject on the right half; the left half calm and simple (a title panel will cover it). ') +
        'Absolutely no text, letters, numbers, labels, captions, maps with names, logos, signatures or watermarks. Suitable for a school classroom.';
    try {
        const img = await aiImage({ ...aiOf(body), prompt, aspect: wide ? '21:9' : '16:9' });
        return json({ image: 'data:' + img.mimeType + ';base64,' + img.data });
    } catch (e) {
        // Quietly: the deck simply uses the lesson's photo (e.g. a free key, which cannot draw).
        if (e instanceof AiSetupError) return json({ error: e.message, setup: true }, 400);
        if (e instanceof AiQuotaError) return json({ error: e.message, retryAfter: e.retryAfter, daily: e.daily }, 429);
        return json({ error: (e as Error).message || 'The picture could not be drawn.' }, 502);
    }
}
