import { jsPDF } from 'jspdf';
import * as autoTableModule from 'jspdf-autotable';
import type { UserOptions } from 'jspdf-autotable';

type AutoTableFn = (doc: jsPDF, options: UserOptions) => void;

/** Finds the table function however the bundler exposed the jspdf-autotable module. */
function resolveAutoTable(): AutoTableFn {
    const m = autoTableModule as unknown as Record<string, unknown>;
    const inner = (m.default && typeof m.default === 'object' ? m.default : {}) as Record<string, unknown>;
    const candidates: unknown[] = [m.autoTable, m.default, inner.default, inner.autoTable];
    for (const c of candidates) {
        if (typeof c === 'function') return c as AutoTableFn;
    }
    const apply = typeof m.applyPlugin === 'function' ? m.applyPlugin : inner.applyPlugin;
    if (typeof apply === 'function') (apply as (j: unknown) => void)(jsPDF);
    return (doc, options) => {
        const d = doc as unknown as { autoTable?: (o: UserOptions) => void };
        if (typeof d.autoTable !== 'function') throw new Error('the PDF table tool did not load');
        d.autoTable(options);
    };
}
import type { DocInfo, Orientation, PaperSize, PdfGrade, Rubric } from './types';
import { criterionRanges, formatRange } from './rubricUtils';

const PAPER: Record<PaperSize, [number, number]> = {
    a4: [210, 297],
    letter: [215.9, 279.4],
    legal: [215.9, 330.2],
};

function clean(s: string): string {
    return (s || '')
        .replace(/[‘’‚′]/g, '\'')
        .replace(/[“”„″]/g, '"')
        .replace(/[–—−]/g, '-')
        .replace(/…/g, '...')
        .replace(/[•●]/g, '-')
        .replace(/ /g, ' ')
        .replace(/[^\x09\x0A\x0D\x20-\x7E¡-ÿ]/g, '');
}

function slug(s: string): string {
    const out = s
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60);
    return out || 'Rubric';
}

export function downloadRubricPdf(
    r: Rubric,
    info: DocInfo,
    paper: PaperSize,
    orientation: Orientation,
    grade?: PdfGrade,
): void {
    // Make every field safe text so one missing value can never stop the PDF.
    const S = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
    info = {
        region: S(info.region),
        division: S(info.division),
        school: S(info.school),
        schoolYear: S(info.schoolYear),
        quarter: S(info.quarter),
        teacherName: S(info.teacherName),
        teacherPosition: S(info.teacherPosition),
        checkedBy: S(info.checkedBy),
        checkedByPosition: S(info.checkedByPosition),
        notedBy: S(info.notedBy),
        notedByPosition: S(info.notedByPosition),
    };
    r = {
        ...r,
        title: S(r.title),
        subject: S(r.subject),
        gradeLevel: S(r.gradeLevel),
        taskDescription: S(r.taskDescription),
        learningCompetency: S(r.learningCompetency),
        performanceStandard: S(r.performanceStandard),
        levelLabels: (Array.isArray(r.levelLabels) ? r.levelLabels : []).map(S),
        criteria: (Array.isArray(r.criteria) ? r.criteria : []).map((c) => ({
            ...c,
            name: S(c.name),
            maxPoints: Number(c.maxPoints) || 0,
            descriptors: (Array.isArray(c.descriptors) ? c.descriptors : []).map(S),
        })),
    };
    if (r.levelLabels.length === 0 || r.criteria.length === 0) {
        throw new Error('the rubric has no levels or criteria');
    }
    if (grade) {
        grade = {
            ...grade,
            learnerName: S(grade.learnerName),
            section: S(grade.section),
            feedback: S(grade.feedback),
            strengths: (Array.isArray(grade.strengths) ? grade.strengths : []).map(S),
            improvements: (Array.isArray(grade.improvements) ? grade.improvements : []).map(S),
            grades: Array.isArray(grade.grades) ? grade.grades : [],
        };
    }

    const doc = new jsPDF({ orientation, unit: 'mm', format: PAPER[paper] });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 12.7;
    const contentW = pageW - margin * 2;
    let y = margin + 2;

    const centerText = (text: string, size: number, style: 'normal' | 'bold') => {
        doc.setFont('helvetica', style);
        doc.setFontSize(size);
        const lines = doc.splitTextToSize(clean(text), contentW) as string[];
        lines.forEach((line) => {
            doc.text(line, pageW / 2, y, { align: 'center' });
            y += size * 0.42 + 1.2;
        });
    };

    // DepEd header
    centerText('Republic of the Philippines', 10, 'normal');
    centerText('Department of Education', 13, 'bold');
    if (info.region.trim()) centerText(info.region.toUpperCase(), 10, 'normal');
    if (info.division.trim()) centerText(info.division.toUpperCase(), 10, 'normal');
    if (info.school.trim()) centerText(info.school.toUpperCase(), 11, 'bold');
    y += 0.5;
    doc.setLineWidth(0.6);
    doc.line(margin, y, pageW - margin, y);
    y += 7;

    centerText('SCORING RUBRIC', 14, 'bold');
    if (r.title.trim()) centerText(r.title, 11.5, 'bold');
    y += 2;

    // Information block
    doc.setFontSize(10);
    const pair = (label: string, value: string, x: number) => {
        doc.setFont('helvetica', 'bold');
        doc.text(label, x, y);
        doc.setFont('helvetica', 'normal');
        doc.text(clean(value), x + doc.getTextWidth(label) + 1.5, y);
    };
    pair('Learning Area:', r.subject || '-', margin);
    pair('Grade Level:', r.gradeLevel, margin + contentW / 2);
    y += 5.5;
    if (info.quarter.trim() || info.schoolYear.trim()) {
        pair(/^q/i.test(info.quarter.trim()) ? 'Quarter:' : 'Term:', info.quarter || '-', margin);
        pair('School Year:', info.schoolYear || '-', margin + contentW / 2);
        y += 5.5;
    }

    const labelled = (label: string, value: string) => {
        if (!value.trim()) return;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(label, margin, y);
        const lw = doc.getTextWidth(label) + 1.5;
        doc.setFont('helvetica', 'normal');
        const lines = doc.splitTextToSize(clean(value), contentW - lw) as string[];
        lines.forEach((line) => {
            doc.text(line, margin + lw, y);
            y += 4.6;
        });
        y += 0.9;
    };
    labelled('Performance Task:', r.taskDescription);
    labelled('Learning Competency:', r.learningCompetency);
    labelled('Performance Standard:', r.performanceStandard ?? '');

    // Learner lines
    y += 2;
    doc.setFontSize(10);
    const blank = (label: string, x: number, width: number) => {
        doc.setFont('helvetica', 'bold');
        doc.text(label, x, y);
        const lw = doc.getTextWidth(label) + 1.5;
        doc.setLineWidth(0.25);
        doc.line(x + lw, y + 0.8, x + width - 4, y + 0.8);
        return x + lw + 1;
    };
    const nameX = blank(grade && grade.isGroup ? 'Group:' : 'Name of Learner:', margin, contentW * 0.45);
    const sectionX = blank('Grade & Section:', margin + contentW * 0.45, contentW * 0.3);
    const dateX = blank('Date:', margin + contentW * 0.75, contentW * 0.25);
    if (grade) {
        doc.setFont('helvetica', 'normal');
        if (grade.learnerName.trim()) doc.text(clean(grade.learnerName), nameX, y - 0.3);
        if (grade.section.trim()) doc.text(clean(grade.section), sectionX, y - 0.3);
        const d = new Date();
        doc.text(`${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`, dateX, y - 0.3);
    }
    y += 6;

    if (grade && grade.isGroup && grade.members && grade.members.length > 0) {
        labelled('Members:', grade.members.join(', '));
        y += 1;
    }

    // Rubric table
    const levels = r.levelLabels.length;
    const total = r.criteria.reduce((sum, c) => sum + (Number(c.maxPoints) || 0), 0);
    const critW = Math.max(30, contentW * 0.17);
    const scoreW = 18;
    const levelW = (contentW - critW - scoreW) / levels;

    const rows = r.criteria.map((c, ci) => {
        const ranges = criterionRanges(c, levels);
        return [
            `${clean(c.name)}\n(${c.maxPoints} pts)`,
            ...r.levelLabels.map((_, i) => `${clean(c.descriptors[i] ?? '')}\n\n[${formatRange(ranges[i], '-')}]`),
            grade && grade.grades[ci] ? String(grade.grades[ci].score) : '',
        ];
    });
    const earned = grade ? grade.grades.reduce((sum, g) => sum + (Number(g.score) || 0), 0) : 0;

    const columnStyles: Record<number, { cellWidth: number; fontStyle?: 'bold'; halign?: 'center' }> = {
        0: { cellWidth: critW, fontStyle: 'bold' },
        [levels + 1]: { cellWidth: scoreW, halign: 'center' },
    };
    for (let i = 1; i <= levels; i++) {
        columnStyles[i] = { cellWidth: levelW };
    }

    let tableEndY = 0;
    const autoTable = resolveAutoTable();
    autoTable(doc, {
        startY: y,
        head: [['CRITERIA', ...r.levelLabels.map((l) => clean(l).toUpperCase()), 'SCORE']],
        body: [
            ...rows,
            [
                { content: 'TOTAL SCORE', colSpan: levels + 1, styles: { halign: 'right', fontStyle: 'bold' } },
                { content: grade ? `${earned} / ${total}` : `/ ${total}`, styles: { halign: 'center', fontStyle: 'bold' } },
            ],
        ],
        theme: 'grid',
        margin: { left: margin, right: margin, bottom: margin },
        styles: {
            font: 'helvetica',
            fontSize: levels >= 5 ? 8 : 9,
            cellPadding: 2,
            valign: 'top',
            lineColor: [0, 0, 0],
            lineWidth: 0.2,
            textColor: [0, 0, 0],
            overflow: 'linebreak',
        },
        headStyles: {
            fillColor: [221, 231, 245],
            textColor: [0, 0, 0],
            fontStyle: 'bold',
            halign: 'center',
            valign: 'middle',
        },
        columnStyles,
        didDrawPage: (data) => {
            if (data.cursor) tableEndY = data.cursor.y;
        },
        didParseCell: (data) => {
            if (!grade || data.section !== 'body') return;
            const g = grade.grades[data.row.index];
            if (!g || data.row.index >= r.criteria.length) return;
            if (data.column.index === g.levelIndex + 1) {
                data.cell.styles.fillColor = [255, 236, 153];
                data.cell.styles.fontStyle = 'bold';
            }
            if (data.column.index === levels + 1) {
                data.cell.styles.fontStyle = 'bold';
                data.cell.styles.fontSize = 11;
                data.cell.styles.valign = 'middle';
            }
        },
    });

    const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    y = (last && typeof last.finalY === 'number' ? last.finalY : tableEndY || y + 60) + 10;

    // Teacher feedback (graded copy)
    if (grade) {
        const percent = total > 0 ? Math.round((earned / total) * 100) : 0;
        const ensure = (h: number) => {
            if (y + h > pageH - margin) {
                doc.addPage();
                y = margin + 6;
            }
        };
        ensure(12);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.text(`Total Score: ${earned} / ${total}  (${percent}%)`, margin, y);
        y += 6;
        const para = (label: string, text: string) => {
            if (!text.trim()) return;
            const lines = doc.splitTextToSize(clean(text), contentW) as string[];
            ensure(6 + lines.length * 4.4);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.text(label, margin, y);
            y += 4.8;
            doc.setFont('helvetica', 'normal');
            lines.forEach((line) => {
                doc.text(line, margin, y);
                y += 4.4;
            });
            y += 2;
        };
        para('Feedback:', grade.feedback);
        para('Strengths:', grade.strengths.filter((x) => x.trim()).map((x) => `- ${x}`).join('\n'));
        para('Areas for Improvement:', grade.improvements.filter((x) => x.trim()).map((x) => `- ${x}`).join('\n'));
        y += 4;
    }

    // Signatories
    const signers: Array<[string, string, string]> = [['Prepared by:', info.teacherName, info.teacherPosition]];
    if (info.checkedBy.trim()) signers.push(['Checked by:', info.checkedBy, info.checkedByPosition]);
    if (info.notedBy.trim()) signers.push(['Noted by:', info.notedBy, info.notedByPosition]);

    if (y + 26 > pageH - margin) {
        doc.addPage();
        y = margin + 8;
    }
    const colW = contentW / signers.length;
    signers.forEach(([label, name, position], i) => {
        const x = margin + colW * i;
        const lineStart = x + 6;
        const lineEnd = x + colW - 8;
        const mid = (lineStart + lineEnd) / 2;
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(label, x, y);
        doc.setFont('helvetica', 'bold');
        if (name.trim()) doc.text(clean(name).toUpperCase(), mid, y + 12, { align: 'center' });
        doc.setLineWidth(0.3);
        doc.line(lineStart, y + 13, lineEnd, y + 13);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        if (position.trim()) doc.text(clean(position), mid, y + 17.5, { align: 'center' });
    });

    // Learner's output (graded copy): each photo on its own page, then any typed written work.
    if (grade) {
        const who = grade.learnerName.trim() ? ` - ${clean(grade.learnerName)}` : '';
        const imgs = Array.isArray(grade.outputImages) ? grade.outputImages : [];
        imgs.forEach((im, i) => {
            const landscape = im.width > im.height;
            doc.addPage(PAPER[paper], landscape ? 'landscape' : 'portrait');
            const pw = doc.internal.pageSize.getWidth();
            const ph = doc.internal.pageSize.getHeight();
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text(
                `Learner's Output${who}${imgs.length > 1 ? ` (page ${i + 1} of ${imgs.length})` : ''}`,
                margin,
                margin + 4,
            );
            const top = margin + 10;
            const maxW = pw - margin * 2;
            const maxH = ph - top - margin;
            const ratio = im.width > 0 && im.height > 0 ? im.width / im.height : 4 / 3;
            let w = maxW;
            let h = w / ratio;
            if (h > maxH) {
                h = maxH;
                w = h * ratio;
            }
            const x = (pw - w) / 2;
            const fmt = /png/i.test(im.mimeType) ? 'PNG' : /webp/i.test(im.mimeType) ? 'WEBP' : 'JPEG';
            try {
                doc.addImage(`data:${im.mimeType};base64,${im.data}`, fmt, x, top, w, h);
            } catch (err) {
                console.error('Could not add output image', err);
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(10);
                doc.text('(This photo could not be added to the PDF.)', margin, top + 6);
            }
        });

        const txt = clean(grade.outputText ?? '');
        if (txt.trim()) {
            doc.addPage(PAPER[paper], 'portrait');
            const pw = doc.internal.pageSize.getWidth();
            const ph = doc.internal.pageSize.getHeight();
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text(`Learner's Written Work${who}`, margin, margin + 4);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10.5);
            let ty = margin + 12;
            (doc.splitTextToSize(txt, pw - margin * 2) as string[]).forEach((line) => {
                if (ty > ph - margin) {
                    doc.addPage(PAPER[paper], 'portrait');
                    ty = margin + 6;
                }
                doc.text(line, margin, ty);
                ty += 5;
            });
        }
    }

    const base = `${slug(r.title || 'Scoring_Rubric')}_${slug(r.gradeLevel)}`;
    const fileName = grade ? `${slug(grade.learnerName || 'Learner')}_${base}.pdf` : `${base}.pdf`;
    try {
        doc.save(fileName);
    } catch (err) {
        console.error('doc.save failed, using fallback download', err);
        const url = URL.createObjectURL(doc.output('blob'));
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
}
