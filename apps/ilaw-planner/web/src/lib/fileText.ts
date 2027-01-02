import JSZip from 'jszip';
import { resizeIfNeeded } from './resizeImage';
import { post, runPool, withRetry } from './api';

type Status = (msg: string) => void;

export interface ExtractResult {
    text: string;
    method: string;
    /** Pages or photos read, when counted. */
    pages?: number;
}

interface OcrImage {
    data: string;
    mimeType: string;
}

const MAX_BYTES = 15 * 1024 * 1024;

export const ACCEPTED_FILES = '.pdf,.docx,.xlsx,.csv,.txt,.md,image/*';

export async function extractTextFromFile(file: File, onStatus: Status): Promise<ExtractResult> {
    if (file.size > MAX_BYTES) {
        throw new Error('The file is larger than 15 MB. Upload only the pages for your term or quarter.');
    }
    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf') || file.type === 'application/pdf') {
        return pdfToText(file, onStatus);
    }
    if (name.endsWith('.docx')) {
        onStatus('Reading the Word document...');
        return { text: await docxToText(file), method: 'Word document' };
    }
    if (name.endsWith('.xlsx')) {
        onStatus('Reading the Excel workbook...');
        return { text: await xlsxToText(file), method: 'Excel workbook' };
    }
    if (name.endsWith('.csv') || name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/')) {
        return { text: await file.text(), method: 'text file' };
    }
    if (file.type.startsWith('image/')) {
        onStatus('Reading the photo (OCR)...');
        const prepared = await resizeIfNeeded(file);
        const text = await ocrImages([{ data: prepared.data, mimeType: prepared.mimeType }], onStatus);
        return { text, method: 'photo (OCR)' };
    }
    if (name.endsWith('.doc') || name.endsWith('.xls')) {
        throw new Error('Old .doc / .xls files cannot be read. Save the file as .docx, .xlsx, or PDF, or paste the text.');
    }
    throw new Error('Unsupported file type. Use PDF, Word (.docx), Excel (.xlsx), CSV, text, or a photo.');
}

/**
 * Read pages with OCR, three requests at once (each request must finish within the server's time limit).
 * A BoW is read two pages per request. A reference is read one page per request, with a marker line before each
 * page ("[PDF page 3]", "[Photo 2]") so the plan can cite it.
 */
async function ocrImages(images: OcrImage[], onStatus: Status, marks?: string[]): Promise<string> {
    const per = marks ? 1 : 2;
    const batches: OcrImage[][] = [];
    for (let i = 0; i < images.length; i += per) batches.push(images.slice(i, i + per));
    const parts: string[] = batches.map(() => '');
    let done = 0;
    if (batches.length > 1) onStatus('Reading ' + images.length + ' pages with OCR...');
    await runPool(
        batches.map((batch, i) => async () => {
            const res = await withRetry(() => post<{ text: string }>('/api/ocr', marks ? { images: batch, kind: 'reference' } : { images: batch }));
            parts[i] = (marks ? '[' + marks[i] + ']\n' : '') + (res.text || '');
            done += 1;
            if (batches.length > 1) onStatus('Reading pages with OCR... (' + done + ' of ' + batches.length + ' done)');
        }),
        3,
    );
    return parts.join('\n');
}

// ---------- Word (.docx) ----------

function parseXml(xml: string): Document {
    return new DOMParser().parseFromString(xml, 'application/xml');
}

/** '^' for a superscript run, '_' for a subscript one, else ''. */
function raisedOf(run: Element): string {
    const pr = Array.from(run.children).find((c) => c.localName === 'rPr');
    const v = pr && Array.from(pr.children).find((c) => c.localName === 'vertAlign');
    const how = v ? Array.from(v.attributes).map((a) => a.value).join() : '';
    return how === 'superscript' ? '^' : how === 'subscript' ? '_' : '';
}

/** Stands for a new row while the spaces are tidied: a table inside a table cell keeps its rows and columns. */
const ROW = '\u0001';

function nodeText(el: Element): string {
    let out = '';
    const walk = (node: Element) => {
        for (const child of Array.from(node.children)) {
            const tag = child.localName;
            const part = (name: string) => {
                const x = Array.from(child.children).find((c) => c.localName === name);
                return x ? nodeText(x) : '';
            };
            // Word equations and raised or lowered text, so "mv²" is not read as "mv2"
            if (tag === 'tbl') out += ROW + tableText(child).replace(/\n/g, ROW) + ROW;
            else if (tag === 'sSup') out += part('e') + '^(' + part('sup') + ')';
            else if (tag === 'sSub') out += part('e') + '_{' + part('sub') + '}';
            else if (tag === 'f' && part('num')) out += '(' + part('num') + ')/(' + part('den') + ')';
            else if (tag === 'rad') out += 'sqrt(' + part('e') + ')';
            else if (tag === 'r' && /^[+\-−–]?[\dn]+$/.test(nodeText(child)) && raisedOf(child)) out += raisedOf(child) + '{' + nodeText(child) + '}';
            else if (tag === 't') {
                out += child.textContent || '';
            } else if (tag === 'tab' || tag === 'br' || tag === 'cr') {
                out += ' ';
            } else if (tag === 'p') {
                walk(child);
                out += ' ';
            } else {
                walk(child);
            }
        }
    };
    walk(el);
    return out.replace(/\s+/g, ' ').replace(/ ?\u0001[ \u0001]*/g, '\n').trim();
}

function tableText(tbl: Element): string {
    const rows: string[] = [];
    for (const tr of Array.from(tbl.children)) {
        if (tr.localName !== 'tr') continue;
        const cells = Array.from(tr.children)
            .filter((c) => c.localName === 'tc')
            .map((tc) => nodeText(tc));
        if (cells.some((c) => c.length > 0)) rows.push(cells.join(' | '));
    }
    return rows.join('\n');
}

async function docxToText(file: File): Promise<string> {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const entry = zip.file('word/document.xml');
    if (!entry) throw new Error('This Word file has no readable content.');
    const doc = parseXml(await entry.async('string'));
    const body = doc.getElementsByTagName('w:body')[0];
    if (!body) return '';
    const out: string[] = [];
    for (const node of Array.from(body.children)) {
        if (node.localName === 'p') {
            const t = nodeText(node);
            if (t) out.push(t);
        } else if (node.localName === 'tbl') {
            out.push(tableText(node));
        }
    }
    return out.join('\n');
}

// ---------- Excel (.xlsx) ----------

function sheetNumber(path: string): number {
    const m = path.match(/sheet(\d+)\.xml$/);
    return m ? Number(m[1]) : 0;
}

async function xlsxToText(file: File): Promise<string> {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const shared: string[] = [];
    const ss = zip.file('xl/sharedStrings.xml');
    if (ss) {
        const doc = parseXml(await ss.async('string'));
        for (const si of Array.from(doc.getElementsByTagName('si'))) {
            const runs = Array.from(si.getElementsByTagName('t')).map((t) => t.textContent || '');
            shared.push(runs.join(''));
        }
    }
    const sheets = Object.keys(zip.files)
        .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p))
        .sort((a, b) => sheetNumber(a) - sheetNumber(b));
    const out: string[] = [];
    for (const path of sheets) {
        const entry = zip.file(path);
        if (!entry) continue;
        const doc = parseXml(await entry.async('string'));
        if (sheets.length > 1) out.push('--- Sheet ' + sheetNumber(path) + ' ---');
        for (const row of Array.from(doc.getElementsByTagName('row'))) {
            const cells = Array.from(row.getElementsByTagName('c')).map((c) => {
                const type = c.getAttribute('t');
                if (type === 'inlineStr') {
                    return Array.from(c.getElementsByTagName('t')).map((t) => t.textContent || '').join('');
                }
                const v = c.getElementsByTagName('v')[0];
                const raw = v ? v.textContent || '' : '';
                if (type === 's') return shared[Number(raw)] || '';
                return raw;
            }).map((x) => x.replace(/\s+/g, ' ').trim());
            if (cells.some((x) => x.length > 0)) out.push(cells.join(' | '));
        }
    }
    return out.join('\n');
}

// ---------- PDF ----------

async function loadPdfjs() {
    const pdfjs = await import('pdfjs-dist');
    const worker = await import('pdfjs-dist/build/pdf.worker.min.js?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
}

interface PdfOptions {
    /** Put "[PDF page N]" before each page (references). */
    marks: boolean;
    maxPages: number;
    maxOcrPages: number;
}

async function pdfToText(file: File, onStatus: Status, opts: PdfOptions = { marks: false, maxPages: 40, maxOcrPages: 8 }): Promise<ExtractResult> {
    onStatus('Reading the PDF...');
    const pdfjs = await loadPdfjs();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pageCount = Math.min(pdf.numPages, opts.maxPages);
    let text = '';
    let plain = 0;
    for (let i = 1; i <= pageCount; i++) {
        if (opts.marks && pageCount > 20 && i % 20 === 0) onStatus('Reading the PDF... (page ' + i + ' of ' + pageCount + ')');
        if (opts.marks) text += '[PDF page ' + i + ']\n';
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        let lastY: number | null = null;
        let line = '';
        for (const item of content.items) {
            if (!('str' in item)) continue;
            const y = Number(item.transform[5]);
            if (lastY !== null && Math.abs(y - lastY) > 2) {
                text += line.trim() + '\n';
                line = '';
            }
            line += item.str + ' ';
            plain += item.str.replace(/\s/g, '').length;
            lastY = y;
        }
        text += line.trim() + '\n';
    }
    if (plain >= 200) {
        return { text, method: 'PDF text', pages: pageCount };
    }

    // Scanned PDF: render pages to images and read them with OCR.
    const ocrCount = Math.min(pdf.numPages, opts.maxOcrPages);
    onStatus('This PDF looks scanned. Reading ' + ocrCount + ' page(s) with OCR...');
    const images: OcrImage[] = [];
    for (let i = 1; i <= ocrCount; i++) {
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1600 / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('This browser cannot render PDF pages.');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        images.push({ data: dataUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
    }
    const ocrText = await ocrImages(images, onStatus, opts.marks ? images.map((_, i) => 'PDF page ' + (i + 1)) : undefined);
    return { text: ocrText, method: 'scanned PDF (OCR)', pages: ocrCount };
}

// ---------- References (textbook or module pages, notes) ----------

export const REF_ACCEPTED_FILES = '.pdf,.docx,.txt,.md,image/*';
const REF_MAX_BYTES = 40 * 1024 * 1024;
/** Pages of a scanned PDF and photos read with OCR per upload (each is one request). */
export const REF_MAX_OCR = 12;

export const isImageFile = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name);

/** One reference file (PDF, Word, text) read into text, with page markers for PDFs. */
export async function extractReferenceText(file: File, onStatus: Status): Promise<ExtractResult> {
    const name = file.name.toLowerCase();
    if (file.size > REF_MAX_BYTES) {
        throw new Error('"' + file.name + '" is larger than 40 MB. Upload only the pages for this lesson (for example, save those pages as a new PDF or take photos of them).');
    }
    if (name.endsWith('.pdf') || file.type === 'application/pdf') {
        return pdfToText(file, onStatus, { marks: true, maxPages: 150, maxOcrPages: REF_MAX_OCR });
    }
    if (name.endsWith('.docx')) {
        onStatus('Reading the Word document...');
        return { text: await docxToText(file), method: 'Word document', pages: 0 };
    }
    if (name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/')) {
        return { text: await file.text(), method: 'text file', pages: 0 };
    }
    if (name.endsWith('.doc')) {
        throw new Error('"' + file.name + '" is an old .doc file, which cannot be read. Save it as .docx or PDF and upload it again.');
    }
    throw new Error('"' + file.name + '" cannot be read. Use photos, PDF, or Word (.docx).');
}

/** Photos of pages read with OCR, one per request, as one reference ("[Photo 1]", "[Photo 2]", ...). */
export async function extractReferencePhotos(files: File[], onStatus: Status): Promise<ExtractResult> {
    const list = files.slice(0, REF_MAX_OCR);
    onStatus('Preparing ' + list.length + ' photo' + (list.length > 1 ? 's' : '') + '...');
    const images: OcrImage[] = [];
    for (const f of list) {
        const prepared = await resizeIfNeeded(f);
        images.push({ data: prepared.data, mimeType: prepared.mimeType });
    }
    onStatus('Reading the photo' + (list.length > 1 ? 's' : '') + ' (OCR)...');
    const text = await ocrImages(images, onStatus, images.map((_, i) => 'Photo ' + (i + 1)));
    return { text, method: 'photos (OCR)', pages: list.length };
}
