// Builds the PowerPoint (.pptx) of one session in the browser from composeDeck (no AI, nothing sent anywhere).
import JSZip from 'jszip';
import type PptxGenJS from 'pptxgenjs';
import type { PictureRef, PlanData } from '../types';
import { composeDeck, deckGroups, deckSlideCount, deckStops, framesOf, themeById } from './slides';
import type { Demo } from './slides';
import { pointFrac } from './diagram';
import { photoMainColor, themeFromColor } from './palette';
import { designOf } from './designs';
import type { DesignId } from './designs';
import { saveDeck } from './deckLibrary';
import { subjectOf } from './library';
import { termOf } from './bowWeek';
import type { ComposedSlide, DeckGroup, DeckStop, SlideTheme } from './slides';

const W = 13.333;
/** Shape names the animation step looks for: text that appears line by line, or a whole shape that fades in. */
const ANIM_LINES = 'ilawAnimP';
const ANIM_SHAPE = 'ilawAnimS';
/**
 * Names that PowerPoint's Morph transition matches from slide to slide ("!!" = always the same object), so the title,
 * the question box and the pictures glide to their new place instead of jumping.
 */
const M = {
    strip: '!!strip',
    tag: '!!tag',
    title: '!!title',
    rule: '!!rule',
    footer: '!!footer',
    subtitle: '!!subtitle',
    panel: '!!panel',
    badge: '!!badge',
    q: '!!q',
    pic: '!!pic',
    picFrame: '!!picframe',
    picPanel: '!!picpanel',
    credit: '!!credit',
} as const;
/**
 * journey: the lesson's slides are cards on one big board, and PowerPoint's Morph moves the camera from card to card
 * (zooming out to each part of the lesson first). classic: ordinary slides.
 */
export type DeckStyle = 'journey' | 'classic';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const H = 7.5;
const FONT = 'Calibri';
const GRAY = '64748B';

type Slide = PptxGenJS.Slide;
type TextRun = PptxGenJS.TextProps;

/** Largest font size (pt) at which the paragraphs fit the box (estimated: wrapped lines x line height). */
function fitSize(paras: string[], wIn: number, hIn: number, max: number, min: number, spaceAfter = 8): number {
    for (let fs = max; fs > min; fs -= 2) {
        const perLine = Math.max(8, Math.floor((wIn * 72 - 24) / (fs * 0.53)));
        let pt = 0;
        paras.forEach((p) => {
            const words = p.split(/\s+/);
            let lines = 1;
            let len = 0;
            words.forEach((w) => {
                if (len && len + 1 + w.length > perLine) {
                    lines += 1;
                    len = w.length;
                } else len += (len ? 1 : 0) + w.length;
            });
            pt += lines * fs * 1.2 + spaceAfter;
        });
        if (pt <= hIn * 72 - 12) return fs;
    }
    return min;
}

/** Picture box that keeps the picture's shape inside (x, y, w, h). */
function contain(pic: PictureRef, x: number, y: number, w: number, h: number) {
    const iw = pic.width || 4;
    const ih = pic.height || 3;
    const s = Math.min(w / iw, h / ih);
    const pw = iw * s;
    const ph = ih * s;
    return { x: x + (w - pw) / 2, y: y + (h - ph) / 2, w: pw, h: ph };
}

function credit(pic: PictureRef, language: string): string {
    const fil = language === 'Filipino';
    if (pic.source === 'teacher' || pic.source === 'diagram') return '';
    if (pic.source === 'ai') return fil ? 'Larawang gawa ng AI' : 'AI-generated illustration';
    const site = pic.source === 'wikimedia' ? 'Wikimedia Commons' : pic.source === 'pixabay' ? 'Pixabay' : pic.source === 'pexels' ? 'Pexels' : 'Openverse';
    const via = (fil ? 'mula sa ' : 'via ') + site;
    return (fil ? 'Larawan: ' : 'Photo: ') + [pic.creator, pic.license, via].filter(Boolean).join(', ');
}

const INK = '111827';
const LIGHT = 'F3F4F6';
const LINE = 'E5E7EB';

/** A real photo (cropped to fill its box) or a drawing (kept whole, on white). */
function isPhoto(pic: PictureRef): boolean {
    return pic.source !== 'diagram' && pic.source !== 'teacher';
}

/** A photo that fills its box (cropped at the edges, never stretched), with its credit on it. */
function coverPhoto(slide: Slide, pic: PictureRef, data: string, x: number, y: number, w: number, h: number, language: string) {
    const iw = pic.width || 4;
    const ih = pic.height || 3;
    slide.addImage({ data, x, y, w: 4, h: (4 * ih) / iw, sizing: { type: 'cover', w, h }, objectName: M.pic });
    const c = credit(pic, language);
    if (c) {
        slide.addText(c, {
            x: x + 0.2,
            y: y + h - 0.36,
            w: w - 0.4,
            h: 0.26,
            fontFace: FONT,
            fontSize: 8,
            color: 'FFFFFF',
            align: 'right',
            valign: 'middle',
            margin: 0,
            shadow: { type: 'outer', color: '000000', opacity: 0.85, blur: 2, offset: 1, angle: 45 },
            objectName: M.credit,
        });
    }
}

/** A picture in its box: a photo fills it; a drawing is kept whole on a white panel, with its credit below. */
function addPicture(slide: Slide, pic: PictureRef, data: string, x: number, y: number, w: number, h: number, language: string) {
    if (isPhoto(pic)) {
        coverPhoto(slide, pic, data, x, y, w, h, language);
        return;
    }
    slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 1 }, objectName: M.picFrame });
    const c = credit(pic, language);
    const box = contain(pic, x + 0.15, y + 0.15, w - 0.3, h - 0.3 - (c ? 0.3 : 0));
    slide.addImage({ data, x: box.x, y: box.y, w: box.w, h: box.h, objectName: M.pic });
    if (c) slide.addText(c, { x, y: y + h - 0.4, w, h: 0.3, fontFace: FONT, fontSize: 8, color: GRAY, align: 'center', valign: 'middle', margin: 0, objectName: M.credit });
}

/**
 * A white content slide: a header row (the lesson and session at the left, the part of the lesson in an accent box at
 * the right) over a thin line, the title in bold, and the slide number. `right` = where the text column ends (a photo
 * fills the rest of the slide).
 */
/** Heavy titles like the reference (a bold rounded sans); body text stays in the body font. */
const HEAD = 'Arial Black';

/** A row of five small dots (and a thin line after it), the reference's little ornament. */
function dots(slide: Slide, x: number, y: number, color: string, d = 0.12, line = 0) {
    for (let i = 0; i < 5; i++) slide.addShape('ellipse', { x: x + i * d * 1.9, y, w: d, h: d, fill: { color }, line: { color, width: 0 } });
    if (line > 0) slide.addShape('rect', { x: x + 5 * d * 1.9 + 0.2, y: y + d / 2 - 0.01, w: line, h: 0.025, fill: { color }, line: { color, width: 0 } });
}

/** The round button with a double chevron (bottom right of the reference's title slide). */
function circleButton(slide: Slide, theme: SlideTheme, x: number, y: number, d = 0.8) {
    slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.2, blur: 6, offset: 2, angle: 90 } });
    slide.addText('»', { x, y: y - 0.04, w: d, h: d, fontFace: FONT, fontSize: d * 34, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
}

/** A small rounded square in the main color with a white chevron (or a number): the reference's list marker. */
function chevron(slide: Slide, theme: SlideTheme, x: number, y: number, sq: number, label = '›', hidden = false) {
    const t = hidden ? 100 : 0;
    slide.addShape('roundRect', { x, y, w: sq, h: sq, rectRadius: sq * 0.18, fill: { color: theme.accent, transparency: t }, line: { type: 'none' } });
    slide.addText(label, { x, y: label === '›' ? y - sq * 0.08 : y, w: sq, h: sq, fontFace: label === '›' ? FONT : HEAD, fontSize: label === '›' ? sq * 58 : sq * 34, bold: true, color: 'FFFFFF', transparency: t, align: 'center', valign: 'middle', margin: 0 });
}

/** A photo as a block with a soft shadow (it does not bleed off the slide). */
function photoBlock(slide: Slide, pic: PictureRef, data: string, x: number, y: number, w: number, h: number, language: string) {
    slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.3, blur: 12, offset: 5, angle: 90 }, objectName: M.picFrame });
    if (isPhoto(pic)) coverPhoto(slide, pic, data, x, y, w, h, language);
    else addPicture(slide, pic, data, x, y, w, h, language);
}

/** A photo in a circle with a white ring and a shadow (the reference's round cut-out). */
function circlePhoto(slide: Slide, pic: PictureRef, data: string, cx: number, cy: number, d: number) {
    const ring = 0.12;
    slide.addShape('ellipse', { x: cx - d / 2 - ring, y: cy - d / 2 - ring, w: d + 2 * ring, h: d + 2 * ring, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.3, blur: 10, offset: 4, angle: 90 } });
    const iw = pic.width || 4;
    const ih = pic.height || 3;
    slide.addImage({ data, x: cx - d / 2, y: cy - d / 2, w: iw / ih >= 1 ? d * (iw / ih) : d, h: iw / ih >= 1 ? d : d * (ih / iw), sizing: { type: 'cover', w: d, h: d }, rounding: true, objectName: M.pic } as PptxGenJS.ImageProps);
}


/**
 * A content slide in the reference's style: an off-white page; the part of the lesson as a small label, five dots and
 * a thin line; the title in a heavy font in the deep main color; a soft band along the bottom with the lesson's name
 * and the slide number. `left`/`right` = the text column (a photo block takes the rest). The body starts at y 2.45.
 */
function frame(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, right = W - 0.6, left = 0.6): Slide {
    slide.background = { color: theme.bg };
    const mid = theme.mid || theme.highlight;
    const cw = right - left;
    // The band along the bottom of the whole slide, with the lesson's name and faint dots.
    slide.addShape('rect', { x: 0, y: H - 0.55, w: W, h: 0.55, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, objectName: M.strip });
    slide.addText(footer, { x: 0.6, y: H - 0.55, w: W * 0.55, h: 0.55, fontFace: FONT, fontSize: 10, color: theme.accent, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
    dots(slide, W - 2.6, H - 0.32, 'FFFFFF', 0.08);
    if (s.tag) slide.addText(s.tag.toUpperCase(), { x: left, y: 0.42, w: cw * 0.6, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: mid, charSpacing: 2, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
    dots(slide, right - 2.35, 0.51, theme.accent, 0.11, 1.05);
    const tSize = headFit(s.title, cw, 1.35, 36, 18);
    slide.addText(s.title, { x: left, y: 0.85, w: cw, h: 1.4, fontFace: HEAD, fontSize: tSize, color: theme.accent, margin: 0, valign: 'middle', lineSpacingMultiple: 0.95, fit: 'shrink', objectName: M.title });
    slide.slideNumber = { x: W - 1.2, y: H - 0.47, w: 0.6, h: 0.4, fontFace: FONT, fontSize: 11, color: theme.accent, bold: true, align: 'right' };
    if (s.notes) slide.addNotes(s.notes);
    return slide;
}

const NUMBERED = /^\s*(\d+|[A-Za-z])[.)]\s/;

/** Lines a paragraph takes in a box w inches wide at fs points (estimated). */
// Arial Black's letter widths (thousandths of the font size), so a heavy title is sized from what it really needs: a
// viewer that ignores "shrink text on overflow" (phones, Google Slides) still shows it whole, and no word is ever split.
const HEAD_W: Record<string, number> = {
    A: 778, B: 778, C: 778, D: 778, E: 722, F: 667, G: 833, H: 833, I: 389, J: 667, K: 833, L: 667, M: 944, N: 833, O: 833, P: 722, Q: 833, R: 778, S: 722, T: 722, U: 833, V: 778, W: 1000, X: 778, Y: 778, Z: 722,
    a: 667, b: 667, c: 667, d: 667, e: 667, f: 389, g: 667, h: 667, i: 333, j: 333, k: 667, l: 333, m: 1000, n: 667, o: 667, p: 667, q: 667, r: 444, s: 611, t: 444, u: 667, v: 611, w: 944, x: 667, y: 611, z: 556,
    ' ': 333, '-': 333, ':': 333, ',': 333, '.': 333, "'": 278, '?': 611, '!': 333, '(': 389, ')': 389, '&': 833, '/': 278,
};
/** Width of a text in the heavy title font, in points. */
function headWidth(t: string, fs: number): number {
    let u = 0;
    for (const ch of t) u += HEAD_W[ch] ?? (/[0-9]/.test(ch) ? 667 : /[A-ZÀ-Þ]/.test(ch) ? 778 : 667);
    return (u / 1000) * fs * 1.04;
}
/** Lines a heavy title takes at a size in a box wIn wide; Infinity when one word alone is wider than the box. */
function headLines(text: string, wIn: number, fs: number): number {
    const max = wIn * 72 - 2;
    let lines = 0;
    let cur = '';
    for (const w of text.split(/\s+/).filter(Boolean)) {
        if (headWidth(w, fs) > max) return Infinity;
        const next = cur ? cur + ' ' + w : w;
        if (cur && headWidth(next, fs) > max) {
            lines++;
            cur = w;
        } else cur = next;
    }
    return lines + (cur ? 1 : 0);
}
/** The largest heavy-title size (max down to min, even steps) at which the text fits the box whole. */
function headFit(text: string, wIn: number, hIn: number, max: number, min: number, spacing = 0.95): number {
    for (let fs = max; fs > min; fs -= 2) {
        const n = headLines(text, wIn, fs);
        if (n !== Infinity && n * fs * spacing * 1.17 <= hIn * 72) return fs;
    }
    return min;
}

function linesOf(text: string, wIn: number, fs: number, widthFactor = 0.53): number {
    const perLine = Math.max(6, Math.floor((wIn * 72 - 10) / (fs * widthFactor)));
    let lines = 1;
    let len = 0;
    text.split(/\s+/).forEach((w) => {
        if (len && len + 1 + w.length > perLine) {
            lines += 1;
            len = w.length;
        } else len += (len ? 1 : 0) + w.length;
    });
    return lines;
}

/**
 * Body text as a list in the reference's style: a small rounded square in the main color with a white chevron (or the
 * number, for steps) beside each item; two columns when there are 4-6 short items and room for them. Longer lists
 * become plain bulleted text sized to fit.
 */
function addList(slide: Slide, items: string[], x: number, y: number, w: number, h: number, theme: SlideTheme, numbered: boolean, max = 28, shown = Infinity) {
    if (!items.length) return;
    const plain = items.every((t) => NUMBERED.test(t));
    // Step by step (a simulation's frames): every line is placed, the ones not reached yet are invisible, so the layout
    // never jumps and Morph fades each new line in.
    if (shown !== Infinity && items.length > 6) items = items.slice(0, 6);
    if (!plain && items.length <= 6) {
        const cols = items.length >= 4 && w > 8 && items.every((t) => t.length <= 70) ? 2 : 1;
        const colGap = 0.4;
        const cw = (w - colGap * (cols - 1)) / cols;
        const sq = 0.46;
        const tw = cw - sq - 0.25;
        const rowsN = Math.ceil(items.length / cols);
        const gap = 0.22;
        let fs = Math.min(max, items.length <= 3 ? 26 : 24);
        const rowH = (f: number) =>
            Array.from({ length: rowsN }, (_, r) => Math.max(sq + 0.04, ...items.slice(r * cols, r * cols + cols).map((t) => (linesOf(t, tw, f, 0.5) * f * 1.18) / 72 + 0.06)));
        while (fs > 14 && rowH(fs).reduce((a, b) => a + b, 0) + gap * (rowsN - 1) > h) fs -= 1;
        const hs = rowH(fs);
        let iy = y;
        for (let r = 0; r < rowsN; r++) {
            items.slice(r * cols, r * cols + cols).forEach((t, c) => {
                const ix = x + c * (cw + colGap);
                const i = r * cols + c;
                const hide = i >= shown;
                chevron(slide, theme, ix, iy + Math.min(0.06, (hs[r] - sq) / 2), sq, numbered ? String(i + 1) : '›', hide);
                slide.addText(t, { x: ix + sq + 0.25, y: iy - 0.02, w: tw, h: hs[r] + 0.04, fontFace: FONT, fontSize: fs, color: INK, transparency: hide ? 100 : 0, valign: hs[r] <= sq + 0.1 ? 'middle' : 'top', margin: 0 });
            });
            iy += hs[r] + gap;
        }
        return;
    }
    const fs = fitSize(items, w - 0.5, h, max, 14, max * 0.45);
    const runs: TextRun[] = items.map((t, i) => ({
        text: t,
        options: {
            bullet: plain ? false : numbered ? { type: 'number' as const } : { code: '25A0' },
            breakLine: i < items.length - 1,
            fontSize: fs,
            color: INK,
            paraSpaceAfter: Math.round(fs * 0.55),
        },
    }));
    slide.addText(runs, { x, y, w, h, fontFace: FONT, valign: 'top', margin: 2, objectName: ANIM_LINES });
}

/** "term: meaning" (also "term - meaning" or "term = meaning"). */
function splitTerm(t: string): [string, string] {
    const m = t.match(/^(.{1,60}?)\s*(?::|=|\s[-–—]\s)\s*(.+)$/);
    return m ? [m[1], m[2]] : [t, ''];
}

/**
 * An answer slide: the question it answers, small and grey; the answer below beside a chevron, bold, in the main color.
 * For a list of questions (the exit ticket), each question with its answer under it.
 */
function answerBody(slide: Slide, s: ComposedSlide, theme: SlideTheme, top: number, bodyH: number, textW: number, left = 0.6, shown = Infinity) {
    if (s.pairs && s.pairs.length) {
        const paras: string[] = [];
        s.pairs.forEach((p) => paras.push(p.q, '→ ' + p.a));
        const fs = fitSize(paras, textW - 0.9, bodyH, 24, 13, 4);
        let y = top;
        const per = bodyH / s.pairs.length;
        s.pairs.forEach((p) => {
            chevron(slide, theme, left, y + 0.04, 0.4);
            slide.addText(
                [
                    { text: p.q, options: { color: GRAY, fontSize: fs * 0.85, breakLine: true, paraSpaceAfter: 2 } },
                    { text: p.a, options: { color: theme.accent, bold: true, fontSize: fs } },
                ],
                { x: left + 0.6, y, w: textW - 0.6, h: per - 0.1, fontFace: FONT, valign: 'top', margin: 0, objectName: ANIM_LINES },
            );
            y += per;
        });
        return;
    }
    let y = top;
    if (s.prompt) {
        const pf = fitSize([s.prompt], textW, 1.0, 20, 13, 0);
        slide.addText(s.prompt, { x: left, y, w: textW, h: 1.0, fontFace: FONT, fontSize: pf, italic: true, color: GRAY, valign: 'top', margin: 0, objectName: M.q });
        y += 1.1;
    }
    const h = top + bodyH - y;
    // The answer on a white card with a shadow, a chevron at its side.
    slide.addShape('roundRect', { x: left, y, w: textW, h, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.18, blur: 10, offset: 3, angle: 90 }, objectName: M.panel });
    if (s.bullets.length === 1) {
        chevron(slide, theme, left + 0.35, y + h / 2 - 0.25, 0.5);
        const fs = fitSize(s.bullets, textW - 1.5, h - 0.4, 34, 18, 0);
        slide.addText(s.bullets[0], { x: left + 1.1, y: y + 0.2, w: textW - 1.4, h: h - 0.4, fontFace: FONT, fontSize: fs, bold: true, color: theme.accent, valign: 'middle', margin: 0, objectName: ANIM_SHAPE });
    } else {
        addList(slide, s.bullets, left + 0.35, y + 0.3, textW - 0.7, h - 0.6, theme, !!s.numbered, 26, shown);
    }
}

/**
 * A big idea, like the reference's "What is ...?" slide: a photo block at the left with a shadow, a soft band across
 * behind the headline, five dots, the idea in a heavy font in the main color, and the round chevron button.
 */
function boldSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, headline: string, rest: string[], pic: PictureRef | null, data: string, language: string) {
    slide.background = { color: theme.bg };
    const x0 = pic ? 6.9 : 1.2;
    const textW = W - x0 - 0.8;
    slide.addShape('rect', { x: pic ? 4.6 : 0, y: 0.75, w: W - (pic ? 4.6 : 0), h: 3.4, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, objectName: M.panel });
    if (pic) photoBlock(slide, pic, data, 0.7, 0.55, 5.6, H - 1.45, language);
    dots(slide, x0, 1.15, theme.accent, 0.12, 1.2);
    if (s.tag) slide.addText(s.tag.toUpperCase(), { x: x0, y: 1.45, w: textW, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: theme.mid || theme.highlight, charSpacing: 2, margin: 0, valign: 'middle', objectName: M.tag });
    const fs = headFit(headline, textW, 2.2, headline.length <= 50 ? 40 : 30, 16, 0.98);
    slide.addText(headline, { x: x0, y: 1.8, w: textW, h: 2.25, fontFace: HEAD, fontSize: fs, color: theme.accent, valign: 'middle', margin: 0, lineSpacingMultiple: 0.98, fit: 'shrink', objectName: M.q });
    if (rest.length) {
        const rf = fitSize(rest, textW, 2.1, 20, 13, 6);
        slide.addText(rest.join('\n'), { x: x0, y: 4.45, w: textW, h: 2.1, fontFace: FONT, fontSize: rf, color: INK, valign: 'top', margin: 0, objectName: ANIM_LINES });
    }
    circleButton(slide, theme, W - 1.55, H - 1.45, 0.8);
    slide.addText(footer, { x: x0, y: H - 0.55, w: textW - 1.2, h: 0.4, fontFace: FONT, fontSize: 10, color: theme.accent, margin: 0, valign: 'middle', objectName: M.footer });
    if (s.notes) slide.addNotes(s.notes);
}

/**
 * A simulation drawn over a grid or map picture (box = where the picture is on the slide), for frame f:
 * plot  - the x line slides up, then the y line slides across, then the dot drops onto the crossing with its label;
 * points - the points appear one per frame; track - a marker moves from point to point, leaving a trail.
 * Every shape is drawn in every frame (invisible until its turn), so the shapes match from frame to frame and Morph
 * moves, grows and fades them.
 */
function drawGridDemo(slide: Slide, theme: SlideTheme, demo: Demo, f: number, box: { x: number; y: number; w: number; h: number }) {
    if (demo.kind !== 'plot' && demo.kind !== 'points' && demo.kind !== 'track') return;
    const frac = pointFrac(demo.spec);
    if (!frac) return;
    const at = (x: number, y: number) => {
        const [fx, fy] = frac(x, y);
        return { x: box.x + fx * box.w, y: box.y + fy * box.h };
    };
    const xs = [demo.spec.xMin, demo.spec.xMax];
    const ys = [demo.spec.yMin, demo.spec.yMax];
    const pop = theme.highlight;
    const dot = (p: { x: number; y: number }, d: number, color: string, show: boolean) =>
        slide.addShape('ellipse', { x: p.x - (show ? d : 0.01) / 2, y: p.y - (show ? d : 0.01) / 2, w: show ? d : 0.01, h: show ? d : 0.01, fill: { color, transparency: show ? 0 : 100 }, line: show ? { color: 'FFFFFF', width: 2 } : { type: 'none' } });
    const label = (p: { x: number; y: number }, text: string, show: boolean) =>
        slide.addText(text, { x: p.x + 0.12, y: p.y - 0.5, w: Math.max(0.5, text.length * 0.16 + 0.25), h: 0.36, fontFace: FONT, fontSize: 15, bold: true, color: theme.accent, fill: { color: 'FFFFFF', transparency: show ? 10 : 100 }, transparency: show ? 0 : 100, align: 'center', valign: 'middle', margin: 0 });
    if (demo.kind === 'plot') {
        const pt = demo.point;
        const c = at(pt.x, pt.y);
        const bottom = at(pt.x, Math.min(...ys)).y;
        const top = at(pt.x, Math.max(...ys)).y;
        const leftX = at(Math.min(...xs), pt.y).x;
        const rightX = at(Math.max(...xs), pt.y).x;
        const t = 0.06;
        // Step 1: the longitude (x) line grows up from the bottom edge.
        slide.addShape('rect', f >= 1 ? { x: c.x - t / 2, y: top, w: t, h: bottom - top, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } } : { x: c.x - t / 2, y: bottom - 0.01, w: t, h: 0.01, fill: { color: theme.accent, transparency: 100 }, line: { color: theme.accent, width: 0 } });
        // Step 2: the latitude (y) line grows across from the left edge.
        slide.addShape('rect', f >= 2 ? { x: leftX, y: c.y - t / 2, w: rightX - leftX, h: t, fill: { color: pop }, line: { color: pop, width: 0 } } : { x: leftX, y: c.y - t / 2, w: 0.01, h: t, fill: { color: pop, transparency: 100 }, line: { color: pop, width: 0 } });
        // Step 3: the dot drops onto the crossing, with its name.
        dot(c, 0.34, theme.accent, f >= 3);
        label(c, pt.label, f >= 3);
        return;
    }
    if (demo.kind === 'points') {
        demo.points.forEach((p, k) => {
            const c = at(p.x, p.y);
            dot(c, 0.28, theme.accent, k < f);
            label(c, p.label, k < f);
        });
        return;
    }
    // track: the trail first (under the marker), then the points, then the marker.
    const cs = demo.points.map((p) => at(p.x, p.y));
    for (let k = 0; k + 1 < cs.length; k++) {
        const a = cs[k];
        const b = cs[k + 1];
        const show = k < f;
        slide.addShape('line', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(0.01, Math.abs(b.x - a.x)), h: Math.max(0.01, Math.abs(b.y - a.y)), flipH: b.x < a.x !== b.y < a.y ? true : undefined, line: { color: theme.accent, width: 3, dashType: 'dash', transparency: show ? 0 : 100 } } as PptxGenJS.ShapeProps);
    }
    cs.forEach((c, k) => {
        dot(c, 0.22, theme.accent, k <= f);
        label(c, demo.points[k].label, k <= f);
    });
    const m = cs[Math.min(f, cs.length - 1)];
    slide.addShape('ellipse', { x: m.x - 0.26, y: m.y - 0.26, w: 0.52, h: 0.52, fill: { color: pop, transparency: 15 }, line: { color: 'FFFFFF', width: 2.5 } });
}

/** The stages of a cycle or process drawing appear one per frame: the ones not reached yet are covered (box = picture). */
function drawReveal(slide: Slide, demo: Demo, f: number, box: { x: number; y: number; w: number; h: number }) {
    if (demo.kind !== 'reveal') return;
    demo.boxes.forEach((b, k) => {
        const pad = 0.012;
        const x = box.x + (b.x - b.w / 2 - pad) * box.w;
        const y = box.y + (b.y - b.h / 2 - pad) * box.h;
        slide.addShape('rect', { x, y, w: (b.w + 2 * pad) * box.w, h: (b.h + 2 * pad) * box.h, fill: { color: 'FFFFFF', transparency: k < f ? 100 : 0 }, line: { color: 'FFFFFF', width: 0 } });
    });
}

function lessonSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, pics: Record<string, string>, language: string, extra: PictureRef | null, fno = 0) {
    // In a step-by-step simulation, how many of the slide's lines are shown in this frame.
    const shownLines = !s.demo ? undefined : s.demo.kind === 'plot' ? fno + 1 : s.demo.kind === 'points' ? fno : s.demo.kind === 'track' ? fno + 1 : s.demo.kind === 'list' ? fno + 1 : undefined;
    const own = s.picture && pics[s.picture.id] ? s.picture : null;
    let layout = s.layout;
    if (layout === 'picture' && !own) layout = 'bullets';
    if (layout === 'statement') {
        // A big idea: the bold slide, with the slide's own photo or the lesson's photo.
        const pic = own || (extra && pics[extra.id] ? extra : null);
        boldSlide(slide, theme, s, footer, s.question || s.bullets[0] || s.title, s.question ? s.bullets : s.bullets.slice(1), pic, pic ? pics[pic.id] : '', language);
        return;
    }
    const pic = own;
    const data = pic ? pics[pic.id] : '';
    const data0 = (p: PictureRef) => pics[p.id];
    // A photo fills the right part of the slide (the picture layout: the left part, bigger). A drawing (a diagram) is
    // kept whole under the title, at the left, with the text at the right.
    // A map or plotting grid (a drawing about as tall as it is wide): as big as the slide allows, at the left from top
    // to bottom, so learners can read every grid line on the TV; the title and the steps at the right.
    if (layout === 'picture' && pic && !isPhoto(pic) && pic.width > 0 && pic.height > 0 && pic.width / pic.height < 1.45) {
        const a = pic.width / pic.height;
        let mh = H - 0.5;
        let mw = mh * a;
        if (mw > 7.7) {
            mw = 7.7;
            mh = mw / a;
        }
        const mx = 0.35;
        const my = (H - mh) / 2;
        const x2 = mx + mw + 0.4;
        // The frame first: it lays the white card (in the journey style) that the map sits on.
        frame(slide, theme, s, footer, W - 0.6, x2);
        slide.addShape('rect', { x: mx, y: my, w: mw, h: mh, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 }, objectName: M.picFrame });
        slide.addImage({ data: data0(pic), x: mx + 0.04, y: my + 0.04, w: mw - 0.08, h: mh - 0.08, objectName: M.pic });
        if (s.demo) drawGridDemo(slide, theme, s.demo, fno, { x: mx + 0.04, y: my + 0.04, w: mw - 0.08, h: mh - 0.08 });
        if (s.demo) drawReveal(slide, s.demo, fno, { x: mx + 0.04, y: my + 0.04, w: mw - 0.08, h: mh - 0.08 });
        const t2 = 2.45;
        const w2 = W - 0.6 - x2;
        if (s.question) slide.addText(s.question, { x: x2, y: t2, w: w2, h: 1.3, fontFace: FONT, fontSize: 20, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink', objectName: M.q });
        addList(slide, s.bullets, x2, t2 + (s.question ? 1.4 : 0), w2, H - t2 - 1.0 - (s.question ? 1.4 : 0), theme, !!s.numbered, s.bullets.length > 6 ? 16 : 20, shownLines);
        return;
    }
    if (layout === 'picture' && pic && !isPhoto(pic)) {
        frame(slide, theme, s, footer);
        const t2 = 2.45;
        const h2 = H - t2 - 0.7;
        const hasText = s.bullets.length > 0 || !!s.question;
        const dw = hasText ? 7.9 : W - 1.2;
        addPicture(slide, pic, data0(pic), 0.6, t2, dw, h2, language);
        if (s.demo) {
            // Where addPicture put the drawing (kept whole inside its panel).
            const b = contain(pic, 0.6 + 0.15, t2 + 0.15, dw - 0.3, h2 - 0.3);
            drawGridDemo(slide, theme, s.demo, fno, b);
            drawReveal(slide, s.demo, fno, b);
        }
        if (hasText) {
            const x2 = 0.6 + dw + 0.4;
            const w2 = W - 0.6 - x2;
            if (s.question) slide.addText(s.question, { x: x2, y: t2, w: w2, h: 1.3, fontFace: FONT, fontSize: 20, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink', objectName: M.q });
            addList(slide, s.bullets, x2, t2 + (s.question ? 1.4 : 0), w2, h2 - (s.question ? 1.4 : 0), theme, false, 22, shownLines);
        }
        return;
    }
    // Photos are blocks with a soft shadow (as in the reference), at the right; in the picture layout, bigger and at
    // the left. A second photo of the lesson, when there is one, sits on the block's corner in a circle.
    const big = layout === 'picture' && !!pic;
    const split = !!pic;
    const pw = big ? 6.3 : 4.7;
    const px = big ? 0.6 : W - pw - 0.6;
    const left = big ? px + pw + 0.6 : 0.6;
    const right = split && !big ? px - 0.55 : W - 0.6;
    frame(slide, theme, s, footer, right, left);
    if (pic) {
        const py = 0.55;
        const ph = H - 1.5;
        slide.addShape('rect', { x: big ? px - 0.25 : px + 0.3, y: py + 0.35, w: pw, h: ph, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 } });
        photoBlock(slide, pic, data, px, py, pw, ph, language);
        const round = extra && pics[extra.id] && extra.id !== pic.id && isPhoto(extra) ? extra : null;
        if (round && !big) circlePhoto(slide, round, pics[round.id], px, py + ph - 0.95, 1.45);
    }
    const top = 2.45;
    const bodyH = H - top - 0.85;
    const textW = right - left;

    if (big) {
        if (s.question) slide.addText(s.question, { x: left, y: top, w: textW, h: 1.4, fontFace: FONT, fontSize: 22, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink', objectName: M.q });
        addList(slide, s.bullets, left, top + (s.question ? 1.5 : 0), textW, bodyH - (s.question ? 1.5 : 0), theme, false, 22);
        return;
    }
    if (layout === 'question' || layout === 'truefalse') {
        const q = s.question || s.bullets[0] || '';
        const rest = s.question ? s.bullets : s.bullets.slice(1);
        const panelH = rest.length ? 2.8 : bodyH - 0.1;
        // The question on a white card with a shadow; a round badge with "?" (or a TRUE or FALSE pill) at its left.
        slide.addShape('roundRect', { x: left, y: top, w: textW, h: panelH, rectRadius: 0.14, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.18, blur: 10, offset: 3, angle: 90 }, objectName: M.panel });
        let qx = left + 1.55;
        let qy = top + 0.25;
        if (layout === 'truefalse') {
            const tf = language === 'Filipino' ? 'TAMA o MALI?' : 'TRUE or FALSE?';
            slide.addShape('roundRect', { x: left + 0.4, y: top + 0.3, w: 2.9, h: 0.5, rectRadius: 0.25, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
            slide.addText(tf, { x: left + 0.4, y: top + 0.3, w: 2.9, h: 0.5, fontFace: FONT, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, objectName: M.badge });
            qx = left + 0.45;
            qy = top + 0.95;
        } else {
            slide.addShape('ellipse', { x: left + 0.4, y: top + panelH / 2 - 0.45, w: 0.9, h: 0.9, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
            slide.addText('?', { x: left + 0.4, y: top + panelH / 2 - 0.45, w: 0.9, h: 0.9, fontFace: HEAD, fontSize: 30, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
        }
        const qh = panelH - (qy - top) - 0.25;
        const qw = left + textW - 0.4 - qx;
        const qs = fitSize([q], qw, qh, 36, 20, 0);
        slide.addText(q, { x: qx, y: qy, w: qw, h: qh, fontFace: FONT, fontSize: qs, bold: true, color: INK, align: 'left', valign: 'middle', margin: 0, objectName: M.q });
        if (rest.length) addList(slide, rest, left, top + panelH + 0.25, textW, bodyH - panelH - 0.25, theme, false, 22);
        return;
    }
    if (layout === 'problem') {
        // A worked example's problem (the solution is on the next slide).
        const panelH = bodyH - 0.1;
        slide.addShape('roundRect', { x: left, y: top, w: textW, h: panelH, rectRadius: 0.14, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.18, blur: 10, offset: 3, angle: 90 }, objectName: M.panel });
        const tag = language === 'Filipino' ? 'HALIMBAWA' : 'EXAMPLE';
        slide.addShape('roundRect', { x: left + 0.4, y: top + 0.3, w: 2.3, h: 0.5, rectRadius: 0.25, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
        slide.addText(tag, { x: left + 0.4, y: top + 0.3, w: 2.3, h: 0.5, fontFace: FONT, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, objectName: M.badge });
        const qh = panelH - 1.05;
        const qs = fitSize([s.question], textW - 0.8, qh, 34, 18, 0);
        slide.addText(s.question, { x: left + 0.4, y: top + 0.85, w: textW - 0.8, h: qh, fontFace: FONT, fontSize: qs, bold: true, color: INK, align: 'left', valign: 'middle', margin: 0, objectName: M.q });
        return;
    }
    if (layout === 'answer') {
        answerBody(slide, s, theme, top, bodyH, textW, left, shownLines);
        return;
    }
    if (layout === 'terms') {
        // Accent tiles: the term in bold, its meaning below.
        const terms = s.bullets.slice(0, 4).map(splitTerm);
        const cols = terms.length > 1 && textW > 6 ? 2 : 1;
        const rows = Math.ceil(terms.length / cols);
        const gap = 0.2;
        const cw = (textW - gap * (cols - 1)) / cols;
        const ch = (bodyH - gap * (rows - 1)) / rows;
        terms.forEach(([term, meaning], i) => {
            const x = left + (i % cols) * (cw + gap);
            const y = top + Math.floor(i / cols) * (ch + gap);
            // A white card with a shadow; a round badge in the main color at its top left; the term heavy, the meaning below.
            slide.addShape('roundRect', { x, y, w: cw, h: ch, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.16, blur: 9, offset: 3, angle: 90 } });
            slide.addShape('ellipse', { x: x + 0.25, y: y + 0.22, w: 0.5, h: 0.5, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
            slide.addText('›', { x: x + 0.25, y: y + 0.18, w: 0.5, h: 0.5, fontFace: FONT, fontSize: 26, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
            const fs = fitSize([term, meaning], cw - 1.3, ch - 0.35, 22, 12, 6);
            slide.addText(
                [
                    { text: term, options: { fontFace: HEAD, color: theme.accent, fontSize: fs + 1, breakLine: !!meaning } },
                    ...(meaning ? [{ text: meaning, options: { color: INK, fontSize: fs } }] : []),
                ],
                { x: x + 0.95, y: y + 0.18, w: cw - 1.2, h: ch - 0.36, fontFace: FONT, valign: 'top', margin: 0, paraSpaceAfter: 6, objectName: ANIM_SHAPE },
            );
        });
        if (!terms.length && s.question) addList(slide, [s.question], left, top, textW, bodyH, theme, false);
        return;
    }
    const numbered = layout === 'steps' || layout === 'example' || !!s.numbered;
    // A question with a numbered list is its lead-in line (e.g., "Answer on your own paper."), not item 1.
    let y = top;
    let items = s.bullets;
    if (s.question && numbered) {
        slide.addText(s.question, { x: left, y, w: textW, h: 0.5, fontFace: FONT, fontSize: 18, italic: true, color: GRAY, valign: 'top', margin: 0, fit: 'shrink', objectName: M.q });
        y += 0.6;
    } else if (s.question) items = [s.question, ...s.bullets];
    const h = H - 0.9 - y;
    // A text-only slide gets a round cut-out of a lesson photo at the right (the reference's circle), the text beside it.
    let tw = textW;
    if (!pic && extra && pics[extra.id] && isPhoto(extra) && (layout === 'bullets' || layout === 'steps') && items.length <= 5 && textW > 9) {
        circlePhoto(slide, extra, pics[extra.id], W - 2.75, 4.35, 3.1);
        tw = textW - 4.2;
    }
    if (layout === 'example') {
        slide.addShape('roundRect', { x: left, y: y - 0.05, w: tw, h: h + 0.1, rectRadius: 0.12, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: { type: 'outer', color: '000000', opacity: 0.16, blur: 9, offset: 3, angle: 90 }, objectName: M.panel });
        addList(slide, items, left + 0.25, y + 0.15, tw - 0.5, h - 0.3, theme, true, 28, shownLines);
        return;
    }
    addList(slide, items, left, y, tw, h, theme, numbered, 28, shownLines);
}

/**
 * The opening, like the reference's cover: the title photo filling the left part with a round cut-out of a photo
 * overlapping it; at the right five dots and a line, the title in two tones (a lighter first part, a bigger deeper
 * second part), a soft band with the session's focus, and the round chevron button.
 */
function titleSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, pics: Record<string, string>, language: string, extra: PictureRef | null = null) {
    slide.background = { color: theme.bg };
    const pic = s.picture && pics[s.picture.id] ? s.picture : null;
    const px = pic ? 5.6 : 0;
    if (pic) {
        coverPhoto(slide, pic, pics[pic.id], 0, 0, px, H, language);
        const round = extra && pics[extra.id] && extra.id !== pic.id ? extra : pic;
        circlePhoto(slide, round, pics[round.id], px - 0.6, H / 2 + 0.2, 3.3);
    }
    const x0 = pic ? px + 1.55 : 1.0;
    const tw = W - x0 - 0.7;
    dots(slide, x0, 0.85, theme.accent, 0.13, tw - 1.6);
    if (s.tag) slide.addText(s.tag.toUpperCase(), { x: x0, y: 1.15, w: tw, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: theme.mid || theme.highlight, charSpacing: 2, margin: 0, valign: 'middle', objectName: M.tag });
    // Two tones, as in the reference: a big, deep part (the key words) and a smaller, lighter part. The split and the
    // sizes are chosen from the real letter widths so the whole title fits its box without shrinking, on whole words,
    // never breaking at "the", "of", "in"...: the layout with the biggest key words wins.
    const title = layoutCoverTitle(s.title.toUpperCase(), tw, 2.8);
    const runs: TextRun[] = title.parts.map((p, i) => ({
        text: p.text,
        options: { fontSize: p.size, color: p.big ? theme.accent : theme.mid || theme.highlight, breakLine: i < title.parts.length - 1 },
    }));
    slide.addText(runs, { x: x0, y: 1.5, w: tw, h: 2.8, fontFace: HEAD, valign: 'bottom', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title });
    if (s.bullets[0]) {
        slide.addShape('rect', { x: x0 - 0.45, y: 4.6, w: W - x0 + 0.45, h: 1.55, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, objectName: M.panel });
        slide.addText(s.bullets[0], { x: x0, y: 4.7, w: tw - 1.3, h: 1.35, fontFace: FONT, fontSize: 22, bold: true, color: INK, valign: 'middle', margin: 0, fit: 'shrink', objectName: M.subtitle });
    }
    circleButton(slide, theme, W - 1.55, 5.0, 0.85);
}

const SMALL_WORD = /^(THE|OF|IN|ON|AT|TO|FOR|AND|OR|A|AN|WITH|BY|FROM|ANG|NG|SA|MGA|AT|NA|NG|KUNG)$/;

/**
 * The cover title in two tones: the key words big and deep, the rest smaller and lighter, either before or after them.
 * Every split on whole words is tried; the parts never start or end on a small word ("of", "the", "sa"...); sizes come
 * from the real letter widths, so it fits the box (w x h inches) without any shrinking.
 */
function layoutCoverTitle(text: string, wIn: number, hIn: number): { parts: { text: string; size: number; big: boolean }[] } {
    const words = text.split(/\s+/).filter(Boolean);
    const room = hIn * 72;
    const height = (t: string, fs: number) => headLines(t, wIn, fs) * fs * 0.95 * 1.17;
    let best: { score: number; parts: { text: string; size: number; big: boolean }[] } | null = null;
    const consider = (bigText: string, smallText: string, bigFirst: boolean) => {
        for (let f2 = 64; f2 >= 28; f2 -= 2) {
            const f1 = Math.max(20, Math.round((f2 * 0.55) / 2) * 2);
            const lb = headLines(bigText, wIn, f2);
            const ls = smallText ? headLines(smallText, wIn, f1) : 0;
            if (lb > 2 || ls > 3 || lb === Infinity || ls === Infinity) continue;
            if (height(bigText, f2) + (smallText ? height(smallText, f1) : 0) > room) continue;
            // Bigger key words are better; 2-4 key words read best.
            const n = bigText.split(' ').length;
            const smallEnd = smallText.split(' ').pop() || '';
            const score =
                f2 -
                (n > 4 ? 8 : 0) -
                (n === 1 && words.length > 3 ? 14 : 0) -
                (/[,;:]$/.test(bigText) ? 10 : 0) -
                (bigFirst ? 0 : /^(AND|OR|AT|O)$/.test(smallEnd) ? 6 : 0);
            if (!best || score > best.score) {
                const big = { text: bigText, size: f2, big: true };
                const small = { text: smallText, size: f1, big: false };
                best = { score, parts: smallText ? (bigFirst ? [big, small] : [small, big]) : [big] };
            }
            return;
        }
    };
    const small = (w: string) => SMALL_WORD.test(w);
    if (words.length <= 2) consider(words.join(' '), '', true);
    for (let cut = 1; cut < words.length; cut++) {
        const a = words.slice(0, cut);
        const b = words.slice(cut);
        // Key words first, the rest after ("TRACKING TYPHOONS" / "IN THE PHILIPPINE AREA OF RESPONSIBILITY"): the key
        // words neither start nor end on a small word.
        if (!small(a[0]) && !small(a[a.length - 1])) consider(a.join(' '), b.join(' '), true);
        // ...or the lighter words first and the key words last ("RESTORING THE" / "FOREST").
        if (!small(b[0]) && !small(b[b.length - 1])) consider(b.join(' '), a.join(' '), false);
    }
    if (best) return best;
    // Very long titles: one tone, as big as fits.
    return { parts: [{ text, size: headFit(text, wIn, hIn, 44, 18), big: true }] };
}

/** A divider (e.g. the test's answer key): the soft band color, five dots, the name in a heavy font, a note under it. */
function dividerSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide) {
    slide.background = { color: theme.soft };
    dots(slide, 0.9, 2.3, theme.accent, 0.14, 2.2);
    slide.addText(s.title, { x: 0.9, y: 2.6, w: W - 1.8, h: 1.8, fontFace: HEAD, fontSize: headFit(s.title, W - 1.8, 1.8, 60, 24), color: theme.accent, align: 'left', valign: 'middle', margin: 0, fit: 'shrink', objectName: M.title });
    if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.9, y: 4.45, w: W - 1.8, h: 0.7, fontFace: FONT, fontSize: 22, color: INK, align: 'left', valign: 'top', margin: 0, objectName: M.subtitle });
    circleButton(slide, theme, W - 1.7, H - 1.6, 0.85);
}

function tableSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string) {
    frame(slide, theme, s, footer);
    let y = 2.45;
    if (s.bullets.length) {
        const intro = s.bullets.join('\n');
        const fs = fitSize(s.bullets, W - 1.2, 1.0, 18, 13, 4);
        slide.addText(intro, { x: 0.6, y, w: W - 1.2, h: 0.8, fontFace: FONT, fontSize: fs, color: GRAY, valign: 'top', margin: 0, italic: true });
        y += 0.9;
    }
    const t = s.table;
    if (!t) return;
    const tw = W - 1.2;
    const widths = t.widths && t.widths.length === t.headers.length ? t.widths : t.headers.map(() => 1 / Math.max(1, t.headers.length));
    // Largest font (22 down to 12 pt) at which all rows fit the space below the title.
    const avail = (H - 0.7 - y) * 72;
    const colIn = widths.map((x) => x * tw);
    let fs = 22;
    for (; fs > 12; fs -= 2) {
        const perLine = colIn.map((c) => Math.max(4, Math.floor((c * 72 - 10) / (fs * 0.53))));
        const rowsPt = [t.headers, ...t.rows.map((r) => r.slice(0, t.headers.length))].reduce((sum, r) => sum + Math.max(...r.map((c, j) => Math.ceil(Math.max(1, c.length) / perLine[j] || 1))) * fs * 1.2 + 9, 0);
        if (rowsPt <= avail) break;
    }
    const head: PptxGenJS.TableCell[] = t.headers.map((h) => ({ text: h.toUpperCase(), options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, fontSize: fs - 2 } }));
    // Every row has exactly one cell per column (a missing cell breaks the table in PowerPoint and shows as a colored block).
    const cols = t.headers.length;
    const rows = t.rows.map((r) => Array.from({ length: cols }, (_, j) => (j < r.length ? r[j] : '')));
    const body: PptxGenJS.TableCell[][] = rows.map((r, i) =>
        r.map((c, j) => ({ text: c, options: { color: INK, fill: { color: i % 2 ? LIGHT : 'FFFFFF' }, fontSize: fs, bold: j === 0 && t.headers.length > 2 } })),
    );
    slide.addTable([head, ...body], {
        x: 0.6,
        y,
        w: tw,
        colW: colIn,
        fontFace: FONT,
        border: { type: 'solid', pt: 1, color: LINE },
        valign: 'middle',
        margin: 0.08,
        autoPage: false,
    });
}

/** Test items: question in bold, choices below (two columns when short), a line for written answers. */
function itemsSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, language: string) {
    frame(slide, theme, s, footer);
    let y = 2.4;
    if (s.bullets.length) {
        slide.addText(s.bullets.join(' '), { x: 0.6, y, w: W - 1.2, h: 0.6, fontFace: FONT, fontSize: 15, italic: true, color: GRAY, valign: 'top', margin: 0, fit: 'shrink' });
        y += 0.65;
    }
    const items = s.items || [];
    const avail = H - 0.7 - y;
    const per = avail / Math.max(1, items.length);
    const yn = language === 'Filipino' ? ['Tama', 'Mali'] : ['True', 'False'];
    items.forEach((it, i) => {
        const iy = y + i * per;
        if (it.statements.length) {
            slide.addText(it.number + '. ' + it.question, { x: 0.6, y: iy, w: W - 1.2, h: 0.7, fontFace: FONT, fontSize: 18, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink' });
            const rows: PptxGenJS.TableCell[][] = [
                [{ text: language === 'Filipino' ? 'Pahayag' : 'Statement', options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent } } }, { text: yn[0], options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, align: 'center' } }, { text: yn[1], options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, align: 'center' } }],
                ...it.statements.map((st) => [{ text: st }, { text: '' }, { text: '' }] as PptxGenJS.TableCell[]),
            ];
            slide.addTable(rows, { x: 0.6, y: iy + 0.75, w: W - 1.2, colW: [W - 1.2 - 2.4, 1.2, 1.2], fontFace: FONT, fontSize: 15, color: INK, border: { type: 'solid', pt: 1, color: LINE }, autoPage: false });
            return;
        }
        const short = it.choices.length && it.choices.every((c) => c.length <= 40);
        const paras = [it.number + '. ' + it.question, ...(short ? [it.choices.join('    ')] : it.choices)];
        const fs = fitSize(paras, W - 1.4, per - 0.1, 26, 13, 4);
        const runs: TextRun[] = [{ text: it.number + '. ' + it.question, options: { bold: true, color: INK, fontSize: fs, breakLine: true } }];
        if (it.choices.length) {
            if (short) {
                runs.push({ text: it.choices.map((c, j) => 'ABCDEFGH'[j] + '. ' + c).join('      '), options: { color: INK, fontSize: fs, indentLevel: 1, breakLine: true } });
            } else {
                it.choices.forEach((c, j) => runs.push({ text: 'ABCDEFGH'[j] + '. ' + c, options: { color: INK, fontSize: fs, indentLevel: 1, breakLine: true } }));
            }
        } else if (it.blank) {
            runs.push({ text: '______________________________', options: { color: GRAY, fontSize: fs, indentLevel: 1, breakLine: true } });
        }
        slide.addText(runs, { x: 0.6, y: iy, w: W - 1.2, h: per - 0.05, fontFace: FONT, valign: 'top', margin: 0, paraSpaceAfter: 4 });
    });
}

// ---------- Journey: the slides as cards along a route across one picture ----------

/** Share of the screen a card fills when the camera is on it (a little of the picture shows around it). */
const CARD_ZOOM = 0.9;
/** Half the diagonal of a slide, in inches. */
const HALF_DIAG = Math.hypot(W / 2, H / 2);
/** A signpost (the name of the next part of the lesson): height on the board in inches, and the share of the screen
 * width it fills when the camera stops on it. */
const POST_H = 3.6;
const POST_FILL = 0.68;

/** A card's place on the board: center (inches), turn (degrees, clockwise) and size (1 = a slide). */
interface Pose {
    x: number;
    y: number;
    r: number;
    k: number;
}
/** The camera: the board point in the middle of the screen, its turn (degrees, clockwise) and its zoom. */
interface Cam {
    x: number;
    y: number;
    r: number;
    s: number;
}
interface Placed {
    x: number;
    y: number;
    w: number;
    h: number;
    rotate: number;
}

/**
 * A position or size for pptxgenjs, which reads numbers of 100 or more as EMU (1/914400 inch) instead of inches: on the
 * board, far cards are more than 100 inches away, so those are given in EMU.
 */
function inch(v: number): number {
    return v >= 100 ? Math.round(v * 914400) : v;
}

/** "RRGGBB" between a (t = 0) and b (t = 1). */
function mix(a: string, b: string, t: number): string {
    const c = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
    return [0, 2, 4].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Turns (x, y) clockwise by d degrees (screen coordinates: y goes down). */
function turn(x: number, y: number, d: number) {
    const a = (d * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x: x * c - y * s, y: x * s + y * c };
}

/** An angle for PowerPoint: 0 to 360 (Morph turns the short way between two slides). */
function angle(d: number): number {
    const r = ((d % 360) + 360) % 360;
    return Math.abs(r - 360) < 1e-6 ? 0 : r;
}

/** Board point → screen point. */
function toScreen(cam: Cam, x: number, y: number) {
    const t = turn(x - cam.x, y - cam.y, -cam.r);
    return { x: W / 2 + cam.s * t.x, y: H / 2 + cam.s * t.y };
}

/** A box of a card's own slide (inches, turned by rot) placed on the screen. */
function onCard(cam: Cam, card: Pose, x: number, y: number, w: number, h: number, rot = 0): Placed {
    const local = turn(x + w / 2 - W / 2, y + h / 2 - H / 2, card.r);
    const c = toScreen(cam, card.x + card.k * local.x, card.y + card.k * local.y);
    const f = cam.s * card.k;
    return { x: c.x - (w * f) / 2, y: c.y - (h * f) / 2, w: w * f, h: h * f, rotate: angle(rot + card.r - cam.r) };
}

/** A box on the board (its center, size and turn) placed on the screen. */
function onBoard(cam: Cam, cx: number, cy: number, w: number, h: number, rot = 0): Placed {
    const c = toScreen(cam, cx, cy);
    return { x: c.x - (w * cam.s) / 2, y: c.y - (h * cam.s) / 2, w: w * cam.s, h: h * cam.s, rotate: angle(rot - cam.r) };
}

/** For pptxgenjs: inches (EMU when far) and the turn. */
function pos(p: Placed) {
    return { x: inch(p.x), y: inch(p.y), w: inch(p.w), h: inch(p.h), rotate: p.rotate };
}

/** Lines of text a cell needs (a rough count, from the font size and the cell width). */
function cellLines(text: string, widthIn: number, pt: number): number {
    const perLine = Math.max(1, Math.floor(widthIn / ((pt / 72) * 0.5)));
    return Math.max(1, text.split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(part.length / perLine)), 0));
}

/** One stop of the journey on the board: where it is (center, turn), and its size (a card's k; a signpost's width). */
interface StopPose extends Pose {
    /** Signpost width in inches (signposts only). */
    w?: number;
}

/**
 * The stops (slide cards and signposts) along a winding route. Each card has its own turn and size, so the camera
 * turns, zooms and travels from one stop to the next. Stops are far enough apart that, when the camera rests on one,
 * the stops before and after it are off the screen: only one slide (or one signpost) is ever seen at rest.
 */
function layoutJourney(slides: ComposedSlide[], groups: DeckGroup[], stops: DeckStop[]) {
    const cardR = slides.map((_, j) => (j === 0 ? 0 : Math.max(-24, Math.min(24, 16 * Math.sin(j * 2.3) + 8 * Math.sin(j * 0.9 + 1)))));
    const cardK = slides.map((_, j) => (j === 0 ? 1 : 1 + 0.16 * Math.sin(j * 1.9 + 0.3)));
    const postW = (gi: number) => Math.min(14, Math.max(8.5, 3 + groups[gi].label.length * 0.5));
    // Half the screen's diagonal, on the board, when the camera rests on a stop.
    const viewDiag = (st: DeckStop) => ('card' in st ? (HALF_DIAG * cardK[st.card]) / CARD_ZOOM : (HALF_DIAG * postW(st.post)) / (POST_FILL * W));
    // Half the diagonal of the stop itself, on the board.
    const ownDiag = (st: DeckStop) => ('card' in st ? HALF_DIAG * cardK[st.card] : Math.hypot(postW(st.post) / 2, POST_H / 2));
    const poses: StopPose[] = [];
    stops.forEach((st, i) => {
        const nextCard = stops.slice(i + 1).find((x) => 'card' in x) as { card: number } | undefined;
        const prev = poses[i - 1];
        // The next frame of the same card: the camera stays where it is (only the card's contents change).
        if ('card' in st && st.frame > 0 && prev) {
            poses.push({ ...prev });
            return;
        }
        const r = 'card' in st ? cardR[st.card] : ((prev ? prev.r : 0) + (nextCard ? cardR[nextCard.card] : 0)) / 2;
        const k = 'card' in st ? cardK[st.card] : 1;
        const w = 'post' in st ? postW(st.post) : undefined;
        if (!prev) {
            poses.push({ x: 0, y: 0, r, k, w });
            return;
        }
        const ps = stops[i - 1];
        const d = Math.max(viewDiag(ps) + ownDiag(st), viewDiag(st) + ownDiag(ps)) + 1.2;
        // Mostly ahead (to the right of the stop before), winding up and down.
        const dir = prev.r + 24 * Math.sin(i * 1.1 + 0.4);
        const step = turn(d, 0, dir);
        poses.push({ x: prev.x + step.x, y: prev.y + step.y, r, k, w });
    });
    return poses;
}

/**
 * Draws one card's slide (made by the normal slide functions) onto a board slide: every position, size and turn goes
 * through the camera, and every shape gets a name that is the same on every slide ("!!c<card>-<n>"), so Morph flies
 * the whole card, text and pictures together, from one view to the next. Tables are drawn as cells (PowerPoint cannot
 * turn a table).
 */
function cardOnBoard(real: Slide, cam: Cam, card: Pose, j: number, primary: boolean, cardColor: string, slideNo: number): Slide {
    let n = 0;
    const k = cam.s * card.k;
    const name = () => '!!c' + j + '-' + n++;
    const place = (o: Record<string, unknown>) => {
        const x = typeof o.x === 'number' ? o.x : 0;
        const y = typeof o.y === 'number' ? o.y : 0;
        const w = typeof o.w === 'number' ? o.w : W;
        const h = typeof o.h === 'number' ? o.h : H;
        return pos(onCard(cam, card, x, y, w, h, typeof o.rotate === 'number' ? o.rotate : 0));
    };
    const sc = (o: Record<string, unknown>, isBox: boolean): Record<string, unknown> => {
        const r: Record<string, unknown> = { ...o };
        if (isBox) Object.assign(r, place(o));
        for (const f of ['fontSize', 'paraSpaceAfter', 'paraSpaceBefore', 'charSpacing', 'rectRadius']) if (typeof o[f] === 'number') r[f] = (o[f] as number) * k;
        if (typeof o.margin === 'number') r.margin = o.margin * k;
        else if (Array.isArray(o.margin)) r.margin = (o.margin as number[]).map((m) => m * k);
        const line = o.line as { width?: number } | undefined;
        if (line && typeof line.width === 'number') r.line = { ...line, width: line.width * k };
        const shadow = o.shadow as { blur?: number; offset?: number } | undefined;
        if (shadow) r.shadow = { ...shadow, blur: (shadow.blur || 0) * k, offset: (shadow.offset || 0) * k };
        if (o.bullet) r.bullet = o.bullet === true ? { indent: 27 * k } : { ...(o.bullet as object), indent: (((o.bullet as { indent?: number }).indent ?? 27) as number) * k };
        return r;
    };
    const runs = (t: unknown) => (Array.isArray(t) ? (t as { text: string; options?: Record<string, unknown> }[]).map((x) => ({ text: x.text, options: x.options ? sc(x.options, false) : undefined })) : t);
    const target = {
        set background(b: { color: string }) {
            real.addShape('rect', {
                ...place({ x: 0, y: 0, w: W, h: H }),
                fill: { color: b.color || cardColor },
                line: { color: b.color || cardColor, width: 0 },
                shadow: { type: 'outer', color: '000000', opacity: 0.35, blur: 16 * k, offset: 6 * k, angle: 90 },
                objectName: '!!card' + j,
            });
        },
        set slideNumber(o: Record<string, unknown>) {
            real.addText(String(slideNo), { ...(sc(o, true) as PptxGenJS.TextPropsOptions), margin: 0, objectName: name() });
        },
        addShape(shape: PptxGenJS.SHAPE_NAME, o: Record<string, unknown>) {
            real.addShape(shape, { ...(sc(o, true) as PptxGenJS.ShapeProps), objectName: name() });
            return target;
        },
        addText(t: unknown, o: Record<string, unknown>) {
            real.addText(runs(t) as PptxGenJS.TextProps[], { ...(sc(o, true) as PptxGenJS.TextPropsOptions), objectName: name() });
            return target;
        },
        addImage(o: Record<string, unknown>) {
            const sizing = o.sizing as { type: string; w: number; h: number } | undefined;
            if (sizing) {
                // A cropped photo: the box is the sizing area; w and h only give the photo's shape.
                const b = place({ ...o, w: sizing.w, h: sizing.h });
                const ratio = (o.h as number) / (o.w as number);
                real.addImage({ ...(o as PptxGenJS.ImageProps), x: b.x, y: b.y, w: 4, h: 4 * ratio, rotate: b.rotate, sizing: { type: sizing.type as 'cover', w: b.w, h: b.h }, objectName: name() });
                return target;
            }
            real.addImage({ ...(sc(o, true) as PptxGenJS.ImageProps), objectName: name() });
            return target;
        },
        addTable(rows: PptxGenJS.TableRow[], o: Record<string, unknown>) {
            // Cells as boxes with text, placed like the table would be.
            const x0 = typeof o.x === 'number' ? o.x : 0.5;
            const y0 = typeof o.y === 'number' ? o.y : 1;
            const tw = typeof o.w === 'number' ? o.w : W - 1;
            const cols = Math.max(...rows.map((r) => r.length));
            const colW = Array.isArray(o.colW) ? (o.colW as number[]) : Array.from({ length: cols }, () => tw / cols);
            const m = typeof o.margin === 'number' ? (o.margin >= 1 ? o.margin / 72 : o.margin) : 0.06;
            const border = (o.border as { pt?: number; color?: string } | undefined) || { pt: 1, color: 'CBD5E1' };
            let y = y0;
            rows.forEach((row) => {
                const cells = row.map((c) => ({ text: String(c.text || ''), opt: (c.options || {}) as Record<string, unknown> }));
                const pt = (c: { opt: Record<string, unknown> }) => (typeof c.opt.fontSize === 'number' ? c.opt.fontSize : typeof o.fontSize === 'number' ? o.fontSize : 14);
                const rowH = Math.max(...cells.map((c, ci) => (cellLines(c.text, (colW[ci] || 1) - 2 * m, pt(c)) * pt(c) * 1.22) / 72 + 2 * m + 0.04));
                let x = x0;
                cells.forEach((c, ci) => {
                    const w = colW[ci] || 1;
                    const fill = c.opt.fill as { color?: string } | undefined;
                    real.addShape('rect', {
                        ...place({ x, y, w, h: rowH }),
                        fill: fill && fill.color ? { color: fill.color } : { color: 'FFFFFF' },
                        line: { color: border.color || 'CBD5E1', width: (border.pt || 1) * k },
                        objectName: name(),
                    });
                    if (c.text) {
                        real.addText(c.text, {
                            ...place({ x, y, w, h: rowH }),
                            fontFace: (o.fontFace as string) || FONT,
                            fontSize: pt(c) * k,
                            color: (c.opt.color as string) || (o.color as string) || '1F2937',
                            bold: !!c.opt.bold,
                            align: (c.opt.align as PptxGenJS.HAlign) || 'left',
                            valign: 'middle',
                            margin: m * 72 * k,
                            fit: 'shrink',
                            objectName: name(),
                        });
                    } else name();
                    x += w;
                });
                y += rowH;
            });
            return target;
        },
        addNotes(t: string) {
            if (primary) real.addNotes(t);
            return target;
        },
    };
    return target as unknown as Slide;
}

/**
 * The deck as a journey: the slides are cards along a route across one picture of the topic, each card turned and
 * sized its own way, and before each part of the lesson a signpost with the part's name. Each PowerPoint slide is the
 * camera resting on one card (turned and zoomed so the card is straight and fills the screen) or on one signpost; the
 * stops before and after it wait off the screen, whole. Morph (PowerPoint 2019 and later, Microsoft 365, PowerPoint
 * for the web, Android and iPhone) flies the camera along the route, turning and zooming, so the next card comes in
 * whole, text and all; the picture behind drifts more slowly (it feels far away). Other apps show the same slides with
 * a fade.
 */
function journeyDeck(
    pptx: PptxGenJS,
    slides: ComposedSlide[],
    theme: SlideTheme,
    draw: (slide: Slide, s: ComposedSlide, frame: number) => void,
    language: string,
    tween = 0,
    photos: { ref: PictureRef; data: string }[] = [],
) {
    const groups = deckGroups(slides);
    const stops = deckStops(slides);
    const poses = layoutJourney(slides, groups, stops);
    const boardColor = mix(theme.soft, theme.accent, 0.14);
    const cardColor = (s: ComposedSlide) => (s.layout === 'divider' ? theme.soft : theme.bg);
    const cams: Cam[] = stops.map((st, i) => {
        const p = poses[i];
        return { x: p.x, y: p.y, r: p.r, s: 'card' in st ? CARD_ZOOM / p.k : (POST_FILL * W) / (p.w || 10) };
    });
    const fil = language === 'Filipino';
    const postCount = stops.filter((st) => 'post' in st).length;
    const postNo: number[] = [];
    let pn = 0;
    stops.forEach((st, i) => {
        if ('post' in st) postNo[i] = ++pn;
    });

    // The picture: bigger than the screen, turning with the camera, drifting across from the first stop to the last.
    const photo = photos[0] || null;
    const aspect = photo ? Math.max(0.3, (photo.ref.width || 4) / (photo.ref.height || 3)) : 1;
    const span = (vals: number[]) => {
        const lo = Math.min(...vals);
        const hi = Math.max(...vals);
        return (v: number) => (hi - lo > 0.01 ? (v - lo) / (hi - lo) : 0.5);
    };
    const ux = span(cams.map((c) => c.x));
    const uy = span(cams.map((c) => c.y));
    const covers = (b: { cx: number; cy: number; w: number; h: number; r: number }) =>
        [
            [0, 0],
            [W, 0],
            [0, H],
            [W, H],
        ].every(([px, py]) => {
            const q = turn(px - b.cx, py - b.cy, -b.r);
            return Math.abs(q.x) <= b.w / 2 - 0.05 && Math.abs(q.y) <= b.h / 2 - 0.05;
        });
    const bgs = cams.map((c) => {
        const z = Math.pow(Math.min(1.6, c.s / CARD_ZOOM), 0.35);
        let w = Math.max(W * 2.1, H * 2.1 * aspect) * z;
        let h = w / aspect;
        const r = -c.r;
        for (let grow = 0; grow < 6; grow++) {
            const want = turn((0.5 - ux(c.x)) * (w - W) * 0.9, (0.5 - uy(c.y)) * (h - H) * 0.9, r);
            for (const f of [1, 0.8, 0.6, 0.4, 0.2, 0]) {
                const b = { cx: W / 2 + want.x * f, cy: H / 2 + want.y * f, w, h, r };
                if (covers(b)) return b;
            }
            w *= 1.15;
            h *= 1.15;
        }
        return { cx: W / 2, cy: H / 2, w, h, r };
    });
    const photoCredit = photo ? credit(photo.ref, language) : '';

    // Small dots along the route from stop to stop (segment i joins stop i and stop i + 1).
    const segDots: { x: number; y: number }[][] = [];
    for (let i = 0; i + 1 < poses.length; i++) {
        const a = poses[i];
        const b = poses[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const n = len < 0.01 ? 0 : Math.max(2, Math.round(len / 1.1));
        segDots.push(Array.from({ length: n }, (_, q) => ({ x: a.x + ((b.x - a.x) * q) / n, y: a.y + ((b.y - a.y) * q) / n })));
    }

    // A signpost: the part's number and time, and its name, on a dark banner.
    const drawPost = (slide: Slide, cam: Cam, i: number, gi: number) => {
        const p = poses[i];
        const w = p.w || 10;
        const g = groups[gi];
        const first = slides[g.cards[0]];
        const name = '!!post' + i + '-';
        const box = (x: number, y: number, bw: number, bh: number) => pos(onBoard(cam, ...rel(x, y), bw, bh, p.r));
        // A point of the banner (inches from its center) on the board.
        const rel = (x: number, y: number): [number, number] => {
            const t = turn(x, y, p.r);
            return [p.x + t.x, p.y + t.y];
        };
        const k = cam.s;
        slide.addShape('roundRect', {
            ...box(0, 0, w, POST_H),
            rectRadius: 0.5 * k,
            fill: { color: theme.bg },
            line: { color: theme.accent, width: 2.5 * k },
            shadow: { type: 'outer', color: '000000', opacity: 0.4, blur: 18 * k, offset: 6 * k, angle: 90 },
            objectName: name + 0,
        });
        const top = (fil ? 'BAHAGI ' + postNo[i] + ' NG ' + postCount : 'PART ' + postNo[i] + ' OF ' + postCount) + (first.minutes ? ' · ' + first.minutes + (fil ? ' MINUTO' : ' MINUTES') : '');
        slide.addText(top, {
            ...box(0, -POST_H / 2 + 0.8, w - 1.2, 0.6),
            fontFace: FONT,
            fontSize: 24 * k,
            bold: true,
            charSpacing: 3 * k,
            color: theme.mid || theme.highlight,
            align: 'center',
            valign: 'middle',
            margin: 0,
            objectName: name + 1,
        });
        // A thin line between the part's number and its name.
        slide.addShape('rect', { ...box(0, -POST_H / 2 + 1.3, 1.6, 0.06), fill: { color: theme.accent }, line: { color: theme.accent, width: 0 }, objectName: name + 3 });
        const pt = Math.min(64, ((w - 1.4) * 140) / Math.max(1, g.label.length));
        slide.addText(g.label, {
            ...box(0, 0.45, w - 1.2, POST_H - 1.7),
            fontFace: FONT,
            fontSize: pt * k,
            bold: true,
            color: theme.accent,
            align: 'center',
            valign: 'middle',
            margin: 0,
            fit: 'shrink',
            objectName: name + 2,
        });
    };

    const view = (cam: Cam, bg: { cx: number; cy: number; w: number; h: number; r: number }, near: number[], segs: number[], primary: number) => {
        const slide = pptx.addSlide();
        slide.background = { color: photo ? theme.dark : boardColor };
        if (photo) {
            slide.addImage({ data: photo.data, x: inch(bg.cx - bg.w / 2), y: inch(bg.cy - bg.h / 2), w: inch(bg.w), h: inch(bg.h), rotate: angle(bg.r), objectName: '!!bg' });
        }
        const rd = 0.15;
        segs.forEach((si) => {
            segDots[si].forEach((d, di) => {
                slide.addShape('ellipse', {
                    ...pos(onBoard(cam, d.x, d.y, 2 * rd, 2 * rd)),
                    fill: { color: 'FFFFFF', transparency: 8 },
                    line: { color: theme.dark, width: Math.max(0.25, 1.2 * cam.s), transparency: 30 },
                    objectName: '!!dot' + si + '-' + di,
                });
            });
        });
        // Each card once: the frame of the stop the camera rests on, else the frame of the nearest stop showing it.
        const cardAt = new Map<number, number>();
        near.forEach((i) => {
            const st = stops[i];
            if ('card' in st && (!cardAt.has(st.card) || i === primary)) cardAt.set(st.card, i);
        });
        near.forEach((i) => {
            const st = stops[i];
            if ('post' in st) drawPost(slide, cam, i, st.post);
            else if (cardAt.get(st.card) === i) draw(cardOnBoard(slide, cam, poses[i], st.card, i === primary, cardColor(slides[st.card]), i + 1), slides[st.card], st.frame);
        });
        if (photoCredit) {
            slide.addText(photoCredit, {
                x: 0.25,
                y: H - 0.27,
                w: W - 0.5,
                h: 0.24,
                fontFace: FONT,
                fontSize: 8,
                color: 'FFFFFF',
                align: 'right',
                valign: 'middle',
                margin: 0,
                shadow: { type: 'outer', color: '000000', opacity: 0.8, blur: 2, offset: 1, angle: 45 },
                objectName: '!!bgcredit',
            });
        }
        return slide;
    };

    // On slide i: its stop and the stops just before and after it (off the screen, ready to fly in whole), and the
    // route around them.
    const near = (i: number) => [i - 1, i, i + 1].filter((j) => j >= 0 && j < stops.length);
    const segsNear = (i: number) => [i - 2, i - 1, i, i + 1].filter((si) => si >= 0 && si < segDots.length);
    stops.forEach((st, i) => {
        const slide = view(cams[i], bgs[i], near(i), segsNear(i), i);
        if ('post' in st) {
            const g = groups[st.post];
            const first = slides[g.cards[0]];
            slide.addNotes(g.label + (first.minutes ? ' (' + first.minutes + ' min)' : '') + ' — ' + g.cards.length + (fil ? ' na slide.' : ' slides.'));
        }
        // Only for previews: in-between views while the camera moves to the next stop.
        if (tween > 0 && i + 1 < stops.length) {
            const a = cams[i];
            const b = cams[i + 1];
            const p = bgs[i];
            const q = bgs[i + 1];
            const both = near(i).filter((j) => near(i + 1).includes(j));
            const segs = segsNear(i).filter((si) => segsNear(i + 1).includes(si));
            for (let f = 1; f <= tween; f++) {
                const x = f / (tween + 1);
                const t = x * x * (3 - 2 * x);
                const lerp = (u: number, v: number) => u + (v - u) * t;
                view(
                    { x: lerp(a.x, b.x), y: lerp(a.y, b.y), r: lerp(a.r, b.r), s: a.s * Math.pow(b.s / a.s, t) },
                    { cx: lerp(p.cx, q.cx), cy: lerp(p.cy, q.cy), w: lerp(p.w, q.w), h: lerp(p.h, q.h), r: lerp(p.r, q.r) },
                    both,
                    segs,
                    -1,
                );
            }
        }
    });
}

/** The .pptx of session k (null when the session has no slides yet). `pics` holds the image data of the pictures. */
export async function buildDeck(d: PlanData, k: number, pics: Record<string, string>, style: DeckStyle = 'journey', design: DesignId = designOf(d.form.design).id): Promise<PptxGenJS | null> {
    void design;
    const slides = composeDeck(d, k);
    if (!slides || !slides.length) return null;
    const mod = await import('pptxgenjs');
    const Pptx = (mod as unknown as { default: typeof PptxGenJS }).default || (mod as unknown as typeof PptxGenJS);
    const pptx = new Pptx();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.author = d.form.teacher || 'ILAW Lesson Plan Generator';
    pptx.company = d.form.school || '';
    pptx.subject = [d.form.learningArea, d.form.gradeLevel].filter(Boolean).join(' ');
    pptx.title = d.frame.lessonTitle + ' – ' + (d.form.language === 'Filipino' ? 'Sesyon ' : 'Session ') + k;
    pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };
    const decks = d.decks || [];
    // All sessions of a lesson use the same theme: the first session's.
    const first = decks.find((x) => !!x);
    let theme = themeById(first ? first.theme : decks[k - 1] ? (decks[k - 1] as { theme: string }).theme : 'classic');
    const footer = d.frame.lessonTitle + ' · ' + (d.form.language === 'Filipino' ? 'Sesyon ' : 'Session ') + k;
    const dk = decks[k - 1];
    let boardPics = ((dk && dk.boardPictures) || []).filter((p) => !!pics[p.id]);
    // No background photo was found (e.g. the photo search ran out of time): the widest of the lesson's own photos
    // (title photo first, then the slides' photos) becomes the background, so the deck keeps its design.
    if (!boardPics.length) {
        const own = slides.map((s) => s.picture).filter((p): p is PictureRef => !!p && !!pics[p.id] && isPhoto(p) && (p.width || 0) >= (p.height || 1) * 1.2);
        if (own.length) boardPics = [own.reduce((a, b) => ((b.width || 1) / (b.height || 1) > (a.width || 1) / (a.height || 1) + 0.15 ? b : a))];
    }
    // The colors come from the board photo the journey travels over, so the cards belong to the scene.
    const photo = boardPics[0] ? pics[boardPics[0].id] : '';
    const main = photo && style === 'journey' ? await photoMainColor(photo).catch(() => null) : null;
    if (main) theme = themeFromColor(main, theme);
    deckFromSlides(pptx, slides, theme, footer, pics, d.form.language, style, 0, boardPics);
    return pptx;
}

/** Adds the slides to the presentation, as a journey (cards on a board) or as classic slides. */
export function deckFromSlides(
    pptx: PptxGenJS,
    slides: ComposedSlide[],
    theme: SlideTheme,
    footer: string,
    pics: Record<string, string>,
    lang: string,
    style: DeckStyle,
    tween = 0,
    boardPics: PictureRef[] = [],
) {
    // The lesson's own photos (title and background) for the bold slides that have none of their own, taking turns.
    const lessonPhotos = [slides[0] && slides[0].picture, ...boardPics].filter((p): p is PictureRef => !!p && !!pics[p.id] && isPhoto(p));
    const extraOf = new Map<ComposedSlide, PictureRef>();
    let bold = 0;
    slides.forEach((x) => {
        if (x.layout === 'statement' && lessonPhotos.length) extraOf.set(x, lessonPhotos[bold++ % lessonPhotos.length]);
    });
    const draw = (slide: Slide, s: ComposedSlide, frame = 0) => {
        if (s.layout === 'title') titleSlide(slide, theme, s, pics, lang, lessonPhotos.find((x) => !s.picture || x.id !== s.picture.id) || null);
        else if (s.layout === 'divider') dividerSlide(slide, theme, s);
        else if (s.layout === 'table' || s.layout === 'matching') tableSlide(slide, theme, s, footer);
        else if (s.items) itemsSlide(slide, theme, s, footer, lang);
        else {
            // Every other photo slide gets a round cut-out of another lesson photo on its photo's corner (the reference's circle).
            const idx = slides.indexOf(s);
            const textOnly = !s.picture && (s.layout === 'bullets' || s.layout === 'steps') && s.bullets.length <= 5;
            const roundPic = s.picture && isPhoto(s.picture) && lessonPhotos.length && idx % 2 === 0
                ? lessonPhotos.find((x) => x.id !== s.picture!.id) || null
                : textOnly && lessonPhotos.length ? lessonPhotos[idx % lessonPhotos.length] : null;
            lessonSlide(slide, theme, s, footer, pics, lang, extraOf.get(s) || roundPic, frame);
        }
    };
    // A slide with a simulation is shown once per frame (one click each); Morph animates the changes.
    if (style === 'classic') slides.forEach((s) => {
        for (let f = 0; f < framesOf(s); f++) draw(pptx.addSlide(), s, f);
    });
    else journeyDeck(pptx, slides, theme, draw, lang, tween, boardPics.map((p) => ({ ref: p, data: pics[p.id] })).filter((p) => !!p.data));
}

export function deckFileName(d: PlanData, k: number): string {
    const base = (d.frame.lessonTitle || 'Lesson').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70);
    return 'ILAW - ' + base + ' - ' + (d.form.language === 'Filipino' ? 'Sesyon ' : 'Session ') + k + '.pptx';
}

// ---------- Animations ----------

/** One entrance effect on a whole shape, or on one paragraph of a text shape: fade in, or fade in while rising a little. */
interface Effect {
    spid: string;
    para: number | null;
    ms: number;
    rise: boolean;
}

/**
 * Morph between slides: objects with the same "!!" name on two slides (title, question box, pictures) glide and resize
 * into place. PowerPoint 2019, Microsoft 365, PowerPoint for the web, Android and iPhone play it; older versions and
 * other apps play the Fade written as the fallback.
 */
const morph = (ms: number) =>
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
    '<mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">' +
    '<p:transition spd="slow" p14:dur="' + ms + '"><p159:morph option="byObject"/></p:transition>' +
    '</mc:Choice>' +
    '<mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback>' +
    '</mc:AlternateContent>';

/**
 * Slide transitions (Morph) and entrance animations: new text and pictures come in one after another, lists line by
 * line rising gently into place, starting by themselves after the slide appears (no extra clicks). Objects that Morph
 * carries over from the slide before are not animated again. Teachers can change all of it in PowerPoint.
 */
export function animateSlideXml(xml: string, morphMs = 1000): string {
    if (xml.indexOf('<p:transition') >= 0 || xml.indexOf('<p:timing') >= 0) return xml;
    const effects: Effect[] = [];
    const builds: string[] = [];
    const shape = /<p:(sp|pic)>([\s\S]*?)<\/p:\1>/g;
    let m: RegExpExecArray | null;
    while ((m = shape.exec(xml))) {
        const nv = m[2].match(/<p:cNvPr id="(\d+)" name="([^"]*)"/);
        if (!nv) continue;
        const [, spid, name] = nv;
        if (name === ANIM_LINES && m[1] === 'sp') {
            const paras = (m[2].match(/<a:p[\s>/]/g) || []).length;
            for (let i = 0; i < paras; i++) effects.push({ spid, para: i, ms: 400, rise: true });
            if (paras) builds.push('<p:bldP spid="' + spid + '" grpId="0" build="p"/>');
        } else if (name === ANIM_SHAPE) {
            effects.push({ spid, para: null, ms: 500, rise: m[1] === 'sp' });
            if (m[1] === 'sp') builds.push('<p:bldP spid="' + spid + '" grpId="0"/>');
        }
    }
    let timing = '';
    if (effects.length) {
        let id = 3;
        let start = 0;
        const target = (e: Effect) =>
            '<p:tgtEl><p:spTgt spid="' + e.spid + '">' + (e.para === null ? '' : '<p:txEl><p:pRg st="' + e.para + '" end="' + e.para + '"/></p:txEl>') + '</p:spTgt></p:tgtEl>';
        /** Moves the shape from (from) to (to) along one axis while it fades in, as PowerPoint's "Float In" does. */
        const move = (e: Effect, attr: 'ppt_x' | 'ppt_y', from: string, to: string) =>
            '<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="' + ++id + '" dur="' + e.ms + '" fill="hold"/>' + target(e) +
            '<p:attrNameLst><p:attrName>' + attr + '</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst>' +
            '<p:tav tm="0"><p:val><p:strVal val="' + from + '"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="' + to + '"/></p:val></p:tav>' +
            '</p:tavLst></p:anim>';
        const pars = effects
            .map((e) => {
                const outer = ++id;
                const eff = ++id;
                const set = ++id;
                const fade = ++id;
                const preset = e.rise ? '42' : '10';
                const xmlPar =
                    '<p:par><p:cTn id="' + outer + '" fill="hold"><p:stCondLst><p:cond delay="' + start + '"/></p:stCondLst><p:childTnLst>' +
                    '<p:par><p:cTn id="' + eff + '" presetID="' + preset + '" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="afterEffect">' +
                    '<p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' +
                    '<p:set><p:cBhvr><p:cTn id="' + set + '" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>' + target(e) +
                    '<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>' +
                    '<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="' + fade + '" dur="' + e.ms + '"/>' + target(e) + '</p:cBhvr></p:animEffect>' +
                    (e.rise ? move(e, 'ppt_x', '#ppt_x', '#ppt_x') + move(e, 'ppt_y', '#ppt_y+.04', '#ppt_y') : '') +
                    '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>';
                // The next line starts when this one is half in, so the list flows.
                start += Math.round(e.ms * 0.6);
                return xmlPar;
            })
            .join('');
        timing =
            '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>' +
            '<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' +
            '<p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>' +
            pars +
            '</p:childTnLst></p:cTn></p:par>' +
            '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>' +
            '<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>' +
            '</p:childTnLst></p:cTn></p:par></p:tnLst>' +
            (builds.length ? '<p:bldLst>' + builds.join('') + '</p:bldLst>' : '') +
            '</p:timing>';
    }
    const add = morph(morphMs) + timing;
    const at = xml.indexOf('</p:clrMapOvr>');
    if (at >= 0) return xml.slice(0, at + 14) + add + xml.slice(at + 14);
    return xml.replace('</p:sld>', add + '</p:sld>');
}

/** The finished .pptx of session k (with transitions and animations), or null when it has no slides yet. */
export async function deckFile(d: PlanData, k: number, pics: Record<string, string>, style: DeckStyle = 'journey', design?: DesignId): Promise<ArrayBuffer | null> {
    const pptx = await buildDeck(d, k, pics, style, design || designOf(d.form.design).id);
    if (!pptx) return null;
    return finishDeck((await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer, style);
}

/**
 * pptxgenjs turns a table's position from inches to EMU more than once when it is negative (a table on a card left of
 * or above the camera), which puts it millions of inches away. Such a value is the right EMU times 914400 (or its
 * square): divide it back.
 */
export function fixTablePositions(xml: string): string {
    return xml.replace(/(<p:graphicFrame>[\s\S]*?<p:xfrm><a:off x=")(-?\d+)(" y=")(-?\d+)("\/>)/g, (_m, a: string, x: string, b: string, y: string, c: string) => {
        const fix = (v: string) => {
            let n = Number(v);
            if (n >= -2147483648) return v;
            while (n < -2147483648) n /= 914400;
            return String(Math.round(n));
        };
        return a + fix(x) + b + fix(y) + c;
    });
}

/** Small fast fingerprint of a file's content (FNV-1a over its base64 text). */
function fingerprint(b64: string): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < b64.length; i++) {
        h ^= b64.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return b64.length + ':' + (h >>> 0).toString(16);
}

/**
 * Adds the transitions and animations to a written .pptx and keeps each picture once (a journey deck shows the same
 * picture on several slides; PowerPoint can point them all to one copy).
 */
export async function finishDeck(data: ArrayBuffer, style: DeckStyle): Promise<ArrayBuffer> {
    try {
        const zip = await JSZip.loadAsync(data);
        const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
        for (const n of names) {
            const xml = await zip.file(n)!.async('string');
            zip.file(n, animateSlideXml(fixTablePositions(xml), style === 'journey' ? 1300 : 1000));
        }
        try {
            const media = Object.keys(zip.files).filter((n) => /^ppt\/media\/[^/]+$/.test(n));
            const first = new Map<string, string>();
            const same = new Map<string, string>();
            for (const n of media) {
                const ext = n.split('.').pop() || '';
                const key = ext + ':' + fingerprint(await zip.file(n)!.async('base64'));
                const orig = first.get(key);
                if (orig) same.set(n, orig);
                else first.set(key, n);
            }
            if (same.size) {
                const rels = Object.keys(zip.files).filter((n) => /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(n));
                for (const r of rels) {
                    let xml = await zip.file(r)!.async('string');
                    same.forEach((orig, dup) => {
                        xml = xml.split('"../media/' + dup.slice(10) + '"').join('"../media/' + orig.slice(10) + '"');
                    });
                    zip.file(r, xml);
                }
                const ct = zip.file('[Content_Types].xml');
                if (ct) {
                    let xml = await ct.async('string');
                    same.forEach((_, dup) => {
                        xml = xml.replace(new RegExp('<Override[^>]*PartName="/' + dup.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*/>', 'g'), '');
                    });
                    zip.file('[Content_Types].xml', xml);
                }
                same.forEach((_, dup) => zip.remove(dup));
            }
        } catch (e) {
            console.warn('PowerPoint pictures not merged', e);
        }
        return await zip.generateAsync({ type: 'arraybuffer', mimeType: PPTX_MIME, compression: 'DEFLATE' });
    } catch (e) {
        // Without animations is better than no file.
        console.warn('PowerPoint animations skipped', e);
        return data;
    }
}

/** Builds session k's PowerPoint and downloads it. Returns the number of slides (0 when there is none). */
export async function downloadDeck(d: PlanData, k: number, pics: Record<string, string>, planId = '', design?: DesignId): Promise<number> {
    const data = await deckFile(d, k, pics, 'journey', design);
    if (!data) return 0;
    // Every PowerPoint made is also kept in PanindutAi's library.
    await keepInLibrary(d, k, data, planId, design || designOf(d.form.design).id);
    // The file must say it is a PowerPoint; otherwise phones save it as ".pptx.zip" (a .pptx is a zip inside).
    const blob = new Blob([data], { type: PPTX_MIME });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = deckFileName(d, k);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return deckSlideCount(d, k);
}

/** Keeps session k's PowerPoint in PanindutAi's library (by the plan's subject and term). */
export async function keepInLibrary(d: PlanData, k: number, data: ArrayBuffer, planId: string, design: DesignId) {
    const sub = subjectOf(d.form.learningArea);
    const n = termOf(d.form.term) || (/^\s*(\d)\s*$/.test(d.form.term) ? Number(d.form.term.trim()) : null);
    await saveDeck(
        {
            name: deckFileName(d, k),
            subjectKey: sub.key,
            subject: sub.name,
            termKey: n ? String(n) : 'none',
            grade: d.form.gradeLevel,
            planId,
            planTitle: d.frame.lessonTitle,
            session: k,
            design,
            slides: deckSlideCount(d, k),
        },
        data,
    );
}

/** Ids of all pictures a session's PowerPoint uses (to read them from the device's picture store). */
export function deckPictureIds(d: PlanData, k: number): string[] {
    const ids = new Set<string>();
    (composeDeck(d, k) || []).forEach((s) => {
        if (s.picture) ids.add(s.picture.id);
    });
    const dk = (d.decks || [])[k - 1];
    ((dk && dk.boardPictures) || []).forEach((p) => ids.add(p.id));
    return Array.from(ids);
}
