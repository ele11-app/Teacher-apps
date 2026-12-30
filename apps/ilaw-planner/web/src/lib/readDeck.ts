// The words of a saved PowerPoint, slide by slide, so a teacher can read it on a phone before class without opening it.
import JSZip from 'jszip';

export interface DeckPage {
    n: number;
    /** The last slide with the same words (an example whose steps are lit one at a time). */
    to: number;
    lines: string[];
    /** Photos and drawings on the slide, as data URLs. */
    pictures: string[];
    notes: string[];
}

const kids = (el: Element, name: string) => Array.from(el.children).filter((x) => x.localName === name);
const first = (el: Element | undefined, name: string) => (el ? kids(el, name)[0] : undefined);
const num = (el: Element | undefined, a: string) => Number((el && el.getAttribute(a)) || 0);

/** A paragraph's text, formulas included (each written once, not its picture copy too). */
function paragraph(p: Element): string {
    let out = '';
    const walk = (el: Element) => {
        for (const c of Array.from(el.children)) {
            if (c.localName === 'Fallback') continue;
            if (c.localName === 't') out += c.textContent || '';
            else if (c.localName === 'br') out += '\n';
            else walk(c);
        }
    };
    walk(p);
    return out.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

const paragraphs = (el: Element) => Array.from(el.getElementsByTagName('*')).filter((x) => x.localName === 'p' && x.namespaceURI && x.namespaceURI.includes('drawingml')).map(paragraph).flatMap((t) => t.split('\n')).filter(Boolean);

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };

export async function readDeck(data: ArrayBuffer): Promise<DeckPage[]> {
    const zip = await JSZip.loadAsync(data);
    const xml = async (path: string) => {
        const f = zip.file(path);
        return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
    };
    const pres = await xml('ppt/presentation.xml');
    const size = pres ? Array.from(pres.getElementsByTagName('*')).find((x) => x.localName === 'sldSz') : undefined;
    const W = num(size, 'cx') || 12192000;
    const H = num(size, 'cy') || 6858000;
    const count = Object.keys(zip.files).filter((x) => /^ppt\/slides\/slide\d+\.xml$/.test(x)).length;
    const out: DeckPage[] = [];
    for (let n = 1; n <= count; n++) {
        const doc = await xml('ppt/slides/slide' + n + '.xml');
        if (!doc) continue;
        const rels = await xml('ppt/slides/_rels/slide' + n + '.xml.rels');
        const target: Record<string, string> = {};
        if (rels)
            Array.from(rels.getElementsByTagName('*')).forEach((r) => {
                if (r.localName === 'Relationship') target[r.getAttribute('Id') || ''] = (r.getAttribute('Target') || '').replace(/^\.\.\//, 'ppt/').replace(/^\//, '');
            });
        const tree = Array.from(doc.getElementsByTagName('*')).find((x) => x.localName === 'spTree');
        const page: DeckPage = { n, to: n, lines: [], pictures: [], notes: [] };
        let back = '';
        // Neighbouring slides wait outside the edges for the Morph effect: only what is on this slide is read.
        const walk = async (el: Element, ax: number, ay: number, sx: number, sy: number): Promise<void> => {
            for (const s of Array.from(el.children)) {
                const kind = s.localName;
                if (kind === 'AlternateContent') {
                    const c = first(s, 'Choice');
                    if (c) await walk(c, ax, ay, sx, sy);
                    continue;
                }
                if (!['sp', 'pic', 'graphicFrame', 'grpSp'].includes(kind)) continue;
                const xf = kind === 'graphicFrame' ? first(s, 'xfrm') : first(first(s, kind === 'grpSp' ? 'grpSpPr' : 'spPr'), 'xfrm');
                const x = ax + num(first(xf, 'off'), 'x') * sx;
                const y = ay + num(first(xf, 'off'), 'y') * sy;
                const w = num(first(xf, 'ext'), 'cx') * sx;
                const h = num(first(xf, 'ext'), 'cy') * sy;
                if (kind === 'grpSp') {
                    const cw = num(first(xf, 'chExt'), 'cx') * sx;
                    const ch = num(first(xf, 'chExt'), 'cy') * sy;
                    const gx = cw ? (w / cw) * sx : sx;
                    const gy = ch ? (h / ch) * sy : sy;
                    await walk(s, x - num(first(xf, 'chOff'), 'x') * gx, y - num(first(xf, 'chOff'), 'y') * gy, gx, gy);
                    continue;
                }
                const cx = x + w / 2;
                const cy = y + h / 2;
                if (xf && (cx < 0 || cy < 0 || cx > W || cy > H)) continue;
                if (kind === 'pic') {
                    const part = (w * h) / (W * H);
                    const blip = Array.from(s.getElementsByTagName('*')).find((b) => b.localName === 'blip');
                    const id = blip ? blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || '' : '';
                    const f = target[id] ? zip.file(target[id]) : null;
                    const mime = f ? MIME[(target[id].split('.').pop() || '').toLowerCase()] : '';
                    if (f && mime && part >= 0.9) back = 'data:' + mime + ';base64,' + (await f.async('base64'));
                    else if (f && mime && part > 0.03 && page.pictures.length < 4) page.pictures.push('data:' + mime + ';base64,' + (await f.async('base64')));
                    continue;
                }
                const rows = Array.from(s.getElementsByTagName('*')).filter((t) => t.localName === 'tr');
                if (rows.length) rows.forEach((r) => page.lines.push(kids(r, 'tc').map((c) => paragraphs(c).join(' / ') || '____').join('  |  ')));
                else page.lines.push(...paragraphs(s));
            }
        };
        if (tree) await walk(tree, 0, 0, 1, 1);
        const note = Object.values(target).find((t) => /notesSlide\d+\.xml$/.test(t));
        const nd = note ? await xml(note) : null;
        if (nd) {
            const body = Array.from(nd.getElementsByTagName('*')).filter((x) => x.localName === 'sp' && Array.from(x.getElementsByTagName('*')).some((p) => p.localName === 'ph' && p.getAttribute('type') === 'body'));
            page.notes = body.flatMap(paragraphs);
        }
        // Ornaments (» ›) and the slide's own number are not words to read.
        page.lines = page.lines.filter((t) => /[\p{L}\p{N}]/u.test(t) && t !== String(n));
        // A step's number goes with its text.
        page.lines = page.lines.reduce<string[]>((a, t) => (a.length && /^\d{1,2}$/.test(a[a.length - 1]) && !/^\d{1,2}$/.test(t) ? [...a.slice(0, -1), a[a.length - 1] + '. ' + t] : [...a, t]), []);
        // Photo credits come last; some designs draw the photo into the slide's background.
        const credit = (t: string) => /^(Photo|Larawan|Picture|Video)s?: /.test(t);
        if (back && !page.pictures.length && (n === 1 || page.lines.some(credit))) page.pictures.push(back);
        page.lines = [...page.lines.filter((t) => !credit(t)), ...page.lines.filter(credit)];
        out.push(page);
    }
    // The running title printed on most slides.
    const seen = new Map<string, number>();
    out.forEach((x) => new Set(x.lines).forEach((t) => seen.set(t, (seen.get(t) || 0) + 1)));
    out.forEach((x) => (x.lines = x.lines.filter((t) => (seen.get(t) || 0) <= Math.max(2, out.length / 2))));
    return out.reduce<DeckPage[]>((a, x) => {
        const last = a[a.length - 1];
        if (last && x.lines.length && last.lines.join('\n') === x.lines.join('\n')) {
            last.to = x.n;
            if (!last.notes.length) last.notes = x.notes;
        } else a.push(x);
        return a;
    }, []);
}
