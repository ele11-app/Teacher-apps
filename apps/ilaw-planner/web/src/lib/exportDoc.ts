import { DOC_CSS } from '../renderPlan';

export const PAPERS = {
  a4: { label: 'A4', css: '210mm 297mm' },
  letter: { label: 'Short bond (8.5 x 11 in)', css: '8.5in 11in' },
  legal: { label: 'Long bond (8.5 x 13 in)', css: '8.5in 13in' },
} as const;

export type PaperKey = keyof typeof PAPERS;

function setPageStyle(paper: PaperKey) {
  let el = document.getElementById('ilaw-page-size') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'ilaw-page-size';
    document.head.appendChild(el);
  }
  el.textContent = '@page { size: ' + PAPERS[paper].css + '; margin: 0.6in; }';
}

export function printDoc(mode: 'all' | 'test' | 'materials', paper: PaperKey) {
  setPageStyle(paper);
  if (mode === 'test') document.body.classList.add('print-test');
  if (mode === 'materials') document.body.classList.add('print-materials');
  const cleanup = () => {
    document.body.classList.remove('print-test');
    document.body.classList.remove('print-materials');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1500);
}

function safeName(title: string): string {
  const base = title
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return base || 'ILAW_Lesson_Plan';
}

export function downloadWord(
  innerHtml: string,
  title: string,
  paper: PaperKey
) {
  const size = PAPERS[paper].css;
  const html =
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
    '<head><meta charset="utf-8"><title>' +
    title.replace(/</g, '') +
    '</title>' +
    '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->' +
    '<style>@page Section1 { size: ' +
    size +
    '; margin: 0.6in; } div.Section1 { page: Section1; } ' +
    DOC_CSS +
    '</style></head><body><div class="Section1"><div class="ilaw-doc">' +
    innerHtml +
    '</div></div></body></html>';
  const blob = new Blob(['﻿', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName(title) + '.doc';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Copy the document as formatted text so it pastes into Word or Google Docs with tables. */
export async function copyRich(el: HTMLElement): Promise<boolean> {
  const html = '<div class="ilaw-doc">' + el.innerHTML + '</div>';
  try {
    if (
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard &&
      navigator.clipboard.write
    ) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([el.innerText], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // fall back below
  }
  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    if (!sel) return false;
    sel.removeAllRanges();
    sel.addRange(range);
    const ok = document.execCommand('copy');
    sel.removeAllRanges();
    return ok;
  } catch {
    return false;
  }
}
