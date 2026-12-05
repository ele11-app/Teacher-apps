// Finds pictures that really fit the lesson: several free-to-use photos are found
// online for each need, and the AI looks at them and keeps the one that shows the
// subject, or none (a slide or visual aid without a picture keeps its text and
// board drawing). This replaced taking the top search result, which was often
// unrelated to the lesson.
import { post, withRetry } from './api';
import { candidateForCheck, downloadCandidate, findCandidates } from './pictures';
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
}

export interface LessonInfo {
    gradeLevel: string;
    learningArea: string;
    topic: string;
}

/** The fitting picture for each need that has one (by need id). Never throws. */
export async function choosePictures(needs: PictureNeed[], lesson: LessonInfo, used: Set<string>): Promise<Record<string, FoundPicture>> {
    const found: Record<string, FoundPicture> = {};
    const lists: { need: PictureNeed; candidates: PictureCandidate[]; images: { data: string; mimeType: string }[] }[] = [];
    for (const need of needs) {
        try {
            const candidates = await findCandidates(need.search || need.subject, used, 6);
            const checked = await Promise.all(candidates.map((c) => candidateForCheck(c)));
            const keep = candidates.map((c, i) => ({ c, img: checked[i] })).filter((x) => x.img);
            if (keep.length) {
                lists.push({ need, candidates: keep.map((x) => x.c), images: keep.map((x) => x.img as { data: string; mimeType: string }) });
            }
        } catch {
            // no candidates for this one
        }
    }
    if (!lists.length) return found;
    let picks: { item: string; best: number }[] = [];
    try {
        const res = await withRetry(() =>
            post<{ picks: { item: string; best: number }[] }>('/api/pictures/choose', {
                gradeLevel: lesson.gradeLevel,
                learningArea: lesson.learningArea,
                topic: lesson.topic,
                items: lists.map((l) => ({ id: l.need.id, subject: l.need.subject, context: l.need.context, images: l.images })),
            }),
        );
        picks = Array.isArray(res.picks) ? res.picks : [];
    } catch {
        // The check could not run (e.g. today's free limit is used up): no pictures rather than unchecked ones.
        return found;
    }
    for (const pick of picks) {
        const list = lists.find((l) => l.need.id === pick.item);
        const cand = list && list.candidates[pick.best - 1];
        if (!list || !cand || used.has(cand.fullUrl)) continue;
        try {
            found[list.need.id] = await downloadCandidate(cand);
            used.add(cand.fullUrl);
        } catch {
            // could not download the chosen one: leave it out
        }
    }
    return found;
}
