import { image } from '@appdeploy/client';
import type { Bow } from './types';

export interface BowInput {
    text: string;
    images: Array<{ data: string; mimeType: string }>;
    truncated: boolean;
}

const MAX_TEXT = 60000;
const MAX_PAGES_AS_IMAGES = 4;

function finish(text: string): BowInput {
    const clean = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return { text: clean.slice(0, MAX_TEXT), images: [], truncated: clean.length > MAX_TEXT };
}

function htmlToText(html: string): string {
    return html
        .replace(/<\/t[dh]>/gi, ' | ')
        .replace(/<\/tr>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|h\d|li)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, '\'');
}

async function readPdf(file: File): Promise<BowInput> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod = (await import('pdfjs-dist/legacy/build/pdf')) as any;
    const pdfjs = mod.default ?? mod;
    const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.js?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pageCount: number = Math.min(pdf.numPages, 60);
    let text = '';
    for (let i = 1; i <= pageCount; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const parts: string[] = [];
        let lastY: number | null = null;
        for (const item of content.items as Array<{ str?: string; transform?: number[] }>) {
            if (typeof item.str !== 'string') continue;
            const y = item.transform ? item.transform[5] : 0;
            if (lastY !== null && Math.abs(y - lastY) > 2) parts.push('\n');
            else if (parts.length > 0) parts.push(' ');
            parts.push(item.str);
            lastY = y;
        }
        text += `\n--- Page ${i} ---\n${parts.join('')}`;
    }
    if (text.replace(/--- Page \d+ ---/g, '').trim().length > 80) {
        return finish(text);
    }
    // Scanned PDF: send the first pages as images.
    const images: Array<{ data: string; mimeType: string }> = [];
    for (let i = 1; i <= Math.min(pdf.numPages, MAX_PAGES_AS_IMAGES); i++) {
        const page = await pdf.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1800 / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const url = canvas.toDataURL('image/jpeg', 0.8);
        images.push({ data: url.split(',')[1], mimeType: 'image/jpeg' });
    }
    return { text: '', images, truncated: pdf.numPages > MAX_PAGES_AS_IMAGES };
}

async function readDocx(file: File): Promise<BowInput> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod = (await import('mammoth/mammoth.browser')) as any;
    const mammoth = mod.default ?? mod;
    const res = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return finish(htmlToText(String(res.value ?? '')));
}

async function readSheet(file: File): Promise<BowInput> {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const text = wb.SheetNames.map(
        (n) => `--- Sheet: ${n} ---\n${XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })}`,
    ).join('\n');
    return finish(text);
}

export async function readBowFile(file: File): Promise<BowInput> {
    const name = file.name.toLowerCase();
    if (file.type.startsWith('image/')) {
        const p = await image.resizeIfNeeded(file, { maxDimension: 2000, maxPixels: 3_000_000, quality: 0.85 });
        return { text: '', images: [{ data: p.data, mimeType: p.mimeType }], truncated: false };
    }
    if (name.endsWith('.pdf') || file.type === 'application/pdf') return readPdf(file);
    if (name.endsWith('.docx')) return readDocx(file);
    if (/\.(xlsx|xls|csv)$/.test(name)) return readSheet(file);
    if (/\.(txt|md)$/.test(name) || file.type.startsWith('text/')) return finish(await file.text());
    if (name.endsWith('.doc')) {
        throw new Error('Old .doc files cannot be read. Please save the file as .docx or PDF and upload again.');
    }
    throw new Error('This file type is not supported. Upload a PDF, Word (.docx), Excel (.xlsx) or a photo.');
}

/** Human label for a stored period code: T1 -> Term 1, Q2 -> Quarter 2, S1 -> Semester 1. */
export function periodLabel(code: string): string {
  const m = code.match(/^([TQS])(\d)$/);
  if (!m) return code;
  const name = m[1] === 'T' ? 'Term' : m[1] === 'Q' ? 'Quarter' : 'Semester';
  return `${name} ${m[2]}`;
}

/** Week numbers covered by a BOW week label such as 'Week 2' or 'Weeks 3-4'. */
export function weekRange(w: string): [number, number] | null {
  const nums = (w.match(/\d+/g) || []).map(Number).filter(n => n > 0 && n < 60);
  if (nums.length === 0) return null;
  return [Math.min(...nums), Math.max(...nums)];
}

const BOW_KEY = 'deped-rubric-bow-v1';

export function loadSavedBow(): Bow | null {
    try {
        const raw = localStorage.getItem(BOW_KEY);
        if (raw) {
            const b = JSON.parse(raw) as Bow;
            if (b && Array.isArray(b.competencies) && Array.isArray(b.standards)) return b;
        }
    } catch {
        // storage unavailable
    }
    return null;
}

export function saveBow(bow: Bow | null): void {
    try {
        if (bow) localStorage.setItem(BOW_KEY, JSON.stringify(bow));
        else localStorage.removeItem(BOW_KEY);
    } catch {
        // storage unavailable
    }
}
