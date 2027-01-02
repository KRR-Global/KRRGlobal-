import PDFDocument from 'pdfkit';

export interface ProgressionRowTemplate {
  unit?: string;
  topic?: string;
  expectedContent?: string;
  plannedDates?: string;
  actualDates?: string;
  status?: string;
  remarks?: string;
}

export interface ProgressionPdfInput {
  schoolName: string;
  schoolAddress?: string;
  schoolContact?: string;
  logoBuffer?: Buffer | null;
  title: string;
  academicYear?: string;
  term: string;
  teacherName?: string;
  departmentName?: string;
  className?: string;
  subjectName?: string;
  deadlineDate?: string;
  rows: ProgressionRowTemplate[];
  lessonsCompleted?: number;
  lessonsPending?: number;
  teachingChallenges?: string;
  teacherRemarks?: string;
  teacherSignatureText?: string;
  vpRemarks?: string;
  submissionStatus?: string;
  submittedAt?: string;
}

export async function generateProgressionSheetPdf(input: ProgressionPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      info: { Title: input.title, Author: input.schoolName },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;
    const M = 32;

    // Header band
    doc.rect(0, 0, W, 68).fill('#0F2942');
    doc.rect(0, 68, W, 4).fill('#C89B3C');

    let textX = M;
    if (input.logoBuffer && input.logoBuffer.length > 0) {
      try {
        doc.image(input.logoBuffer, M, 12, { width: 44, height: 44, fit: [44, 44] });
        textX = M + 54;
      } catch {
        textX = M;
      }
    }
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16).text(input.schoolName, textX, 16, { width: W - textX - 200 });
    doc.fillColor('#E2E8F0').font('Helvetica').fontSize(8.5).text(
      [input.schoolAddress, input.schoolContact].filter(Boolean).join('  |  ') || 'Official Teaching Progression Record',
      textX,
      36,
      { width: W - textX - 200 }
    );
    doc.fillColor('#FDE68A').font('Helvetica-Bold').fontSize(11).text('TEACHING PROGRESSION SHEET', W - 260, 18, { width: 228, align: 'right' });
    doc.fillColor('#CBD5E1').font('Helvetica').fontSize(8.5).text(
      `${input.term}${input.academicYear ? ` • ${input.academicYear}` : ''}`,
      W - 260,
      36,
      { width: 228, align: 'right' }
    );

    // Metadata strip
    let y = 84;
    doc.roundedRect(M, y, W - M * 2, 48, 4).fill('#F8FAFC').stroke('#CBD5E1');
    const colW = (W - M * 2 - 20) / 3;
    doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.5);
    doc.text('TEACHER', M + 10, y + 7);
    doc.text('CLASS & SUBJECT', M + 10 + colW, y + 7);
    doc.text('DEPARTMENT / DEADLINE', M + 10 + colW * 2, y + 7);

    doc.fillColor('#0F172A').font('Helvetica').fontSize(9);
    doc.text(input.teacherName || '_______________________', M + 10, y + 18, { width: colW - 8 });
    doc.text([input.className, input.subjectName].filter(Boolean).join(' — ') || '_______________________', M + 10 + colW, y + 18, { width: colW - 8 });
    doc.text(
      `${input.departmentName || 'General'}  |  Due: ${input.deadlineDate || 'Not set'}`,
      M + 10 + colW * 2,
      y + 18,
      { width: colW - 8 }
    );

    doc.fillColor('#64748B').font('Helvetica').fontSize(7.5);
    doc.text(`Title: ${input.title}`, M + 10, y + 33, { width: colW * 2 - 12 });
    doc.text(`Status: ${input.submissionStatus || 'PENDING'}${input.submittedAt ? ` • Submitted ${input.submittedAt.slice(0, 10)}` : ''}`, M + 10 + colW * 2, y + 33, { width: colW - 8 });

    // Table header
    y += 60;
    const cols = [
      { key: 'unit', label: 'Unit / Module', w: 92 },
      { key: 'topic', label: 'Topic / Syllabus Unit', w: 140 },
      { key: 'expectedContent', label: 'Expected Teaching Content', w: 196 },
      { key: 'plannedDates', label: 'Planned Dates', w: 86 },
      { key: 'actualDates', label: 'Actual Dates', w: 86 },
      { key: 'status', label: 'Status', w: 70 },
      { key: 'remarks', label: 'Remarks', w: W - M * 2 - (92 + 140 + 196 + 86 + 86 + 70) },
    ];
    doc.rect(M, y, W - M * 2, 22).fill('#0F2942');
    let cx = M;
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
    for (const c of cols) {
      doc.text(c.label, cx + 4, y + 7, { width: c.w - 8, ellipsis: true });
      cx += c.w;
    }
    y += 22;

    const displayRows = input.rows.length > 0 ? input.rows : Array.from({ length: 6 }, () => ({}));
    for (let i = 0; i < displayRows.length; i++) {
      const r = displayRows[i];
      if (y > H - 155) {
        doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: 0, bottom: 0, left: 0, right: 0 } });
        y = 32;
        doc.rect(M, y, W - M * 2, 22).fill('#0F2942');
        cx = M;
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
        for (const c of cols) {
          doc.text(c.label, cx + 4, y + 7, { width: c.w - 8, ellipsis: true });
          cx += c.w;
        }
        y += 22;
      }
      const rowH = 30;
      doc.rect(M, y, W - M * 2, rowH).fill(i % 2 === 0 ? '#FFFFFF' : '#F8FAFC').stroke('#E2E8F0');
      cx = M;
      doc.fillColor('#0F172A').font('Helvetica').fontSize(7.5);
      for (const c of cols) {
        const val = String((r as Record<string, unknown>)[c.key] || '');
        doc.text(val, cx + 4, y + 6, { width: c.w - 8, height: rowH - 8, ellipsis: true });
        if (cx > M) {
          doc.moveTo(cx, y).lineTo(cx, y + rowH).stroke('#E2E8F0');
        }
        cx += c.w;
      }
      y += rowH;
    }

    // Summary & Sign-off block
    y = Math.max(y + 12, H - 135);
    if (y > H - 135) {
      doc.addPage({ size: 'A4', layout: 'landscape', margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      y = 40;
    }
    doc.roundedRect(M, y, W - M * 2, 92, 4).fill('#F8FAFC').stroke('#CBD5E1');
    doc.fillColor('#0F2942').font('Helvetica-Bold').fontSize(8.5).text(
      `Lessons Completed: ${input.lessonsCompleted ?? 0}    |    Lessons Pending: ${input.lessonsPending ?? 0}`,
      M + 12,
      y + 10
    );
    doc.fillColor('#334155').font('Helvetica').fontSize(8);
    doc.text(`Challenges: ${input.teachingChallenges || '—'}`, M + 12, y + 26, { width: (W - M * 2) * 0.48 });
    doc.text(`Teacher Remarks: ${input.teacherRemarks || '—'}`, M + 12, y + 48, { width: (W - M * 2) * 0.48 });
    doc.text(`VP / HOD Remarks: ${input.vpRemarks || '—'}`, M + 12 + (W - M * 2) * 0.5, y + 26, { width: (W - M * 2) * 0.46 });

    // Authentic blank/typed signature line — never fabricating a graphical signature
    doc.moveTo(M + 12, y + 76).lineTo(M + 230, y + 76).stroke('#475569');
    doc.fillColor('#475569').font('Helvetica').fontSize(7.5).text(
      input.teacherSignatureText ? `Teacher Signature: ${input.teacherSignatureText}` : 'Teacher Signature & Date',
      M + 12,
      y + 79
    );
    doc.moveTo(W - M - 230, y + 76).lineTo(W - M - 12, y + 76).stroke('#475569');
    doc.text('Head of Department / Vice Principal Approval & Date', W - M - 230, y + 79, { width: 218, align: 'right' });

    doc.fillColor('#64748B').font('Helvetica').fontSize(7).text(
      `Generated by KRR GLOBAL Academic Progression Registry • ${new Date().toISOString().slice(0, 10)}`,
      M,
      H - 22,
      { width: W - M * 2, align: 'center' }
    );

    doc.end();
  });
}
