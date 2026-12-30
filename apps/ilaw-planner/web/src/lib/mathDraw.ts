// Puts drawn formulas on the plan's page, in Word files and on slides. They are pictures, not Word or PowerPoint
// equations: phones without Microsoft's math font show those broken (roots as "1", fractions on top of each other).
import JSZip from 'jszip';
import regular from '@fontsource/carlito/files/carlito-latin-400-normal.woff2?url';
import regularExt from '@fontsource/carlito/files/carlito-latin-ext-400-normal.woff2?url';
import bold from '@fontsource/carlito/files/carlito-latin-700-normal.woff2?url';
import boldExt from '@fontsource/carlito/files/carlito-latin-ext-700-normal.woff2?url';
import italic from '@fontsource/carlito/files/carlito-latin-400-italic.woff2?url';
import { mathLinear } from './mathText';
import { hasDrawnMath, mathPieces, toTex } from './mathTex';
import type { DrawnTex } from './mathEngine';

type Engine = typeof import('./mathEngine');
let engine: Promise<Engine> | null = null;
export function loadMath(): Promise<Engine> {
    if (!engine) {
        engine = import('./mathEngine');
        engine.catch(() => (engine = null));
    }
    return engine;
}

/** The slides' text font (Calibri's free twin), for a line of words with a formula in it. */
let fonts: Promise<void> | null = null;
const WORDS = 'ILAW Text';
function loadFonts(): Promise<void> {
    if (!fonts)
        fonts = Promise.all(
            ([
                [regular, '400', 'normal'],
                [regularExt, '400', 'normal'],
                [bold, '700', 'normal'],
                [boldExt, '700', 'normal'],
                [italic, '400', 'italic'],
            ] as const).map(async ([url, weight, style], i) => {
                try {
                    const f = new FontFace(WORDS + (i % 2 && i < 4 ? ' 2' : ''), 'url("' + url + '")', { weight, style });
                    document.fonts.add(await f.load());
                } catch {
                    // the phone's own font is used
                }
            }),
        ).then(() => undefined);
    return fonts;
}
const fontOf = (px: number, b: boolean, i: boolean) => (i ? 'italic ' : '') + (b ? '700 ' : '400 ') + px + 'px "' + WORDS + '", "' + WORDS + ' 2", Calibri, Carlito, Arial, sans-serif';

/** The engine's letters look a little smaller than the text's: drawn slightly bigger. */
const MATH_SCALE = 1.06;

function svgPicture(d: DrawnTex, color: string): Promise<HTMLImageElement | null> {
    const px = 100;
    const svg = d.svg
        .replace(/currentColor/g, color)
        .replace(/^<svg /, '<svg color="' + color + '" ')
        .replace(/ width="[^"]*"/, ' width="' + (d.w * px).toFixed(1) + '"')
        .replace(/ height="[^"]*"/, ' height="' + ((d.h + d.d) * px).toFixed(1) + '"');
    return new Promise((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
}

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#0?39;/g, "'").replace(/&amp;/g, '&');
const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- the plan's page ----------

/** Marks the formulas in the texts of a page (never inside its tags); drawMath then draws them. */
export function mathHtml(html: string): string {
    return html.replace(/<[^>]*>|[^<]+/g, (part) => {
        if (part[0] === '<' || !hasDrawnMath(part)) return part;
        return mathPieces(decode(part))
            .map((p) => (p.math ? '<span class="mx" data-m="' + encode(p.v) + '">' + encode(mathLinear(p.v)) + '</span>' : encode(p.v)))
            .join('');
    });
}

/** Draws the marked formulas of a page. Without the engine they stay on one line. */
export async function drawMath(root: HTMLElement | null): Promise<void> {
    const list = root ? Array.from(root.querySelectorAll<HTMLElement>('.mx[data-m]')).filter((x) => !x.querySelector('svg')) : [];
    if (!list.length) return;
    try {
        const { texToSvg } = await loadMath();
        list.forEach((x) => {
            const m = x.getAttribute('data-m') || '';
            const d = texToSvg(toTex(m));
            if (!d) return;
            const k = MATH_SCALE;
            x.innerHTML = d.svg
                .replace(/ width="[^"]*"/, ' width="' + (d.w * k).toFixed(3) + 'em"')
                .replace(/ height="[^"]*"/, ' height="' + ((d.h + d.d) * k).toFixed(3) + 'em"')
                .replace(/style="[^"]*"/, 'style="vertical-align:-' + (d.d * k).toFixed(3) + 'em"');
            x.setAttribute('role', 'img');
            x.setAttribute('aria-label', mathLinear(m));
            x.setAttribute('contenteditable', 'false');
        });
    } catch (e) {
        console.warn('Formulas not drawn', e);
    }
}

/** The page's HTML without the drawings (they are drawn again when it opens). */
export function stripMath(root: ParentNode): void {
    root.querySelectorAll('.mx[data-m]').forEach((x) => {
        x.textContent = mathLinear(x.getAttribute('data-m') || '');
        x.removeAttribute('role');
        x.removeAttribute('aria-label');
        x.removeAttribute('contenteditable');
    });
}

// ---------- Word ----------

export interface MathPng {
    data: Uint8Array;
    /** In units of the font size. */
    w: number;
    h: number;
    d: number;
}
const bytesOf = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));

/** Every marked formula of a page as a sharp picture for Word, by its text. */
export async function mathPngs(root: HTMLElement): Promise<Map<string, MathPng>> {
    const out = new Map<string, MathPng>();
    const keys = Array.from(new Set(Array.from(root.querySelectorAll('.mx[data-m]')).map((x) => x.getAttribute('data-m') || '')));
    if (!keys.length) return out;
    try {
        const { texToSvg } = await loadMath();
        for (const m of keys) {
            const d = texToSvg(toTex(m));
            const im = d && (await svgPicture(d, '#111111'));
            if (!d || !im) continue;
            const px = 64;
            const c = document.createElement('canvas');
            c.width = Math.ceil(d.w * px);
            c.height = Math.ceil((d.h + d.d) * px);
            c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
            out.set(m, { data: bytesOf(c.toDataURL('image/png')), w: d.w * MATH_SCALE, h: d.h * MATH_SCALE, d: d.d * MATH_SCALE });
        }
    } catch (e) {
        console.warn('Formulas not drawn', e);
    }
    return out;
}

/** How a formula picture in Word says how far it is lowered below the line (in half-points). */
export const WORD_MARK = 'ILAWMATH';
/** Lowers the formula pictures of a Word file so they stand on the line of the text around them. */
export async function lowerWordMath(blob: Blob): Promise<Blob> {
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const f = zip.file('word/document.xml');
    if (!f) return blob;
    const xml = await f.async('string');
    if (!xml.includes(WORD_MARK)) return blob;
    zip.file(
        'word/document.xml',
        xml.replace(/<w:r>(<w:drawing>(?:(?!<\/w:drawing>)[\s\S])*?)ILAWMATH(\d+)\|/g, (_m, a: string, n: string) => '<w:r>' + (Number(n) ? '<w:rPr><w:position w:val="-' + n + '"/></w:rPr>' : '') + a).replace(/ILAWMATH\d+\|/g, ''),
    );
    return zip.generateAsync({ type: 'blob', mimeType: blob.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
}

// ---------- PowerPoint ----------

interface Run {
    text: string;
    size: number;
    color: string;
    alpha: number;
    bold: boolean;
    italic: boolean;
}
interface Para {
    runs: Run[];
    align: string;
    left: number;
    indent: number;
    spacing: number;
    before: number;
    after: number;
    bullet: string;
}
interface Drawn {
    /** File in ppt/media. */
    file: string;
    /** The drawn part of the text box, in units of the first text size (1/100 pt). */
    x: number;
    y: number;
    w: number;
    h: number;
}

const RUN = /<a:r>(<a:rPr\b[^>]*\/>|<a:rPr\b[\s\S]*?<\/a:rPr>)?<a:t>([^<]*)<\/a:t><\/a:r>/g;
const HEAD_FONT = /<a:latin typeface="(?!Calibri|Carlito|\+)[^"]*"/;

/** One-line version of the formulas of a shape, with real raised text for exponents that have no character. */
function linearShape(xml: string): string {
    return xml.replace(RUN, (m, p: string | undefined, t: string) => {
        if (!hasDrawnMath(t)) return m;
        const rPr = p || '<a:rPr/>';
        const sup = rPr.replace('<a:rPr', '<a:rPr baseline="30000"');
        const s = decode(t).replace(/⟦([^⟦⟧]*)⟧/g, (x) => mathLinear(x));
        return s
            .split(/(\^\{[^{}]*\})/)
            .map((x) => (x.startsWith('^{') ? '<a:r>' + sup + '<a:t>' + encode(mathLinear(x.slice(2, -1))) + '</a:t></a:r>' : x ? '<a:r>' + rPr + '<a:t>' + encode(mathLinear(x)) + '</a:t></a:r>' : ''))
            .join('');
    });
}

const num = (xml: string, re: RegExp, d: number) => {
    const m = xml.match(re);
    return m ? Number(m[1]) : d;
};

function readParas(sp: string): Para[] {
    let n = 0;
    return (sp.match(/<a:p>[\s\S]*?<\/a:p>/g) || []).map((p) => {
        const pPr = (p.match(/<a:pPr\b[^>]*\/>|<a:pPr\b[\s\S]*?<\/a:pPr>/) || [''])[0];
        const runs: Run[] = [];
        p.replace(/<a:br\b[\s\S]*?(?:\/>|<\/a:br>)|<a:r>(<a:rPr\b[^>]*\/>|<a:rPr\b[\s\S]*?<\/a:rPr>)?<a:t>([^<]*)<\/a:t><\/a:r>/g, (m, r: string | undefined, t: string | undefined) => {
            if (m.startsWith('<a:br')) {
                if (runs.length) runs.push({ ...runs[runs.length - 1], text: '\n' });
                return '';
            }
            const x = r || '';
            const fill = (x.match(/<a:solidFill>[\s\S]*?<\/a:solidFill>/) || [''])[0];
            runs.push({
                text: decode(t || ''),
                size: num(x, / sz="(\d+)"/, 1800),
                color: '#' + (fill.match(/srgbClr val="([0-9A-Fa-f]{6})"/) || ['', '111827'])[1],
                alpha: num(fill, /<a:alpha val="(\d+)"/, 100000) / 100000,
                bold: / b="1"/.test(x),
                italic: / i="1"/.test(x),
            });
            return '';
        });
        const auto = /<a:buAutoNum/.test(pPr);
        if (auto) n++;
        const ch = pPr.match(/<a:buChar char="([^"]*)"/);
        return {
            runs,
            align: (pPr.match(/ algn="(\w+)"/) || ['', 'l'])[1],
            left: num(pPr, / marL="(-?\d+)"/, 0) / 127,
            indent: num(pPr, / indent="(-?\d+)"/, 0) / 127,
            spacing: num(pPr, /<a:lnSpc><a:spcPct val="(\d+)"/, 100000) / 100000,
            before: num(pPr, /<a:spcBef><a:spcPts val="(\d+)"/, 0),
            after: num(pPr, /<a:spcAft><a:spcPts val="(\d+)"/, 0),
            bullet: auto ? n + '.' : ch ? (/^&#x25A0;|■$/.test(ch[1]) ? '■' : decode(ch[1])) : '',
        };
    });
}

interface Atom {
    w: number;
    up: number;
    down: number;
    space: number;
    draw: (g: CanvasRenderingContext2D, x: number, base: number) => void;
}

/** A text box with formulas, laid out and drawn as one picture. All measures in 1/100 pt. */
async function drawBox(paras: Para[], w: number, h: number, anchor: string, eng: Engine): Promise<{ url: string; x: number; y: number; w: number; h: number } | null> {
    const pen = document.createElement('canvas').getContext('2d');
    if (!pen) return null;
    const base = Math.max(...paras.flatMap((p) => p.runs.map((r) => r.size)), 100);
    const pics = new Map<string, { d: DrawnTex; im: HTMLImageElement }>();
    for (const p of paras)
        for (const r of p.runs)
            for (const x of mathPieces(r.text)) {
                const key = x.v + r.color + r.bold;
                if (!x.math || pics.has(key)) continue;
                const d = eng.texToSvg(toTex(x.v), r.bold);
                const im = d && (await svgPicture(d, r.color));
                if (!d || !im) return null;
                pics.set(key, { d, im });
            }
    const layout = (k: number) => {
        const lines: { atoms: Atom[]; x: number; w: number; up: number; down: number; top: number }[] = [];
        let y = 0;
        paras.forEach((p, pi) => {
            if (pi) y += p.before * k;
            const size = (p.runs[0] ? p.runs[0].size : base) * k;
            const word = (r: Run, t: string): Atom => {
                const s = r.size * k;
                pen.font = fontOf(100, r.bold, r.italic);
                const tw = (pen.measureText(t).width / 100) * s;
                return {
                    w: tw,
                    up: s * 0.95,
                    down: s * 0.27,
                    space: 0,
                    draw: (g, x, b) => {
                        g.font = fontOf(s, r.bold, r.italic);
                        g.fillStyle = r.color;
                        g.fillText(t, x, b);
                    },
                };
            };
            const flow: (Atom | null)[] = [];
            p.runs.forEach((r) => {
                if (r.text === '\n') return void flow.push(null);
                mathPieces(r.text).forEach((x) => {
                    if (x.math) {
                        const f = pics.get(x.v + r.color + r.bold)!;
                        let s = r.size * k * MATH_SCALE;
                        const room = w - p.left - size * 0.2;
                        if (f.d.w * s > room) s = room / f.d.w;
                        const pad = r.size * k * 0.12;
                        flow.push({ w: f.d.w * s, up: f.d.h * s + pad, down: f.d.d * s + pad, space: 0, draw: (g, ax, b) => g.drawImage(f.im, ax, b - f.d.h * s, f.d.w * s, (f.d.h + f.d.d) * s) });
                        return;
                    }
                    x.v.split(/(\s+)/).forEach((t) => {
                        if (!t) return;
                        if (/^\s+$/.test(t)) {
                            const last = flow[flow.length - 1];
                            if (last) last.space = r.size * k * 0.23;
                            else if (flow.length === 0) return;
                        } else flow.push(word(r, t));
                    });
                });
            });
            // words that touch (a formula and its comma) stay on one line
            const start = lines.length;
            let cur: Atom[] = [];
            let cw = 0;
            const end = () => {
                const up = Math.max(size * 0.95, ...cur.map((a) => a.up));
                const down = Math.max(size * 0.27, ...cur.map((a) => a.down));
                const used = cur.reduce((a, b, i) => a + b.w + (i < cur.length - 1 ? b.space : 0), 0);
                const extra = w - p.left - used;
                lines.push({ atoms: cur, x: p.left + (p.align === 'ctr' ? extra / 2 : p.align === 'r' ? extra : 0), w: used, up, down, top: y });
                y += (up + down) * (up > size * 1.2 ? 1.02 : p.spacing);
                cur = [];
                cw = 0;
            };
            for (let i = 0; i < flow.length; ) {
                const a = flow[i];
                if (!a) {
                    end();
                    i++;
                    continue;
                }
                const group = [a];
                while (group[group.length - 1].space === 0 && flow[i + group.length]) group.push(flow[i + group.length]!);
                const gw = group.reduce((s, b, j) => s + b.w + (j < group.length - 1 ? b.space : 0), 0);
                if (cur.length && cw + gw > w - p.left + 1) end();
                cur.push(...group);
                cw += gw + group[group.length - 1].space;
                i += group.length;
            }
            end();
            if (p.bullet) {
                const b = word(p.runs[0] || { text: '', size: base, color: '#111827', alpha: 1, bold: false, italic: false }, p.bullet);
                lines[start].atoms.unshift({ ...b, w: 0, draw: (g, x, bl) => b.draw(g, x + p.indent, bl) });
            }
            y += p.after * k;
        });
        return { lines, height: lines.length ? lines[lines.length - 1].top + lines[lines.length - 1].up + lines[lines.length - 1].down : 0 };
    };
    let k = 1;
    let l = layout(k);
    while (l.height > h * 1.04 && k > 0.55) {
        k -= 0.04;
        l = layout(k);
    }
    const top = anchor === 'ctr' ? (h - l.height) / 2 : anchor === 'b' ? h - l.height : 0;
    const pad = base * 0.08;
    const x0 = Math.min(...l.lines.map((n) => n.x + (n.atoms[0] && n.atoms[0].w === 0 ? -Math.max(...paras.map((p) => p.left)) : 0))) - pad;
    const x1 = Math.max(...l.lines.map((n) => n.x + n.w)) + pad;
    // 64 dots per letter height: sharp on a projector, light on a phone
    const s = Math.min(64 / base, 2400 / (x1 - x0));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil((x1 - x0) * s));
    c.height = Math.max(2, Math.ceil((l.height + 2 * pad) * s));
    const g = c.getContext('2d')!;
    g.scale(s, s);
    g.translate(-x0, pad);
    l.lines.forEach((n) => {
        let x = n.x;
        n.atoms.forEach((a) => {
            a.draw(g, x, n.top + n.up);
            x += a.w + a.space;
        });
    });
    return { url: c.toDataURL('image/png'), x: x0, y: top - pad, w: c.width / s, h: c.height / s };
}

/** Draws the formulas of every slide: a text box with one becomes a picture of the same text at the same place. */
export async function drawSlidesMath(zip: JSZip): Promise<void> {
    const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
    let eng: Engine | null = null;
    const done = new Map<string, Drawn | null>();
    for (const n of names) {
        const xml = await zip.file(n)!.async('string');
        if (!hasDrawnMath((xml.match(/<a:t>[^<]*<\/a:t>/g) || []).join(' '))) continue;
        if (!eng && typeof document !== 'undefined') {
            try {
                eng = await loadMath();
                await loadFonts();
            } catch (e) {
                console.warn('Formulas not drawn', e);
            }
        }
        const relName = n.replace('slides/', 'slides/_rels/') + '.rels';
        let rels = zip.file(relName) ? await zip.file(relName)!.async('string') : '';
        const ids = new Map<string, string>();
        let free = Math.max(1, ...(xml.match(/<p:cNvPr id="\d+"/g) || []).map((x) => Number(x.replace(/\D/g, '')))) + 1;
        const parts = xml.split(/(<p:sp>[\s\S]*?<\/p:sp>)/);
        for (let i = 0; i < parts.length; i++) {
            const sp = parts[i];
            const texts = (sp.match(/<a:t>[^<]*<\/a:t>/g) || []).join(' ');
            if (!hasDrawnMath(texts)) continue;
            // tables, titles in the heavy font, and lines not shown yet stay text
            const paras = sp.startsWith('<p:sp>') ? readParas(sp) : [];
            const off = sp.match(/<a:xfrm([^>]*)><a:off x="(-?\d+)" y="(-?\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/);
            const seen = paras.some((p) => p.runs.some((r) => r.alpha > 0.05));
            let pic: Drawn | null = null;
            const size = paras[0] && paras[0].runs[0] ? paras[0].runs[0].size : 0;
            if (eng && rels && off && size && seen && !HEAD_FONT.test(sp)) {
                const body = (sp.match(/<a:bodyPr\b[^>]*>/) || [''])[0];
                const inset = (k: string, d: number) => num(body, new RegExp(' ' + k + '="(-?\\d+)"'), d) / 127;
                const [l, t, r, b] = [inset('lIns', 91440), inset('tIns', 45720), inset('rIns', 91440), inset('bIns', 45720)];
                const w = Number(off[4]) / 127 - l - r;
                const h = Number(off[5]) / 127 - t - b;
                const anchor = (body.match(/ anchor="(\w+)"/) || ['', 't'])[1];
                // the same card is drawn at many sizes as the slides move: one picture for all of them
                const key = JSON.stringify([paras.map((p) => [p.align, p.bullet, p.runs.map((x) => [x.text, x.color, x.bold, x.italic, Math.round((x.size / size) * 50)])]), Math.round(Math.log(w / size) * 60), Math.round(Math.log(Math.max(h, 1) / size) * 30), anchor]);
                if (!done.has(key)) {
                    const made = w > 0 && h > 0 ? await drawBox(paras, w, h, anchor, eng) : null;
                    if (made) {
                        const file = 'formula-' + (done.size + 1) + '.png';
                        zip.file('ppt/media/' + file, bytesOf(made.url));
                        done.set(key, { file, x: made.x / size, y: made.y / size, w: made.w / size, h: made.h / size });
                    } else done.set(key, null);
                }
                const m = done.get(key)!;
                if (m) pic = { file: m.file, x: l + m.x * size, y: t + m.y * size, w: m.w * size, h: m.h * size };
            }
            if (!pic || !off) {
                parts[i] = linearShape(sp);
                continue;
            }
            if (!ids.has(pic.file)) {
                const id = 'rIdF' + (ids.size + 1);
                ids.set(pic.file, id);
                rels = rels.replace('</Relationships>', '<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + pic.file + '"/></Relationships>');
            }
            // a turned box turns around its middle, so the picture's middle turns with it
            const rot = (num(off[1], / rot="(-?\d+)"/, 0) / 60000) * (Math.PI / 180);
            const [bw, bh] = [Number(off[4]), Number(off[5])];
            const dx = (pic.x + pic.w / 2) * 127 - bw / 2;
            const dy = (pic.y + pic.h / 2) * 127 - bh / 2;
            const cx = Number(off[2]) + bw / 2 + dx * Math.cos(rot) - dy * Math.sin(rot);
            const cy = Number(off[3]) + bh / 2 + dx * Math.sin(rot) + dy * Math.cos(rot);
            const [pw, ph] = [Math.round(pic.w * 127), Math.round(pic.h * 127)];
            const nv = sp.match(/<p:cNvPr id="(\d+)" name="([^"]*)"/) || ['', String(free++), 'Formula'];
            const alt = encode(paras.map((p) => p.runs.map((r) => mathLinear(r.text)).join('')).join(' ').slice(0, 400));
            const spPr = (sp.match(/<p:spPr>[\s\S]*?<\/p:spPr>/) || [''])[0].replace(/<a:ln\b[\s\S]*?<\/a:ln>|<a:ln\b[^>]*\/>/, (x) => (/(solidFill|gradFill)/.test(x) ? 'LINE' : ''));
            const panel = /<a:(solidFill|gradFill|blipFill|pattFill)|LINE/.test(spPr);
            const picXml =
                '<p:pic><p:nvPicPr><p:cNvPr id="' + (panel ? free++ : nv[1]) + '" name="' + (panel && nv[2].startsWith('!!') ? nv[2] + 'f' : nv[2]) + '" descr="' + alt + '"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>' +
                '<p:blipFill><a:blip r:embed="' + ids.get(pic.file) + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
                '<p:spPr><a:xfrm' + off[1] + '><a:off x="' + Math.round(cx - pw / 2) + '" y="' + Math.round(cy - ph / 2) + '"/><a:ext cx="' + pw + '" cy="' + ph + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
            parts[i] = (panel ? sp.replace(RUN, '') : '') + picXml;
        }
        zip.file(n, parts.join(''));
        if (ids.size) zip.file(relName, rels);
    }
    const ct = zip.file('[Content_Types].xml');
    if (done.size && ct) {
        const x = await ct.async('string');
        if (!/Extension="png"/.test(x)) zip.file('[Content_Types].xml', x.replace(/(<Types[^>]*>)/, '$1<Default Extension="png" ContentType="image/png"/>'));
    }
}
