// Builds the PowerPoint (.pptx) of one session in the browser from composeDeck (no AI, nothing sent anywhere).
import JSZip from 'jszip';
import type PptxGenJS from 'pptxgenjs';
import type { PictureRef, PlanData } from '../types';
import { composeDeck, themeById } from './slides';
import type { ComposedSlide, SlideTheme } from './slides';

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
function frame(pptx: PptxGenJS, theme: SlideTheme, s: ComposedSlide, footer: string): Slide {
    const slide = pptx.addSlide();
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

function lessonSlide(pptx: PptxGenJS, theme: SlideTheme, s: ComposedSlide, footer: string, pics: Record<string, string>, language: string) {
    const pic = s.picture && pics[s.picture.id] ? s.picture : null;
    const data = pic ? pics[pic.id] : '';
    let layout = s.layout;
    if (layout === 'picture' && !pic) layout = 'bullets';
    const slide = frame(pptx, theme, s, footer);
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

function titleSlide(pptx: PptxGenJS, theme: SlideTheme, s: ComposedSlide, pics: Record<string, string>, language: string) {
    const slide = pptx.addSlide();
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

function dividerSlide(pptx: PptxGenJS, theme: SlideTheme, s: ComposedSlide) {
    const slide = pptx.addSlide();
    slide.background = { color: theme.dark };
    slide.addText(s.title, { x: 0.8, y: 2.4, w: W - 1.6, h: 1.4, fontFace: FONT, fontSize: 48, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, objectName: M.title });
    if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.8, y: 3.9, w: W - 1.6, h: 0.8, fontFace: FONT, fontSize: 24, color: 'FDE68A', align: 'center', valign: 'top', margin: 0, objectName: M.subtitle });
}

function tableSlide(pptx: PptxGenJS, theme: SlideTheme, s: ComposedSlide, footer: string) {
    const slide = frame(pptx, theme, s, footer);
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
        const rowsPt = [t.headers, ...t.rows].reduce((sum, r) => sum + Math.max(...r.map((c, j) => Math.ceil(Math.max(1, c.length) / perLine[j] || 1))) * fs * 1.2 + 9, 0);
        if (rowsPt <= avail) break;
    }
    const head: PptxGenJS.TableCell[] = t.headers.map((h) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: theme.accent }, fontSize: fs } }));
    const body: PptxGenJS.TableCell[][] = t.rows.map((r, i) =>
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
function itemsSlide(pptx: PptxGenJS, theme: SlideTheme, s: ComposedSlide, footer: string, language: string) {
    const slide = frame(pptx, theme, s, footer);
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

/** The .pptx of session k (null when the session has no slides yet). `pics` holds the image data of the pictures. */
export async function buildDeck(d: PlanData, k: number, pics: Record<string, string>): Promise<PptxGenJS | null> {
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
    const lang = d.form.language;
    slides.forEach((s) => {
        if (s.layout === 'title') titleSlide(pptx, theme, s, pics, lang);
        else if (s.layout === 'divider') dividerSlide(pptx, theme, s);
        else if (s.layout === 'table' || s.layout === 'matching') tableSlide(pptx, theme, s, footer);
        else if (s.items) itemsSlide(pptx, theme, s, footer, lang);
        else lessonSlide(pptx, theme, s, footer, pics, lang);
    });
    return pptx;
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
const MORPH =
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
    '<mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">' +
    '<p:transition spd="slow" p14:dur="1000"><p159:morph option="byObject"/></p:transition>' +
    '</mc:Choice>' +
    '<mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback>' +
    '</mc:AlternateContent>';

/**
 * Slide transitions (Morph) and entrance animations: new text and pictures come in one after another, lists line by
 * line rising gently into place, starting by themselves after the slide appears (no extra clicks). Objects that Morph
 * carries over from the slide before are not animated again. Teachers can change all of it in PowerPoint.
 */
export function animateSlideXml(xml: string): string {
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
    const add = MORPH + timing;
    const at = xml.indexOf('</p:clrMapOvr>');
    if (at >= 0) return xml.slice(0, at + 14) + add + xml.slice(at + 14);
    return xml.replace('</p:sld>', add + '</p:sld>');
}

/** The finished .pptx of session k (with transitions and animations), or null when it has no slides yet. */
export async function deckFile(d: PlanData, k: number, pics: Record<string, string>): Promise<ArrayBuffer | null> {
    const pptx = await buildDeck(d, k, pics);
    if (!pptx) return null;
    const data = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
    try {
        const zip = await JSZip.loadAsync(data);
        const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
        for (const n of names) {
            const xml = await zip.file(n)!.async('string');
            zip.file(n, animateSlideXml(xml));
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
    return (composeDeck(d, k) || []).length;
}

/** Ids of all pictures a session's PowerPoint uses (to read them from the device's picture store). */
export function deckPictureIds(d: PlanData, k: number): string[] {
    const ids = new Set<string>();
    (composeDeck(d, k) || []).forEach((s) => {
        if (s.picture) ids.add(s.picture.id);
    });
    return Array.from(ids);
}
