import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface NurseryReportPdfInput {
  school: {
    name: string;
    slogan?: string;
    address?: string;
    city?: string;
    phone?: string;
    email?: string;
  };
  student: {
    full_name: string;
    student_reg_no: string;
    date_of_birth?: string;
    gender?: string;
    class_name: string;
  };
  academicYear: string;
  termLabel: string;
  verificationCode: string;
  issuedAt: string;
  language: 'en' | 'fr' | 'bilingual';
  attendance: {
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    ratePct: number;
  };
  items: Array<{
    name_en: string;
    name_fr: string;
    category: string;
    indicator_label_en: string;
    indicator_label_fr: string;
    color_hex?: string;
    teacher_comment?: string;
  }>;
  teacherComment: string;
  headTeacherComment: string;
  teacherSignatureName: string;
  headTeacherSignatureName: string;
}

export interface PrimaryReportPdfInput {
  school: {
    name: string;
    slogan?: string;
    address?: string;
    city?: string;
    phone?: string;
    email?: string;
  };
  student: {
    full_name: string;
    student_reg_no: string;
    date_of_birth?: string;
    gender?: string;
    class_name: string;
    stream_label?: string;
  };
  academicYear: string;
  termLabel: string;
  verificationCode: string;
  issuedAt: string;
  language: 'en' | 'fr' | 'bilingual';
  maxScore: number;
  attendance: {
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    ratePct: number;
  };
  subjects: Array<{
    name_en: string;
    name_fr: string;
    code: string;
    coefficient: number;
    ca_score: number;
    exam_score: number;
    total_score: number;
    weighted_score: number;
    grade_letter: string;
    remarks: string;
  }>;
  summary: {
    totalCoeff: number;
    totalWeighted: number;
    average: number;
    rank?: number | null;
    classSize?: number | null;
    decision: string;
  };
  teacherComment: string;
  headTeacherComment: string;
}

function bufferFromPdf(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function hexToSafeColor(hex?: string, fallback = '#0F2942'): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return hex;
}

export async function generateNurseryReportPdf(input: NurseryReportPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 36 });
  const isFr = input.language === 'fr';
  const isBi = input.language === 'bilingual';

  // Header band
  doc.rect(36, 36, 523, 76).fill('#0F2942');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text(input.school.name.toUpperCase(), 50, 48, { width: 410 });
  doc.font('Helvetica').fontSize(9).fillColor('#CBD5E1').text(
    [input.school.slogan, input.school.city, input.school.phone, input.school.email].filter(Boolean).join(' · '),
    50,
    70,
    { width: 410 }
  );
  doc.fillColor('#F59E0B').font('Helvetica-Bold').fontSize(10).text(
    isBi ? 'NURSERY PROGRESS REPORT / BULLETIN MATERNEL' : isFr ? 'BULLETIN DE PROGRÈS MATERNEL' : 'NURSERY PROGRESS REPORT CARD',
    50,
    88,
    { width: 410 }
  );

  // QR Verification
  try {
    const qrBuf = await QRCode.toBuffer(`KRR-NURSERY:${input.verificationCode}`, { width: 64, margin: 1 });
    doc.image(qrBuf, 485, 42, { width: 62, height: 62 });
  } catch {
    // skip QR if generation fails
  }

  // Learner Info Box
  let y = 124;
  doc.rect(36, y, 523, 56).fill('#F8FAFC').stroke('#CBD5E1');
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9);
  doc.text(isFr ? 'Nom de l’enfant :' : 'Learner Name:', 48, y + 10);
  doc.font('Helvetica').text(input.student.full_name, 145, y + 10);
  doc.font('Helvetica-Bold').text(isFr ? 'Matricule :' : 'Admission No:', 330, y + 10);
  doc.font('Helvetica').text(input.student.student_reg_no, 420, y + 10);

  doc.font('Helvetica-Bold').text(isFr ? 'Classe :' : 'Class:', 48, y + 26);
  doc.font('Helvetica').text(input.student.class_name, 145, y + 26);
  doc.font('Helvetica-Bold').text(isFr ? 'Année / Trimestre :' : 'Year / Term:', 330, y + 26);
  doc.font('Helvetica').text(`${input.academicYear} · ${input.termLabel}`, 420, y + 26);

  doc.font('Helvetica-Bold').text(isFr ? 'Date de naissance :' : 'Date of Birth:', 48, y + 41);
  doc.font('Helvetica').text(input.student.date_of_birth || '—', 145, y + 41);
  doc.font('Helvetica-Bold').text(isFr ? 'Genre :' : 'Gender:', 330, y + 41);
  doc.font('Helvetica').text(input.student.gender || '—', 420, y + 41);

  // Table header
  y = 194;
  doc.rect(36, y, 523, 22).fill('#1E3A5F');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
  doc.text(isBi ? 'Learning Area / Domaine d’Éveil' : isFr ? 'Domaine d’Éveil' : 'Learning Area', 44, y + 7, { width: 190 });
  doc.text(isBi ? 'Progress / Appréciation' : isFr ? 'Appréciation' : 'Qualitative Indicator', 240, y + 7, { width: 130 });
  doc.text(isBi ? 'Teacher Observation / Commentaire' : isFr ? 'Observation' : 'Teacher Observation', 376, y + 7, { width: 175 });
  y += 22;

  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    if (y > 670) {
      doc.addPage();
      y = 40;
    }
    const rowH = 30;
    doc.rect(36, y, 523, rowH).fill(i % 2 === 0 ? '#FFFFFF' : '#F8FAFC').stroke('#E2E8F0');
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(
      isBi ? `${item.name_en} / ${item.name_fr}` : isFr ? item.name_fr : item.name_en,
      44,
      y + 8,
      { width: 190, height: 22 }
    );
    const badgeColor = hexToSafeColor(item.color_hex, '#2563EB');
    doc.rect(240, y + 7, 124, 16).fill(badgeColor);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5).text(
      isBi ? `${item.indicator_label_en}` : isFr ? item.indicator_label_fr || item.indicator_label_en : item.indicator_label_en,
      244,
      y + 11,
      { width: 116, align: 'center' }
    );
    doc.fillColor('#334155').font('Helvetica').fontSize(7.5).text(item.teacher_comment || '—', 376, y + 8, { width: 175, height: 20 });
    y += rowH;
  }

  // Attendance summary
  y += 14;
  if (y > 670) {
    doc.addPage();
    y = 40;
  }
  doc.rect(36, y, 523, 36).fill('#EFF6FF').stroke('#BFDBFE');
  doc.fillColor('#1E3A5F').font('Helvetica-Bold').fontSize(9).text(
    isFr ? 'RÉSUMÉ DE PRÉSENCE' : 'ATTENDANCE SUMMARY',
    48,
    y + 7
  );
  doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5).text(
    `Days Recorded: ${input.attendance.total}   |   Present: ${input.attendance.present}   |   Absent: ${input.attendance.absent}   |   Late: ${input.attendance.late}   |   Excused: ${input.attendance.excused}   |   Rate: ${input.attendance.ratePct}%`,
    48,
    y + 21
  );

  // Comments
  y += 48;
  doc.rect(36, y, 255, 62).fill('#FFFFFF').stroke('#CBD5E1');
  doc.fillColor('#0F2942').font('Helvetica-Bold').fontSize(8.5).text(
    isFr ? 'Commentaire de l’Enseignant(e)' : 'Class Teacher Comment',
    46,
    y + 7
  );
  doc.fillColor('#334155').font('Helvetica').fontSize(8).text(input.teacherComment || '—', 46, y + 21, { width: 235, height: 35 });

  doc.rect(304, y, 255, 62).fill('#FFFFFF').stroke('#CBD5E1');
  doc.fillColor('#0F2942').font('Helvetica-Bold').fontSize(8.5).text(
    isFr ? 'Visa / Commentaire Direction' : 'Head Teacher Comment',
    314,
    y + 7
  );
  doc.fillColor('#334155').font('Helvetica').fontSize(8).text(input.headTeacherComment || '—', 314, y + 21, { width: 235, height: 35 });

  // Signatures & footer
  y += 76;
  doc.fillColor('#0F172A').font('Helvetica').fontSize(8.5);
  doc.text(`Teacher: ${input.teacherSignatureName || '_______________________'}`, 44, y);
  doc.text(`Head Teacher: ${input.headTeacherSignatureName || '_______________________'}`, 312, y);
  y += 22;
  doc.fillColor('#64748B').fontSize(7.5).text(
    `Verification Code: ${input.verificationCode} · Issued: ${input.issuedAt} · No conventional exam marks are required for early childhood qualitative reports.`,
    36,
    y,
    { width: 523, align: 'center' }
  );

  return bufferFromPdf(doc);
}

export async function generatePrimaryReportPdf(input: PrimaryReportPdfInput): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 36 });
  const isFr = input.language === 'fr';
  const isBi = input.language === 'bilingual';

  doc.rect(36, 36, 523, 76).fill('#0F2942');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text(input.school.name.toUpperCase(), 50, 48, { width: 410 });
  doc.font('Helvetica').fontSize(9).fillColor('#CBD5E1').text(
    [input.school.slogan, input.school.city, input.school.phone, input.school.email].filter(Boolean).join(' · '),
    50,
    70,
    { width: 410 }
  );
  doc.fillColor('#38BDF8').font('Helvetica-Bold').fontSize(10).text(
    isBi ? 'PRIMARY ACADEMIC REPORT CARD / BULLETIN PRIMAIRE' : isFr ? 'BULLETIN SCOLAIRE PRIMAIRE' : 'PRIMARY ACADEMIC REPORT CARD',
    50,
    88,
    { width: 410 }
  );

  try {
    const qrBuf = await QRCode.toBuffer(`KRR-PRIMARY:${input.verificationCode}`, { width: 64, margin: 1 });
    doc.image(qrBuf, 485, 42, { width: 62, height: 62 });
  } catch {
    // ignore QR fallback
  }

  let y = 124;
  doc.rect(36, y, 523, 56).fill('#F8FAFC').stroke('#CBD5E1');
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9);
  doc.text(isFr ? 'Élève :' : 'Student Name:', 48, y + 10);
  doc.font('Helvetica').text(input.student.full_name, 138, y + 10);
  doc.font('Helvetica-Bold').text(isFr ? 'Matricule :' : 'Admission No:', 330, y + 10);
  doc.font('Helvetica').text(input.student.student_reg_no, 420, y + 10);

  doc.font('Helvetica-Bold').text(isFr ? 'Classe :' : 'Class / Stream:', 48, y + 26);
  doc.font('Helvetica').text(
    `${input.student.class_name}${input.student.stream_label ? ` (${input.student.stream_label})` : ''}`,
    138,
    y + 26
  );
  doc.font('Helvetica-Bold').text(isFr ? 'Année / Trim. :' : 'Year / Term:', 330, y + 26);
  doc.font('Helvetica').text(`${input.academicYear} · ${input.termLabel}`, 420, y + 26);

  doc.font('Helvetica-Bold').text(isFr ? 'Date de naiss. :' : 'DOB / Gender:', 48, y + 41);
  doc.font('Helvetica').text(`${input.student.date_of_birth || '—'} · ${input.student.gender || '—'}`, 138, y + 41);
  doc.font('Helvetica-Bold').text(isFr ? 'Moyenne / Rang :' : 'Average / Rank:', 330, y + 41);
  doc.font('Helvetica').text(
    `${input.summary.average.toFixed(2)} / ${input.maxScore}${input.summary.rank ? `  ·  Rank ${input.summary.rank}${input.summary.classSize ? `/${input.summary.classSize}` : ''}` : ''}`,
    420,
    y + 41
  );

  // Subject table header
  y = 194;
  doc.rect(36, y, 523, 22).fill('#1E3A5F');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);
  doc.text(isBi ? 'Subject / Matière' : isFr ? 'Matière' : 'Subject', 42, y + 7, { width: 158 });
  doc.text('CA', 206, y + 7, { width: 38, align: 'right' });
  doc.text('Exam', 248, y + 7, { width: 38, align: 'right' });
  doc.text(`/${input.maxScore}`, 290, y + 7, { width: 42, align: 'right' });
  doc.text('Coef', 336, y + 7, { width: 34, align: 'right' });
  doc.text('W.Pts', 374, y + 7, { width: 44, align: 'right' });
  doc.text('Grade', 424, y + 7, { width: 36, align: 'center' });
  doc.text(isFr ? 'Appréciation' : 'Remarks', 464, y + 7, { width: 90 });
  y += 22;

  for (let i = 0; i < input.subjects.length; i++) {
    const s = input.subjects[i];
    if (y > 670) {
      doc.addPage();
      y = 40;
    }
    const rowH = 22;
    doc.rect(36, y, 523, rowH).fill(i % 2 === 0 ? '#FFFFFF' : '#F8FAFC').stroke('#E2E8F0');
    doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
    doc.text(isBi ? `${s.name_en} / ${s.name_fr}` : isFr ? s.name_fr || s.name_en : s.name_en, 42, y + 7, { width: 158, ellipsis: true });
    doc.text(s.ca_score.toFixed(1), 206, y + 7, { width: 38, align: 'right' });
    doc.text(s.exam_score.toFixed(1), 248, y + 7, { width: 38, align: 'right' });
    doc.font('Helvetica-Bold').text(s.total_score.toFixed(2), 290, y + 7, { width: 42, align: 'right' });
    doc.font('Helvetica').text(String(s.coefficient), 336, y + 7, { width: 34, align: 'right' });
    doc.text(s.weighted_score.toFixed(2), 374, y + 7, { width: 44, align: 'right' });
    doc.font('Helvetica-Bold').text(s.grade_letter || '—', 424, y + 7, { width: 36, align: 'center' });
    doc.font('Helvetica').fillColor('#334155').text(s.remarks || '—', 464, y + 7, { width: 90, ellipsis: true });
    y += rowH;
  }

  // Totals bar
  y += 10;
  doc.rect(36, y, 523, 30).fill('#ECFDF5').stroke('#A7F3D0');
  doc.fillColor('#065F46').font('Helvetica-Bold').fontSize(9).text(
    `Total Coeff: ${input.summary.totalCoeff}   |   Weighted Total: ${input.summary.totalWeighted.toFixed(2)}   |   Average: ${input.summary.average.toFixed(2)} / ${input.maxScore}   |   Decision: ${input.summary.decision}`,
    48,
    y + 10
  );

  // Attendance
  y += 40;
  doc.rect(36, y, 523, 28).fill('#EFF6FF').stroke('#BFDBFE');
  doc.fillColor('#1E3A5F').font('Helvetica').fontSize(8.5).text(
    `Attendance — Recorded: ${input.attendance.total}  |  Present: ${input.attendance.present}  |  Absent: ${input.attendance.absent}  |  Late: ${input.attendance.late}  |  Excused: ${input.attendance.excused}  |  Rate: ${input.attendance.ratePct}%`,
    48,
    y + 10
  );

  // Comments
  y += 38;
  doc.rect(36, y, 255, 58).fill('#FFFFFF').stroke('#CBD5E1');
  doc.fillColor('#0F2942').font('Helvetica-Bold').fontSize(8.5).text(isFr ? 'Commentaire de l’Enseignant(e)' : 'Teacher Comment', 46, y + 7);
  doc.fillColor('#334155').font('Helvetica').fontSize(8).text(input.teacherComment || '—', 46, y + 20, { width: 235, height: 34 });

  doc.rect(304, y, 255, 58).fill('#FFFFFF').stroke('#CBD5E1');
  doc.fillColor('#0F2942').font('Helvetica-Bold').fontSize(8.5).text(isFr ? 'Visa Direction / Head Teacher' : 'Head Teacher Comment', 314, y + 7);
  doc.fillColor('#334155').font('Helvetica').fontSize(8).text(input.headTeacherComment || '—', 314, y + 20, { width: 235, height: 34 });

  y += 72;
  doc.fillColor('#64748B').font('Helvetica').fontSize(7.5).text(
    `Verification Code: ${input.verificationCode} · Issued: ${input.issuedAt} · KRR GLOBAL Official Academic Document`,
    36,
    y,
    { width: 523, align: 'center' }
  );

  return bufferFromPdf(doc);
}
