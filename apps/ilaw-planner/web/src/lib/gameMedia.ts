// Real photos and short video clips for a group activity, found and checked by the app: the teacher does nothing.
// - picture: a checked free photo shown above a task
// - photo: a checked free photo that becomes the task's picture; the AI finds the named parts on it, so the
//   groups label or tap the real thing (when a part cannot be found, the drawn picture stays)
// - video: a checked short clip (its first frame is checked like a photo), kept on the phone for offline play
import { post, withRetry } from './api';
import { AK } from './activityKit';
import type { ActivityItem } from './activityKit';
import { choosePictures } from './choosePictures';
import type { LessonInfo } from './choosePictures';
import { candidateForCheck, savePicture, toJpeg } from './pictures';
import type { FoundPicture } from './pictures';
import { downloadVideo, findVideoCandidates } from './videos';
import { newId } from './storage';
import type { GroupActivity, MediaWant } from '../types';

const SOURCE: Record<string, string> = { wikimedia: 'Wikimedia Commons', openverse: 'Openverse', pixabay: 'Pixabay', pexels: 'Pexels' };
const credit = (kind: string, p: { creator: string; license: string; source: string }) =>
    kind + ': ' + (p.creator || 'unknown') + ' · ' + (p.license || 'free license') + ' (' + (SOURCE[p.source] || p.source) + ')';

const timeout = <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
    Promise.race([p, new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), ms))]);

/** Where the named parts are on a photo (percent of its width and height), or null when any is not clearly visible. */
async function locateParts(pic: FoundPicture, subject: string, names: string[]): Promise<Record<string, { x: number; y: number }> | null> {
    // a sharper copy than the picture check uses, so the AI can point precisely
    const small = await toJpeg(pic.dataUrl, 768);
    const data = small.dataUrl.slice(small.dataUrl.indexOf(',') + 1);
    const r = await withRetry(() => post<{ located: unknown }>('/api/plan/locate', { subject, names, image: { data, mimeType: 'image/jpeg' } }));
    const parts = (r.located && typeof r.located === 'object' ? (r.located as { parts?: unknown }).parts : null) as { name?: string; found?: boolean; x?: number; y?: number }[] | null;
    if (!Array.isArray(parts)) return null;
    const out: Record<string, { x: number; y: number }> = {};
    for (const n of names) {
        const p = parts.find((x) => String(x.name || '').trim().toLowerCase() === n.trim().toLowerCase());
        if (!p || !p.found || typeof p.x !== 'number' || typeof p.y !== 'number' || p.x < 0 || p.x > 100 || p.y < 0 || p.y > 100) return null;
        out[n] = { x: p.x, y: p.y };
    }
    return out;
}

/** Boxes on the located parts, kept inside the photo and not on top of each other. */
function zonesOn(item: ActivityItem, at: Record<string, { x: number; y: number }>): Record<string, unknown>[] {
    const w = 22;
    const h = 8;
    const placed: { x: number; y: number }[] = [];
    return ((item.zones as Record<string, unknown>[]) || []).map((z) => {
        const p = at[String(z.name)];
        let x = Math.max(w / 2 + 1, Math.min(100 - w / 2 - 1, p.x));
        let y = Math.max(h / 2 + 1, Math.min(100 - h / 2 - 1, p.y));
        for (let k = 0; k < 6 && placed.some((q) => Math.abs(q.x - x) < w && Math.abs(q.y - y) < h + 1); k++) y = y + h + 1 > 100 - h / 2 ? y - (h + 1) * (k + 1) : y + h + 1;
        placed.push({ x, y });
        return { ...z, x, y, w, h };
    });
}

/**
 * Finds, checks and attaches the photos and clip the activity asked for. Never fails: a task whose photo or clip
 * cannot be found keeps working without it. Pictures are saved in the phone's picture store ("idb:<id>").
 */
export async function addGameMedia(game: GroupActivity, lesson: LessonInfo, used: Set<string>): Promise<GroupActivity> {
    const wants = game.wants || [];
    if (!wants.length) return game;
    const items = game.items.map((it) => JSON.parse(JSON.stringify(it)) as ActivityItem);
    const byId = (id: string) => items.find((it) => it.id === id) || null;
    const photos = wants.filter((w) => w.kind === 'picture' || w.kind === 'photo');
    const video = wants.find((w) => w.kind === 'video');

    const findPhotos = photos.length
        ? choosePictures(
              photos.map((w) => ({
                  id: w.kind + ':' + w.item,
                  subject: w.subject,
                  search: w.search,
                  context: w.kind === 'photo' ? 'a photo on which learners label or tap these parts, which must all be clearly visible: ' + (w.parts || []).join(', ') : 'a task of a group activity for learners',
              })),
              lesson,
              used,
          ).catch(() => ({}) as Record<string, FoundPicture>)
        : Promise.resolve({} as Record<string, FoundPicture>);
    const findVideo = video ? findClip(video, lesson, used).catch(() => null) : Promise.resolve(null);
    const [found, clip] = await Promise.all([timeout(findPhotos, 70000, {} as Record<string, FoundPicture>), timeout(findVideo, 90000, null)]);

    for (const w of photos) {
        const pic = found[w.kind + ':' + w.item];
        const it = byId(w.item);
        if (!pic || !it) continue;
        const id = newId();
        if (!(await savePicture(id, pic.dataUrl))) continue;
        if (w.kind === 'picture') {
            it.media = { kind: 'image', src: 'idb:' + id, caption: credit('Photo', pic) };
            continue;
        }
        // a real photo to label or tap: only when the AI finds every part on it
        try {
            const at = await timeout(locateParts(pic, w.subject, w.parts || []), 40000, null);
            if (!at) continue;
            const scene = { image: 'idb:' + id, ratio: pic.width / pic.height, objects: [], credit: credit('Photo', pic) };
            const next: ActivityItem = it.type === 'place'
                ? { ...it, scene, zones: zonesOn(it, at) }
                : { ...it, scene, targets: (w.parts || []).map((n) => ({ x: at[n].x, y: at[n].y, r: 9 })) };
            const checked = AK.normalize(next);
            if (checked) Object.assign(it, checked, { id: it.id });
        } catch {
            // keep the drawn picture
        }
    }
    if (clip && video) {
        const it = byId(video.item);
        const id = newId();
        if (it && (await savePicture(id, clip.dataUrl))) it.media = { kind: 'video', src: 'idb:' + id, caption: credit('Video', clip) };
    }
    return { ...game, items };
}

/** A checked short clip for the task, or null. */
async function findClip(w: MediaWant, lesson: LessonInfo, used: Set<string>): Promise<{ dataUrl: string; creator: string; license: string; source: string } | null> {
    const cands = await findVideoCandidates(w.search || w.subject, used, 5);
    const posters = await Promise.all(cands.map((c) => candidateForCheck(c)));
    const keep = cands.map((c, i) => ({ c, img: posters[i] })).filter((x) => x.img);
    if (!keep.length) return null;
    const res = await withRetry(() =>
        post<{ picks: { item: string; best: number }[] }>('/api/pictures/choose', {
            gradeLevel: lesson.gradeLevel,
            learningArea: lesson.learningArea,
            topic: lesson.topic,
            items: [{ id: 'v', subject: w.subject, context: 'a short video clip for a group activity (the image is a frame of the clip)', images: keep.map((x) => x.img) }],
        }),
    );
    const pick = (res.picks || []).find((p) => p.item === 'v');
    const chosen = pick && pick.best > 0 ? keep[pick.best - 1] : null;
    if (!chosen) return null;
    used.add(chosen.c.videoUrl);
    const v = await downloadVideo(chosen.c);
    return { dataUrl: v.dataUrl, creator: chosen.c.creator, license: chosen.c.license, source: chosen.c.source };
}
