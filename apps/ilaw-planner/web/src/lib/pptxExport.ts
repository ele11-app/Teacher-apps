// Builds the PowerPoint (.pptx) of one session in the browser from composeDeck (no AI, nothing sent anywhere).
import { footerText } from './tidyPlan';
import { mathDeep, mathLinear } from './mathText';
import { drawSlidesMath } from './mathDraw';
import { hasDrawnMath } from './mathTex';
import JSZip from 'jszip';
import type PptxGenJS from 'pptxgenjs';
import type { PictureRef, PlanData } from '../types';
import { modelOf } from './structures';
import type { Model } from './structures';
import { clicksOf, composeDeck, deckSlideCount, deckStops, framesOf, themeById } from './slides';
import type { Demo, DemoPoint } from './slides';
import { pointFrac } from './diagram';
import { brightOf, photoMainColor, themeFromColor } from './palette';
import { designOf } from './designs';
import type { DesignId } from './designs';
import { saveDeck } from './deckLibrary';
import { lessonArt } from './lessonArt';
import type { LessonArt } from './lessonArt';
import { subjectOf } from './library';
import { termOf } from './bowWeek';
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
/**
 * journey: the lesson's slides are cards on one big board, and PowerPoint's Morph moves the camera from card to card
 * (zooming out to each part of the lesson first). classic: ordinary slides.
 */
export type DeckStyle = 'journey' | 'classic' | 'clicks';

/** Slides whose steps happen inside one slide, a click each (style 'clicks'), not on a new slide for every step. */
let CLICKS = false;
/** The colors of latitude and longitude, the same in the texts, on the sides of the map and in its lines. */
const LAT_COLOR = '0B5CAD';
const LON_COLOR = 'B3460B';
const POINT_COLOR = 'C4161C';
const BORDER_COLOR = '5B2A86';
const INSIDE_COLOR = '1F6B43';
/** A text with its coordinates in the colors of their lines. */
function tint(t: string): string | TextRun[] {
    if (!CLICKS || !/\d\s?°\s?[NSEW]/.test(t)) return t;
    return t.split(/(\d+(?:\.\d+)?\s?°\s?[NS]|\d+(?:\.\d+)?\s?°\s?[EW])/).filter(Boolean).map((x) => ({ text: x, options: /°\s?[NS]$/.test(x) ? { color: LAT_COLOR, bold: true } : /°\s?[EW]$/.test(x) ? { color: LON_COLOR, bold: true } : {} }));
}
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const H = 7.5;
const FONT = 'Calibri';
const GRAY = '64748B';

type Slide = PptxGenJS.Slide;
type TextRun = PptxGenJS.TextProps;

/** Extra lines a drawn formula needs: a fraction, a sum with limits, a fraction in a fraction, the rows of a matrix. */
function tall(t: string): number {
    if (!hasDrawnMath(t)) return 0;
    if (/\\begin/.test(t)) return Math.max(1, (t.match(/\\\\/g) || []).length * 1.05);
    if (/\{[^{}]*\{[^{}]*\}\s*\/|frac\{[^{}]*\\[dt]?frac|\\(?:sum|prod)\s*_/.test(t)) return 1.6;
    return /\}\s*\/\s*\{|\\[dt]?frac|\\int|\\[dt]?binom/.test(t) ? 1 : 0.15;
}

/** Largest font size (pt) at which the paragraphs fit the box (estimated: wrapped lines x line height). */
function fitSize(paras: string[], wIn: number, hIn: number, max: number, min: number, spaceAfter = 8): number {
    for (let fs = max; fs > min; fs -= 2) {
        const perLine = Math.max(8, Math.floor((wIn * 72 - 24) / (fs * 0.53)));
        let pt = 0;
        paras.forEach((p) => {
            const words = mathLinear(p).split(/\s+/);
            let lines = 1 + tall(p);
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
    return (pic.diagram ? 'Diagram: ' : fil ? 'Larawan: ' : 'Photo: ') + [pic.creator, pic.license, via].filter(Boolean).join(', ');
}

const INK = '111827';
const LIGHT = 'F3F4F6';
const LINE = 'E5E7EB';

/** A real photo (cropped to fill its box) or a drawing (kept whole, on white). */
function isPhoto(pic: PictureRef): boolean {
    return !pic.diagram && pic.source !== 'diagram' && pic.source !== 'teacher';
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


// ---------- Designs (skins) ----------
// Each design draws the same slides its own way: the page, the little ornament by the title, the title band, the
// cards, the list markers, the photo frames, the button, the cover and the dividers. Everything else (the layouts,
// the animations, the simulations, the measured titles, the answers' order) is shared.

/** The designs' artwork (paper, tape, clips, leaves...), as data URLs, for the design being drawn. */
let ART: Record<string, string> = {};
/** The artwork files of each design (in public/designs/art). */
export const DESIGN_ART: Record<DesignId, string[]> = {
    editorial: [],
    geometric: [],
    vintage: ['parchment.jpg', 'maroon.jpg', 'torn-parchment.png', 'torn-beige.png'],
    papercraft: ['paper-hills.png'],
    scrapbook: ['kraft.jpg', 'torn-white.png', 'torn-grey.png', 'torn-strip.png', 'tape.png', 'clip.png', 'leaf-green.png', 'leaf-gold.png'],
    notebook: ['halftone.jpg', 'notebook.png', 'grid.png', 'paperclip.png'],
};
/** Marks a picture to be shown in black and white (the finished file gets PowerPoint's grayscale effect). */
const GRAY_PIC = 'ilaw-gray';

/** Marks a design's decoration (paper, tape, clips...): a card on the move shows its photos but not these. */
const ART_PIC = 'ilaw-art';

/** Pictures decoded (in the app only), so a slide's picture layer can be drawn on a canvas. */
const PIC_IMG = new Map<string, HTMLImageElement>();
/** Decodes pictures (data URLs) for flatSlide; in the app only. */
export async function decodePictures(urls: string[]): Promise<void> {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return;
    await Promise.all(
        Array.from(new Set(urls.filter((u) => typeof u === 'string' && u.startsWith('data:image/'))))
            .filter((u) => !PIC_IMG.has(u))
            .map(
                (url) =>
                    new Promise<void>((res) => {
                        const im = new Image();
                        im.onload = () => {
                            PIC_IMG.set(url, im);
                            res();
                        };
                        im.onerror = () => res();
                        im.src = url;
                    }),
            ),
    );
}

type Box = { x: number; y: number; w: number; h: number };
type SlideObjects = { _slideObjects: { options?: Record<string, unknown> }[] };

/** The box around a box turned by rot degrees (about its middle). */
function turnedBox(x: number, y: number, w: number, h: number, rot = 0): Box {
    if (!rot) return { x, y, w, h };
    const a = (rot * Math.PI) / 180;
    const bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a));
    const bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
    return { x: x + w / 2 - bw / 2, y: y + h / 2 - bh / 2, w: bw, h: bh };
}
/** Whether two boxes overlap by more than a sliver (a text box's edge is not ink). */
const overlaps = (a: Box, b: Box, t = 0.1) => a.x + t < b.x + b.w && b.x + t < a.x + a.w && a.y + t < b.y + b.h && b.y + t < a.y + a.h;
/** Where a drawing call puts its box (on the card), from its options (a cropped picture: its crop area). */
function boxOf(o: Record<string, unknown> | undefined): Box | null {
    if (!o) return null;
    const sz = o.sizing as { w?: number; h?: number } | undefined;
    const x = typeof o.x === 'number' ? o.x : o.x === undefined ? 0 : NaN;
    const y = typeof o.y === 'number' ? o.y : o.y === undefined ? 0 : NaN;
    const w = sz && typeof sz.w === 'number' ? sz.w : typeof o.w === 'number' ? o.w : o.w === undefined ? W : NaN;
    const h = sz && typeof sz.h === 'number' ? sz.h : typeof o.h === 'number' ? o.h : o.h === undefined ? H : NaN;
    if ([x, y, w, h].some((v) => !Number.isFinite(v))) return null;
    return turnedBox(x, y, w, h, typeof o.rotate === 'number' ? o.rotate : 0);
}

/** One thing drawn into a slide's picture layer: a picture, a plain shape, or a painting (e.g. cut paper). */
type FlatPiece =
    | { kind: 'img'; o: Record<string, unknown> }
    | { kind: 'shape'; shape: 'rect' | 'roundRect' | 'ellipse'; o: Record<string, unknown> }
    | { kind: 'paint'; key: string; paint: (g: CanvasRenderingContext2D, D: number) => void };

const FLAT_DPI = 100;
const FLAT_OK = new Set(['data', 'x', 'y', 'w', 'h', 'sizing', 'rounding', 'rotate', 'altText', 'objectName', 'flipH', 'flipV']);
const SHAPE_OK = new Set(['x', 'y', 'w', 'h', 'fill', 'line', 'shadow', 'rectRadius', 'rotate', 'objectName', 'flipH', 'flipV']);
/** Pictures that are the same layer every time (cached by what is in them). */
const FLAT_CACHE = new Map<string, string>();
const PIC_IDS = new Map<string, number>();
const picId = (d: string) => {
    let n = PIC_IDS.get(d);
    if (n === undefined) PIC_IDS.set(d, (n = PIC_IDS.size));
    return n;
};
const rgba = (hex: string, a: number) => {
    const n = parseInt((hex || '000000').replace('#', '').slice(0, 6), 16) || 0;
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
};
/** Whether a drawing call can go into the picture layer (and how). */
function flatPiece(kind: 'img' | 'shape', shape: string, o: Record<string, unknown>, live: boolean): FlatPiece | null {
    if (typeof document === 'undefined') return null;
    const name = String(o.objectName || '');
    if (name === ANIM_LINES || name === ANIM_SHAPE) return null;
    if (kind === 'img') {
        // A slide with a simulation keeps its pictures (the simulation moves them); only its decorations go in.
        if (live && o.altText !== ART_PIC) return null;
        if (!PIC_IMG.get(String(o.data || ''))) return null;
        if (Object.keys(o).some((k) => !FLAT_OK.has(k))) return null;
        const sz = o.sizing as { type?: string } | undefined;
        if (sz && sz.type !== 'cover') return null;
        return { kind: 'img', o };
    }
    if (live) return null;
    if (shape !== 'rect' && shape !== 'roundRect' && shape !== 'ellipse') return null;
    if (Object.keys(o).some((k) => !SHAPE_OK.has(k))) return null;
    const fill = o.fill as Record<string, unknown> | undefined;
    if (fill && Object.keys(fill).some((k) => k !== 'color' && k !== 'transparency' && !(k === 'type' && fill.type === 'solid'))) return null;
    const line = o.line as Record<string, unknown> | undefined;
    if (line && Object.keys(line).some((k) => k !== 'color' && k !== 'width' && !(k === 'type' && line.type === 'none'))) return null;
    const sh = o.shadow as Record<string, unknown> | undefined;
    if (sh && sh.type !== 'outer') return null;
    return { kind: 'shape', shape, o };
}

/** Paints one piece on the layer's canvas (inches → pixels). */
function paintPiece(g: CanvasRenderingContext2D, p: FlatPiece, D: number) {
    if (p.kind === 'paint') {
        g.save();
        g.scale(D, D);
        p.paint(g, D);
        g.restore();
        return;
    }
    const o = p.o;
    const b = boxOf({ ...o, rotate: 0 })!;
    const rot = typeof o.rotate === 'number' ? o.rotate : 0;
    g.save();
    g.translate((b.x + b.w / 2) * D, (b.y + b.h / 2) * D);
    if (rot) g.rotate((rot * Math.PI) / 180);
    g.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
    const w = b.w * D;
    const h = b.h * D;
    if (p.kind === 'img') {
        const img = PIC_IMG.get(String(o.data))!;
        const iw = img.naturalWidth;
        const ih = img.naturalHeight;
        let sx = 0, sy = 0, sw = iw, sh = ih;
        if (o.sizing) {
            const r = w / h;
            if (iw / ih > r) { sw = ih * r; sx = (iw - sw) / 2; } else { sh = iw / r; sy = (ih - sh) / 2; }
        }
        if (o.rounding) {
            g.beginPath();
            g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
            g.clip();
        }
        if (o.altText === GRAY_PIC) g.filter = 'grayscale(1)';
        g.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
        g.restore();
        return;
    }
    const path = () => {
        g.beginPath();
        if (p.shape === 'ellipse') g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        else {
            const r = p.shape === 'roundRect' ? Math.min(((typeof o.rectRadius === 'number' ? o.rectRadius : 0.1) as number) * D, w / 2, h / 2) : 0;
            g.moveTo(-w / 2 + r, -h / 2);
            g.arcTo(w / 2, -h / 2, w / 2, h / 2, r);
            g.arcTo(w / 2, h / 2, -w / 2, h / 2, r);
            g.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r);
            g.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r);
            g.closePath();
        }
    };
    const fill = o.fill as { color?: string; transparency?: number } | undefined;
    const line = o.line as { color?: string; width?: number; type?: string } | undefined;
    const sh = o.shadow as { color?: string; opacity?: number; blur?: number; offset?: number; angle?: number } | undefined;
    if (fill && fill.color) {
        if (sh) {
            const a = ((sh.angle ?? 90) * Math.PI) / 180;
            const off = ((sh.offset ?? 2) / 72) * D;
            g.shadowColor = rgba(sh.color || '000000', sh.opacity ?? 0.3);
            g.shadowBlur = ((sh.blur ?? 4) / 72) * D;
            g.shadowOffsetX = Math.cos(a) * off;
            g.shadowOffsetY = Math.sin(a) * off;
        }
        g.fillStyle = rgba(fill.color, 1 - (fill.transparency || 0) / 100);
        path();
        g.fill();
        g.shadowColor = 'transparent';
    }
    if (line && line.type !== 'none' && line.color && (line.width ?? 1) > 0) {
        g.strokeStyle = rgba(line.color, 1);
        g.lineWidth = ((line.width ?? 1) / 72) * D;
        path();
        g.stroke();
    }
    g.restore();
}

/**
 * The slide (or card) as it is drawn, with its picture layer flattened: the page, panels, frames, photos and the
 * design's decorations (everything that is not text and that nothing drawn before it would have covered) are painted
 * into ONE picture at the bottom of the slide; text and everything else stay as they are, on top. A card then flies
 * as one piece (photos glued to it), and every slide has a picture or two, not ten: PowerPoint on phones cannot open
 * decks with many pictures on every slide. Outside the app (no canvas) everything is drawn as it is.
 */
function flatSlide(target: Slide, live: boolean): Slide & { __flush: () => void; __paint: (box: Box, key: string, paint: (g: CanvasRenderingContext2D, D: number) => void) => boolean } {
    const t = target as unknown as { __real?: SlideObjects; __primary?: boolean } & SlideObjects;
    // A card waiting off the screen is only ever seen small: its picture layer is drawn at half the detail.
    const dpi = t.__primary === false ? FLAT_DPI / 2 : FLAT_DPI;
    const real = t.__real || t;
    const objs = real && Array.isArray(real._slideObjects) ? real._slideObjects : null;
    let slot = objs ? objs.length : 0;
    let bg = '';
    const pieces: FlatPiece[] = [];
    const kept: (Box | null)[] = [];
    const on = !!objs && typeof document !== 'undefined';
    const take = (p: FlatPiece | null, box: Box | null) => {
        if (!on || !p || !box) return false;
        if (kept.some((b) => !b || overlaps(b, box))) return false;
        pieces.push(p);
        return true;
    };
    const flat = {
        set background(b: { color: string }) {
            bg = (b && b.color) || bg;
            (target as unknown as { background: unknown }).background = b;
            // On a board the card's own sheet is drawn now: the picture layer goes right above it.
            if (objs && t.__real) slot = objs.length;
        },
        set slideNumber(o: Record<string, unknown>) {
            kept.push(boxOf(o));
            (target as unknown as { slideNumber: unknown }).slideNumber = o;
        },
        addShape(shape: PptxGenJS.SHAPE_NAME, o: Record<string, unknown>) {
            if (!take(flatPiece('shape', String(shape), o || {}, live), boxOf(o))) {
                kept.push(boxOf(o));
                target.addShape(shape, o as PptxGenJS.ShapeProps);
            }
            return flat;
        },
        addImage(o: Record<string, unknown>) {
            if (!take(flatPiece('img', '', o || {}, live), boxOf(o))) {
                kept.push(boxOf(o));
                target.addImage(o as PptxGenJS.ImageProps);
            }
            return flat;
        },
        addText(text: unknown, o: Record<string, unknown>) {
            kept.push(boxOf(o));
            target.addText(text as string, o as PptxGenJS.TextPropsOptions);
            return flat;
        },
        addTable(rows: unknown, o: Record<string, unknown>) {
            kept.push(null);
            target.addTable(rows as PptxGenJS.TableRow[], o as PptxGenJS.TableProps);
            return flat;
        },
        addNotes(n: string) {
            target.addNotes(n);
            return flat;
        },
        __paint(box: Box, key: string, paint: (g: CanvasRenderingContext2D, D: number) => void) {
            return take({ kind: 'paint', key, paint }, box);
        },
        __flush() {
            if (!on || !pieces.length) return;
            // One piece alone stays as it is (a picture is shared by every slide that shows it).
            if (pieces.length === 1 && pieces[0].kind !== 'paint') {
                const p = pieces[0];
                const before = objs!.length;
                if (p.kind === 'img') target.addImage(p.o as PptxGenJS.ImageProps);
                else target.addShape(p.shape as PptxGenJS.SHAPE_NAME, p.o as PptxGenJS.ShapeProps);
                objs!.splice(slot, 0, ...objs!.splice(before));
                return;
            }
            const key = dpi + (bg || '-') + JSON.stringify(pieces.map((p) => (p.kind === 'paint' ? p.key : { ...p, o: { ...p.o, data: p.kind === 'img' ? picId(String(p.o.data)) : undefined } })));
            let data = FLAT_CACHE.get(key) || '';
            if (!data) {
                try {
                    const c = document.createElement('canvas');
                    c.width = Math.round(W * dpi);
                    c.height = Math.round(H * dpi);
                    const g = c.getContext('2d');
                    if (!g) throw new Error('canvas');
                    g.imageSmoothingQuality = 'high';
                    if (bg) {
                        g.fillStyle = '#' + bg;
                        g.fillRect(0, 0, c.width, c.height);
                    }
                    pieces.forEach((p) => paintPiece(g, p, dpi));
                    data = bg ? c.toDataURL('image/jpeg', 0.8) : c.toDataURL('image/png');
                    FLAT_CACHE.set(key, data);
                } catch {
                    data = '';
                }
            }
            const before = objs!.length;
            if (data) target.addImage({ data, x: 0, y: 0, w: W, h: H, altText: ART_PIC });
            else pieces.forEach((p) => (p.kind === 'img' ? target.addImage(p.o as PptxGenJS.ImageProps) : p.kind === 'shape' ? target.addShape(p.shape as PptxGenJS.SHAPE_NAME, p.o as PptxGenJS.ShapeProps) : null));
            objs!.splice(slot, 0, ...objs!.splice(before));
        },
    };
    return flat as unknown as Slide & { __flush: () => void; __paint: (box: Box, key: string, paint: (g: CanvasRenderingContext2D, D: number) => void) => boolean };
}

/**
 * A painting (cut paper and the like) into the slide's picture layer; where it cannot be painted (outside the app, or
 * something drawn before it would cover it), `fallback` draws it with shapes.
 */
function painted(slide: Slide, box: Box, key: string, paint: (g: CanvasRenderingContext2D, D: number) => void, fallback: () => void) {
    const f = slide as unknown as { __paint?: (box: Box, key: string, paint: (g: CanvasRenderingContext2D, D: number) => void) => boolean };
    if (!f.__paint || !f.__paint(box, key, paint)) fallback();
}

/** Draws a design's decoration (paper, leaves, torn edges...); the picture layer takes it in (flatSlide). */
function art(slide: Slide, name: string, x: number, y: number, w: number, h: number, extra: Partial<PptxGenJS.ImageProps> = {}) {
    const data = ART[name];
    if (!data) return false;
    slide.addImage({ data, x, y, w, h, altText: ART_PIC, ...extra });
    return true;
}

/**
 * A right triangle (a standard shape every PowerPoint shows, unlike custom shapes): corner = where its right angle is
 * (bl, br, tl, tr).
 */
function rtri(slide: Slide, x: number, y: number, w: number, h: number, color: string, corner: 'bl' | 'br' | 'tl' | 'tr', extra: Record<string, unknown> = {}) {
    slide.addShape('rtTriangle', { x, y, w, h, fill: { color }, line: { type: 'none' }, flipH: corner === 'br' || corner === 'tr', flipV: corner === 'tl' || corner === 'tr', ...extra } as PptxGenJS.ShapeProps);
}
/** A thick straight band from (x1, y1) to (x2, y2) (a line with flat ends). */
function band(slide: Slide, x1: number, y1: number, x2: number, y2: number, color: string, pt: number) {
    slide.addShape('line', { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), flipH: x2 < x1 !== y2 < y1, line: { color, width: pt } } as PptxGenJS.ShapeProps);
}

interface Skin {
    id: DesignId;
    /** Title font, its width against Arial Black's (for measuring), and whether titles are in capitals. */
    head: string;
    headScale: number;
    upper: boolean;
    italic?: boolean;
    /** The colors of the design (from the lesson's photo, or the design's own). */
    theme: (t: SlideTheme) => SlideTheme;
    /** The page of a content slide. */
    page: (slide: Slide, t: SlideTheme) => void;
    /** A paper sheet behind the text column (designs whose page is too busy to read text on), or nothing. */
    sheet?: (slide: Slide, t: SlideTheme, x: number, y: number, w: number, h: number) => void;
    /** The title area of a content slide: the part's label, the ornament and the title. */
    title?: (slide: Slide, t: SlideTheme, s: ComposedSlide, left: number, right: number) => void;
    /** The little ornament (five dots and a line in Editorial). */
    ornament: (slide: Slide, t: SlideTheme, x: number, y: number, line: number) => void;
    /** The bottom band with the lesson's name and the slide number. */
    band: (slide: Slide, t: SlideTheme, footer: string) => void;
    /** A card that holds a question, an answer, a term... */
    card: (slide: Slide, t: SlideTheme, x: number, y: number, w: number, h: number) => void;
    /** A soft panel behind a big idea (the bold slide). */
    panel: (slide: Slide, t: SlideTheme, x: number, y: number, w: number, h: number) => void;
    /** A list marker: a chevron or a number. */
    marker: (slide: Slide, t: SlideTheme, x: number, y: number, sq: number, label: string, hidden: boolean) => void;
    /** A badge (the "?" of a question). */
    badge: (slide: Slide, t: SlideTheme, x: number, y: number, d: number, label: string) => void;
    photo: (slide: Slide, t: SlideTheme, pic: PictureRef, data: string, x: number, y: number, w: number, h: number, language: string) => void;
    round: (slide: Slide, t: SlideTheme, pic: PictureRef, data: string, cx: number, cy: number, d: number) => void;
    button: (slide: Slide, t: SlideTheme, x: number, y: number, d: number) => void;
    /** The cover; false = the shared cover. */
    cover?: (slide: Slide, t: SlideTheme, s: ComposedSlide, pics: Record<string, string>, language: string, extra: PictureRef | null) => void;
    /** The color of titles on the page. */
    titleColor: (t: SlideTheme) => string;
    /** Body text color on the page and in cards. */
    ink: string;
}

const shadow = (o = 0.22, blur = 10, off = 3) => ({ type: 'outer' as const, color: '000000', opacity: o, blur, offset: off, angle: 90 });

function chevronMarker(slide: Slide, t: SlideTheme, x: number, y: number, sq: number, label: string, hidden: boolean, color = t.accent, text = 'FFFFFF', round = false, radius = 0.18) {
    const tr = hidden ? 100 : 0;
    // A circle takes no corner rounding (PowerPoint on phones refuses a circle that has one).
    if (round) slide.addShape('ellipse', { x, y, w: sq, h: sq, fill: { color, transparency: tr }, line: { type: 'none' } });
    else slide.addShape('roundRect', { x, y, w: sq, h: sq, rectRadius: sq * radius, fill: { color, transparency: tr }, line: { type: 'none' } });
    slide.addText(label, { x, y: label === '›' ? y - sq * 0.08 : y, w: sq, h: sq, fontFace: label === '›' || label === '✓' ? FONT : SK.head, fontSize: label === '›' ? sq * 58 : label === '✓' ? sq * 40 : sq * 34, bold: true, color: text, transparency: tr, align: 'center', valign: 'middle', margin: 0 });
}

const EDITORIAL: Skin = {
    id: 'editorial',
    head: 'Arial Black',
    headScale: 1,
    upper: false,
    theme: (t) => t,
    page: (slide, t) => {
        slide.background = { color: t.bg };
    },
    ornament: (slide, t, x, y, line) => dots(slide, x, y, t.accent, 0.11, line),
    band: (slide, t, footer) => {
        slide.addShape('rect', { x: 0, y: H - 0.55, w: W, h: 0.55, fill: { color: t.soft }, line: { color: t.soft, width: 0 }, objectName: M.strip });
        slide.addText(footer, { x: 0.6, y: H - 0.55, w: W * 0.55, h: 0.55, fontFace: FONT, fontSize: 10, color: t.accent, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
        dots(slide, W - 2.6, H - 0.32, 'FFFFFF', 0.08);
        slide.slideNumber = { x: W - 1.2, y: H - 0.47, w: 0.6, h: 0.4, fontFace: FONT, fontSize: 11, color: t.accent, bold: true, align: 'right' };
    },
    card: (slide, _t, x, y, w, h) => {
        slide.addShape('roundRect', { x, y, w, h, rectRadius: 0.13, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, shadow: shadow(0.18, 10, 3), objectName: M.panel });
    },
    panel: (slide, t, x, y, w, h) => {
        slide.addShape('rect', { x, y, w, h, fill: { color: t.soft }, line: { color: t.soft, width: 0 }, objectName: M.panel });
    },
    marker: (slide, t, x, y, sq, label, hidden) => chevronMarker(slide, t, x, y, sq, label, hidden),
    badge: (slide, t, x, y, d, label) => {
        slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: t.accent }, line: { color: t.accent, width: 0 } });
        slide.addText(label, { x, y, w: d, h: d, fontFace: SK.head, fontSize: d * 33, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
    },
    photo: (slide, _t, pic, data, x, y, w, h, language) => photoBlock(slide, pic, data, x, y, w, h, language),
    round: (slide, _t, pic, data, cx, cy, d) => circlePhoto(slide, pic, data, cx, cy, d),
    button: (slide, t, x, y, d) => circleButton(slide, t, x, y, d),
    titleColor: (t) => t.accent,
    ink: INK,
};

// Geometric: white pages, a deep angled band behind the title with a bright sliver under it, a deep triangle in the
// bottom corner, photos cut on a diagonal, round check markers.
const GEOMETRIC: Skin = {
    ...EDITORIAL,
    id: 'geometric',
    head: 'Arial',
    headScale: 0.84,
    theme: (t) => ({ ...t, bg: 'FFFFFF', pop: brightOf(t.accent), highlight: brightOf(t.accent), soft: mix(brightOf(t.accent), 'FFFFFF', 0.82) }),
    page: (slide, t) => {
        slide.background = { color: 'FFFFFF' };
        rtri(slide, W - 2.5, H - 1.15, 2.5, 1.15, t.accent, 'br');
        slide.addShape('parallelogram', { x: W - 4.3, y: H - 0.38, w: 1.6, h: 0.38, fill: { color: t.pop || t.highlight }, line: { type: 'none' } });
    },
    title: (slide, t, s, left, right) => {
        const cw = right - left;
        const fs = headFit(s.title, cw - 0.6, 1.2, 32, 18);
        const lines = headLines(s.title, cw - 0.6, fs);
        const wTitle = Math.min(cw - 0.6, Math.max(...wrapHead(s.title, cw - 0.6, fs).map((l) => headWidth(l, fs))) / 72);
        const bw = left + wTitle + 0.9;
        const bh = Math.max(1.05, (lines * fs * 1.15) / 72 + 0.45);
        slide.addShape('rect', { x: 0, y: 0.55, w: bw, h: bh, fill: { color: t.accent }, line: { type: 'none' }, objectName: M.panel });
        rtri(slide, bw - 0.005, 0.55, 0.5, bh, t.accent, 'tl');
        slide.addShape('rect', { x: 0, y: 0.55 + bh + 0.06, w: bw - 0.42, h: 0.12, fill: { color: t.pop || t.highlight }, line: { type: 'none' } });
        if (s.tag) slide.addText(s.tag.toUpperCase(), { x: left, y: 0.2, w: cw * 0.7, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: t.accent, charSpacing: 2, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
        slide.addText(s.title, { x: left, y: 0.55, w: wTitle + 0.3, h: bh, fontFace: SK.head, bold: true, fontSize: fs, color: 'FFFFFF', margin: 0, valign: 'middle', lineSpacingMultiple: 0.95, objectName: M.title });
    },
    ornament: (slide, t, x, y, line) => {
        slide.addShape('parallelogram', { x, y: y - 0.04, w: 0.5, h: 0.2, fill: { color: t.pop || t.highlight }, line: { type: 'none' } });
        if (line) slide.addShape('rect', { x: x + 0.65, y: y + 0.05, w: line, h: 0.03, fill: { color: t.accent }, line: { type: 'none' } });
    },
    band: (slide, _t, footer) => {
        slide.addText(footer, { x: 0.6, y: H - 0.5, w: W * 0.55, h: 0.4, fontFace: FONT, fontSize: 10, color: GRAY, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
        slide.slideNumber = { x: W - 1.0, y: H - 0.55, w: 0.6, h: 0.45, fontFace: FONT, fontSize: 12, color: 'FFFFFF', bold: true, align: 'right' };
    },
    card: (slide, t, x, y, w, h) => {
        slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF' }, line: { color: 'E5E7EB', width: 0.75 }, shadow: shadow(0.14, 10, 3), objectName: M.panel });
        slide.addShape('rect', { x, y, w: 0.1, h, fill: { color: t.pop || t.highlight }, line: { type: 'none' } });
    },
    panel: (slide, t, x, y, w, h) => {
        slide.addShape('rect', { x: x + 0.6, y, w: w - 0.6, h, fill: { color: t.soft }, line: { type: 'none' }, objectName: M.panel });
        rtri(slide, x + 0.005, y, 0.6, h, t.soft, 'br');
    },
    marker: (slide, t, x, y, sq, label, hidden) => chevronMarker(slide, t, x, y, sq, label === '›' ? '✓' : label, hidden, t.accent, 'FFFFFF', true),
    photo: (slide, t, pic, data, x, y, w, h, language) => {
        if (!isPhoto(pic)) return addPicture(slide, pic, data, x, y, w, h, language);
        coverPhoto(slide, pic, data, x, y, w, h, language);
        // The photo cut on a diagonal at its top left, a bright sliver along the cut.
        const c = Math.min(w, h) * 0.42;
        rtri(slide, x - 0.01, y - 0.01, c, c, 'FFFFFF', 'tl');
        band(slide, x + c + 0.15, y, x, y + c + 0.15, t.pop || t.highlight, 15);
        rtri(slide, x + w - c * 0.7, y + h - c * 0.7, c * 0.7, c * 0.7, t.accent, 'br');
    },
    round: (slide, t, pic, data, cx, cy, d) => {
        slide.addShape('ellipse', { x: cx - d / 2 - 0.1, y: cy - d / 2 - 0.1, w: d + 0.2, h: d + 0.2, fill: { color: t.pop || t.highlight }, line: { type: 'none' }, shadow: shadow(0.25, 8, 3) });
        const iw = pic.width || 4;
        const ih = pic.height || 3;
        slide.addImage({ data, x: cx - d / 2, y: cy - d / 2, w: iw / ih >= 1 ? d * (iw / ih) : d, h: iw / ih >= 1 ? d : d * (ih / iw), sizing: { type: 'cover', w: d, h: d }, rounding: true, objectName: M.pic } as PptxGenJS.ImageProps);
    },
    button: (slide, t, x, y, d) => {
        slide.addShape('chevron', { x, y, w: d * 1.4, h: d * 0.8, fill: { color: t.pop || t.highlight }, line: { type: 'none' } });
    },
    cover: (slide, t, s, pics, language, extra) => {
        slide.background = { color: 'FFFFFF' };
        const pic = s.picture && pics[s.picture.id] ? s.picture : null;
        // The photo at the right, cut by the deep angled block that holds the title.
        if (pic) coverPhoto(slide, pic, pics[pic.id], 5.2, 0, W - 5.2, H, language);
        slide.addShape('rect', { x: 0, y: 0, w: 5.6, h: H, fill: { color: t.accent }, line: { type: 'none' }, objectName: M.panel });
        rtri(slide, 5.595, 0, 2.0, H, t.accent, 'tl');
        band(slide, 7.9, -0.1, 5.87, H + 0.1, t.pop || t.highlight, 42);
        slide.addShape('rect', { x: W - 2.8, y: H - 0.75, w: 2.8, h: 0.75, fill: { color: t.accent }, line: { type: 'none' } });
        rtri(slide, W - 3.3, H - 0.75, 0.505, 0.75, t.accent, 'br');
        if (s.tag) slide.addText(s.tag.toUpperCase(), { x: 0.75, y: 0.75, w: 5.5, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: t.pop || t.highlight, charSpacing: 2, margin: 0, objectName: M.tag });
        const title = s.title;
        const fs = headFit(title, 5.1, 3.0, 54, 24);
        slide.addText(title, { x: 0.75, y: 1.25, w: 5.2, h: 3.2, fontFace: SK.head, bold: true, fontSize: fs, color: 'FFFFFF', valign: 'bottom', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title });
        if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.75, y: 4.75, w: 4.6, h: 1.0, fontFace: FONT, fontSize: 18, bold: true, color: 'FFFFFF', valign: 'top', margin: 0, fit: 'shrink', objectName: M.subtitle });
        slide.addShape('rect', { x: 0, y: H - 0.75, w: 4.7, h: 0.4, fill: { color: t.pop || t.highlight }, line: { type: 'none' } });
        rtri(slide, 4.695, H - 0.75, 0.2, 0.4, t.pop || t.highlight, 'tl');
        void extra;
    },
    titleColor: (t) => t.accent,
};

// Vintage: aged parchment pages, a deep maroon slab with cream capitals for titles, black-and-white photos, square
// maroon markers.
const VINTAGE_THEME = { accent: '6E1A1F', dark: '4A0F13', soft: 'E9D8B4', bg: 'EFE2C4', highlight: 'B08A4E', pop: 'C9A66B', mid: '8A6A3A', text: '2B1B12' };
const VINTAGE: Skin = {
    ...EDITORIAL,
    id: 'vintage',
    head: 'Arial Black',
    headScale: 1,
    upper: true,
    theme: (t) => ({ ...t, ...VINTAGE_THEME }),
    page: (slide, t) => {
        slide.background = { color: t.bg };
        art(slide, 'parchment.jpg', 0, 0, W, H);
    },
    title: (slide, t, s, left, right) => {
        const cw = right - left;
        const text = s.title.toUpperCase();
        const fs = headFit(text, cw - 0.5, 1.15, 30, 16);
        const wt = Math.min(cw - 0.5, Math.max(...wrapHead(text, cw - 0.5, fs).map((l) => headWidth(l, fs))) / 72);
        const lines = headLines(text, cw - 0.5, fs);
        const bh = Math.max(1.0, (lines * fs * 1.12) / 72 + 0.5);
        const bw = left + wt + 0.55;
        if (!art(slide, 'maroon.jpg', 0, 0.5, bw, bh, { sizing: { type: 'cover', w: bw, h: bh } } as Partial<PptxGenJS.ImageProps>))
            slide.addShape('rect', { x: 0, y: 0.5, w: bw, h: bh, fill: { color: t.accent }, line: { type: 'none' } });
        slide.addShape('rect', { x: 0, y: 0.5 + bh + 0.08, w: bw - 0.3, h: 0.04, fill: { color: t.accent }, line: { type: 'none' } });
        if (s.tag) slide.addText(s.tag.toUpperCase(), { x: left, y: 0.16, w: cw * 0.7, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: t.accent, charSpacing: 3, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
        slide.addText(text, { x: left, y: 0.5, w: wt + 0.3, h: bh, fontFace: SK.head, fontSize: fs, color: 'F3E6C8', margin: 0, valign: 'middle', lineSpacingMultiple: 0.95, objectName: M.title });
    },
    ornament: (slide, t, x, y, line) => {
        slide.addShape('rect', { x, y: y + 0.02, w: line + 1.0, h: 0.03, fill: { color: t.accent }, line: { type: 'none' } });
        slide.addShape('rect', { x, y: y + 0.1, w: line + 1.0, h: 0.015, fill: { color: t.accent }, line: { type: 'none' } });
    },
    band: (slide, t, footer) => {
        slide.addShape('rect', { x: 0.6, y: H - 0.6, w: W - 1.2, h: 0.03, fill: { color: t.accent }, line: { type: 'none' } });
        slide.addText(footer.toUpperCase(), { x: 0.6, y: H - 0.52, w: W * 0.6, h: 0.4, fontFace: FONT, fontSize: 9, bold: true, charSpacing: 2, color: t.accent, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
        slide.slideNumber = { x: W - 1.2, y: H - 0.52, w: 0.6, h: 0.4, fontFace: FONT, fontSize: 11, color: t.accent, bold: true, align: 'right' };
    },
    card: (slide, t, x, y, w, h) => {
        if (!art(slide, 'torn-beige.png', x - 0.18, y - 0.16, w + 0.36, h + 0.36)) slide.addShape('rect', { x, y, w, h, fill: { color: 'F6EEDC' }, line: { type: 'none' }, shadow: shadow() });
        void t;
    },
    panel: (slide, t, x, y, w, h) => {
        if (!art(slide, 'torn-parchment.png', x - 0.2, y - 0.2, w + 0.4, h + 0.4)) slide.addShape('rect', { x, y, w, h, fill: { color: t.soft }, line: { type: 'none' } });
    },
    marker: (slide, t, x, y, sq, label, hidden) => chevronMarker(slide, t, x, y, sq, label, hidden, t.accent, 'F3E6C8', false, 0),
    badge: (slide, t, x, y, d, label) => {
        slide.addShape('rect', { x, y, w: d, h: d, fill: { color: t.accent }, line: { type: 'none' } });
        slide.addText(label, { x, y, w: d, h: d, fontFace: SK.head, fontSize: d * 33, color: 'F3E6C8', align: 'center', valign: 'middle', margin: 0 });
    },
    photo: (slide, t, pic, data, x, y, w, h, language) => {
        if (!isPhoto(pic)) return addPicture(slide, pic, data, x, y, w, h, language);
        slide.addShape('rect', { x: x - 0.12, y: y - 0.12, w: w + 0.24, h: h + 0.24, fill: { color: 'F3E6C8' }, line: { type: 'none' }, shadow: shadow(0.4, 14, 5) });
        const iw = pic.width || 4;
        const ih = pic.height || 3;
        slide.addImage({ data, x, y, w: 4, h: (4 * ih) / iw, sizing: { type: 'cover', w, h }, altText: GRAY_PIC, objectName: M.pic });
        const c = credit(pic, language);
        if (c) slide.addText(c, { x: x + 0.2, y: y + h - 0.36, w: w - 0.4, h: 0.26, fontFace: FONT, fontSize: 8, color: 'FFFFFF', align: 'right', valign: 'middle', margin: 0, shadow: { type: 'outer', color: '000000', opacity: 0.85, blur: 2, offset: 1, angle: 45 }, objectName: M.credit });
        void t;
    },
    round: (slide, t, pic, data, cx, cy, d) => {
        slide.addShape('ellipse', { x: cx - d / 2 - 0.1, y: cy - d / 2 - 0.1, w: d + 0.2, h: d + 0.2, fill: { color: t.accent }, line: { type: 'none' }, shadow: shadow(0.3, 8, 3) });
        const iw = pic.width || 4;
        const ih = pic.height || 3;
        slide.addImage({ data, x: cx - d / 2, y: cy - d / 2, w: iw / ih >= 1 ? d * (iw / ih) : d, h: iw / ih >= 1 ? d : d * (ih / iw), sizing: { type: 'cover', w: d, h: d }, rounding: true, altText: GRAY_PIC, objectName: M.pic } as PptxGenJS.ImageProps);
    },
    button: (slide, t, x, y, d) => {
        slide.addShape('rect', { x, y, w: d, h: d, fill: { color: t.accent }, line: { type: 'none' } });
        slide.addText('»', { x, y: y - 0.04, w: d, h: d, fontFace: FONT, fontSize: d * 34, bold: true, color: 'F3E6C8', align: 'center', valign: 'middle', margin: 0 });
    },
    cover: (slide, t, s, pics, language, extra) => {
        slide.background = { color: t.accent };
        art(slide, 'maroon.jpg', 0, 0, W, H);
        const pic = s.picture && pics[s.picture.id] ? s.picture : null;
        if (pic) {
            if (!art(slide, 'torn-parchment.png', 7.55, 0.55, 5.5, 6.4)) slide.addShape('rect', { x: 7.75, y: 0.75, w: 5.1, h: 6.0, fill: { color: t.bg }, line: { type: 'none' } });
            const iw = pic.width || 4;
            const ih = pic.height || 3;
            slide.addImage({ data: pics[pic.id], x: 8.05, y: 1.05, w: 4, h: (4 * ih) / iw, sizing: { type: 'cover', w: 4.5, h: 5.4 }, altText: GRAY_PIC, objectName: M.pic });
        }
        if (s.tag) slide.addText(s.tag.toUpperCase(), { x: 0.8, y: 0.8, w: 6.4, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, charSpacing: 3, color: t.pop, margin: 0, objectName: M.tag });
        slide.addShape('rect', { x: 0.8, y: 1.25, w: 2.2, h: 0.04, fill: { color: t.pop }, line: { type: 'none' } });
        const title = layoutCoverTitle(s.title.toUpperCase(), 6.4, 3.6);
        slide.addText(
            title.parts.map((p, i) => ({ text: p.text, options: { fontSize: p.size, color: p.big ? 'F3E6C8' : t.pop, breakLine: i < title.parts.length - 1 } })),
            { x: 0.8, y: 1.45, w: 6.4, h: 3.6, fontFace: SK.head, valign: 'bottom', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title },
        );
        if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.8, y: 5.35, w: 6.2, h: 1.0, fontFace: FONT, fontSize: 18, color: 'F3E6C8', valign: 'top', margin: 0, fit: 'shrink', objectName: M.subtitle });
        void extra;
        void language;
    },
    titleColor: (t) => t.accent,
};

// Papercraft: layered cut-paper hills along the bottom with soft shadows, a cut-paper cloud and sun, rounded paper
// cards, a storybook title font.
// ---------- Cut paper (painted into the slide's picture layer) ----------

let GRAIN: HTMLCanvasElement | null = null;
/** A tile of paper texture: speckles and short fibres. */
function paperGrain(): HTMLCanvasElement {
    if (GRAIN) return GRAIN;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const rnd = seeded(11);
    const im = g.createImageData(256, 256);
    for (let i = 0; i < im.data.length; i += 4) {
        const v = 214 + rnd() * 41;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
        im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    g.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
        const x = rnd() * 256;
        const y = rnd() * 256;
        const a = rnd() * Math.PI * 2;
        const l = 5 + rnd() * 16;
        g.strokeStyle = rnd() < 0.5 ? 'rgba(120,110,100,0.22)' : 'rgba(255,255,255,0.5)';
        g.lineWidth = 0.6 + rnd() * 0.6;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 5, y + Math.sin(a) * l * 0.5 + (rnd() - 0.5) * 5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
    }
    GRAIN = c;
    return c;
}
function seeded(n: number): () => number {
    let s = Math.abs(Math.round(n * 7919)) % 2147483646 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const seedOf = (...v: number[]) => v.reduce((a, b) => a * 31 + Math.round(b * 100), 7);

/** The outline of a box cut by hand from paper (inches): rounded corners, small wobbles along the edges. */
function cutOutline(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, seed: number) {
    const rnd = seeded(seed);
    r = Math.max(0.02, Math.min(r, w / 2, h / 2));
    const pts: [number, number][] = [];
    const arc = (cx: number, cy: number, a0: number) => {
        for (let k = 0; k <= 4; k++) {
            const a = a0 + (k / 4) * (Math.PI / 2);
            pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
    };
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
        const len = Math.hypot(x1 - x0, y1 - y0);
        const n = Math.max(1, Math.round(len / 0.16));
        const nx = -(y1 - y0) / (len || 1);
        const ny = (x1 - x0) / (len || 1);
        for (let k = 1; k < n; k++) {
            const j = (rnd() - 0.5) * 0.026;
            pts.push([x0 + ((x1 - x0) * k) / n + nx * j, y0 + ((y1 - y0) * k) / n + ny * j]);
        }
    };
    arc(x + w - r, y + r, -Math.PI / 2);
    edge(x + w, y + r, x + w, y + h - r);
    arc(x + w - r, y + h - r, 0);
    edge(x + w - r, y + h, x + r, y + h);
    arc(x + r, y + h - r, Math.PI / 2);
    edge(x, y + h - r, x, y + r);
    arc(x + r, y + r, Math.PI);
    edge(x + r, y, x + w - r, y);
    g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
}

/** Fills the current path with paper: its colour, a soft shadow on what is under it, texture, a lit cut edge. */
function paperFill(g: CanvasRenderingContext2D, D: number, color: string, shadow: { blur: number; dx: number; dy: number; a: number }, outline: () => void) {
    g.save();
    g.shadowColor = 'rgba(30,25,20,' + shadow.a + ')';
    g.shadowBlur = shadow.blur * D;
    g.shadowOffsetX = shadow.dx * D;
    g.shadowOffsetY = shadow.dy * D;
    outline();
    g.fillStyle = '#' + color;
    g.fill();
    g.restore();
    g.save();
    outline();
    g.clip();
    const m = g.getTransform();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.55;
    g.fillStyle = g.createPattern(paperGrain(), 'repeat')!;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.setTransform(m);
    g.restore();
    g.save();
    outline();
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = 0.016;
    g.stroke();
    g.restore();
}

/**
 * A sheet of cut paper (the design's cards, panels and photo mounts), with sheets of deeper colours under it that
 * peek out at the bottom right: layers you can see, each casting a soft shadow on the one below.
 */
function paperSheet(slide: Slide, x: number, y: number, w: number, h: number, color: string, under: string[] = [], r = 0.14, extra: Record<string, unknown> = {}) {
    const seed = seedOf(x, y, w, h);
    const step = 0.075;
    const pad = step * under.length + 0.25;
    painted(
        slide,
        { x: x - 0.12, y: y - 0.12, w: w + pad + 0.12, h: h + pad + 0.12 },
        'sheet' + [x, y, w, h, r].map((v) => v.toFixed(3)).join(',') + color + under.join(','),
        (g, D) => {
            under
                .map((c, i) => ({ c, k: i + 1 }))
                .reverse()
                .forEach(({ c, k }) => paperFill(g, D, c, { blur: 0.08, dx: 0.015, dy: 0.035, a: 0.32 }, () => cutOutline(g, x + k * step, y + k * step * 1.15, w, h, r, seed + k)));
            paperFill(g, D, color, { blur: 0.12, dx: 0.02, dy: 0.05, a: 0.34 }, () => cutOutline(g, x, y, w, h, r, seed));
        },
        () => {
            under.forEach((_c, i) => slide.addShape('roundRect', { x: x + (under.length - i) * step, y: y + (under.length - i) * step * 1.15, w, h, rectRadius: r, fill: { color: under[under.length - 1 - i] }, line: { type: 'none' }, shadow: shadow(0.25, 5, 2) }));
            slide.addShape('roundRect', { x, y, w, h, rectRadius: r, fill: { color }, line: { type: 'none' }, shadow: shadow(0.28, 7, 3), ...extra });
        },
    );
}

/** The page's own paper: its colour with paper texture. */
function paperGround(slide: Slide, color: string) {
    painted(slide, { x: 0, y: 0, w: W, h: H }, 'ground' + color, (g) => {
        g.save();
        g.fillStyle = '#' + color;
        g.fillRect(0, 0, W, H);
        const m = g.getTransform();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'multiply';
        g.globalAlpha = 0.45;
        g.fillStyle = g.createPattern(paperGrain(), 'repeat')!;
        g.fillRect(0, 0, g.canvas.width, g.canvas.height);
        g.setTransform(m);
        g.restore();
    }, () => undefined);
}

/**
 * Layers of cut paper along the bottom of the page, in the deck's colours (lighter at the back, deeper at the front),
 * each casting a shadow on the one behind: depth that fits any topic.
 */
function paperWaves(slide: Slide, t: SlideTheme, top = H - 1.2, layers = 4) {
    const colors = [mix(t.bg, t.accent, 0.2), mix(t.soft, t.accent, 0.38), mix(t.soft, t.accent, 0.66), t.accent, t.dark].slice(0, layers);
    const gap = (H - top - 0.38) / Math.max(1, layers - 1);
    painted(
        slide,
        { x: 0, y: top - 0.35, w: W, h: H - top + 0.35 },
        'waves' + colors.join(',') + top.toFixed(3),
        (g, D) => {
            colors.forEach((c, i) => {
                const base = top + i * gap;
                const amp = 0.17 - i * 0.025;
                const ph = 1.3 + i * 2.1;
                const f = 0.5 + i * 0.13;
                const outline = () => {
                    g.beginPath();
                    g.moveTo(-0.2, H + 0.2);
                    for (let x = -0.2; x <= W + 0.2; x += 0.08) g.lineTo(x, base + amp * Math.sin(x * f + ph) + amp * 0.4 * Math.sin(x * 2.3 + ph * 1.7));
                    g.lineTo(W + 0.2, H + 0.2);
                    g.closePath();
                };
                paperFill(g, D, c, { blur: 0.14, dx: 0, dy: -0.035, a: 0.38 }, outline);
            });
        },
        () => paperHills(slide),
    );
}

const PAPER_THEME = { accent: '2E6A50', dark: '1F4C39', soft: 'D6EBD0', bg: 'DCEEF2', highlight: 'F2B84B', pop: 'F2B84B', mid: '4F7F95', text: '1F2A24' };
/** Cut-paper hills along the bottom of a page (drawn artwork). */
function paperHills(slide: Slide) {
    if (!art(slide, 'paper-hills.png', 0, H - 0.8, W, 0.8)) slide.addShape('rect', { x: 0, y: H - 0.45, w: W, h: 0.45, fill: { color: '67A65C' }, line: { type: 'none' } });
}
const PAPERCRAFT: Skin = {
    ...EDITORIAL,
    id: 'papercraft',
    head: 'Georgia',
    headScale: 0.92,
    theme: (t) => ({ ...t, ...PAPER_THEME }),
    page: (slide, t) => {
        slide.background = { color: t.bg };
        paperGround(slide, t.bg);
        paperWaves(slide, t, H - 1.05, 4);
    },
    ornament: (slide, t, x, y, line) => {
        [t.accent, mix(t.soft, t.accent, 0.5), t.soft].forEach((c, i) => slide.addShape('ellipse', { x: x + i * 0.26, y: y - 0.03, w: 0.18, h: 0.18, fill: { color: c }, line: { type: 'none' }, shadow: shadow(0.2, 3, 1) }));
        if (line) slide.addShape('rect', { x: x + 0.9, y: y + 0.05, w: line, h: 0.03, fill: { color: mix(t.soft, t.accent, 0.5) }, line: { type: 'none' } });
    },
    band: (slide, t, footer) => {
        slide.addText(footer, { x: 0.6, y: H - 0.45, w: W * 0.55, h: 0.35, fontFace: FONT, fontSize: 10, color: 'FFFFFF', bold: true, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
        slide.slideNumber = { x: W - 1.2, y: H - 0.47, w: 0.6, h: 0.4, fontFace: FONT, fontSize: 12, color: 'FFFFFF', bold: true, align: 'right' };
        void t;
    },
    card: (slide, t, x, y, w, h) => paperSheet(slide, x, y, w, h, 'FFFFFF', [mix(t.soft, t.accent, 0.25), mix(t.soft, t.accent, 0.6)], 0.16, { objectName: M.panel }),
    panel: (slide, t, x, y, w, h) => paperSheet(slide, x, y, w, h, t.soft, [mix(t.soft, t.accent, 0.45)], 0.2, { objectName: M.panel }),
    marker: (slide, t, x, y, sq, label, hidden) => chevronMarker(slide, t, x, y, sq, label, hidden, t.accent, 'FFFFFF', true),
    photo: (slide, t, pic, data, x, y, w, h, language) => {
        if (!isPhoto(pic)) return addPicture(slide, pic, data, x, y, w, h, language);
        paperSheet(slide, x - 0.16, y - 0.16, w + 0.32, h + 0.32, 'FFFFFF', [mix(t.soft, t.accent, 0.35)], 0.18);
        coverPhoto(slide, pic, data, x, y, w, h, language);
    },
    cover: (slide, t, s, pics, language, extra) => {
        slide.background = { color: t.bg };
        const pic = s.picture && pics[s.picture.id] ? s.picture : null;
        // Layers of cut paper (no scenery of its own: the lesson's drawn picture is the cover when there is one), the
        // photo mounted on paper.
        paperGround(slide, t.bg);
        paperWaves(slide, t, H - 2.3, 5);
        const pic0 = pic;
        if (pic0) {
            paperSheet(slide, 8.2, 1.0, 4.45, 3.2, 'FFFFFF', [mix(t.soft, t.accent, 0.35), mix(t.soft, t.accent, 0.7)], 0.2);
            coverPhoto(slide, pic0, pics[pic0.id], 8.38, 1.18, 4.09, 2.84, language);
        }
        const title = layoutCoverTitle(s.title, 6.4, 2.6);
        slide.addText(
            title.parts.map((p, i) => ({ text: p.text, options: { fontSize: p.size, color: p.big ? t.accent : t.mid || t.accent, breakLine: i < title.parts.length - 1 } })),
            { x: 0.8, y: 0.75, w: 6.4, h: 2.6, fontFace: SK.head, bold: true, valign: 'bottom', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title },
        );
        if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.8, y: 3.45, w: 5.6, h: 0.7, fontFace: FONT, fontSize: 18, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink', objectName: M.subtitle });
        if (s.tag) slide.addText(s.tag.toUpperCase(), { x: 4.4, y: 6.85, w: 7, h: 0.4, fontFace: FONT, fontSize: 12, bold: true, charSpacing: 2, color: 'FFFFFF', margin: 0, objectName: M.tag });
        void extra;
    },
    titleColor: (t) => t.accent,
};

// Scrapbook: kraft paper, the title on a torn grey strip held by a binder clip, text on a torn white sheet, sticky
// notes with tape, polaroid photos, pressed leaves at the edges.
const SCRAP_THEME = { accent: 'B5533A', dark: '7A3B2A', soft: 'E9DCC6', bg: 'C9A57C', highlight: '8C9BAA', pop: 'E2B13C', mid: '6B7C8C', text: '3A2E28' };
function tape(slide: Slide, x: number, y: number, w = 1.3, rot = -4) {
    art(slide, 'tape.png', x, y, w, w * 0.29, { rotate: rot });
}
function polaroid(slide: Slide, pic: PictureRef, data: string, x: number, y: number, w: number, h: number, language: string) {
    slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: shadow(0.35, 9, 4) });
    const m = Math.min(w, h) * 0.06;
    coverPhoto(slide, pic, data, x + m, y + m, w - 2 * m, h - m - m * 3.2, language);
    tape(slide, x + w / 2 - 0.65, y - 0.18, 1.3, -3);
}
const SCRAPBOOK: Skin = {
    ...EDITORIAL,
    id: 'scrapbook',
    head: 'Georgia',
    headScale: 0.92,
    upper: false,
    italic: true,
    theme: (t) => ({ ...t, ...SCRAP_THEME }),
    page: (slide, t) => {
        slide.background = { color: t.bg };
        art(slide, 'kraft.jpg', 0, 0, W, H);
        art(slide, 'leaf-green.png', -0.35, H - 3.3, 1.15, 2.9, { rotate: 18 });
    },
    sheet: (slide, _t, x, y, w, h) => {
        if (!art(slide, 'torn-white.png', x, y, w, h)) slide.addShape('rect', { x, y, w, h, fill: { color: 'FAF8F2' }, line: { type: 'none' }, shadow: shadow() });
        tape(slide, x + w * 0.9 - 1.3, y - 0.1, 1.2, 5);
    },
    title: (slide, t, s, left, right) => {
        const cw = right - left;
        const fs = headFit(s.title, cw - 0.8, 1.05, 34, 18);
        const wt = Math.min(cw - 0.8, Math.max(...wrapHead(s.title, cw - 0.8, fs).map((l) => headWidth(l, fs))) / 72);
        const lines = headLines(s.title, cw - 0.8, fs);
        const bh = Math.max(1.05, (lines * fs * 1.15) / 72 + 0.5);
        const bw = wt + 1.4;
        if (!art(slide, 'torn-grey.png', left - 0.45, 0.45, bw, bh + 0.2)) slide.addShape('rect', { x: left - 0.3, y: 0.5, w: bw - 0.3, h: bh, fill: { color: '9AA7B4' }, line: { type: 'none' } });
        art(slide, 'clip.png', left - 0.55, 0.12, 0.55, 0.62, { rotate: -8 });
        // Beside the title when there is room, else above it (never past the edge of the slide).
        const beside = cw - bw + 0.1;
        if (s.tag) slide.addText(s.tag, { ...(beside >= 1.8 ? { x: left + bw - 0.2, y: 0.62, w: beside, h: 0.4 } : { x: left + 0.15, y: 0.14, w: cw - 0.3, h: 0.3 }), fontFace: SK.head, italic: true, bold: true, fontSize: 13, color: '3A2E28', margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
        slide.addText(s.title, { x: left + 0.15, y: 0.55, w: wt + 0.4, h: bh, fontFace: SK.head, italic: true, bold: true, fontSize: fs, color: '2F2A26', margin: 0, valign: 'middle', lineSpacingMultiple: 0.95, objectName: M.title });
        void t;
    },
    ornament: (slide, t, x, y, line) => {
        tape(slide, x, y - 0.12, Math.max(1.0, line * 0.8), -3);
        void t;
    },
    band: (slide, t, footer) => {
        slide.addText(footer, { x: 0.6, y: H - 0.42, w: W * 0.55, h: 0.32, fontFace: SK.head, italic: true, fontSize: 10, color: 'FFFFFF', margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
        slide.addShape('ellipse', { x: W - 1.0, y: H - 0.52, w: 0.42, h: 0.42, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: shadow(0.25, 4, 2) });
        slide.slideNumber = { x: W - 1.0, y: H - 0.52, w: 0.42, h: 0.42, fontFace: FONT, fontSize: 11, color: t.accent, bold: true, align: 'center' };
    },
    card: (slide, _t, x, y, w, h) => {
        // A sticky note with a strip of tape.
        slide.addShape('rect', { x, y, w, h, fill: { color: 'F7EFC6' }, line: { type: 'none' }, shadow: shadow(0.25, 6, 3), objectName: M.panel });
    },
    panel: (slide, t, x, y, w, h) => {
        if (!art(slide, 'torn-strip.png', x - 0.2, y - 0.1, w + 0.4, h + 0.2)) slide.addShape('rect', { x, y, w, h, fill: { color: t.soft }, line: { type: 'none' } });
    },
    marker: (slide, t, x, y, sq, label, hidden) => chevronMarker(slide, t, x, y, sq, label, hidden, t.accent, 'FFFFFF', true),
    photo: (slide, _t, pic, data, x, y, w, h, language) => {
        if (!isPhoto(pic)) return addPicture(slide, pic, data, x, y, w, h, language);
        polaroid(slide, pic, data, x, y, w, h, language);
    },
    round: (slide, _t, pic, data, cx, cy, d) => {
        polaroid(slide, pic, data, cx - d / 2, cy - d / 2, d, d * 1.12, 'English');
    },
    button: (slide, t, x, y, d) => {
        slide.addShape('ellipse', { x, y, w: d, h: d, fill: { color: t.accent }, line: { type: 'none' }, shadow: shadow(0.25, 4, 2) });
        slide.addText('»', { x, y: y - 0.04, w: d, h: d, fontFace: FONT, fontSize: d * 34, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
    },
    cover: (slide, t, s, pics, language, extra) => {
        slide.background = { color: t.bg };
        art(slide, 'kraft.jpg', 0, 0, W, H);
        art(slide, 'leaf-gold.png', -0.35, 3.9, 1.15, 2.95, { rotate: 24 });
        art(slide, 'leaf-green.png', W - 1.05, -0.35, 1.1, 2.8, { rotate: 196 });
        const pic = s.picture && pics[s.picture.id] ? s.picture : null;
        const second = extra && pics[extra.id] && extra.id !== (pic && pic.id) && isPhoto(extra) ? extra : null;
        if (pic) polaroid(slide, pic, pics[pic.id], 0.75, 0.6, 3.0, 3.25, language);
        if (second) polaroid(slide, second, pics[second.id], 9.55, 5.0, 2.7, 2.2, language);
        // The title on a torn grey strip, held by a binder clip.
        const tx = pic ? 4.25 : 1.2;
        const tw = W - tx - 0.9;
        const title = layoutCoverTitle(s.title, tw - 0.9, 1.75);
        if (!art(slide, 'torn-grey.png', tx - 0.3, 1.75, tw + 0.6, 2.75)) slide.addShape('rect', { x: tx, y: 1.9, w: tw, h: 2.4, fill: { color: '9AA7B4' }, line: { type: 'none' } });
        art(slide, 'clip.png', tx - 0.35, 1.25, 0.62, 0.7, { rotate: -8 });
        slide.addText(
            title.parts.map((p, i) => ({ text: p.text, options: { fontSize: p.size, color: '2F2A26', breakLine: i < title.parts.length - 1 } })),
            { x: tx + 0.45, y: 2.1, w: tw - 0.9, h: 2.0, fontFace: SK.head, italic: true, bold: true, align: 'left', valign: 'middle', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title },
        );
        if (s.tag) slide.addText(s.tag, { x: tx + 0.4, y: 1.2, w: 6, h: 0.45, fontFace: SK.head, italic: true, bold: true, fontSize: 16, color: '3A2E28', margin: 0, objectName: M.tag });
        if (s.bullets[0]) {
            slide.addShape('rect', { x: tx + 0.2, y: 4.85, w: 4.4, h: 1.75, fill: { color: 'F7EFC6' }, line: { type: 'none' }, shadow: shadow(0.3, 6, 3), rotate: -2 });
            tape(slide, tx + 1.8, 4.68, 1.3, 3);
            slide.addText(s.bullets[0], { x: tx + 0.45, y: 5.0, w: 3.9, h: 1.45, fontFace: FONT, fontSize: 17, bold: true, color: '3A2E28', align: 'center', valign: 'middle', margin: 0, fit: 'shrink', rotate: -2, objectName: M.subtitle });
        }
    },
    titleColor: () => '2F2A26',
    ink: '2F2A26',
};

// Notebook: a blue halftone page, text on lined notebook paper held by a paper clip, yellow labels and markers,
// photos in black and white with a blue tint, heavy capitals.
const NOTE_THEME = { accent: '1F4E79', dark: '163A5C', soft: 'DCEBF7', bg: '7FB6DA', highlight: 'F2C230', pop: 'F2C230', mid: '2F5F8A', text: '1E2A36' };
const NOTEBOOK: Skin = {
    ...EDITORIAL,
    id: 'notebook',
    head: 'Arial Black',
    headScale: 1,
    upper: true,
    theme: (t) => ({ ...t, ...NOTE_THEME }),
    page: (slide, t) => {
        slide.background = { color: t.bg };
        art(slide, 'halftone.jpg', 0, 0, W, H);
    },
    sheet: (slide, _t, x, y, w, h) => {
        // The paper's red margin sits just left of the text.
        const sx = x - 0.5;
        const sw = w + 0.5;
        if (!art(slide, 'notebook.png', sx, y, sw, h)) slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: shadow() });
        art(slide, 'paperclip.png', sx + sw - 1.1, y - 0.42, 0.32, 0.88, { rotate: 6 });
    },
    title: (slide, t, s, left, right) => {
        const cw = right - left;
        const text = s.title.toUpperCase();
        const fs = headFit(text, cw, 1.15, 32, 16);
        if (s.tag) {
            const tw = Math.min(cw * 0.7, (s.tag.length * 11 * 0.62) / 72 + 0.6);
            slide.addShape('rect', { x: left, y: 0.38, w: tw, h: 0.36, fill: { color: t.pop }, line: { type: 'none' }, shadow: shadow(0.2, 3, 2) });
            slide.addText(s.tag.toUpperCase(), { x: left + 0.15, y: 0.38, w: tw - 0.3, h: 0.36, fontFace: FONT, fontSize: 11, bold: true, color: t.dark, charSpacing: 1, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
        }
        slide.addText(text, { x: left, y: 0.85, w: cw, h: 1.25, fontFace: SK.head, fontSize: fs, color: t.dark, margin: 0, valign: 'middle', lineSpacingMultiple: 0.95, objectName: M.title });
    },
    ornament: (slide, t, x, y, line) => {
        slide.addShape('rect', { x, y: y - 0.04, w: Math.max(1.2, line), h: 0.16, fill: { color: t.pop }, line: { type: 'none' } });
    },
    band: (slide, t, footer) => {
        slide.addText(footer, { x: 0.6, y: H - 0.42, w: W * 0.55, h: 0.32, fontFace: FONT, fontSize: 10, bold: true, color: t.dark, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.footer });
        slide.addShape('rect', { x: W - 1.05, y: H - 0.52, w: 0.5, h: 0.4, fill: { color: t.pop }, line: { type: 'none' } });
        slide.slideNumber = { x: W - 1.05, y: H - 0.52, w: 0.5, h: 0.4, fontFace: FONT, fontSize: 11, color: t.dark, bold: true, align: 'center' };
    },
    card: (slide, _t, x, y, w, h) => {
        if (!art(slide, 'grid.png', x - 0.15, y - 0.12, w + 0.3, h + 0.3)) slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: shadow(), objectName: M.panel });
    },
    panel: (slide, t, x, y, w, h) => {
        slide.addShape('rect', { x, y, w, h, fill: { color: 'FFFFFF', transparency: 15 }, line: { type: 'none' }, shadow: shadow(0.2, 6, 3), objectName: M.panel });
        void t;
    },
    marker: (slide, t, x, y, sq, label, hidden) => chevronMarker(slide, t, x, y, sq, label, hidden, t.pop, t.dark, false, 0.08),
    badge: (slide, t, x, y, d, label) => {
        slide.addShape('rect', { x, y, w: d, h: d, fill: { color: t.pop }, line: { type: 'none' }, shadow: shadow(0.2, 3, 2) });
        slide.addText(label, { x, y, w: d, h: d, fontFace: SK.head, fontSize: d * 33, color: t.dark, align: 'center', valign: 'middle', margin: 0 });
    },
    photo: (slide, t, pic, data, x, y, w, h, language) => {
        if (!isPhoto(pic)) return addPicture(slide, pic, data, x, y, w, h, language);
        slide.addShape('rect', { x: x - 0.12, y: y - 0.12, w: w + 0.24, h: h + 0.24, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: shadow(0.3, 8, 4) });
        const iw = pic.width || 4;
        const ih = pic.height || 3;
        slide.addImage({ data, x, y, w: 4, h: (4 * ih) / iw, sizing: { type: 'cover', w, h }, altText: GRAY_PIC, objectName: M.pic });
        slide.addShape('rect', { x, y, w, h, fill: { color: '2F7FC0', transparency: 72 }, line: { type: 'none' } });
        art(slide, 'paperclip.png', x + w - 0.8, y - 0.4, 0.32, 0.88, { rotate: -6 });
        const c = credit(pic, language);
        if (c) slide.addText(c, { x: x + 0.2, y: y + h - 0.36, w: w - 0.4, h: 0.26, fontFace: FONT, fontSize: 8, color: 'FFFFFF', align: 'right', valign: 'middle', margin: 0, objectName: M.credit });
        void t;
    },
    round: (slide, _t, pic, data, cx, cy, d) => {
        slide.addShape('ellipse', { x: cx - d / 2 - 0.1, y: cy - d / 2 - 0.1, w: d + 0.2, h: d + 0.2, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: shadow(0.3, 8, 3) });
        const iw = pic.width || 4;
        const ih = pic.height || 3;
        slide.addImage({ data, x: cx - d / 2, y: cy - d / 2, w: iw / ih >= 1 ? d * (iw / ih) : d, h: iw / ih >= 1 ? d : d * (ih / iw), sizing: { type: 'cover', w: d, h: d }, rounding: true, altText: GRAY_PIC, objectName: M.pic } as PptxGenJS.ImageProps);
    },
    button: (slide, t, x, y, d) => {
        slide.addShape('rect', { x, y, w: d, h: d, fill: { color: t.pop }, line: { type: 'none' }, shadow: shadow(0.2, 3, 2) });
        slide.addText('»', { x, y: y - 0.04, w: d, h: d, fontFace: FONT, fontSize: d * 34, bold: true, color: t.dark, align: 'center', valign: 'middle', margin: 0 });
    },
    cover: (slide, t, s, pics, language, extra) => {
        slide.background = { color: t.bg };
        art(slide, 'halftone.jpg', 0, 0, W, H);
        const pic = s.picture && pics[s.picture.id] ? s.picture : null;
        if (pic) NOTEBOOK.photo(slide, t, pic, pics[pic.id], 0.75, 0.75, 5.2, 6.0, language);
        const x0 = pic ? 6.6 : 1.0;
        const tw = W - x0 - 0.7;
        if (s.tag) {
            slide.addShape('rect', { x: x0, y: 0.8, w: 3.6, h: 0.45, fill: { color: t.pop }, line: { type: 'none' }, shadow: shadow(0.2, 3, 2) });
            slide.addText(s.tag.toUpperCase(), { x: x0 + 0.15, y: 0.8, w: 3.3, h: 0.45, fontFace: FONT, fontSize: 13, bold: true, color: t.dark, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
        }
        const title = layoutCoverTitle(s.title.toUpperCase(), tw, 3.0);
        slide.addText(
            title.parts.map((p, i) => ({ text: p.text, options: { fontSize: p.size, color: p.big ? t.dark : 'FFFFFF', breakLine: i < title.parts.length - 1 } })),
            { x: x0, y: 1.45, w: tw, h: 3.0, fontFace: SK.head, valign: 'bottom', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title },
        );
        if (s.bullets[0]) {
            if (!art(slide, 'notebook.png', x0 - 0.2, 4.75, tw + 0.3, 1.75)) slide.addShape('rect', { x: x0, y: 4.85, w: tw, h: 1.5, fill: { color: 'FFFFFF' }, line: { type: 'none' } });
            slide.addText(s.bullets[0], { x: x0 + 0.75, y: 4.95, w: tw - 1.0, h: 1.3, fontFace: FONT, fontSize: 20, bold: true, color: t.dark, valign: 'middle', margin: 0, fit: 'shrink', objectName: M.subtitle });
        }
        void extra;
    },
    titleColor: (t) => t.dark,
};

const SKINS: Record<DesignId, Skin> = { editorial: EDITORIAL, geometric: GEOMETRIC, vintage: VINTAGE, papercraft: PAPERCRAFT, scrapbook: SCRAPBOOK, notebook: NOTEBOOK };
/** The design being drawn (set for each deck). */
let SK: Skin = EDITORIAL;
/** Sets the design (and its artwork) for the deck about to be drawn; returns its colors. */
function useDesign(design: DesignId, artwork: Record<string, string>, theme: SlideTheme): SlideTheme {
    SK = SKINS[design] || EDITORIAL;
    ART = artwork;
    return SK.theme(theme);
}

/** The artwork of a design, read from the app's files (in the app; tests pass their own). */
export async function loadDesignArt(design: DesignId): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    await Promise.all(
        (DESIGN_ART[design] || []).map(async (name) => {
            try {
                const r = await fetch('./designs/art/' + name);
                if (!r.ok) return;
                const b = await r.blob();
                out[name] = await new Promise<string>((res, rej) => {
                    const fr = new FileReader();
                    fr.onload = () => res(String(fr.result));
                    fr.onerror = () => rej(fr.error);
                    fr.readAsDataURL(b);
                });
            } catch {
                // the design draws without this piece
            }
        }),
    );
    await decodePictures(Object.values(out));
    return out;
}

/** The lines a heavy title wraps into (for measuring the widest one). */
function wrapHead(text: string, wIn: number, fs: number): string[] {
    const max = wIn * 72 - 2;
    const out: string[] = [];
    let cur = '';
    for (const w of text.split(/\s+/).filter(Boolean)) {
        const next = cur ? cur + ' ' + w : w;
        if (cur && headWidth(next, fs) > max) {
            out.push(cur);
            cur = w;
        } else cur = next;
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
}


/**
 * A content slide in the reference's style: an off-white page; the part of the lesson as a small label, five dots and
 * a thin line; the title in a heavy font in the deep main color; a soft band along the bottom with the lesson's name
 * and the slide number. `left`/`right` = the text column (a photo block takes the rest). The body starts at y 2.45.
 */
function frame(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, right = W - 0.6, left = 0.6): Slide {
    SK.page(slide, theme);
    const mid = theme.mid || theme.highlight;
    const cw = right - left;
    SK.band(slide, theme, footer);
    // A paper sheet behind the text column (Scrapbook, Notebook).
    if (SK.sheet) SK.sheet(slide, theme, left - 0.4, 2.1, cw + 0.8, H - 2.1 - 0.62);
    if (SK.title) SK.title(slide, theme, s, left, right);
    else {
        if (s.tag) slide.addText(s.tag.toUpperCase(), { x: left, y: 0.42, w: cw * 0.6, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: mid, charSpacing: 2, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
        SK.ornament(slide, theme, right - 2.35, 0.51, 1.05);
        const text = SK.upper ? s.title.toUpperCase() : s.title;
        const tSize = headFit(text, cw, 1.35, 36, 18);
        slide.addText(text, { x: left, y: 0.85, w: cw, h: 1.4, fontFace: SK.head, bold: SK.head !== 'Arial Black', italic: !!SK.italic, fontSize: tSize, color: SK.titleColor(theme), margin: 0, valign: 'middle', lineSpacingMultiple: 0.95, objectName: M.title });
    }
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
/** Georgia's thin letters are wider than Arial Black's. */
const SERIF_W: Record<string, number> = { i: 410, l: 400, j: 400, t: 460, f: 420, r: 530, I: 500, J: 680 };
/** Width of a text in the heavy title font, in points. */
function headWidth(t: string, fs: number): number {
    let u = 0;
    const serif = SK.head === 'Georgia';
    for (const ch of t) u += (serif && SERIF_W[ch]) || (HEAD_W[ch] ?? (/[0-9]/.test(ch) ? 667 : /[A-ZÀ-Þ]/.test(ch) ? 778 : 667));
    return (u / 1000) * fs * 1.04 * SK.headScale;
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
    if (text.includes('\n')) return text.split('\n').reduce((n, t) => n + linesOf(t, wIn, fs, widthFactor), 0);
    const perLine = Math.max(6, Math.floor((wIn * 72 - 10) / (fs * widthFactor)));
    let lines = 1 + tall(text);
    let len = 0;
    mathLinear(text).split(/\s+/).forEach((w) => {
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
function addList(slide: Slide, items: string[], x: number, y: number, w: number, h: number, theme: SlideTheme, numbered: boolean, max = 28, shown = Infinity, startAt = 1) {
    if (!items.length) return;
    const plain = items.every((t) => NUMBERED.test(t));
    // Step by step (a simulation's frames): every line is placed, the ones not reached yet are invisible, so the layout
    // never jumps and Morph fades each new line in.
    if (shown !== Infinity && items.length > 6) items = items.slice(0, 6);
    if (!plain && items.length <= 6) {
        const cols = items.length >= 4 && w > 8 && items.every((t) => t.length <= 70) && !(CLICKS && (numbered || items.length <= 5)) ? 2 : 1;
        const colGap = 0.4;
        const cw = (w - colGap * (cols - 1)) / cols;
        let sq = 0.46;
        let gap = 0.22;
        const tw = cw - sq - 0.25;
        const rowsN = Math.ceil(items.length / cols);
        let fs = Math.min(max, CLICKS ? 32 : items.length <= 3 ? 26 : 24);
        // In a low box (a solution under its problem) the squares and the spaces give way first, never the text: the
        // lines must be read from the back of the room.
        const top = fs;
        for (const [s, g] of [...(CLICKS ? [[0.48, 0.36]] : []), [0.46, 0.22], [0.42, 0.14], [0.36, 0.08], [0.3, 0.05]]) {
            const need = (f: number) => Array.from({ length: rowsN }, (_, r) => Math.max(s + 0.04, ...items.slice(r * cols, r * cols + cols).map((t) => (linesOf(t, tw, f, CLICKS ? 0.455 : 0.5) * f * 1.18) / 72 + 0.06))).reduce((a, b) => a + b, 0) + g * (rowsN - 1);
            let f = top;
            while (f > 14 && need(f) > h * (CLICKS ? 0.92 : 1)) f -= 1;
            // Tighter only when the text really gets larger by it.
            if (s === (CLICKS ? 0.48 : 0.46) || f > fs + 1) [sq, gap, fs] = [s, g, f];
            if (fs >= (CLICKS && w > 8 ? 26 : 20)) break;
        }
        // A line that only just fits at this size could go either way: a little smaller, and the spaces come out even.
        if (CLICKS) for (let d = 0; d <= 5 && fs - d >= 14; d++) if (items.every((t) => linesOf(t, tw, fs - d, 0.455) === linesOf(t, tw, fs - d, 0.41))) {
            fs -= d;
            break;
        }
        const rowH = (f: number) =>
            Array.from({ length: rowsN }, (_, r) => Math.max(sq + 0.04, ...items.slice(r * cols, r * cols + cols).map((t) => (linesOf(t, tw, f, CLICKS ? 0.455 : 0.5) * f * 1.18) / 72 + 0.06)));
        const hs = rowH(fs);
        let iy = y;
        for (let r = 0; r < rowsN; r++) {
            items.slice(r * cols, r * cols + cols).forEach((t, c) => {
                const ix = x + c * (cw + colGap);
                const i = r * cols + c;
                const hide = i >= shown;
                SK.marker(slide, theme, ix, iy + Math.min(0.06, (hs[r] - sq) / 2), sq, numbered ? String(i + startAt) : '›', hide);
                slide.addText(tint(t) as string, { x: ix + sq + 0.25, y: iy - 0.02, w: tw, h: hs[r] + 0.04, fontFace: FONT, fontSize: fs, color: SK.ink, transparency: hide ? 100 : 0, valign: hs[r] <= sq + 0.1 ? 'middle' : 'top', margin: 0 });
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
            color: SK.ink,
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
function answerBody(slide: Slide, s: ComposedSlide, theme: SlideTheme, top: number, bodyH: number, textW: number, left = 0.6, shown = Infinity, fno = Infinity) {
    if (s.pairs && s.pairs.length) {
        const paras: string[] = [];
        s.pairs.forEach((p) => paras.push(p.q, '→ ' + p.a));
        const fs = fitSize(paras, textW - 0.9, CLICKS ? bodyH * 0.92 : bodyH, CLICKS ? 30 : 24, 13, 4);
        let y = top;
        const per = bodyH / s.pairs.length;
        // Question i shows on click 2i (the class answers it), its answer on click 2i + 1; everything is drawn on
        // every click (hidden until its turn), so the slide glides from one click to the next.
        if (CLICKS) {
            // Each pair as tall as its words, as large as the slide allows.
            const w1 = textW - 0.65;
            const qT = (p: { q: string }, f: number) => (linesOf(p.q, w1, f * 0.85, 0.46) * f * 0.85 * 1.2) / 72 + 0.03;
            const aT = (p: { a: string }, f: number) => (linesOf(p.a, w1, f, 0.48) * f * 1.2) / 72 + 0.03;
            const all = (f: number) => s.pairs!.reduce((t, p) => t + Math.max(0.5, qT(p, f) + aT(p, f)), 0);
            let f = 30;
            while (f > 13 && all(f) + 0.14 * (s.pairs.length - 1) > bodyH * 0.95) f -= 1;
            const gap = Math.min(0.45, s.pairs.length > 1 ? (bodyH * 0.95 - all(f)) / (s.pairs.length - 1) : 0);
            s.pairs.forEach((p, i) => {
                const show = i < fno;
                SK.marker(slide, theme, left, y + 0.02, 0.44, String(i + 1), false);
                slide.addText(tint(p.q) as string, { x: left + 0.65, y, w: w1, h: qT(p, f), fontFace: FONT, fontSize: f * 0.85, color: SK.ink, valign: 'top', margin: 0 });
                slide.addText(tint(p.a) as string, { x: left + 0.65, y: y + qT(p, f), w: w1, h: aT(p, f), fontFace: FONT, fontSize: f, bold: true, color: theme.accent, transparency: show ? 0 : 100, valign: 'top', margin: 0 });
                y += Math.max(0.5, qT(p, f) + aT(p, f)) + gap;
            });
            return;
        }
        s.pairs.forEach((p, i) => {
            const q = 2 * i <= fno;
            const a = 2 * i + 1 <= fno;
            SK.marker(slide, theme, left, y + 0.04, 0.4, '›', !q);
            slide.addText(
                [
                    { text: p.q, options: { color: GRAY, fontSize: fs * 0.85, breakLine: true, paraSpaceAfter: 2, transparency: q ? 0 : 100 } },
                    { text: p.a, options: { color: theme.accent, bold: true, fontSize: fs, transparency: a ? 0 : 100 } },
                ],
                { x: left + 0.6, y, w: textW - 0.6, h: per - 0.1, fontFace: FONT, valign: 'top', margin: 0 },
            );
            y += per;
        });
        return;
    }
    let y = top;
    if (s.prompt) {
        const pf = fitSize([s.prompt], textW, 1.0, CLICKS ? 26 : 20, 13, 0);
        // Only the height it needs: the answer gets the rest.
        const ph = Math.min(1.0, (linesOf(s.prompt, textW, pf) * pf * 1.2) / 72 + 0.06);
        slide.addText(tint(s.prompt) as string, { x: left, y, w: textW, h: ph, fontFace: FONT, fontSize: pf, italic: !CLICKS, bold: CLICKS, color: CLICKS ? SK.ink : GRAY, valign: 'top', margin: 0, objectName: M.q });
        y += ph + 0.12;
    }
    const h = top + bodyH - y;
    // The answer on a white card with a shadow, a chevron at its side.
    SK.card(slide, theme, left, y, textW, h);
    if (s.bullets.length === 1) {
        SK.marker(slide, theme, left + 0.35, y + h / 2 - 0.25, 0.5, '›', false);
        const fs = fitSize(s.bullets, textW - 1.5, h - 0.4, 34, 18, 0);
        slide.addText(s.bullets[0], { x: left + 1.1, y: y + 0.2, w: textW - 1.4, h: h - 0.4, fontFace: FONT, fontSize: fs, bold: true, color: theme.accent, transparency: CLICKS && shown < 1 ? 100 : 0, valign: 'middle', margin: 0, objectName: ANIM_SHAPE });
    } else {
        addList(slide, s.bullets, left + 0.35, y + 0.3, textW - 0.7, h - 0.6, theme, !!s.numbered, CLICKS ? 32 : 26, shown, s.startAt);
    }
}

/**
 * A big idea, like the reference's "What is ...?" slide: a photo block at the left with a shadow, a soft band across
 * behind the headline, five dots, the idea in a heavy font in the main color, and the round chevron button.
 */
function boldSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, footer: string, headline: string, rest: string[], pic: PictureRef | null, data: string, language: string) {
    SK.page(slide, theme);
    const x0 = pic ? 6.9 : 1.2;
    const textW = W - x0 - 0.8;
    SK.panel(slide, theme, pic ? 4.6 : 0, 0.75, W - (pic ? 4.6 : 0) - (SK.id === 'editorial' ? 0 : 0.5), 3.4);
    if (pic) SK.photo(slide, theme, pic, data, 0.7, 0.55, 5.6, H - 1.45, language);
    SK.ornament(slide, theme, x0, 1.15, 1.2);
    if (s.tag) slide.addText(s.tag.toUpperCase(), { x: x0, y: 1.45, w: textW, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: theme.mid || theme.highlight, charSpacing: 2, margin: 0, valign: 'middle', objectName: M.tag });
    if (SK.upper) headline = headline.toUpperCase();
    const fs = headFit(headline, textW, 2.2, headline.length <= 50 ? 40 : 30, 16, 0.98);
    slide.addText(headline, { x: x0, y: 1.8, w: textW, h: 2.25, fontFace: SK.head, bold: SK.head !== 'Arial Black', italic: !!SK.italic, fontSize: fs, color: SK.titleColor(theme), valign: 'middle', margin: 0, lineSpacingMultiple: 0.98, fit: 'shrink', objectName: M.q });
    if (rest.length) {
        const rf = fitSize(rest, textW, 2.1, CLICKS ? 28 : 20, 13, 6);
        slide.addText(rest.join('\n'), { x: x0, y: 4.45, w: textW, h: 2.1, fontFace: FONT, fontSize: rf, color: SK.ink, valign: 'top', margin: 0, objectName: ANIM_LINES });
    }
    SK.button(slide, theme, W - 1.55, H - 1.45, 0.8);
    if (!CLICKS) slide.addText(footer, { x: x0, y: H - 0.55, w: textW - 1.2, h: 0.4, fontFace: FONT, fontSize: 10, color: theme.accent, margin: 0, valign: 'middle', objectName: M.footer });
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
    if (demo.kind === 'list' || demo.kind === 'reveal' || demo.kind === 'model') return;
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
    if (CLICKS) {
        clickDemo(slide, demo, f, at);
        return;
    }
    if (demo.kind !== 'plot' && demo.kind !== 'points' && demo.kind !== 'track') return;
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
        // Point k's coordinates show on click 2k (the class says where it goes), the point itself on click 2k + 1.
        demo.points.forEach((p, k) => {
            const c = at(p.x, p.y);
            dot(c, 0.28, theme.accent, 2 * k + 1 <= f);
            label(c, p.label, 2 * k + 1 <= f);
        });
        return;
    }
    // track: the trail first (under the marker), then the points, then the marker. The next position's coordinates
    // show on one click (the class says where it goes), the path to it on the next.
    const cs = demo.points.map((p) => at(p.x, p.y));
    const reached = Math.min(cs.length - 1, Math.floor(f / 2));
    for (let k = 0; k + 1 < cs.length; k++) {
        const a = cs[k];
        const b = cs[k + 1];
        const show = k + 1 <= reached;
        slide.addShape('line', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(0.01, Math.abs(b.x - a.x)), h: Math.max(0.01, Math.abs(b.y - a.y)), flipH: b.x < a.x !== b.y < a.y ? true : undefined, line: { color: theme.accent, width: 3, dashType: 'dash', transparency: show ? 0 : 100 } } as PptxGenJS.ShapeProps);
    }
    cs.forEach((c, k) => {
        dot(c, 0.22, theme.accent, k <= reached);
        label(c, demo.points[k].label, k <= reached);
    });
    const m = cs[reached];
    slide.addShape('ellipse', { x: m.x - 0.26, y: m.y - 0.26, w: 0.52, h: 0.52, fill: { color: pop, transparency: 15 }, line: { color: 'FFFFFF', width: 2.5 } });
}

/**
 * The simulations of style 'clicks': what the teacher would draw on the board, a click at a time. Lines are thin boxes
 * named "wipe <from>", so they grow from their side of the map.
 */
function clickDemo(slide: Slide, demo: Demo, f: number, at: (x: number, y: number) => { x: number; y: number }) {
    if (demo.kind === 'list' || demo.kind === 'reveal' || demo.kind === 'model') return;
    const { xMin, xMax, yMin, yMax, xStep, yStep } = demo.spec;
    const T = 0.055;
    const none = { type: 'none' as const };
    const across = (y: number, x1: number, x2: number, color: string, show: boolean, from = 'left', t = T) => {
        const a = at(Math.min(x1, x2), y);
        const b = at(Math.max(x1, x2), y);
        slide.addShape('rect', { x: a.x, y: a.y - t / 2, w: b.x - a.x, h: t, fill: { color, transparency: show ? 0 : 100 }, line: none, objectName: 'wipe ' + from } as PptxGenJS.ShapeProps);
    };
    const up = (x: number, y1: number, y2: number, color: string, show: boolean, from = 'bottom', t = T) => {
        const a = at(x, Math.max(y1, y2));
        const b = at(x, Math.min(y1, y2));
        slide.addShape('rect', { x: a.x - t / 2, y: a.y, w: t, h: b.y - a.y, fill: { color, transparency: show ? 0 : 100 }, line: none, objectName: 'wipe ' + from } as PptxGenJS.ShapeProps);
    };
    const dot = (p: { x: number; y: number }, show: boolean, color = POINT_COLOR, d = 0.24) => {
        const c = at(p.x, p.y);
        slide.addShape('ellipse', { x: c.x - d / 2, y: c.y - d / 2, w: d, h: d, fill: { color, transparency: show ? 0 : 100 }, line: { color: 'FFFFFF', width: 1.75 } });
    };
    const mid = at((xMin + xMax) / 2, (yMin + yMax) / 2);
    const label = (p: { x: number; y: number }, text: string, show: boolean, color = '1D2B2A', fs = 13) => {
        // Away from the middle of the map, so the label does not cover what the class looks at.
        const c = at(p.x, p.y);
        const w = Math.max(0.42, text.length * fs * 0.0078 + 0.22);
        const right = c.x >= mid.x;
        const x = right ? Math.min(c.x + 0.16, at(xMax, yMin).x - w) : Math.max(c.x - 0.16 - w, at(xMin, yMin).x);
        slide.addText(text, { shape: 'roundRect', rectRadius: 0.05, x, y: c.y - 0.44, w, h: 0.32, fill: { color: 'FFFFFF', transparency: show ? 0 : 100 }, line: { color, width: 1 }, fontFace: FONT, fontSize: fs, bold: true, color, transparency: show ? 0 : 100, align: 'center', valign: 'middle', margin: 0 } as PptxGenJS.TextPropsOptions);
    };
    const side = (a: DemoPoint, b: DemoPoint, show: boolean) => {
        if (a.y === b.y) across(a.y, a.x, b.x, BORDER_COLOR, show, b.x > a.x ? 'left' : 'right', 0.07);
        else if (a.x === b.x) up(a.x, a.y, b.y, BORDER_COLOR, show, b.y > a.y ? 'bottom' : 'top', 0.07);
        else {
            const p = at(a.x, a.y);
            const q = at(b.x, b.y);
            slide.addShape('line', { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y), flipV: q.x > p.x !== q.y > p.y, line: { color: BORDER_COLOR, width: 5, transparency: show ? 0 : 100 }, objectName: 'wipe ' + (q.x > p.x ? 'left' : 'right') } as PptxGenJS.ShapeProps);
        }
    };
    const border = (pts: DemoPoint[]) => pts.forEach((p, i) => side(p, pts[(i + 1) % pts.length], true));
    if (demo.kind === 'lines') {
        for (let y = yMin + yStep; y < yMax; y += yStep) across(y, xMin, xMax, LAT_COLOR, f >= 1, 'left', 0.045);
        for (let x = xMin + xStep; x < xMax; x += xStep) up(x, yMin, yMax, LON_COLOR, f >= 2, 'bottom', 0.045);
    } else if (demo.kind === 'plot') {
        across(demo.point.y, xMin, xMax, LAT_COLOR, f >= 1);
        up(demo.point.x, yMin, yMax, LON_COLOR, f >= 2);
        dot(demo.point, f >= 3);
        label(demo.point, demo.point.label, f >= 3);
    } else if (demo.kind === 'read') {
        across(demo.point.y, xMin, demo.point.x, LAT_COLOR, f >= 1, 'right');
        up(demo.point.x, yMin, demo.point.y, LON_COLOR, f >= 1, 'top');
        dot(demo.point, true, POINT_COLOR, 0.3);
    } else if (demo.kind === 'border') {
        demo.points.forEach((p, i) => {
            if (i) side(demo.points[i - 1], p, f >= i + 1);
        });
        side(demo.points[demo.points.length - 1], demo.points[0], f >= demo.points.length + 1);
        demo.points.forEach((p, i) => {
            dot(p, f >= i + 1, BORDER_COLOR);
            label(p, p.label, f >= i + 1, BORDER_COLOR, 12);
        });
    } else if (demo.kind === 'check') {
        border(demo.border);
        demo.points.forEach((p, i) => {
            dot(p, true, '1D2B2A', 0.18);
            label(p, p.tag || String(i + 1), true);
        });
    } else if (demo.kind === 'mark') {
        if (demo.border) border(demo.border);
        demo.points.forEach((p) => {
            dot(p, true, POINT_COLOR, 0.34);
            if (p.label) label(p, p.label, true, POINT_COLOR);
        });
    } else if (demo.kind === 'points') {
        demo.points.forEach((p, i) => {
            dot(p, f >= i + 1);
            label(p, p.label, f >= i + 1);
        });
    } else if (demo.kind === 'track') {
        demo.points.forEach((p, i) => {
            if (!i) return;
            const a = at(demo.points[i - 1].x, demo.points[i - 1].y);
            const b = at(p.x, p.y);
            slide.addShape('line', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(0.01, Math.abs(b.x - a.x)), h: Math.max(0.01, Math.abs(b.y - a.y)), flipH: b.x < a.x !== b.y < a.y ? true : undefined, line: { color: POINT_COLOR, width: 3, dashType: 'dash', transparency: f >= i ? 0 : 100 }, objectName: 'wipe ' + (b.x < a.x ? 'right' : 'left') } as PptxGenJS.ShapeProps);
        });
        demo.points.forEach((p, i) => {
            dot(p, f >= i);
            label(p, p.label, f >= i);
        });
    }
}

/** The parts of a model, one more with every click: number, name, and in a few words what it does. */
function partList(slide: Slide, theme: SlideTheme, items: string[], ask: string, x: number, y0: number, w: number, h: number, shown: number) {
    const tw = w - 0.52;
    const split = items.map((t) => {
        const m = /^([^:]{2,30}):\s+(.+)$/.exec(t);
        return m ? [m[1], m[2]] : [t, ''];
    });
    const askH = (f: number) => (ask ? (linesOf(ask, w, f, 0.5) * f * 1.2) / 72 + 0.2 : 0);
    const tall = (p: string[], f: number) => Math.max(0.42, ((linesOf(p[0], tw, f, 0.49) * f + (p[1] ? linesOf(p[1], tw, f * 0.86, 0.46) * f * 0.86 : 0)) * 1.2) / 72 + 0.03);
    const all = (f: number) => askH(f) + split.reduce((t, p) => t + tall(p, f), 0);
    let f = 24;
    while (f > 13 && all(f) + 0.08 * (items.length - 1) > h) f -= 1;
    const gap = Math.min(0.26, items.length > 1 ? (h - all(f)) / (items.length - 1) : 0);
    let y = y0;
    if (ask) {
        slide.addText(ask, { x, y, w, h: askH(f) - 0.1, fontFace: FONT, fontSize: f, bold: true, color: SK.ink, valign: 'top', margin: 0 });
        y += askH(f);
    }
    split.forEach((p, i) => {
        const t = i < shown ? 0 : 100;
        const rh = tall(p, f);
        // In the practice the numbers stand there from the start: the class fills in the names.
        SK.marker(slide, theme, x, y + 0.01, 0.38, String(i + 1), ask ? false : t === 100);
        slide.addText([{ text: p[0], options: { bold: !!p[1] || !!ask, fontSize: f, breakLine: !!p[1] } }, ...(p[1] ? [{ text: p[1], options: { fontSize: f * 0.86 } }] : [])], { x: x + 0.52, y, w: tw, h: rh, fontFace: FONT, fontSize: f, color: SK.ink, transparency: t, valign: rh <= 0.45 ? 'middle' : 'top', margin: 0 });
        y += rh + gap;
    });
}

/** A model from structures.ts as PowerPoint shapes, in the state after f clicks. Its box is 100 by 80 units. */
function drawModel(slide: Slide, m: Model, mode: 'build' | 'quiz' | 'show' | 'blank', part: number | undefined, f: number, box: { x: number; y: number; w: number }) {
    const u = box.w / 100;
    const X = (v: number) => box.x + v * u;
    const Y = (v: number) => box.y + v * u;
    const none = { type: 'none' as const };
    const bright = (p: number) => part === undefined || p === part || p < 0;
    m.pieces.forEach((p) => {
        // Parts the slide does not speak of stay pale.
        const t = mode === 'build' && p.step > f ? 100 : bright(p.part) || (p.also !== undefined && bright(p.also)) ? 0 : 78;
        // (On the page to label, the words inside the drawing would give the answers away.)
        if (p.s === 'text') {
            if ((mode === 'quiz' || mode === 'blank') && /[a-z]{3}/i.test(p.text || '')) return;
            slide.addText(p.text || '', { x: X(p.x), y: Y(p.y), w: p.w * u, h: p.h * u, fontFace: FONT, fontSize: p.fs || 16, bold: true, color: p.color || INK, transparency: t, align: 'center', valign: 'middle', margin: 0 });
            return;
        }
        const line = p.stroke ? { color: p.stroke, width: p.lw || 1, transparency: t, ...(p.dash ? { dashType: 'sysDash' as const } : {}) } : none;
        if (p.s === 'line') {
            slide.addShape('line', { x: X(Math.min(p.x, p.x + p.w)), y: Y(Math.min(p.y, p.y + p.h)), w: Math.abs(p.w) * u, h: Math.abs(p.h) * u, flipV: p.w > 0 !== p.h > 0 && p.w !== 0 && p.h !== 0, line } as PptxGenJS.ShapeProps);
            return;
        }
        if (p.s === 'path' && p.pts) {
            const xs = p.pts.map((q) => q[0]);
            const ys = p.pts.map((q) => q[1]);
            const x0 = Math.min(...xs);
            const y0 = Math.min(...ys);
            const pts = p.pts.map(([x, y], i) => ({ x: (x - x0) * u, y: (y - y0) * u, ...(i ? {} : { moveTo: true }) })) as Record<string, unknown>[];
            if (p.close) pts.push({ close: true });
            slide.addShape('custGeom' as 'rect', { x: X(x0), y: Y(y0), w: Math.max(0.01, (Math.max(...xs) - x0) * u), h: Math.max(0.01, (Math.max(...ys) - y0) * u), ...(p.fill ? { fill: { color: p.fill, transparency: t } } : {}), line, points: pts } as unknown as PptxGenJS.ShapeProps);
            return;
        }
        slide.addShape(p.s as 'rect', { x: X(p.x), y: Y(p.y), w: p.w * u, h: p.h * u, ...(p.rot ? { rotate: p.rot } : {}), ...(p.s === 'roundRect' ? { rectRadius: 0.1 } : {}), ...(p.fill ? { fill: { color: p.fill, transparency: t } } : {}), line } as PptxGenJS.ShapeProps);
    });
    m.parts.forEach((p, i) => {
        const at = mode === 'build' ? (m.labelAt ? m.labelAt[i] : i + 1) : 0;
        const on = mode !== 'build' || at <= f;
        const t = !on ? 100 : part === undefined || part === i ? 0 : 100;
        // A slide about one part names only that part.
        if (part !== undefined && part !== i) return;
        const fs = 15;
        const text = mode === 'blank' ? '' : p.name;
        const w = Math.max(mode === 'blank' ? 1.45 : 0.6, p.name.length * fs * 0.0082 + 0.24);
        const h = 0.36;
        const cx = Math.max(box.x + w / 2, Math.min(box.x + box.w - w / 2, X(p.label[0])));
        const cy = Y(p.label[1]);
        // The pointer: from the side of the label that faces the part.
        const ax = X(p.at[0]);
        const ay = Y(p.at[1]);
        const fromX = Math.abs(ax - cx) < w / 2 ? ax : ax > cx ? cx + w / 2 : cx - w / 2;
        const fromY = Math.abs(ax - cx) < w / 2 ? (ay > cy ? cy + h / 2 : cy - h / 2) : cy;
        slide.addShape('line', { x: Math.min(fromX, ax), y: Math.min(fromY, ay), w: Math.abs(ax - fromX), h: Math.abs(ay - fromY), flipV: ax > fromX !== ay > fromY && ax !== fromX && ay !== fromY, line: { color: INK, width: 1.5, transparency: t } } as PptxGenJS.ShapeProps);
        slide.addShape('ellipse', { x: ax - 0.045, y: ay - 0.045, w: 0.09, h: 0.09, fill: { color: INK, transparency: t }, line: none });
        const plate = (show: boolean, label: string, color: string, back: string) => slide.addText(label, { shape: 'roundRect', rectRadius: 0.05, x: cx - w / 2, y: cy - h / 2, w, h, fill: { color: back, transparency: show ? 0 : 100 }, line: { color: INK, width: 1.25, transparency: show ? 0 : 100 }, fontFace: FONT, fontSize: fs, bold: true, color, transparency: show ? 0 : 100, align: 'center', valign: 'middle', margin: 0 } as PptxGenJS.TextPropsOptions);
        if (mode === 'quiz') {
            plate(true, String(i + 1), 'FFFFFF', INK);
            plate(f >= i + 1, p.name, INK, 'FFF4C7');
        } else plate(t === 0, mode === 'blank' ? i + 1 + '.' : text, INK, 'FFFFFF');
    });
    if (m.note && mode !== 'quiz') slide.addText(m.note, { x: box.x + box.w - 4.2, y: box.y + box.w * 0.8 - 0.02, w: 4.2, h: 0.24, fontFace: FONT, fontSize: 10, italic: true, color: GRAY, align: 'right', valign: 'middle', margin: 0 });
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
    const shownLines = CLICKS
        ? s.bulletAt
            ? s.bulletAt.filter((c) => c <= fno).length
            : s.demo && s.demo.kind !== 'mark' && s.demo.kind !== 'model'
              ? fno
              : undefined
        : !s.demo
        ? undefined
        : s.demo.kind === 'plot'
          ? fno + 1
          : s.demo.kind === 'points'
            ? Math.floor(fno / 2) + 1
            : s.demo.kind === 'track'
              ? Math.min(s.demo.points.length, 1 + Math.floor((fno + 1) / 2))
              : s.demo.kind === 'list'
                ? fno + 1
                : undefined;
    const own = s.picture && pics[s.picture.id] ? s.picture : null;
    let layout = s.layout;
    const model = s.demo && s.demo.kind === 'model' ? modelOf(s.demo.id) : null;
    if (model && s.demo && s.demo.kind === 'model') {
        // A model: as large as the slide allows at the left, the title and its words at the right (as the maps).
        const mw = 7.7;
        const mh = 6.5;
        const mx = 0.35;
        const my = (H - mh) / 2;
        const x2 = mx + mw + 0.4;
        const w2 = W - 0.6 - x2;
        frame(slide, theme, { ...s, tag: '' }, footer, W - 0.6, x2);
        slide.addShape('rect', { x: mx, y: my, w: mw, h: mh, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 }, objectName: M.picFrame });
        drawModel(slide, model, s.demo.mode, s.demo.part, fno, { x: mx + 0.15, y: my + (mh - ((mw - 0.3) * 80) / 100) / 2, w: mw - 0.3 });
        if (s.demo.mode === 'build' || s.demo.mode === 'quiz') partList(slide, theme, s.bullets, s.demo.mode === 'quiz' ? s.question : '', x2, 2.35, w2, H - 2.35 - 0.95, fno);
        else addList(slide, s.bullets, x2, 2.45, w2, H - 2.45 - 1.0, theme, !!s.numbered, 24, shownLines);
        return;
    }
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
    if (layout === 'picture' && pic && !isPhoto(pic) && pic.width > 0 && pic.height > 0 && pic.width / pic.height < (CLICKS ? 1.8 : 1.45)) {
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
        // (In the narrow column the part's name would run into the design's ornaments: the title is enough there.)
        frame(slide, theme, CLICKS ? { ...s, tag: '' } : s, footer, W - 0.6, x2);
        slide.addShape('rect', { x: mx, y: my, w: mw, h: mh, fill: { color: 'FFFFFF' }, line: { color: LINE, width: 0.75 }, objectName: M.picFrame });
        if (pic.diagram) {
            // (Room under a found diagram for who drew it.)
            const b = contain(pic, mx + 0.08, my + 0.08, mw - 0.16, mh - 0.4);
            slide.addImage({ data: data0(pic), x: b.x, y: b.y, w: b.w, h: b.h, objectName: M.pic });
        } else slide.addImage({ data: data0(pic), x: mx + 0.04, y: my + 0.04, w: mw - 0.08, h: mh - 0.08, objectName: M.pic });
        // Who drew a found diagram, and its license, under it.
        const by = pic.diagram ? credit(pic, language) : '';
        if (by) slide.addText(by, { x: mx + 0.1, y: my + mh - 0.27, w: mw - 0.2, h: 0.22, fontFace: FONT, fontSize: 8, color: GRAY, align: 'left', valign: 'middle', margin: 0, objectName: M.credit });
        if (s.demo) drawGridDemo(slide, theme, s.demo, fno, { x: mx + 0.04, y: my + 0.04, w: mw - 0.08, h: mh - 0.08 });
        if (s.demo) drawReveal(slide, s.demo, fno, { x: mx + 0.04, y: my + 0.04, w: mw - 0.08, h: mh - 0.08 });
        const t2 = 2.45;
        const w2 = W - 0.6 - x2;
        if (s.demo && s.demo.kind === 'check') {
            const few = s.demo.points.length <= 3;
            const row = Math.min(1.25, (H - t2 - 0.95) / s.demo.points.length);
            s.demo.points.forEach((p, i) => {
                const y = t2 + i * row;
                const show = i < fno;
                const c = p.inside ? INSIDE_COLOR : POINT_COLOR;
                slide.addText(p.tag || String(i + 1), { shape: 'roundRect', rectRadius: 0.06, x: x2, y: y + 0.02, w: 0.4, h: 0.38, fill: { color: '1D2B2A' }, line: { color: '1D2B2A', width: 0 }, fontFace: FONT, fontSize: 15, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 } as PptxGenJS.TextPropsOptions);
                slide.addText(tint(p.label) as string, { x: x2 + 0.55, y, w: w2 - 0.55, h: 0.42, fontFace: FONT, fontSize: 24, color: SK.ink, valign: 'middle', margin: 0 });
                slide.addText([{ text: p.verdict + (p.why ? '. ' : ''), options: { bold: true, color: c } }, ...(p.why ? [{ text: p.why, options: { fontSize: few ? 17 : 15, color: SK.ink } }] : [])], { x: x2 + 0.55, y: y + 0.42, w: w2 - 0.55, h: row - 0.46, fontFace: FONT, fontSize: 21, color: c, transparency: show ? 0 : 100, valign: 'top', margin: 0 });
            });
            return;
        }
        if (s.question) slide.addText(tint(s.question) as string, { x: x2, y: t2, w: w2, h: 1.3, fontFace: FONT, fontSize: 20, bold: true, color: SK.ink, valign: 'top', margin: 0, fit: 'shrink', objectName: M.q });
        addList(slide, s.bullets, x2, t2 + (s.question ? 1.4 : 0), w2, H - t2 - 1.0 - (s.question ? 1.4 : 0), theme, !!s.numbered, s.bullets.length > 6 ? 16 : CLICKS ? 24 : 20, shownLines);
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
        if (SK.id === 'editorial') slide.addShape('rect', { x: big ? px - 0.25 : px + 0.3, y: py + 0.35, w: pw, h: ph, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 } });
        SK.photo(slide, theme, pic, data, px, py, pw, ph, language);
        const round = extra && pics[extra.id] && extra.id !== pic.id && isPhoto(extra) ? extra : null;
        if (round && !big) SK.round(slide, theme, round, pics[round.id], px, py + ph - 0.95, 1.45);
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
        const reveal = CLICKS && s.reveal && s.reveal.length ? s.reveal : null;
        const panelH = rest.length || reveal ? (reveal ? Math.min(2.3, bodyH * 0.55) : 2.8) : bodyH - 0.1;
        // The question on a white card with a shadow; a round badge with "?" (or a TRUE or FALSE pill) at its left.
        SK.card(slide, theme, left, top, textW, panelH);
        let qx = left + 1.55;
        let qy = top + 0.25;
        if (layout === 'truefalse') {
            const tf = language === 'Filipino' ? 'TAMA o MALI?' : 'TRUE or FALSE?';
            slide.addShape('roundRect', { x: left + 0.4, y: top + 0.3, w: 2.9, h: 0.5, rectRadius: 0.25, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
            slide.addText(tf, { x: left + 0.4, y: top + 0.3, w: 2.9, h: 0.5, fontFace: FONT, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, objectName: M.badge });
            qx = left + 0.45;
            qy = top + 0.95;
        } else {
            SK.badge(slide, theme, left + 0.4, top + panelH / 2 - 0.45, 0.9, '?');
        }
        const qh = panelH - (qy - top) - 0.25;
        const qw = left + textW - 0.4 - qx;
        const qs = fitSize([q], qw, qh, 36, 20, 0);
        slide.addText(tint(q) as string, { x: qx, y: qy, w: qw, h: qh, fontFace: FONT, fontSize: qs, bold: true, color: SK.ink, align: 'left', valign: 'middle', margin: 0, objectName: M.q });
        if (reveal) {
            const show = fno >= 1;
            const ay = top + panelH + 0.25;
            const ah = bodyH - panelH - 0.3;
            const fs = fitSize(reveal, textW - 0.9, ah - 0.3, 32, 15, 4);
            slide.addShape('roundRect', { x: left, y: ay, w: textW, h: ah, rectRadius: 0.08, fill: { color: theme.accent, transparency: show ? 0 : 100 }, line: { color: theme.accent, width: 0 } });
            slide.addText(reveal.map((x, i) => ({ text: x, options: { breakLine: i < reveal.length - 1 } })), { x: left + 0.45, y: ay + 0.12, w: textW - 0.9, h: ah - 0.24, fontFace: FONT, fontSize: fs, bold: true, color: 'FFFFFF', transparency: show ? 0 : 100, valign: 'middle', margin: 0, paraSpaceAfter: 4 });
            return;
        }
        if (rest.length) addList(slide, rest, left, top + panelH + 0.25, textW, bodyH - panelH - 0.25, theme, false, 22);
        return;
    }
    if (layout === 'problem') {
        // A worked example's problem (the solution is on the next slide).
        const panelH = bodyH - 0.1;
        SK.card(slide, theme, left, top, textW, panelH);
        const tag = language === 'Filipino' ? 'HALIMBAWA' : 'EXAMPLE';
        slide.addShape('roundRect', { x: left + 0.4, y: top + 0.3, w: 2.3, h: 0.5, rectRadius: 0.25, fill: { color: theme.accent }, line: { color: theme.accent, width: 0 } });
        slide.addText(tag, { x: left + 0.4, y: top + 0.3, w: 2.3, h: 0.5, fontFace: FONT, fontSize: 14, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0, objectName: M.badge });
        const qh = panelH - 1.05;
        const qs = fitSize([s.question], textW - 0.8, qh, 34, 18, 0);
        slide.addText(s.question, { x: left + 0.4, y: top + 0.85, w: textW - 0.8, h: qh, fontFace: FONT, fontSize: qs, bold: true, color: SK.ink, align: 'left', valign: 'middle', margin: 0, objectName: M.q });
        return;
    }
    if (layout === 'answer') {
        answerBody(slide, s, theme, top, bodyH, textW, left, shownLines, fno);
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
            SK.card(slide, theme, x, y, cw, ch);
            SK.marker(slide, theme, x + 0.25, y + 0.22, 0.5, '›', false);
            const fs = fitSize([term, meaning], cw - 1.3, ch - 0.35, 22, 12, 6);
            slide.addText(
                [
                    { text: term, options: { fontFace: SK.head, bold: SK.head !== 'Arial Black', italic: !!SK.italic, color: SK.titleColor(theme), fontSize: fs + 1, breakLine: !!meaning } },
                    ...(meaning ? [{ text: meaning, options: { color: SK.ink, fontSize: fs } }] : []),
                ],
                { x: x + 0.95, y: y + 0.18, w: cw - 1.2, h: ch - 0.36, fontFace: FONT, valign: 'top', margin: 0, paraSpaceAfter: 6, objectName: ANIM_SHAPE },
            );
        });
        if (!terms.length && s.question) addList(slide, [s.question], left, top, textW, bodyH, theme, false);
        return;
    }
    if (layout === 'steps' && s.table) {
        // Group work that needs its data: the steps at the left, the table at the right, for the whole activity.
        const t = s.table;
        const tw2 = Math.min(6.2, textW * 0.5);
        const lw = textW - tw2 - 0.45;
        addList(slide, s.bullets, left, top, lw, bodyH, theme, true, 24);
        const rowH = Math.min(0.5, bodyH / (t.rows.length + 1));
        const fsT = Math.max(12, Math.min(20, Math.floor(rowH * 72 * 0.58)));
        const head = t.headers.map((h, j) => ({ text: h, options: { bold: true, color: 'FFFFFF', fill: { color: j === 1 ? LAT_COLOR : j === 2 ? LON_COLOR : theme.accent }, fontSize: fsT - 1, align: (j ? 'center' : 'left') as PptxGenJS.HAlign } }));
        const body = t.rows.map((row, i) => row.map((c, j) => ({ text: c, options: { bold: j === 1 || j === 2, color: j === 1 ? LAT_COLOR : j === 2 ? LON_COLOR : INK, fill: { color: i % 2 ? LIGHT : 'FFFFFF' }, fontSize: fsT, align: (j ? 'center' : 'left') as PptxGenJS.HAlign } })));
        const widths = t.widths && t.widths.length === t.headers.length ? t.widths : t.headers.map(() => 1 / t.headers.length);
        slide.addTable([head, ...body] as PptxGenJS.TableRow[], { x: right - tw2, y: top, w: tw2, colW: widths.map((x) => x * tw2), rowH, fontFace: FONT, border: { type: 'solid', pt: 1, color: LINE }, valign: 'middle', margin: 0.03, autoPage: false });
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
    if (!CLICKS && !pic && extra && pics[extra.id] && isPhoto(extra) && (layout === 'bullets' || layout === 'steps') && items.length <= 5 && textW > 9) {
        SK.round(slide, theme, extra, pics[extra.id], W - 2.75, 4.35, 3.1);
        tw = textW - 4.2;
    }
    if (layout === 'example') {
        SK.card(slide, theme, left, y - 0.05, tw, h + 0.1);
        addList(slide, items, left + 0.25, y + 0.15, tw - 0.5, h - 0.3, theme, true, 28, shownLines);
        return;
    }
    addList(slide, items, left, y, tw, h, theme, numbered, s.small ? 20 : CLICKS ? 32 : 28, shownLines);
}

/**
 * The opening, like the reference's cover: the title photo filling the left part with a round cut-out of a photo
 * overlapping it; at the right five dots and a line, the title in two tones (a lighter first part, a bigger deeper
 * second part), a soft band with the session's focus, and the round chevron button.
 */
function titleSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, pics: Record<string, string>, language: string, extra: PictureRef | null = null) {
    if (SK.cover) {
        SK.cover(slide, theme, s, pics, language, extra);
        if (s.notes) slide.addNotes(s.notes);
        return;
    }
    slide.background = { color: theme.bg };
    const pic = s.picture && pics[s.picture.id] ? s.picture : null;
    const px = pic ? 5.6 : 0;
    if (pic) {
        coverPhoto(slide, pic, pics[pic.id], 0, 0, px, H, language);
        const round = extra && pics[extra.id] && extra.id !== pic.id ? extra : pic;
        if (isPhoto(round)) circlePhoto(slide, round, pics[round.id], px - 0.6, H / 2 + 0.2, 3.3);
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
    slide.addText(runs, { x: x0, y: 1.5, w: tw, h: 2.8, fontFace: SK.head, valign: 'bottom', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title });
    if (s.bullets[0]) {
        slide.addShape('rect', { x: x0 - 0.45, y: 4.6, w: W - x0 + 0.45, h: 1.55, fill: { color: theme.soft }, line: { color: theme.soft, width: 0 }, objectName: M.panel });
        slide.addText(s.bullets[0], { x: x0, y: 4.7, w: tw - 1.3, h: 1.35, fontFace: FONT, fontSize: 22, bold: true, color: INK, valign: 'middle', margin: 0, fit: 'shrink', objectName: M.subtitle });
    }
    circleButton(slide, theme, W - 1.55, 5.0, 0.85);
    if (s.notes) slide.addNotes(s.notes);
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
    const small = (w: string) => SMALL_WORD.test(w.toUpperCase().replace(/[,.:;]$/, ''));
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
    if (SK.id === 'editorial') slide.background = { color: theme.soft };
    else SK.page(slide, theme);
    if (SK.id !== 'editorial') SK.panel(slide, theme, 0.5, 2.0, W - 1.0, 3.5);
    SK.ornament(slide, theme, 0.9, 2.3, 2.2);
    const text = SK.upper ? s.title.toUpperCase() : s.title;
    slide.addText(text, { x: 0.9, y: 2.6, w: W - 1.8, h: 1.8, fontFace: SK.head, bold: SK.head !== 'Arial Black', italic: !!SK.italic, fontSize: headFit(text, W - 1.8, 1.8, 60, 24), color: SK.titleColor(theme), align: 'left', valign: 'middle', margin: 0, objectName: M.title });
    if (s.bullets[0]) slide.addText(s.bullets[0], { x: 0.9, y: 4.45, w: W - 1.8, h: 0.7, fontFace: FONT, fontSize: 22, color: SK.ink, align: 'left', valign: 'top', margin: 0, objectName: M.subtitle });
    SK.button(slide, theme, W - 1.7, H - 1.6, 0.85);
}

/** The cover on the lesson's drawn picture: the title on the design's own card at the left. */
function artCover(slide: Slide, theme: SlideTheme, s: ComposedSlide, picture: string) {
    slide.background = { color: theme.dark };
    slide.addImage({ data: picture, x: 0, y: 0, w: W, h: H, objectName: M.pic });
    const x = 0.55;
    const y = 0.75;
    const w = 6.5;
    const h = 5.9;
    SK.card(slide, theme, x, y, w, h);
    const inner = w - 1.0;
    if (s.tag) slide.addText(s.tag.toUpperCase(), { x: x + 0.5, y: y + 0.4, w: inner, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, charSpacing: 2, color: theme.accent, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
    // Measured in the letters it is printed in: capitals are wider.
    const title = layoutCoverTitle(SK.upper ? s.title.toUpperCase() : s.title, inner, 3.0);
    slide.addText(
        title.parts.map((p, i) => ({ text: p.text, options: { fontSize: p.size, color: p.big ? SK.titleColor(theme) : theme.mid || theme.accent, breakLine: i < title.parts.length - 1 } })),
        { x: x + 0.5, y: y + 0.85, w: inner, h: 3.0, fontFace: SK.head, bold: SK.head !== 'Arial Black', italic: !!SK.italic, valign: 'middle', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title },
    );
    SK.ornament(slide, theme, x + 0.5, y + 4.05, 1.6);
    if (s.bullets[0]) slide.addText(s.bullets[0], { x: x + 0.5, y: y + 4.35, w: inner, h: 1.1, fontFace: FONT, fontSize: 18, bold: true, color: SK.ink, valign: 'top', margin: 0, fit: 'shrink', objectName: M.subtitle });
    if (s.notes) slide.addNotes(s.notes);
}

/** A part of the lesson opens: its name, big, on the design's card over a window of the lesson's drawn scene. */
function partTitleSlide(slide: Slide, theme: SlideTheme, s: ComposedSlide, picture: string) {
    if (!picture) {
        dividerSlide(slide, theme, s);
        return;
    }
    slide.background = { color: theme.dark };
    slide.addImage({ data: picture, x: 0, y: 0, w: W, h: H, objectName: M.pic });
    const w = 7.8;
    const h = 3.6;
    const x = 0.7;
    const y = (H - h) / 2;
    SK.card(slide, theme, x, y, w, h);
    const inner = w - 1.1;
    if (s.bullets[0]) slide.addText(s.bullets[0].toUpperCase(), { x: x + 0.55, y: y + 0.45, w: inner, h: 0.4, fontFace: FONT, fontSize: 15, bold: true, charSpacing: 3, color: theme.accent, margin: 0, valign: 'middle', fit: 'shrink', objectName: M.tag });
    const text = SK.upper ? s.title.toUpperCase() : s.title;
    slide.addText(text, { x: x + 0.55, y: y + 0.95, w: inner, h: 1.9, fontFace: SK.head, bold: SK.head !== 'Arial Black', italic: !!SK.italic, fontSize: headFit(text, inner, 1.9, 56, 26), color: SK.titleColor(theme), valign: 'middle', margin: 0, lineSpacingMultiple: 0.95, objectName: M.title });
    SK.ornament(slide, theme, x + 0.55, y + h - 0.6, 2.2);
    if (s.notes) slide.addNotes(s.notes);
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

/** For pptxgenjs: inches (EMU when far) and the turn. */
function pos(p: Placed) {
    return { x: inch(p.x), y: inch(p.y), w: inch(p.w), h: inch(p.h), rotate: p.rotate };
}

/** Lines of text a cell needs (a rough count, from the font size and the cell width). */
function cellLines(text: string, widthIn: number, pt: number): number {
    const perLine = Math.max(1, Math.floor(widthIn / ((pt / 72) * 0.5)));
    return Math.max(1, text.split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(part.length / perLine)), 0));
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
    // (A line that grows from its side keeps that in its name until finishDeck has animated it.)
    const name = (o?: Record<string, unknown>) => '!!c' + j + '-' + n++ + (o && /^wipe /.test(String(o.objectName || '')) ? '~' + String(o.objectName) : '');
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
        if (Array.isArray(o.points)) {
            const m = (v: unknown) => (typeof v === 'number' ? v * k : v);
            r.points = (o.points as Record<string, unknown>[]).map((pt) => {
                const q: Record<string, unknown> = { ...pt, x: m(pt.x), y: m(pt.y) };
                const c = pt.curve as Record<string, unknown> | undefined;
                if (c) q.curve = { ...c, x1: m(c.x1), y1: m(c.y1), x2: m(c.x2), y2: m(c.y2), hR: m(c.hR), wR: m(c.wR) };
                return q;
            });
        }
        if (o.bullet) r.bullet = o.bullet === true ? { indent: 27 * k } : { ...(o.bullet as object), indent: (((o.bullet as { indent?: number }).indent ?? 27) as number) * k };
        return r;
    };
    const runs = (t: unknown) => (Array.isArray(t) ? (t as { text: string; options?: Record<string, unknown> }[]).map((x) => ({ text: x.text, options: x.options ? sc(x.options, false) : undefined })) : t);
    const target = {
        __real: real,
        __primary: primary,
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
            real.addShape(shape, { ...(sc(o, true) as PptxGenJS.ShapeProps), objectName: name(o) });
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
    _tween = 0,
    photos: { ref: PictureRef; data: string }[] = [],
    scene = '',
) {
    // With clicks, every card is one slide (its steps are animations on it); pages to print stay outside the journey.
    const pages = CLICKS ? slides.filter((s) => s.hidden) : [];
    const stops = CLICKS ? slides.map((s, card) => ({ card, group: 0, frame: clicksOf(s) - 1 })).filter((st) => !slides[st.card].hidden) : deckStops(slides);
    const aside = CLICKS ? new (pptx.constructor as new () => PptxGenJS)() : null;
    if (aside) aside.layout = 'LAYOUT_WIDE';
    const objectsOf = (s: Slide) => (s as unknown as SlideObjects)._slideObjects as { options?: Record<string, unknown> }[];
    const boardColor = mix(theme.soft, theme.accent, 0.14);
    const cardColor = (s: ComposedSlide) => (s.layout === 'divider' ? theme.soft : theme.bg);
    // The cards in order (each once), and where each one sits.
    const order: number[] = [];
    stops.forEach((st) => {
        if (order[order.length - 1] !== st.card) order.push(st.card);
    });
    const at = (card: number) => order.indexOf(card);
    // The move from the card before (a) to this card (b): the camera travels one screen and a bit to the right, a
    // little up or down. On the slide of a, card b waits there, shrunk and tilted; on the slide of b, card a waits at
    // the opposite place. Morph flies both in one continuous move: a shrinks as it leaves, b grows as it lands.
    const stepTo = (b: number) => ({ x: W * 1.3, y: H * 0.32 * Math.sin(at(b) * 1.7 + 0.6) });
    const tilt = (card: number) => (card === order[0] ? 0 : 9 * Math.sin(card * 2.3) + 3 * Math.sin(card * 0.9 + 1));
    // Halfway, both slides are at (1 + AWAY) / 2 = 70% of the screen, with an open stretch of route between them.
    const AWAY = 0.4;
    const cam: Cam = { x: 0, y: 0, r: 0, s: 1.003 };
    const own: Pose = { x: 0, y: 0, r: 0, k: 1 };

    // The background picture: on every slide, behind everything (hidden while a slide fills the screen), panning a
    // little further at each slide, so it moves with every transition. It wraps around every few slides (fading then).
    // The lesson's drawn scene when there is one (no credit: drawn for this lesson), else its widest photo.
    const photo = scene ? { ref: null, data: scene } : photos[0] || null;
    const aspect = scene ? 21 / 9 : photo && photo.ref ? Math.max(0.6, (photo.ref.width || 4) / (photo.ref.height || 3)) : 1.5;
    const bgW = Math.max(W * 2.6, H * 2 * aspect);
    const bgH = bgW / aspect;
    const range = bgW - W * 1.15;
    const pan = W * 0.25;
    const bgAt = (idx: number) => {
        const travelled = idx * pan;
        const lap = Math.floor(travelled / range);
        const off = travelled - lap * range;
        return { lap, x: (W - bgW) / 2 + range / 2 - off, y: (H - bgH) / 2 + H * 0.12 * Math.sin(idx * 0.8) };
    };
    const photoCredit = photo && photo.ref ? credit(photo.ref, language) : '';

    stops.forEach((st, i) => {
        const slide = pptx.addSlide();
        slide.background = { color: photo ? theme.dark : boardColor };
        const idx = at(st.card);
        const prev = idx > 0 ? order[idx - 1] : -1;
        const next = idx + 1 < order.length ? order[idx + 1] : -1;
        // The background.
        if (photo) {
            const b = bgAt(idx);
            slide.addImage({ data: photo.data, x: b.x, y: b.y, w: bgW, h: bgH, objectName: '!!bg' + b.lap });
            if (photoCredit) slide.addText(photoCredit, { x: 0.25, y: H - 0.27, w: W - 0.5, h: 0.24, fontFace: FONT, fontSize: 8, color: 'FFFFFF', align: 'right', valign: 'middle', margin: 0, objectName: '!!bgcredit' });
        }
        // Where the cards before and after wait (centers, from the middle of the screen).
        const vNext = next >= 0 ? stepTo(next) : null;
        const vPrev = prev >= 0 ? stepTo(st.card) : null;
        const pPrev = vPrev ? { x: -vPrev.x, y: -vPrev.y } : null;
        // The route through them: a dark line from card to card.
        const route = (from: { x: number; y: number }, to: { x: number; y: number }, name: string) => {
            const x1 = W / 2 + from.x;
            const y1 = H / 2 + from.y;
            const x2 = W / 2 + to.x;
            const y2 = H / 2 + to.y;
            slide.addShape('line', { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(0.01, Math.abs(x2 - x1)), h: Math.max(0.01, Math.abs(y2 - y1)), flipH: x2 < x1 !== y2 < y1, line: { color: theme.dark, width: 5 }, objectName: name } as PptxGenJS.ShapeProps);
        };
        if (pPrev) route(pPrev, { x: 0, y: 0 }, '!!route' + prev + '-' + st.card);
        if (vNext) route({ x: 0, y: 0 }, vNext, '!!route' + st.card + '-' + next);
        // The cards before and after, shrunk and tilted just off the screen (their photos, not the decorations).
        if (pPrev) {
            const last = [...stops.slice(0, i)].reverse().find((x) => x.card === prev);
            draw(cardOnBoard(slide, cam, { x: pPrev.x, y: pPrev.y, r: tilt(prev), k: AWAY }, prev, false, cardColor(slides[prev]), i + 1), slides[prev], last ? last.frame : 0);
        }
        if (vNext) {
            const n0 = objectsOf(slide).length;
            draw(cardOnBoard(slide, cam, { x: vNext.x, y: vNext.y, r: tilt(next), k: AWAY }, next, false, cardColor(slides[next]), i + 1), slides[next], 0);
            // What comes by a click on the next card is not there yet: nothing for Morph to bring in early.
            if (CLICKS) {
                const list = objectsOf(slide);
                for (let q = list.length - 1; q >= n0; q--) if (unseen(list[q])) list.splice(q, 1);
            }
        }
        // This slide's card, filling the screen.
        const from = objectsOf(slide).length;
        draw(cardOnBoard(slide, cam, own, st.card, true, cardColor(slides[st.card]), i + 1), slides[st.card], st.frame);
        if (aside && st.frame > 0) nameClicks(slide, from, (f) => {
            const t = aside.addSlide();
            draw(cardOnBoard(t, cam, own, st.card, true, cardColor(slides[st.card]), i + 1), slides[st.card], f);
            return t;
        }, st.frame + 1);
    });
    pages.forEach((s) => {
        const slide = pptx.addSlide();
        draw(slide, s, 0);
        (slide as unknown as { hidden: boolean }).hidden = true;
    });
}

/** The .pptx of session k (null when the session has no slides yet). `pics` holds the image data of the pictures. */
export async function buildDeck(d: PlanData, k: number, pics: Record<string, string>, style: DeckStyle = 'journey', design: DesignId = designOf(d.form.design).id): Promise<PptxGenJS | null> {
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
    const footer = footerText(d.frame.lessonTitle, (d.form.language === 'Filipino' ? 'Sesyon ' : 'Session ') + k);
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
    const small = await slidePictures(pics);
    // The lesson's topic, drawn in the design's style (a paid Gemini key; kept on the phone after the first time).
    const [designArt, lesson] = await Promise.all([
        loadDesignArt(design),
        lessonArt({ design, title: d.frame.lessonTitle + (slides[0] && slides[0].bullets[0] ? ' (' + slides[0].bullets[0] + ')' : ''), subject: d.form.learningArea || '', grade: d.form.gradeLevel || '', session: k }),
    ]);
    await decodePictures([...Object.values(small), lesson.cover || '', lesson.wide || '', ...(lesson.parts || [])]);
    deckFromSlides(pptx, slides, theme, footer, small, d.form.language, style, 0, boardPics, design, designArt, lesson);
    return pptx;
}

/** Hidden in this state: fully transparent. */
function unseen(o: { options?: Record<string, unknown> }): boolean {
    const x = o.options || {};
    const t = (v: unknown) => !!v && typeof v === 'object' && (v as { transparency?: number }).transparency === 100;
    return x.transparency === 100 || t(x.fill) || t(x.line);
}

/**
 * Names what each click shows ("!!c3-14 click 2 wipe left", the card's own name first, for Morph): the slide is drawn whole, and once more for each earlier state;
 * a thing that is not there yet in a state comes with a later click. finishDeck turns the names into animations.
 */
function nameClicks(slide: Slide, from: number, drawState: (f: number) => Slide, n: number) {
    const all = (slide as unknown as SlideObjects)._slideObjects.slice(from) as { _type?: string; options?: Record<string, unknown> }[];
    const first = all.map(() => 0);
    for (let f = n - 2; f >= 0; f--) {
        const then = (drawState(f) as unknown as SlideObjects)._slideObjects as { options?: Record<string, unknown> }[];
        // Everything is drawn in every state, in the same order; if not, this slide simply shows whole.
        if (then.length !== all.length) return;
        then.forEach((o, i) => {
            if (unseen(o) && !first[i]) first[i] = f + 1;
        });
    }
    first.forEach((c, i) => {
        if (!c) return;
        const o = all[i];
        o.options = o.options || {};
        const was = String(o.options.objectName || '');
        const wipe = /wipe (\w+)/.exec(was);
        o.options.objectName = was.split('~')[0] + ' click ' + c + (wipe ? ' wipe ' + wipe[1] : '');
    });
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
    design: DesignId = 'editorial',
    artwork: Record<string, string> = {},
    lesson: LessonArt = {},
) {
    theme = useDesign(design, artwork, theme);
    CLICKS = style === 'clicks';
    let partNo = 0;
    // The lesson's own photos (title and background) for the bold slides that have none of their own, taking turns.
    const lessonPhotos = [slides[0] && slides[0].picture, ...boardPics].filter((p): p is PictureRef => !!p && !!pics[p.id] && isPhoto(p));
    const extraOf = new Map<ComposedSlide, PictureRef>();
    let bold = 0;
    // (With clicks the cover photo stays on the cover: the same photo again and again says nothing.)
    slides.forEach((x) => {
        if (!CLICKS && x.layout === 'statement' && lessonPhotos.length) extraOf.set(x, lessonPhotos[bold++ % lessonPhotos.length]);
    });
    const draw = (target: Slide, s: ComposedSlide, frame = 0) => {
        const slide = flatSlide(target, !!s.demo || (CLICKS && clicksOf(s) > 1));
        if (s.layout === 'title' && lesson.cover) artCover(slide, theme, s, lesson.cover);
        else if (s.layout === 'title') titleSlide(slide, theme, s, pics, lang, lessonPhotos.find((x) => !s.picture || x.id !== s.picture.id) || null);
        else if (s.kind === 'partTitle') partTitleSlide(slide, theme, s, lesson.parts && lesson.parts.length ? lesson.parts[partNo++ % lesson.parts.length] : lesson.wide || '');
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
        slide.__flush();
    };
    // A slide with a simulation is shown once per frame (one click each); Morph animates the changes.
    if (style === 'classic') slides.forEach((s) => {
        for (let f = 0; f < framesOf(s); f++) draw(pptx.addSlide(), s, f);
    });
    else journeyDeck(pptx, slides, theme, draw, lang, tween, boardPics.map((p) => ({ ref: p, data: pics[p.id] })).filter((p) => !!p.data), lesson.wide || '');
    CLICKS = false;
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
/** Morph into a slide; a move slide (auto = true) goes on to the next slide by itself, right after it arrives. */
const morph = (ms: number, auto = false) => {
    const adv = auto ? ' advClick="0" advTm="0"' : '';
    return (
        '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
        '<mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">' +
        '<p:transition spd="med" p14:dur="' + ms + '"' + adv + '><p159:morph option="byObject"/></p:transition>' +
        '</mc:Choice>' +
        '<mc:Fallback><p:transition spd="med"' + adv + '><p:fade/></p:transition></mc:Fallback>' +
        '</mc:AlternateContent>'
    );
};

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

/** Style 'clicks': Morph flies from card to card, as in the journey, and each click of the slide as PowerPoint animations (from the names). */
export function clickSlideXml(xml: string): string {
    if (xml.indexOf('<p:timing') >= 0) return xml;
    const clicks = new Map<number, { spid: string; wipe: string; sp: boolean }[]>();
    const shape = /<p:(sp|pic|cxnSp)>(?:(?!<\/p:\1>)[\s\S])*?<p:cNvPr id="(\d+)" name="!!c[\d-]+ click (\d+)(?: wipe (\w+))?"/g;
    let m: RegExpExecArray | null;
    while ((m = shape.exec(xml))) {
        const list = clicks.get(Number(m[3])) || [];
        list.push({ spid: m[2], wipe: m[4] || '', sp: m[1] === 'sp' });
        clicks.set(Number(m[3]), list);
    }
    let timing = '';
    if (clicks.size) {
        let id = 2;
        const SUB: Record<string, [number, string]> = { left: [8, 'left'], right: [2, 'right'], bottom: [4, 'down'], top: [1, 'up'] };
        const body = Array.from(clicks.keys())
            .sort((a, b) => a - b)
            .map((c) => {
                const outer = ++id;
                const inner = ++id;
                const list = clicks.get(c)!;
                // Lines first, then what they lead to.
                const late = list.some((x) => x.wipe) ? 700 : 0;
                const effects = [...list.filter((x) => x.wipe), ...list.filter((x) => !x.wipe)]
                    .map((e, i) => {
                        const tgt = '<p:tgtEl><p:spTgt spid="' + e.spid + '"/></p:tgtEl>';
                        const w = e.wipe ? SUB[e.wipe] || SUB.left : null;
                        return (
                            '<p:par><p:cTn id="' + ++id + '" presetID="' + (w ? 22 : 10) + '" presetClass="entr" presetSubtype="' + (w ? w[0] : 0) + '" fill="hold" ' + (e.sp ? 'grpId="0" ' : '') + 'nodeType="' + (i ? 'withEffect' : 'clickEffect') + '">' +
                            '<p:stCondLst><p:cond delay="' + (w ? 0 : late) + '"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="' + ++id + '" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>' + tgt +
                            '<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>' +
                            '<p:animEffect transition="in" filter="' + (w ? 'wipe(' + w[1] + ')' : 'fade') + '"><p:cBhvr><p:cTn id="' + ++id + '" dur="' + (w ? 900 : 350) + '"/>' + tgt + '</p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par>'
                        );
                    })
                    .join('');
                return '<p:par><p:cTn id="' + outer + '" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="' + inner + '" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>' + effects + '</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>';
            })
            .join('');
        const builds = Array.from(clicks.values()).flat().filter((e) => e.sp).map((e) => '<p:bldP spid="' + e.spid + '" grpId="0" animBg="1"/>').join('');
        timing =
            '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>' + body +
            '</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>' +
            (builds ? '<p:bldLst>' + builds + '</p:bldLst>' : '') + '</p:timing>';
    }
    // The cards' own names again, the same on every slide, so Morph knows them.
    xml = xml.replace(/name="(!!c\d+-\d+)[ ~][^"]*"/g, 'name="$1"');
    // The slide number's own id can be the id of another shape on a full slide.
    xml = xml.replace(/(<p:cNvPr id=")\d+(" name="Slide Number)/g, (_m, x: string, y: string) => x + '9025' + y);
    const add = morph(900) + timing;
    const at = xml.indexOf('</p:clrMapOvr>');
    return at >= 0 ? xml.slice(0, at + 14) + add + xml.slice(at + 14) : xml.replace('</p:sld>', add + '</p:sld>');
}

/** The finished .pptx of session k (with transitions and animations), or null when it has no slides yet. */
export async function deckFile(d: PlanData, k: number, pics: Record<string, string>, style: DeckStyle = 'journey', design?: DesignId): Promise<ArrayBuffer | null> {
    const pptx = await buildDeck(mathDeep(d), k, pics, style, design || designOf(d.form.design).id);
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
/** Characters PowerPoint refuses in a file (control characters that may come with text read from documents). */
export function cleanXml(xml: string): string {
    // eslint-disable-next-line no-control-regex
    return xml.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

/**
 * Shapes keep only the settings their kind has: a circle, rectangle, right triangle or line with an adjustment
 * value (e.g. a corner rounding) is refused by PowerPoint on phones, so any such value is removed.
 */
export function cleanShapes(xml: string): string {
    return xml.replace(/<a:prstGeom prst="(ellipse|rect|rtTriangle|line)"><a:avLst>[\s\S]*?<\/a:avLst><\/a:prstGeom>/g, '<a:prstGeom prst="$1"><a:avLst/></a:prstGeom>');
}

/** Pictures marked for black and white (Vintage, Notebook) get PowerPoint's grayscale effect; the mark is removed. */
export function grayPictures(xml: string): string {
    xml = xml.split('descr="' + ART_PIC + '"').join('descr=""');
    if (!xml.includes(GRAY_PIC)) return xml;
    return xml
        .split('<p:pic>')
        .map((part, i) => {
            if (i === 0 || !part.includes('descr="' + GRAY_PIC + '"')) return part;
            let out = part.replace('descr="' + GRAY_PIC + '"', 'descr=""');
            if (/<a:blip ([^>]*?)\/>/.test(out)) out = out.replace(/<a:blip ([^>]*?)\/>/, '<a:blip $1><a:grayscl/></a:blip>');
            else out = out.replace(/<a:blip ([^>]*?)>/, '<a:blip $1><a:grayscl/>');
            return out;
        })
        .join('<p:pic>');
}

export async function finishDeck(data: ArrayBuffer, style: DeckStyle): Promise<ArrayBuffer> {
    try {
        const zip = await JSZip.loadAsync(data);
        const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
        for (const n of names) zip.file(n, grayPictures(fixTablePositions(cleanShapes(cleanXml(await zip.file(n)!.async('string'))))));
        await drawSlidesMath(zip);
        for (const n of names) {
            const xml = await zip.file(n)!.async('string');
            zip.file(n, style === 'clicks' ? clickSlideXml(xml) : animateSlideXml(xml, style === 'journey' ? 900 : 1000));
        }
        // The package index lists only parts that are in the file (pptxgenjs adds entries for masters it never writes).
        const ct = zip.file('[Content_Types].xml');
        if (ct) {
            const xml = await ct.async('string');
            zip.file('[Content_Types].xml', xml.replace(/<Override PartName="\/([^"]+)"[^>]*\/>/g, (m, part: string) => (zip.file(part) ? m : '')));
        }
        // Speaker notes and the presentation's own details are cleaned too.
        for (const n of Object.keys(zip.files).filter((x) => /^(ppt\/notesSlides\/notesSlide\d+|docProps\/(core|app))\.xml$/.test(x))) {
            zip.file(n, cleanXml(await zip.file(n)!.async('string')).replace(/>[^<]*[{⟦][^<]*</g, (x) => '>' + mathLinear(x.slice(1, -1)) + '<'));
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

/**
 * The pictures as big as a slide needs (at most 2000 px on their long side): PowerPoint on phones runs out of memory
 * on very large pictures (a map drawn for print is 3200 px). Only in the browser; elsewhere they stay as they are.
 */
export async function slidePictures(pics: Record<string, string>, max = 1600): Promise<Record<string, string>> {
    if (typeof document === 'undefined' || typeof Image === 'undefined') return pics;
    const out: Record<string, string> = {};
    await Promise.all(
        Object.entries(pics).map(async ([id, data]) => {
            out[id] = data;
            try {
                const img = await new Promise<HTMLImageElement>((res, rej) => {
                    const im = new Image();
                    im.onload = () => res(im);
                    im.onerror = () => rej(new Error('picture'));
                    im.src = data;
                });
                const long = Math.max(img.naturalWidth, img.naturalHeight);
                if (long <= max) return;
                const k = max / long;
                const c = document.createElement('canvas');
                c.width = Math.round(img.naturalWidth * k);
                c.height = Math.round(img.naturalHeight * k);
                const ctx = c.getContext('2d');
                if (!ctx) return;
                const png = /^data:image\/png/.test(data);
                if (!png) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, c.width, c.height);
                }
                ctx.drawImage(img, 0, 0, c.width, c.height);
                out[id] = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9);
            } catch {
                // keep the picture as it is
            }
        }),
    );
    return out;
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
