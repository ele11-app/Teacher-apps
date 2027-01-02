// Finds pictures that really fit the lesson: several free-to-use photos are found
// online for each need, and the AI looks at them and keeps the one that shows the
// subject, or none (a slide or visual aid without a picture keeps its text and
// board drawing). This replaced taking the top search result, which was often
// unrelated to the lesson.
import { post, withRetry } from './api';
import { candidateForCheck, downloadCandidate, findCandidates, findDiagrams } from './pictures';
import type { FoundPicture, PictureCandidate } from './pictures';

export interface PictureNeed {
    /** Any id, unique in one call. */
    id: string;
    /** What the picture should show. */
    subject: string;
    /** Search words ('' = use the subject). */
    search: string;
    /** Where it is used, e.g. the slide title. */
    context: string;
    /** Shown full screen (the PowerPoint's background): a wide photo, downloaded larger. */
    big?: boolean;
    /** A labeled drawing, not a photo. */
    diagram?: boolean;
}

/** Said with every picture the AI checks: a diagram labeled in Tamil or German teaches our learners nothing. */
const READABLE = 'any words in the picture must be in English or Filipino: answer 0 for a picture with labels or titles in another language or script';
const whereUsed = (context: string) => context.slice(0, 120) + '; ' + READABLE;

export interface LessonInfo {
    gradeLevel: string;
    learningArea: string;
    topic: string;
}

/**
 * The fitting picture for each need that has one (by need id). Never throws.
 * Pictures are added to `into` as soon as each one is ready, so a caller that stops waiting still keeps the ones found
 * so far. The AI checks them a few at a time (the background and title photos first, in their own small check), so one
 * slow or failed check costs only its own pictures, not all of them.
 */
export async function choosePictures(needs: PictureNeed[], lesson: LessonInfo, used: Set<string>, into: Record<string, FoundPicture> = {}): Promise<Record<string, FoundPicture>> {
    const found = into;
    type List = { need: PictureNeed; candidates: PictureCandidate[]; images: { data: string; mimeType: string }[] };
    const gather = async (need: PictureNeed): Promise<List | null> => {
        try {
            let candidates = need.diagram ? await findDiagrams(need.search || need.subject, used, 6) : await findCandidates(need.search || need.subject, used, need.big ? 10 : 7);
            // A background must be wide (landscape): leave out tall pictures when the collection says their shape.
            if (need.big) candidates = candidates.filter((c) => !c.aspect || c.aspect >= 1.2).slice(0, 7);
            const checked = await Promise.all(candidates.map((c) => candidateForCheck(c, !!need.diagram)));
            const keep = candidates.map((c, i) => ({ c, img: checked[i] })).filter((x) => x.img);
            return keep.length ? { need, candidates: keep.map((x) => x.c), images: keep.map((x) => x.img as { data: string; mimeType: string }) } : null;
        } catch {
            return null;
        }
    };
    const check = async (lists: List[]) => {
        if (!lists.length) return;
        let picks: { item: string; best: number }[] = [];
        try {
            const res = await withRetry(() =>
                post<{ picks: { item: string; best: number }[] }>('/api/pictures/choose', {
                    gradeLevel: lesson.gradeLevel,
                    learningArea: lesson.learningArea,
                    topic: lesson.topic,
                    items: lists.map((l) => ({ id: l.need.id, subject: l.need.subject, context: whereUsed(l.need.context), images: l.images })),
                }),
            );
            picks = Array.isArray(res.picks) ? res.picks : [];
        } catch {
            // The check could not run (e.g. today's free limit is used up): no pictures rather than unchecked ones.
            return;
        }
        await Promise.all(
            picks.map(async (pick) => {
                const list = lists.find((l) => l.need.id === pick.item);
                const cand = list && list.candidates[pick.best - 1];
                if (!list || !cand || used.has(cand.fullUrl)) return;
                used.add(cand.fullUrl);
                try {
                    found[list.need.id] = await downloadCandidate(cand, !!list.need.big || !!list.need.diagram, list.need.diagram ? 1500 : undefined);
                } catch {
                    // could not download the chosen one: leave it out
                }
            }),
        );
    };
    // The background and the title photo carry the design: they are searched and checked on their own, first.
    const first = needs.filter((n) => n.big || n.id === 'title');
    const rest = needs.filter((n) => !first.includes(n));
    const firstDone = Promise.all(first.map(gather)).then((l) => check(l.filter((x): x is List => !!x)));
    const restLists = (await Promise.all(rest.map(gather))).filter((x): x is List => !!x);
    const batches: List[][] = [];
    for (let i = 0; i < restLists.length; i += 4) batches.push(restLists.slice(i, i + 4));
    await Promise.all([firstDone, ...batches.map(check)]);
    return found;
}

// ---------- Checking pictures a plan already has ----------

export interface RecheckNeed extends PictureNeed {
    /** The picture used now (small JPEG, base64). */
    current: { data: string; mimeType: string };
}

export type RecheckResult = { action: 'keep' } | { action: 'replace'; picture: FoundPicture } | { action: 'remove' };

/**
 * For pictures a plan already has (e.g. from before the check existed): the AI looks at the current
 * picture next to new candidates and keeps it, swaps in a fitting one, or removes it.
 * Needs the AI to answer: when it cannot (no key, today's limit used up), the error is thrown.
 */
export async function recheckPictures(needs: RecheckNeed[], lesson: LessonInfo, used: Set<string>): Promise<Record<string, RecheckResult>> {
    const out: Record<string, RecheckResult> = {};
    const lists = await Promise.all(
        needs.map(async (need) => {
            let candidates: PictureCandidate[] = [];
            let checked: ({ data: string; mimeType: string } | null)[] = [];
            try {
                candidates = await findCandidates(need.search || need.subject, used, 7);
                checked = await Promise.all(candidates.map((c) => candidateForCheck(c)));
            } catch {
                candidates = [];
            }
            const keep = candidates.map((c, i) => ({ c, img: checked[i] })).filter((x) => x.img);
            // Image 1 is always the picture used now.
            return { need, candidates: keep.map((x) => x.c), images: [need.current, ...keep.map((x) => x.img as { data: string; mimeType: string })] };
        }),
    );
    // A few pictures per AI request.
    for (let start = 0; start < lists.length; start += 5) {
        const batch = lists.slice(start, start + 5);
        const res = await withRetry(() =>
            post<{ picks: { item: string; best: number }[] }>('/api/pictures/choose', {
                gradeLevel: lesson.gradeLevel,
                learningArea: lesson.learningArea,
                topic: lesson.topic,
                items: batch.map((l) => ({ id: l.need.id, subject: l.need.subject, context: whereUsed(l.need.context), images: l.images })),
            }),
        );
        const picks = Array.isArray(res.picks) ? res.picks : [];
        for (const l of batch) {
            const pick = picks.find((p) => p.item === l.need.id);
            const best = pick ? pick.best : 0;
            if (best === 1) {
                out[l.need.id] = { action: 'keep' };
                continue;
            }
            const cand = best > 1 ? l.candidates[best - 2] : undefined;
            if (cand && !used.has(cand.fullUrl)) {
                try {
                    out[l.need.id] = { action: 'replace', picture: await downloadCandidate(cand) };
                    used.add(cand.fullUrl);
                    continue;
                } catch {
                    // could not download it: remove the wrong picture instead
                }
            }
            out[l.need.id] = { action: 'remove' };
        }
    }
    return out;
}
