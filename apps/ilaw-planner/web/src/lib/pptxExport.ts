// Builds the PowerPoint (.pptx) of one session in the browser from composeDeck (no AI, nothing sent anywhere).
import JSZip from 'jszip';
import type PptxGenJS from 'pptxgenjs';
import type { PictureRef, PlanData } from '../types';
import { composeDeck, deckGroups, deckSlideCount, deckStops, themeById } from './slides';
import type { ComposedSlide, DeckGroup, SlideTheme } from './slides';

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

function addPicture(slide: Slide, pic: PictureRef, data: string, x: number, y: number, w: number, h: number, theme: SlideTheme, language: string) {
    const c = credit(pic, language);
    const box = contain(pic, x, y, w, h - (c ? 0.3 : 0));
    slide.addShape('rect', { x: box.x - 0.06, y: box.y - 0.06, w: box.w + 0.12, h: box.h + 0.12, fill: { color: 'FFFFFF' }, line: { color: theme.soft, width: 1 }, objectName: M.picFrame });
    slide.addImage({ data, x: box.x, y: box.y, w: box.w, h: box.h, objectName: M.pic });
    if (c) slide.addText(c, { x, y: box.y + box.h + 0.08, w, h: 0.3, fontFace: FONT, fontSize: 9, color: GRAY, align: 'center', valign: 'top', margin: 0, objectName: M.credit });
}

/** Light content slide: accent strip, phase tag, title, footer with the lesson and slide number. */
function frame(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string): Slide {
    slide.background = { color: theme.bg };
    slide.addShape('rect', { x: 0, y: 0, w: 0.18, h: H, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 }, objectName: M.strip });
    if (s.tag) {
        slide.addText(s.tag.toUpperCase(), { x: 0.6, y: 0.3, w: 10.5, h: 0.4, fontFace: FONT, fontSize: 14, bold: true, color: theme.accent, charSpacing: 1, margin: 0, valign: 'middle', objectName: M.tag });
    }
    const tSize = s.title.length > 60 ? 28 : s.title.length > 38 ? 32 : 38;
    slide.addText(s.title, { x: 0.6, y: 0.7, w: W - 1.2, h: 1.1, fontFace: FONT, fontSize: tSize, bold: true, color: theme.dark, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.title });
    slide.addShape('rect', { x: 0.6, y: 1.86, w: 1.4, h: 0.06, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 }, objectName: M.rule });
    slide.addText(footer, { x: 0.6, y: H - 0.45, w: 10, h: 0.3, fontFace: FONT, fontSize: 10, color: GRAY, margin: 0, objectName: M.footer });
    slide.slideNumber = { x: W - 1.1, y: H - 0.48, w: 0.7, h: 0.3, fontFace: FONT, fontSize: 12, color: theme.accent, bold: true, align: 'right' };
    if (s.notes) slide.addNotes(s.notes);
    return slide;
}

const NUMBERED = /^\s*(\d+|[A-Za-z])[.)]\s/;

/** Body text as a numbered or bullet list, sized to fit. Lines that already start with "1." or "a)" are not numbered again. */
function addList(slide: Slide, items: string[], x: number, y: number, w: number, h: number, theme: SlideTheme, numbered: boolean, max = 30) {
    if (!items.length) return;
    const plain = items.every((t) => NUMBERED.test(t));
    const fs = fitSize(items, w - 0.5, h, max, 16, max * 0.45);
    const runs: TextRun[] = items.map((t, i) => ({
        text: t,
        options: {
            bullet: plain ? false : numbered ? { type: 'number' as const } : { code: '25CF' },
            breakLine: i < items.length - 1,
            fontSize: fs,
            color: theme.text,
            paraSpaceAfter: Math.round(fs * 0.45),
        },
    }));
    slide.addText(runs, { x, y, w, h, fontFace: FONT, valign: 'top', margin: 4, objectName: ANIM_LINES });
}

/** "term: meaning" (also "term - meaning" or "term = meaning"). */
function splitTerm(t: string): [string, string] {
    const m = t.match(/^(.{1,60}?)\s*(?::|=|\s[-–—]\s)\s*(.+)$/);
    return m ? [m[1], m[2]] : [t, ''];
}

/**
 * An answer slide: the question it answers, small, at the top; the answer below, big, appearing after a moment.
 * For a list of questions (the Quick Check), each question with its answer under it.
 */
function answerBody(slide: Slide, s: ComposedSlide, theme: SlideTheme, top: number, bodyH: number, textW: number) {
    if (s.pairs && s.pairs.length) {
        const paras: string[] = [];
        s.pairs.forEach((p) => paras.push(p.q, '→ ' + p.a));
        const fs = fitSize(paras, textW - 0.5, bodyH, 26, 14, 4);
        const runs: TextRun[] = [];
        s.pairs.forEach((p, i) => {
            runs.push({ text: p.q, options: { color: theme.text, fontSize: fs, breakLine: true, paraSpaceAfter: 2 } });
            runs.push({ text: '→ ' + p.a, options: { color: theme.accent, bold: true, fontSize: fs, breakLine: i < s.pairs!.length - 1, paraSpaceAfter: Math.round(fs * 0.7) } });
        });
        slide.addText(runs, { x: 0.6, y: top, w: textW, h: bodyH, fontFace: FONT, valign: 'top', margin: 4, objectName: ANIM_LINES });
        return;
    }
    let y = top;
    if (s.prompt) {
        const ph = Math.min(1.5, Math.max(0.7, (fitSize([s.prompt], textW - 0.6, 1.5, 22, 14, 0) < 18 ? 1.5 : 1.0)));
        slide.addShape('roundRect', { x: 0.6, y, w: textW, h: ph, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, rectRadius: 0.1, objectName: M.panel });
        const pf = fitSize([s.prompt], textW - 0.6, ph - 0.1, 22, 14, 0);
        slide.addText(s.prompt, { x: 0.8, y: y + 0.05, w: textW - 0.4, h: ph - 0.1, fontFace: FONT, fontSize: pf, italic: true, color: theme.text, valign: 'middle', margin: 2, objectName: M.q });
        y += ph + 0.25;
    }
    const h = top + bodyH - y;
    slide.addShape('rect', { x: 0.6, y, w: 0.12, h, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
    if (s.bullets.length === 1) {
        const fs = fitSize(s.bullets, textW - 0.8, h, 36, 18, 0);
        slide.addText(s.bullets[0], { x: 1.0, y, w: textW - 0.4, h, fontFace: FONT, fontSize: fs, bold: true, color: theme.dark, valign: 'middle', margin: 4, objectName: ANIM_SHAPE });
    } else {
        addList(slide, s.bullets, 1.0, y, textW - 0.4, h, theme, !!s.numbered, 30);
    }
}

function lessonSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, pics: Record<string, string>, language: string) {
    const pic = s.picture && pics[s.picture.id] ? s.picture : null;
    const data = pic ? pics[pic.id] : '';
    let layout = s.layout;
    if (layout === 'picture' && !pic) layout = 'bullets';
    frame(slide, theme, s, footer);
    const top = 2.15;
    const bodyH = H - top - 0.7;
    const textW = pic && layout !== 'picture' ? 6.9 : W - 1.2;
    if (pic && layout !== 'picture') addPicture(slide, pic, data, 7.85, top - 0.05, 4.9, bodyH, theme, language);

    if (layout === 'picture' && pic) {
        const hasText = s.bullets.length > 0 || !!s.question;
        addPicture(slide, pic, data, 0.6, top - 0.05, hasText ? 7.6 : W - 1.2, bodyH, theme, language);
        if (hasText) {
            if (s.question) slide.addText(s.question, { x: 8.5, y: top, w: 4.25, h: 1.4, fontFace: FONT, fontSize: 22, bold: true, color: theme.dark, valign: 'top', margin: 4, fit: 'shrink', objectName: M.q });
            addList(slide, s.bullets, 8.5, top + (s.question ? 1.5 : 0), 4.25, bodyH - (s.question ? 1.5 : 0), theme, false, 22);
        }
        return;
    }
    if (layout === 'question' || layout === 'truefalse') {
        const q = s.question || s.bullets[0] || '';
        const rest = s.question ? s.bullets : s.bullets.slice(1);
        const panelH = rest.length ? 2.9 : bodyH - 0.2;
        slide.addShape('roundRect', { x: 0.6, y: top, w: textW, h: panelH, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, rectRadius: 0.12, objectName: M.panel });
        let qy = top + 0.15;
        if (layout === 'truefalse') {
            const tf = language === 'Filipino' ? 'TAMA o MALI?' : 'TRUE or FALSE?';
            slide.addText(tf, { x: 0.9, y: top + 0.2, w: 3.2, h: 0.5, fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', fill: { color: theme.accent }, margin: 0, objectName: M.badge });
            qy = top + 0.75;
        }
        const qh = panelH - (qy - top) - 0.15;
        const qs = fitSize([q], textW - 0.8, qh, 40, 22, 0);
        slide.addText(q, { x: 0.9, y: qy, w: textW - 0.6, h: qh, fontFace: FONT, fontSize: qs, bold: true, color: theme.dark, align: 'center', valign: 'middle', margin: 4, objectName: M.q });
        if (rest.length) addList(slide, rest, 0.6, top + panelH + 0.2, textW, bodyH - panelH - 0.2, theme, false, 24);
        return;
    }
    if (layout === 'problem') {
        // A worked example's problem (the solution is on the next slide).
        const panelH = bodyH - 0.2;
        slide.addShape('roundRect', { x: 0.6, y: top, w: textW, h: panelH, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, rectRadius: 0.12, objectName: M.panel });
        const tag = language === 'Filipino' ? 'HALIMBAWA' : 'EXAMPLE';
        slide.addText(tag, { x: 0.9, y: top + 0.2, w: 2.6, h: 0.5, fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', fill: { color: theme.accent }, margin: 0, objectName: M.badge });
        const qh = panelH - 0.95;
        const qs = fitSize([s.question], textW - 0.8, qh, 36, 20, 0);
        slide.addText(s.question, { x: 0.9, y: top + 0.8, w: textW - 0.6, h: qh, fontFace: FONT, fontSize: qs, bold: true, color: theme.dark, align: 'left', valign: 'middle', margin: 4, objectName: M.q });
        return;
    }
    if (layout === 'answer') {
        answerBody(slide, s, theme, top, bodyH, textW);
        return;
    }
    if (layout === 'terms') {
        const terms = s.bullets.slice(0, 4).map(splitTerm);
        const cols = terms.length > 1 ? 2 : 1;
        const rows = Math.ceil(terms.length / cols);
        const gap = 0.25;
        const cw = (textW - gap * (cols - 1)) / cols;
        const ch = (bodyH - gap * (rows - 1)) / rows;
        terms.forEach(([term, meaning], i) => {
            const x = 0.6 + (i % cols) * (cw + gap);
            const y = top + Math.floor(i / cols) * (ch + gap);
            slide.addShape('roundRect', { x, y, w: cw, h: ch, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, rectRadius: 0.1 });
            slide.addShape('rect', { x, y, w: 0.1, h: ch, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
            const fs = fitSize([term, meaning], cw - 0.5, ch - 0.2, 24, 14, 6);
            slide.addText(
                [
                    { text: term, options: { bold: true, color: theme.accent, fontSize: fs + 2, breakLine: !!meaning } },
                    ...(meaning ? [{ text: meaning, options: { color: theme.text, fontSize: fs } }] : []),
                ],
                { x: x + 0.25, y: y + 0.1, w: cw - 0.4, h: ch - 0.2, fontFace: FONT, valign: 'middle', margin: 2, paraSpaceAfter: 6, objectName: ANIM_SHAPE },
            );
        });
        if (!terms.length && s.question) addList(slide, [s.question], 0.6, top, textW, bodyH, theme, false);
        return;
    }
    if (layout === 'statement') {
        const main = s.question || s.bullets[0] || '';
        const rest = s.question ? s.bullets : s.bullets.slice(1);
        const mh = rest.length ? 2.4 : bodyH - 0.3;
        slide.addShape('rect', { x: 0.6, y: top + 0.1, w: 0.12, h: mh - 0.2, fill: { color: theme.highlight }, line: { color: theme.highlight, width: 0 } });
        const fs = fitSize([main], textW - 1, mh, 38, 22, 0);
        slide.addText(main, { x: 1.0, y: top, w: textW - 0.4, h: mh, fontFace: FONT, fontSize: fs, bold: true, color: theme.dark, valign: 'middle', margin: 4, objectName: ANIM_SHAPE });
        if (rest.length) addList(slide, rest, 0.6, top + mh + 0.2, textW, bodyH - mh - 0.2, theme, false, 24);
        return;
    }
    const numbered = layout === 'steps' || layout === 'example' || !!s.numbered;
    // A question with a numbered list is its lead-in line (e.g., "Answer on your own paper."), not item 1.
    let y = top;
    let items = s.bullets;
    if (s.question && numbered) {
        slide.addText(s.question, { x: 0.6, y, w: textW, h: 0.55, fontFace: FONT, fontSize: 22, italic: true, color: theme.accent, valign: 'top', margin: 4, fit: 'shrink', objectName: M.q });
        y += 0.65;
    } else if (s.question) items = [s.question, ...s.bullets];
    const h = H - 0.7 - y;
    if (layout === 'example') {
        slide.addShape('roundRect', { x: 0.6, y: y - 0.05, w: textW, h: h + 0.1, fill: { color: 'FFFFFF' }, line: { color: theme.soft, width: 2 }, rectRadius: 0.08, objectName: M.panel });
        addList(slide, items, 0.75, y + 0.05, textW - 0.3, h - 0.1, theme, true, 30);
        return;
    }
    addList(slide, items, 0.6, y, textW, h, theme, numbered);
}

function titleSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, pics: Record<string, string>, language: string) {
    slide.background = { color: theme.accent };
    const pic = s.picture && pics[s.picture.id] ? s.picture : null;
    const textW = pic ? 6.6 : W - 1.6;
    if (pic) {
        slide.addShape('rect', { x: 7.2, y: 0, w: W - 7.2, h: H, fill: { color: theme.dark }, line: { color: theme.dark, width: 0 }, objectName: M.picPanel });
        const box = contain(pic, 7.5, 0.6, W - 7.8, H - 1.5);
        slide.addImage({ data: pics[pic.id], x: box.x, y: box.y, w: box.w, h: box.h, objectName: M.pic });
        const c = credit(pic, language);
        if (c) slide.addText(c, { x: 7.5, y: box.y + box.h + 0.1, w: W - 7.8, h: 0.3, fontFace: FONT, fontSize: 9, color: 'E2E8F0', align: 'center', margin: 0, objectName: M.credit });
    }
    slide.addShape('rect', { x: 0.8, y: 1.55, w: 1.2, h: 0.08, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, objectName: M.rule });
    if (s.tag) slide.addText(s.tag.toUpperCase(), { x: 0.8, y: 1.0, w: textW, h: 0.45, fontFace: FONT, fontSize: 16, bold: true, color: 'FFFFFF', charSpacing: 1, margin: 0, objectName: M.tag });
    const ts = fitSize([s.title], textW, 2.6, 46, 28, 0);
    slide.addText(s.title, { x: 0.8, y: 1.85, w: textW, h: 2.7, fontFace: FONT, fontSize: ts, bold: true, color: 'FFFFFF', valign: 'top', margin: 0, objectName: M.title });
    if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.8, y: 4.7, w: textW, h: 1.4, fontFace: FONT, fontSize: 24, color: 'FFFFFF', valign: 'top', margin: 0, fit: 'shrink', objectName: M.subtitle });
}

function dividerSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide) {
    slide.background = { color: theme.dark };
    slide.addText(s.title, { x: 0.8, y: 2.4, w: W - 1.6, h: 1.4, fontFace: FONT, fontSize: 48, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, objectName: M.title });
    if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.8, y: 3.9, w: W - 1.6, h: 0.8, fontFace: FONT, fontSize: 24, color: 'FDE68A', align: 'center', valign: 'top', margin: 0, objectName: M.subtitle });
}

function tableSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string) {
    frame(slide, theme, s, footer);
    let y = 2.15;
    if (s.bullets.length) {
        const intro = s.bullets.join('\n');
        const fs = fitSize(s.bullets, W - 1.2, 1.2, 20, 14, 4);
        slide.addText(intro, { x: 0.6, y, w: W - 1.2, h: 1.0, fontFace: FONT, fontSize: fs, color: theme.text, valign: 'top', margin: 2, italic: true });
        y += 1.1;
    }
    const t = s.table;
    if (!t) return;
    const tw = W - 1.2;
    const widths = t.widths && t.widths.length === t.headers.length ? t.widths : t.headers.map(() => 1 / Math.max(1, t.headers.length));
    // Largest font (24 down to 12 pt) at which all rows fit the space below the title.
    const avail = (H - 0.65 - y) * 72;
    const colIn = widths.map((x) => x * tw);
    let fs = 24;
    for (; fs > 12; fs -= 2) {
        const perLine = colIn.map((c) => Math.max(4, Math.floor((c * 72 - 10) / (fs * 0.53))));
        const rowsPt = [t.headers, ...t.rows.map((r) => r.slice(0, t.headers.length))].reduce((sum, r) => sum + Math.max(...r.map((c, j) => Math.ceil(Math.max(1, c.length) / perLine[j] || 1))) * fs * 1.2 + 9, 0);
        if (rowsPt <= avail) break;
    }
    const head: PptxGenJS.TableCell[] = t.headers.map((h) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, fontSize: fs } }));
    // Every row has exactly one cell per column (a missing cell breaks the table in PowerPoint and shows as a colored block).
    const cols = t.headers.length;
    const rows = t.rows.map((r) => Array.from({ length: cols }, (_, j) => (j < r.length ? r[j] : '')));
    const body: PptxGenJS.TableCell[][] = rows.map((r, i) =>
        r.map((c, j) => ({ text: c, options: { color: theme.text, fill: { color: i % 2 ? 'FFFFFF' : theme.soft }, fontSize: fs, bold: j === 0 && t.headers.length > 2 } })),
    );
    slide.addTable([head, ...body], {
        x: 0.6,
        y,
        w: tw,
        colW: colIn,
        fontFace: FONT,
        border: { type: 'solid', pt: 1, color: 'CBD5E1' },
        valign: 'middle',
        margin: 0.06,
        autoPage: false,
    });
}

/** Test items: question in bold, choices below (two columns when short), a line for written answers. */
function itemsSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, language: string) {
    frame(slide, theme, s, footer);
    let y = 2.1;
    if (s.bullets.length) {
        slide.addText(s.bullets.join(' '), { x: 0.6, y, w: W - 1.2, h: 0.7, fontFace: FONT, fontSize: 16, italic: true, color: theme.text, valign: 'top', margin: 2, fit: 'shrink' });
        y += 0.75;
    }
    const items = s.items || [];
    const avail = H - 0.65 - y;
    const per = avail / Math.max(1, items.length);
    const yn = language === 'Filipino' ? ['Tama', 'Mali'] : ['True', 'False'];
    items.forEach((it, i) => {
        const iy = y + i * per;
        if (it.statements.length) {
            slide.addText(it.number + '. ' + it.question, { x: 0.6, y: iy, w: W - 1.2, h: 0.8, fontFace: FONT, fontSize: 18, bold: true, color: theme.dark, valign: 'top', margin: 2, fit: 'shrink' });
            const rows: PptxGenJS.TableCell[][] = [
                [{ text: language === 'Filipino' ? 'Pahayag' : 'Statement', options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent } } }, { text: yn[0], options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, align: 'center' } }, { text: yn[1], options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, align: 'center' } }],
                ...it.statements.map((st) => [{ text: st }, { text: '' }, { text: '' }] as PptxGenJS.TableCell[]),
            ];
            slide.addTable(rows, { x: 0.6, y: iy + 0.85, w: W - 1.2, colW: [W - 1.2 - 2.4, 1.2, 1.2], fontFace: FONT, fontSize: 15, color: theme.text, border: { type: 'solid', pt: 1, color: 'CBD5E1' }, autoPage: false });
            return;
        }
        const short = it.choices.length && it.choices.every((c) => c.length <= 40);
        const paras = [it.number + '. ' + it.question, ...(short ? [it.choices.join('    ')] : it.choices)];
        const fs = fitSize(paras, W - 1.4, per - 0.1, 28, 14, 4);
        const runs: TextRun[] = [{ text: it.number + '. ' + it.question, options: { bold: true, color: theme.dark, fontSize: fs, breakLine: true } }];
        if (it.choices.length) {
            if (short) {
                runs.push({ text: it.choices.map((c, j) => 'ABCDEFGH'[j] + '. ' + c).join('      '), options: { color: theme.text, fontSize: fs, indentLevel: 1, breakLine: true } });
            } else {
                it.choices.forEach((c, j) => runs.push({ text: 'ABCDEFGH'[j] + '. ' + c, options: { color: theme.text, fontSize: fs, indentLevel: 1, breakLine: true } }));
            }
        } else if (it.blank) {
            runs.push({ text: '______________________________', options: { color: GRAY, fontSize: fs, indentLevel: 1, breakLine: true } });
        }
        slide.addText(runs, { x: 0.6, y: iy, w: W - 1.2, h: per - 0.05, fontFace: FONT, valign: 'top', margin: 2, paraSpaceAfter: 4 });
    });
}

// ---------- Journey: the slides as cards on one big board ----------

/** The parts of a card shown while it is not the slide's own card (see cardOnBoard). */
const CLOSED_PARTS = new Set<string>([M.strip, M.tag, M.title, M.rule, M.footer, M.subtitle]);

/** Share of the screen the card fills when the camera is on it (the board shows around it). */
const CARD_ZOOM = 0.88;
const GAP_X = 2.2;
const GAP_Y = 2.6;
const GROUP_GAP = 9;
const LABEL_H = 2.4;

/** Where the camera is: a board point (x, y) in inches shows on the slide at (s·x + dx, s·y + dy). */
interface Cam {
    s: number;
    dx: number;
    dy: number;
}
interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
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

function union(boxes: Box[], margin = 0): Box {
    const x0 = Math.min(...boxes.map((b) => b.x)) - margin;
    const y0 = Math.min(...boxes.map((b) => b.y)) - margin;
    const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + margin;
    const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + margin;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Camera that shows the box as large as possible, centered. */
function camOn(b: Box, fill = 1): Cam {
    const s = Math.min(W / b.w, H / b.h) * fill;
    return { s, dx: W / 2 - s * (b.x + b.w / 2), dy: H / 2 - s * (b.y + b.h / 2) };
}

function onScreen(cam: Cam, b: Box): boolean {
    const x = cam.s * b.x + cam.dx;
    const y = cam.s * b.y + cam.dy;
    return x + cam.s * b.w > -0.05 && x < W + 0.05 && y + cam.s * b.h > -0.05 && y < H + 0.05;
}

/** The board: where each slide's card lies, the name of each part above it, and soft shapes behind. */
function layoutBoard(slides: ComposedSlide[], groups: DeckGroup[]) {
    const cards: Box[] = slides.map(() => ({ x: 0, y: 0, w: W, h: H }));
    const labels: (Box | null)[] = [];
    const areas: Box[] = [];
    let left = 0;
    groups.forEach((g, gi) => {
        const n = g.cards.length;
        const cols = n <= 3 ? n : n === 4 ? 2 : n <= 9 ? 3 : 4;
        const rows = Math.ceil(n / cols);
        const gw = cols * W + (cols - 1) * GAP_X;
        const gh = rows * H + (rows - 1) * GAP_Y;
        // The parts go left to right, a little up and down, like a trail.
        const top = (gi % 2 ? 6 : -2) - gh / 2;
        g.cards.forEach((j, i) => {
            const r = Math.floor(i / cols);
            const c = r % 2 ? cols - 1 - (i % cols) : i % cols;
            const jx = (((j * 7919) % 5) - 2) * 0.18;
            const jy = (((j * 104729) % 7) - 3) * 0.16;
            cards[j] = { x: left + c * (W + GAP_X) + jx, y: top + r * (H + GAP_Y) + jy, w: W, h: H };
        });
        const label = g.key === 'intro' ? null : { x: left, y: top - LABEL_H - 1.0, w: Math.min(Math.max(gw, 16), Math.max(9, 2.2 + g.label.length * 0.62)), h: LABEL_H };
        labels.push(label);
        areas.push(union([...g.cards.map((j) => cards[j]), ...(label ? [label] : [])]));
        left += gw + GROUP_GAP;
    });
    return { cards, labels, areas };
}

/**
 * Draws one card's slide (made by the normal slide functions) onto a board slide: every position and size goes through
 * the camera, and every shape gets a name that is the same on every slide ("!!c<card>-<n>"), so Morph flies the whole
 * card, text and pictures together, from one view to the next.
 */
function cardOnBoard(real: Slide, cam: Cam, card: Box, j: number, primary: boolean, cardColor: string, slideNo: number): Slide {
    let n = 0;
    const k = cam.s;
    const name = () => '!!c' + j + '-' + n++;
    /**
     * A card that is not this slide's own is shown closed: only its frame (strip, part name, title, footer), never its
     * questions, answers, pictures or tables, so nothing is revealed before the class gets to it. The shapes keep the
     * same names as on the card's own slide, so the frame flies smoothly and the content appears when the card arrives.
     */
    const shown = (o: Record<string, unknown>) => primary || CLOSED_PARTS.has(String(o.objectName || ''));
    const sc = (o: Record<string, unknown>, place: boolean): Record<string, unknown> => {
        const r: Record<string, unknown> = { ...o };
        if (place) {
            if (typeof o.x === 'number') r.x = inch(k * (card.x + o.x) + cam.dx);
            if (typeof o.y === 'number') r.y = inch(k * (card.y + o.y) + cam.dy);
            if (typeof o.w === 'number') r.w = inch(o.w * k);
            if (typeof o.h === 'number') r.h = inch(o.h * k);
        }
        for (const f of ['fontSize', 'paraSpaceAfter', 'paraSpaceBefore', 'charSpacing', 'rectRadius']) if (typeof o[f] === 'number') r[f] = (o[f] as number) * k;
        if (typeof o.margin === 'number') r.margin = o.margin * k;
        else if (Array.isArray(o.margin)) r.margin = (o.margin as number[]).map((m) => m * k);
        const line = o.line as { width?: number } | undefined;
        if (line && typeof line.width === 'number') r.line = { ...line, width: line.width * k };
        const border = o.border as { pt?: number } | undefined;
        if (border && !Array.isArray(border) && typeof border.pt === 'number') r.border = { ...border, pt: border.pt * k };
        if (Array.isArray(o.colW)) r.colW = (o.colW as number[]).map((c) => c * k);
        if (o.bullet) r.bullet = o.bullet === true ? { indent: 27 * k } : { ...(o.bullet as object), indent: (((o.bullet as { indent?: number }).indent ?? 27) as number) * k };
        return r;
    };
    const runs = (t: unknown) => (Array.isArray(t) ? (t as { text: string; options?: Record<string, unknown> }[]).map((x) => ({ text: x.text, options: x.options ? sc(x.options, false) : undefined })) : t);
    const target = {
        set background(b: { color: string }) {
            real.addShape('rect', {
                x: inch(k * card.x + cam.dx),
                y: inch(k * card.y + cam.dy),
                w: inch(k * card.w),
                h: inch(k * card.h),
                fill: { color: b.color || cardColor },
                line: { color: b.color || cardColor, width: 0 },
                shadow: { type: 'outer', color: '000000', opacity: 0.28, blur: 14 * k, offset: 5 * k, angle: 90 },
                objectName: '!!card' + j,
            });
        },
        set slideNumber(o: Record<string, unknown>) {
            real.addText(String(slideNo), { ...(sc(o, true) as PptxGenJS.TextPropsOptions), margin: 0, objectName: name() });
        },
        addShape(shape: PptxGenJS.SHAPE_NAME, o: Record<string, unknown>) {
            const nm = name();
            if (shown(o)) real.addShape(shape, { ...(sc(o, true) as PptxGenJS.ShapeProps), objectName: nm });
            return target;
        },
        addText(t: unknown, o: Record<string, unknown>) {
            const nm = name();
            if (shown(o)) real.addText(runs(t) as PptxGenJS.TextProps[], { ...(sc(o, true) as PptxGenJS.TextPropsOptions), objectName: nm });
            return target;
        },
        addImage(o: Record<string, unknown>) {
            const nm = name();
            if (shown(o)) real.addImage({ ...(sc(o, true) as PptxGenJS.ImageProps), objectName: nm });
            return target;
        },
        addTable(rows: PptxGenJS.TableRow[], o: Record<string, unknown>) {
            const nm = name();
            if (!primary) return target;
            const scaled = rows.map((r) => r.map((c) => ({ text: c.text, options: c.options ? (sc(c.options as Record<string, unknown>, false) as PptxGenJS.TableCellProps) : undefined })));
            real.addTable(scaled as PptxGenJS.TableRow[], { ...(sc(o, true) as PptxGenJS.TableProps), objectName: nm });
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
 * The deck as a journey: all slides lie as cards on one board along a trail, grouped by part of the lesson, with the
 * part's name above it. Each PowerPoint slide is a camera view of the board: on a card (the board shows around it), or
 * zoomed out to a whole part before its first card. Morph (PowerPoint 2019 and later, Microsoft 365, PowerPoint for the
 * web, Android and iPhone) flies the camera from view to view; other apps show the same views with a fade.
 */
function journeyDeck(
    pptx: PptxGenJS,
    slides: ComposedSlide[],
    theme: SlideTheme,
    draw: (slide: Slide, s: ComposedSlide) => void,
    language: string,
    tween = 0,
    photos: { ref: PictureRef; data: string }[] = [],
) {
    const groups = deckGroups(slides);
    const stops = deckStops(slides);
    const board = layoutBoard(slides, groups);
    const boardColor = mix(theme.soft, theme.accent, 0.14);
    const cardColor = (s: ComposedSlide) => (s.layout === 'title' ? theme.accent : s.layout === 'divider' ? theme.dark : theme.bg);
    const cams: Cam[] = stops.map((st) => {
        if ('overview' in st) return camOn(board.areas[st.overview], 0.94);
        const b = board.cards[st.card];
        const cw = b.w * CARD_ZOOM;
        return { s: CARD_ZOOM, dx: (W - cw) / 2 - CARD_ZOOM * b.x, dy: (H - b.h * CARD_ZOOM) / 2 - CARD_ZOOM * b.y };
    });
    // Soft round shapes behind each part, so the board is not plain when the camera moves.
    const blobs: { b: Box; color: string; t: number }[] = [];
    board.areas.forEach((a, gi) => {
        blobs.push({ b: { x: a.x - 6, y: a.y - 4, w: 16, h: 12 }, color: theme.soft, t: 25 });
        blobs.push({ b: { x: a.x + a.w * 0.55, y: a.y + a.h - 5, w: 20, h: 14 }, color: gi % 2 ? theme.highlight : theme.accent, t: 86 });
        blobs.push({ b: { x: a.x + a.w - 4, y: a.y - 7, w: 11, h: 9 }, color: theme.dark, t: 90 });
    });
    const centers = board.cards.map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }));
    // The slide number each card has (the slide where the camera is on it).
    const slideNo: number[] = [];
    stops.forEach((st, i) => {
        if ('card' in st) slideNo[st.card] = i + 1;
    });
    // Cards seen in a view or the one before or after (so they fly in and out whole); the rest are drawn as blank cards.
    const nearOf = (i: number) => {
        const near = [cams[i - 1], cams[i], cams[i + 1]].filter(Boolean) as Cam[];
        return new Set(slides.map((_, j) => j).filter((j) => near.some((c) => onScreen(c, board.cards[j]))));
    };
    // One photo of the topic behind everything, like the land the class travels through: it is bigger than the slide
    // and drifts more slowly than the cards (so it feels far away), across the photo from the first slide to the
    // last, and it widens a little when the camera zooms out to a part.
    const photo = photos[0] || null;
    const aspect = photo ? Math.max(0.3, (photo.ref.width || 4) / (photo.ref.height || 3)) : 1;
    const centersOf = cams.map((c) => ({ x: (W / 2 - c.dx) / c.s, y: (H / 2 - c.dy) / c.s }));
    const span = (vals: number[]) => {
        const lo = Math.min(...vals);
        const hi = Math.max(...vals);
        return (v: number) => (hi - lo > 0.01 ? (v - lo) / (hi - lo) : 0.5);
    };
    const ux = span(centersOf.map((c) => c.x));
    const uy = span(centersOf.map((c) => c.y));
    const bgs: Box[] = cams.map((c, i) => {
        const z = 0.78 + 0.22 * Math.min(1, c.s / CARD_ZOOM);
        const dw = Math.max(W * 1.7, H * 1.7 * aspect) * z;
        const dh = dw / aspect;
        return { x: -ux(centersOf[i].x) * (dw - W), y: -uy(centersOf[i].y) * (dh - H), w: dw, h: dh };
    });
    const photoCredit = photo ? credit(photo.ref, language) : '';
    // Dots along the trail from card to card (a route on the land), when there is a photo.
    const dots: { x: number; y: number }[] = [];
    for (let j = 0; j + 1 < centers.length; j++) {
        const a = centers[j];
        const b = centers[j + 1];
        const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 1.3));
        for (let q = 0; q < n; q++) dots.push({ x: a.x + ((b.x - a.x) * q) / n, y: a.y + ((b.y - a.y) * q) / n });
    }
    const view = (cam: Cam, full: Set<number>, primary: number, bg: Box) => {
        const slide = pptx.addSlide();
        slide.background = { color: boardColor };
        const at = (b: Box) => ({ x: inch(cam.s * b.x + cam.dx), y: inch(cam.s * b.y + cam.dy), w: inch(cam.s * b.w), h: inch(cam.s * b.h) });
        if (photo) {
            slide.addImage({ data: photo.data, x: bg.x, y: bg.y, w: bg.w, h: bg.h, objectName: '!!bg' });
            const r = 0.21;
            dots.forEach((d, di) => {
                slide.addShape('ellipse', {
                    ...at({ x: d.x - r, y: d.y - r, w: 2 * r, h: 2 * r }),
                    fill: { color: 'FFFFFF' },
                    line: { color: theme.dark, width: Math.max(0.25, 2 * cam.s) },
                    objectName: '!!dot' + di,
                });
            });
        } else {
            blobs.forEach((bl, bi) => {
                slide.addShape('ellipse', { ...at(bl.b), fill: { color: bl.color, transparency: bl.t }, line: { color: bl.color, width: 0, transparency: 100 }, objectName: '!!blob' + bi });
            });
            // The trail from card to card, under the cards.
            for (let j = 0; j + 1 < centers.length; j++) {
                const a = centers[j];
                const b = centers[j + 1];
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                const t = 0.3;
                const box = at({ x: (a.x + b.x) / 2 - len / 2, y: (a.y + b.y) / 2 - t / 2, w: len, h: t });
                slide.addShape('rect', { ...box, rotate: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, fill: { color: theme.dark, transparency: 20 }, line: { color: theme.dark, width: 0, transparency: 100 }, objectName: '!!trail' + j });
            }
        }
        board.labels.forEach((lb, gi) => {
            if (!lb) return;
            const text = groups[gi].label;
            const pt = Math.min(96, ((lb.w - 1.6) * 144) / Math.max(1, text.length));
            slide.addText(text, {
                ...at(lb),
                shape: 'roundRect' as PptxGenJS.SHAPE_NAME,
                rectRadius: (lb.h / 2) * cam.s,
                fill: { color: theme.dark },
                color: 'FFFFFF',
                bold: true,
                fontFace: FONT,
                fontSize: pt * cam.s,
                align: 'center',
                valign: 'middle',
                margin: 0,
                fit: 'shrink',
                objectName: '!!label' + gi,
            });
        });
        slides.forEach((s, j) => {
            const b = board.cards[j];
            if (full.has(j)) {
                draw(cardOnBoard(slide, cam, b, j, j === primary, cardColor(s), slideNo[j]), s);
            } else {
                const c = cardColor(s);
                slide.addShape('rect', { ...at(b), fill: { color: c }, line: { color: c, width: 0 }, objectName: '!!card' + j });
            }
        });
        if (photoCredit) {
            slide.addText(photoCredit, { x: 0.25, y: H - 0.27, w: W - 0.5, h: 0.24, fontFace: FONT, fontSize: 8, color: 'FFFFFF', align: 'right', valign: 'middle', margin: 0, shadow: { type: 'outer', color: '000000', opacity: 0.8, blur: 2, offset: 1, angle: 45 }, objectName: '!!bgcredit' });
        }
        return slide;
    };
    stops.forEach((st, i) => {
        const slide = view(cams[i], nearOf(i), 'card' in st ? st.card : -1, bgs[i]);
        if ('overview' in st) {
            const g = groups[st.overview];
            slide.addNotes(g.label + ' — ' + g.cards.length + (language === 'Filipino' ? ' na slide.' : ' slides.'));
        }
        // Only for previews: the in-between views that Morph shows while it moves the camera to the next slide.
        if (tween > 0 && i + 1 < stops.length) {
            const a = cams[i];
            const b = cams[i + 1];
            const both = new Set(Array.from(nearOf(i)).filter((j) => nearOf(i + 1).has(j)));
            for (let f = 1; f <= tween; f++) {
                const x = f / (tween + 1);
                const t = x * x * (3 - 2 * x);
                const p = bgs[i];
                const q = bgs[i + 1];
                const lerp = (u: number, v: number) => u + (v - u) * t;
                view({ s: lerp(a.s, b.s), dx: lerp(a.dx, b.dx), dy: lerp(a.dy, b.dy) }, both, -1, { x: lerp(p.x, q.x), y: lerp(p.y, q.y), w: lerp(p.w, q.w), h: lerp(p.h, q.h) });
            }
        }
    });
}

/** The .pptx of session k (null when the session has no slides yet). `pics` holds the image data of the pictures. */
export async function buildDeck(d: PlanData, k: number, pics: Record<string, string>, style: DeckStyle = 'journey'): Promise<PptxGenJS | null> {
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
    const theme = themeById(first ? first.theme : decks[k - 1] ? (decks[k - 1] as { theme: string }).theme : 'classic');
    const footer = d.frame.lessonTitle + ' · ' + (d.form.language === 'Filipino' ? 'Sesyon ' : 'Session ') + k;
    const dk = decks[k - 1];
    const boardPics = ((dk && dk.boardPictures) || []).filter((p) => !!pics[p.id]);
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
    const draw = (slide: Slide, s: ComposedSlide) => {
        if (s.layout === 'title') titleSlide(slide, theme, s, pics, lang);
        else if (s.layout === 'divider') dividerSlide(slide, theme, s);
        else if (s.layout === 'table' || s.layout === 'matching') tableSlide(slide, theme, s, footer);
        else if (s.items) itemsSlide(slide, theme, s, footer, lang);
        else lessonSlide(slide, theme, s, footer, pics, lang);
    };
    if (style === 'classic') slides.forEach((s) => draw(pptx.addSlide(), s));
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
export async function deckFile(d: PlanData, k: number, pics: Record<string, string>, style: DeckStyle = 'journey'): Promise<ArrayBuffer | null> {
    const pptx = await buildDeck(d, k, pics, style);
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
export async function downloadDeck(d: PlanData, k: number, pics: Record<string, string>): Promise<number> {
    const data = await deckFile(d, k, pics);
    if (!data) return 0;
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
