// Converts the on-screen plan (including the teacher's edits) into a real Word (.docx) file.
import type { IRunOptions, Paragraph, ParagraphChild, Table, TableCell, TableRow } from 'docx';
import type { PaperKey } from './exportDoc';
import { WORD_MARK, lowerWordMath, mathPngs } from './mathDraw';
import type { MathPng } from './mathDraw';
import { mathLinear } from './mathText';

type Docx = typeof import('docx');
type Block = Paragraph | Table;

interface RunStyle {
    bold?: boolean;
    italics?: boolean;
    color?: string;
    size?: number;
}

const NAVY = '1D3557';
const BODY_SIZE = 21; // half-points (10.5 pt)
const TWIP_PER_IN = 1440;
const MARGIN = Math.round(0.6 * TWIP_PER_IN);

const PAGE: Record<PaperKey, { w: number; h: number }> = {
    a4: { w: 11906, h: 16838 },
    letter: { w: 12240, h: 15840 },
    legal: { w: 12240, h: 18720 },
};

const BLOCK_TAGS = new Set([
    'p', 'div', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'blockquote', 'figure', 'figcaption',
]);

class Converter {
    private d: Docx;
    private contentWidth: number;
    private lineCount = 0;

    constructor(d: Docx, contentWidth: number, private formulas: Map<string, MathPng>) {
        this.d = d;
        this.contentWidth = contentWidth;
    }

    // ---------- inline runs ----------

    private runs(node: Node, style: RunStyle, out: ParagraphChild[]): void {
        const d = this.d;
        if (node.nodeType === Node.TEXT_NODE) {
            const text = (node.textContent || '').replace(/\s+/g, ' ');
            if (text) out.push(new d.TextRun({ text, ...this.runOpts(style) }));
            return;
        }
        if (!(node instanceof HTMLElement)) return;
        const tag = node.tagName.toLowerCase();
        if (tag === 'br') {
            out.push(new d.TextRun({ text: '', break: 1 }));
            return;
        }
        const formula = node.classList.contains('mx') ? node.getAttribute('data-m') : null;
        if (formula) {
            const pic = this.formulas.get(formula);
            const pt = (style.size || BODY_SIZE) / 2;
            const words = mathLinear(formula);
            // a drawn picture on the line of the text (Word's own equations need a font that phones do not have)
            if (pic) out.push(new d.ImageRun({ type: 'png', data: pic.data, transformation: { width: (pic.w * pt * 96) / 72, height: ((pic.h + pic.d) * pt * 96) / 72 }, altText: { name: 'Formula', title: 'Formula', description: WORD_MARK + Math.round(pic.d * pt * 2) + '|' + words } }));
            else out.push(new d.TextRun({ text: words, ...this.runOpts(style) }));
            return;
        }
        const next: RunStyle = { ...style };
        if (tag === 'b' || tag === 'strong' || node.classList.contains('lbl')) next.bold = true;
        if (tag === 'i' || tag === 'em' || node.classList.contains('muted')) next.italics = true;
        if (node.classList.contains('muted')) next.color = '666666';
        if (node.classList.contains('ltr')) {
            // The letter of ILAW in its orange block, like on the screen.
            out.push(new d.TextRun({ text: '\u00A0\u00A0' + (node.textContent || '').trim() + '\u00A0\u00A0', bold: true, color: NAVY, size: style.size, shading: { type: d.ShadingType.CLEAR, color: 'auto', fill: 'F4A259' } }));
            out.push(new d.TextRun({ text: '\u00A0\u00A0\u00A0' }));
            return;
        }
        node.childNodes.forEach((c) => this.runs(c, next, out));
    }

    private runOpts(style: RunStyle): IRunOptions {
        const o: { bold?: boolean; italics?: boolean; color?: string; size?: number } = {};
        if (style.bold) o.bold = true;
        if (style.italics) o.italics = true;
        if (style.color) o.color = style.color;
        if (style.size) o.size = style.size;
        return o;
    }

    private trimRuns(nodes: Node[]): boolean {
        return nodes.some((n) => (n.nodeType === Node.TEXT_NODE ? (n.textContent || '').trim().length > 0 : n instanceof HTMLElement && (n.tagName === 'BR' || (n.textContent || '').trim().length > 0)));
    }

    // ---------- blocks ----------

    /** Convert the children of a container into Word blocks, grouping inline content into paragraphs. */
    blocks(el: HTMLElement, style: RunStyle = {}): Block[] {
        const out: Block[] = [];
        let pending: Node[] = [];
        const flush = () => {
            if (pending.length && this.trimRuns(pending)) {
                const kids: ParagraphChild[] = [];
                pending.forEach((n) => this.runs(n, style, kids));
                out.push(new this.d.Paragraph({ children: kids }));
            }
            pending = [];
        };
        el.childNodes.forEach((n) => {
            if (n instanceof HTMLElement && BLOCK_TAGS.has(n.tagName.toLowerCase())) {
                flush();
                out.push(...this.block(n, style));
            } else {
                pending.push(n);
            }
        });
        flush();
        return out;
    }

    /** While a test item is written: its question, choices and answer lines stay on one page. */
    private keep = false;

    private para(el: HTMLElement, style: RunStyle, extra: Record<string, unknown> = {}): Paragraph {
        const kids: ParagraphChild[] = [];
        el.childNodes.forEach((c) => this.runs(c, style, kids));
        return new this.d.Paragraph({ children: kids, ...extra, ...(this.keep ? { keepNext: true } : {}) });
    }

    private block(el: HTMLElement, style: RunStyle): Block[] {
        const d = this.d;
        const tag = el.tagName.toLowerCase();
        const cls = el.classList;
        const center = cls.contains('kicker') || cls.contains('lh') || cls.contains('school') || cls.contains('subtitle');
        const result: Block[] = [];

        if (cls.contains('page-break')) {
            // A thin line that itself starts the new page: a break written after a full page left a blank page.
            result.push(new d.Paragraph({ children: [], pageBreakBefore: true, spacing: { before: 0, after: 0, line: 20, lineRule: d.LineRuleType.EXACT } }));
        }

        if (tag === 'h1') {
            result.push(this.para(el, { ...style, bold: true, size: 30 }, { alignment: d.AlignmentType.CENTER, spacing: { before: 120, after: 60 } }));
            return result;
        }
        if (tag === 'h2') {
            result.push(
                this.para(el, { ...style, bold: true, size: 24, color: 'FFFFFF' }, {
                    shading: { type: d.ShadingType.CLEAR, color: 'auto', fill: NAVY },
                    spacing: { before: 280, after: 120 },
                    keepNext: true,
                }),
            );
            return result;
        }
        if (tag === 'h3') {
            result.push(
                this.para(el, { ...style, bold: true, size: 22, color: NAVY }, {
                    border: { bottom: { style: d.BorderStyle.SINGLE, size: 6, color: 'B8C4D6', space: 1 } },
                    spacing: { before: 220, after: 80 },
                    keepNext: true,
                }),
            );
            return result;
        }
        if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
            // A session's title is a band, so the teacher finds the day at once.
            const band = tag === 'h4' && !!el.parentElement && el.parentElement.classList.contains('session');
            result.push(this.para(el, { ...style, bold: true, ...(band ? { size: 23, color: NAVY } : {}) }, { spacing: { before: band ? 240 : 180, after: band ? 100 : 60 }, keepNext: true, ...(band ? { shading: { type: d.ShadingType.CLEAR, color: 'auto', fill: 'DDE5F0' }, border: { left: { style: d.BorderStyle.SINGLE, size: 36, color: 'F4A259', space: 4 } } } : {}) }));
            return result;
        }
        if (tag === 'ul' || tag === 'ol') {
            let i = 0;
            el.childNodes.forEach((li) => {
                if (!(li instanceof HTMLElement) || li.tagName.toLowerCase() !== 'li') return;
                i += 1;
                const kids: ParagraphChild[] = [];
                if (tag === 'ol') kids.push(new d.TextRun({ children: [i + '.', new d.Tab()], ...this.runOpts(style) }));
                const inner: HTMLElement[] = [];
                li.childNodes.forEach((c) => {
                    if (c instanceof HTMLElement && BLOCK_TAGS.has(c.tagName.toLowerCase())) inner.push(c);
                    else this.runs(c, style, kids);
                });
                const opts = tag === 'ol'
                    ? { indent: { left: 360, hanging: 300 }, tabStops: [{ type: d.TabStopType.LEFT, position: 360 }] }
                    : { numbering: { reference: 'ilaw-dots', level: 0 } };
                result.push(new d.Paragraph({ children: kids, spacing: { after: 20 }, ...opts }));
                inner.forEach((b) => result.push(...this.block(b, style)));
            });
            return result;
        }
        if (tag === 'table') {
            result.push(...this.table(el, style));
            return result;
        }
        if (tag === 'figure') {
            result.push(...this.figure(el, style));
            return result;
        }
        if (tag === 'div' && (cls.contains('activity') || cls.contains('stimulus'))) {
            result.push(this.box(el, style, cls.contains('activity') ? 'FBF7EE' : 'F7F7F7'), this.gap());
            return result;
        }
        if (tag === 'div' && cls.contains('line')) {
            this.lineCount += 1;
            result.push(
                new d.Paragraph({
                    children: [],
                    border: { bottom: { style: d.BorderStyle.SINGLE, size: 4, color: this.lineCount % 2 ? '999999' : '9A9A9A', space: 1 } },
                    spacing: { before: 120, after: 60 },
                    ...(this.keep ? { keepNext: true } : {}),
                }),
            );
            return result;
        }
        if (tag === 'div' && cls.contains('item') && el.children.length > 1 && !el.querySelector('table, figure') && Array.from(el.childNodes).every((c) => c instanceof HTMLElement && BLOCK_TAGS.has(c.tagName.toLowerCase()))) {
            const parts = Array.from(el.children) as HTMLElement[];
            parts.forEach((c, i) => {
                this.keep = i < parts.length - 1;
                result.push(...this.block(c, style));
            });
            this.keep = false;
            return result;
        }
        if (tag === 'div' && cls.contains('choice')) {
            result.push(this.para(el, style, { indent: { left: 360 }, spacing: { after: 20 } }));
            return result;
        }
        if (tag === 'div' && (cls.contains('pending') || cls.contains('failed'))) {
            result.push(this.para(el, { ...style, italics: true }));
            return result;
        }
        if (tag === 'p') {
            const s: RunStyle = { ...style };
            if (cls.contains('note')) {
                s.size = 18;
                s.color = '555555';
            }
            if (cls.contains('kicker')) {
                s.size = 18;
                s.color = '444444';
            }
            if (cls.contains('lh')) s.size = 22;
            if (cls.contains('school')) {
                s.bold = true;
                s.size = 22;
            }
            if (cls.contains('lbl')) s.bold = true;
            // A label alone ("Answers (for the teacher):") stays with what it introduces.
            const label = /:\s*$/.test(el.textContent || '') || cls.contains('lbl');
            result.push(this.para(el, s, center ? { alignment: d.AlignmentType.CENTER } : label ? { keepNext: true } : {}));
            return result;
        }
        // Generic containers (session, item, test-sheet, answer-key, gq, plain divs from editing).
        const s: RunStyle = cls.contains('gq') ? { ...style, color: NAVY } : style;
        result.push(...this.blocks(el, s));
        return result;
    }

    /** A picture (kept as a data URL on screen) with its caption, centred; without the image only the caption is kept. */
    private figure(el: HTMLElement, style: RunStyle): Block[] {
        const d = this.d;
        const out: Block[] = [];
        const img = el.querySelector('img');
        const src = img ? img.getAttribute('src') || '' : '';
        const m = src.match(/^data:image\/(jpeg|jpg|png);base64,(.+)$/);
        if (img && m) {
            const bin = atob(m[2]);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const w0 = Number(img.getAttribute('data-w')) || img.naturalWidth || 800;
            const h0 = Number(img.getAttribute('data-h')) || img.naturalHeight || 600;
            // At most the text width and about 9 cm tall (pixels at 96 dpi; 15 twips per pixel).
            // A plotting map on an activity sheet gets most of the page (about 21 cm tall) so learners can mark on it.
            const tall = !!img.closest('figure.answer-grid');
            const scale = Math.min(1, Math.floor(this.contentWidth / 15) / w0, (tall ? 800 : 340) / h0);
            out.push(
                new d.Paragraph({
                    alignment: d.AlignmentType.CENTER,
                    keepNext: true,
                    // Auto line spacing, or the picture is clipped to one line's height in some apps.
                    spacing: { before: 80, after: 40, line: 240, lineRule: d.LineRuleType.AUTO },
                    children: [
                        new d.ImageRun({
                            type: m[1] === 'png' ? 'png' : 'jpg',
                            data: bytes,
                            transformation: { width: Math.round(w0 * scale), height: Math.round(h0 * scale) },
                        }),
                    ],
                }),
            );
        }
        const cap = el.querySelector('figcaption');
        if (cap) out.push(this.para(cap as HTMLElement, { ...style, size: 18 }, { alignment: d.AlignmentType.CENTER, spacing: { after: 100 } }));
        return out;
    }

    private box(el: HTMLElement, style: RunStyle, fill: string): Table {
        const d = this.d;
        // A table inside the box is as wide as the box's inside, not as the page.
        const full = this.contentWidth;
        this.contentWidth = full - 300;
        const children = this.ensurePara(this.blocks(el, style));
        this.contentWidth = full;
        return new d.Table({
            width: { size: this.contentWidth, type: d.WidthType.DXA },
            columnWidths: [this.contentWidth],
            borders: this.borders('7D8A9C'),
            rows: [
                new d.TableRow({
                    children: [
                        new d.TableCell({
                            children,
                            width: { size: this.contentWidth, type: d.WidthType.DXA },
                            shading: { type: d.ShadingType.CLEAR, color: 'auto', fill },
                            margins: { top: 80, bottom: 80, left: 140, right: 140 },
                        }),
                    ],
                }),
            ],
        });
    }

    /** A thin empty line: without it Word joins two tables into one, and the second loses its repeated heading. */
    private gap(): Paragraph {
        const d = this.d;
        return new d.Paragraph({ children: [new d.TextRun({ text: '', size: 8 })], spacing: { before: 0, after: 40, line: 120, lineRule: d.LineRuleType.EXACT } });
    }

    private borders(color: string | null) {
        const d = this.d;
        const line = color
            ? { style: d.BorderStyle.SINGLE, size: 4, color }
            : { style: d.BorderStyle.NONE, size: 0, color: 'FFFFFF' };
        return { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line };
    }

    /** Word requires every cell to end with a paragraph. */
    private ensurePara(blocks: Block[]): Block[] {
        if (!blocks.length || !(blocks[blocks.length - 1] instanceof this.d.Paragraph)) {
            blocks.push(new this.d.Paragraph({ children: [] }));
        }
        return blocks;
    }

    private rowsOf(table: HTMLElement): { tr: HTMLTableRowElement; head: boolean }[] {
        const rows: { tr: HTMLTableRowElement; head: boolean }[] = [];
        Array.from(table.children).forEach((sec) => {
            const t = sec.tagName.toLowerCase();
            if (t === 'tr') rows.push({ tr: sec as HTMLTableRowElement, head: false });
            if (t === 'thead' || t === 'tbody' || t === 'tfoot') {
                Array.from(sec.children).forEach((tr) => {
                    if (tr.tagName.toLowerCase() === 'tr') rows.push({ tr: tr as HTMLTableRowElement, head: t === 'thead' });
                });
            }
        });
        return rows;
    }

    private table(el: HTMLElement, style: RunStyle): Block[] {
        const d = this.d;
        const rows = this.rowsOf(el);
        if (!rows.length) return [];
        const cellsOf = (tr: HTMLTableRowElement) =>
            Array.from(tr.children).filter((c) => /^(td|th)$/i.test(c.tagName)) as HTMLTableCellElement[];
        const span = (c: HTMLTableCellElement) => Math.max(1, Number(c.getAttribute('colspan')) || 1);
        const cols = Math.max(...rows.map((r) => cellsOf(r.tr).reduce((n, c) => n + span(c), 0)), 1);

        // Column widths: use explicit % widths (or the 22% row-header class) from the first full row.
        const pct: (number | null)[] = Array.from({ length: cols }, () => null);
        const model = rows.find((r) => cellsOf(r.tr).length === cols) || rows[0];
        let ci = 0;
        cellsOf(model.tr).forEach((c) => {
            const m = (c.getAttribute('style') || '').match(/width:\s*([\d.]+)%/);
            const w = m ? Number(m[1]) : c.classList.contains('rowh') ? 22 : null;
            if (w !== null && span(c) === 1) pct[ci] = w;
            ci += span(c);
        });
        const used = pct.reduce<number>((a, b) => a + (b || 0), 0);
        const free = pct.filter((p) => p === null).length;
        const each = free ? Math.max(5, (100 - used) / free) : 0;
        const fractions = pct.map((p) => (p === null ? each : p));
        const total = fractions.reduce((a, b) => a + b, 0);
        const widths = fractions.map((f) => Math.round((f / total) * this.contentWidth));

        // The first row of a table without a head part is its head when all its cells are headings.
        if (!rows[0].head && rows.length > 1 && cols > 1 && cellsOf(rows[0].tr).length === cols && cellsOf(rows[0].tr).every((c) => c.tagName === 'TH' && !c.classList.contains('rowh'))) rows[0].head = true;
        const borderless = el.classList.contains('sig') || el.classList.contains('learner-head');
        const trs: TableRow[] = rows.map(({ tr, head }) => {
            let col = 0;
            const cells: TableCell[] = cellsOf(tr).map((c) => {
                const sp = Math.min(span(c), cols - col);
                const w = widths.slice(col, col + sp).reduce((a, b) => a + b, 0);
                col += sp;
                const isTh = c.tagName.toLowerCase() === 'th';
                // Many columns: smaller letters, so words are not cut in the middle.
                const cellStyle: RunStyle = { ...style, ...(isTh ? { bold: true } : {}), ...(cols >= 6 ? { size: 18 } : {}) };
                if (c.classList.contains('note')) {
                    cellStyle.size = 18;
                    cellStyle.color = '555555';
                }
                const fill = borderless ? null : isTh ? (head ? 'DDE5F0' : 'EEF2F7') : null;
                return new d.TableCell({
                    children: this.ensurePara(this.blocks(c, cellStyle)),
                    columnSpan: sp > 1 ? sp : undefined,
                    width: { size: w, type: d.WidthType.DXA },
                    shading: fill ? { type: d.ShadingType.CLEAR, color: 'auto', fill } : undefined,
                    margins: borderless ? { top: 120, bottom: 40, left: 0, right: 120 } : { top: 60, bottom: 60, left: cols >= 6 ? 60 : 100, right: cols >= 6 ? 60 : 100 },
                });
            });
            // Pad short rows so Word does not misalign columns.
            if (col < cols) {
                const w = widths.slice(col).reduce((a, b) => a + b, 0);
                cells.push(new d.TableCell({ children: [new d.Paragraph({ children: [] })], columnSpan: cols - col > 1 ? cols - col : undefined, width: { size: w, type: d.WidthType.DXA } }));
            }
            // A row stays on one page; only a very long one may go on to the next.
            return new d.TableRow({ children: cells, tableHeader: head || undefined, cantSplit: head || Math.max(...cellsOf(tr).map((c) => (c.textContent || '').length)) < 700 });
        });

        return [
            new d.Table({
                rows: trs,
                width: { size: this.contentWidth, type: d.WidthType.DXA },
                columnWidths: widths,
                layout: d.TableLayoutType.FIXED,
                borders: this.borders(borderless ? null : '7D8A9C'),
            }),
            this.gap(),
        ];
    }
}

function safeName(title: string): string {
    const base = title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
    return base || 'ILAW_Lesson_Plan';
}

/** Build a .docx Blob from the plan element. */
export async function buildDocx(el: HTMLElement, title: string, paper: PaperKey): Promise<Blob> {
    const d = await import('docx');
    const page = PAGE[paper];
    const contentWidth = page.w - 2 * MARGIN;
    const conv = new Converter(d, contentWidth, await mathPngs(el));
    const children = conv.blocks(el);
    const doc = new d.Document({
        creator: 'ILAW Lesson Plan Generator',
        title,
        description: 'DepEd ILAW lesson plan (DO 016, s. 2026)',
        styles: {
            default: {
                document: {
                    run: { font: 'Arial', size: BODY_SIZE },
                    paragraph: { spacing: { after: 60, line: 264, lineRule: d.LineRuleType.AUTO } },
                },
            },
        },
        numbering: {
            config: [
                {
                    reference: 'ilaw-dots',
                    levels: [{ level: 0, format: d.LevelFormat.BULLET, text: '\u2022', alignment: d.AlignmentType.LEFT, style: { paragraph: { indent: { left: 240, hanging: 200 } } } }],
                },
            ],
        },
        sections: [
            {
                footers: {
                    default: new d.Footer({
                        children: [
                            new d.Paragraph({
                                alignment: d.AlignmentType.RIGHT,
                                spacing: { before: 60, after: 0 },
                                children: [new d.TextRun({ children: [title.length > 80 ? title.slice(0, 77) + '...' : title, '  |  ', d.PageNumber.CURRENT, ' / ', d.PageNumber.TOTAL_PAGES], size: 16, color: '666666' })],
                            }),
                        ],
                    }),
                },
                properties: {
                    page: {
                        size: { width: page.w, height: page.h },
                        margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, footer: 400 },
                    },
                },
                children,
            },
        ],
    });
    return lowerWordMath(await d.Packer.toBlob(doc));
}

/** Build a .docx from the plan element and download it. */
export async function downloadDocx(el: HTMLElement, title: string, paper: PaperKey): Promise<void> {
    const blob = await buildDocx(el, title, paper);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName(title) + '.docx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}
