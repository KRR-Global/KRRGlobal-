import PDFDocument from 'pdfkit';

export type CertificateDesignVariant =
  | 'STANDARD'
  | 'CLASS_HONOUR_ROLL'
  | 'SILVER_HONOUR_ROLL'
  | 'GOLD_HONOUR_ROLL';

export interface OfficialCertificatePdfInput {
  variant: CertificateDesignVariant;
  schoolName: string;
  schoolMotto?: string;
  schoolAddress?: string;
  schoolContact?: string;
  logoBuffer?: Buffer | null;
  stampBuffer?: Buffer | null; // Genuine configured stamp only; omitted when absent
  title: string;
  certificateType: string;
  certificateNumber: string;
  verificationCode: string;
  recipientName: string;
  registrationNo?: string;
  classLabel?: string;
  academicPeriod?: string;
  bodyText: string;
  issuedDate: string;
  signatoryName?: string;
  signatoryTitle?: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'ISSUED' | 'VALID' | 'REVOKED' | 'EXPIRED';
  revokedReason?: string;
  reissueCount?: number;
  // Honour roll specific metadata
  averageScore?: number | null;
  positionLabel?: string;
  rankingCategory?: string;
}

const VARIANT_PALETTES: Record<
  CertificateDesignVariant,
  { outer: string; inner: string; accent: string; badgeBg: string; badgeText: string; headerBg: string; label: string }
> = {
  STANDARD: {
    outer: '#0F2942',
    inner: '#94A3B8',
    accent: '#C89B3C',
    badgeBg: '#EFF6FF',
    badgeText: '#0F2942',
    headerBg: '#0F2942',
    label: 'OFFICIAL SCHOOL CERTIFICATE',
  },
  CLASS_HONOUR_ROLL: {
    outer: '#1E3A5F',
    inner: '#64748B',
    accent: '#2563EB',
    badgeBg: '#DBEAFE',
    badgeText: '#1E3A8A',
    headerBg: '#1E3A5F',
    label: 'CLASS HONOUR ROLL CERTIFICATE',
  },
  SILVER_HONOUR_ROLL: {
    outer: '#334155',
    inner: '#94A3B8',
    accent: '#64748B',
    badgeBg: '#F1F5F9',
    badgeText: '#0F172A',
    headerBg: '#334155',
    label: 'SILVER HONOUR ROLL — 1ST IN CLASS',
  },
  GOLD_HONOUR_ROLL: {
    outer: '#92400E',
    inner: '#D97706',
    accent: '#C89B3C',
    badgeBg: '#FEF3C7',
    badgeText: '#78350F',
    headerBg: '#78350F',
    label: 'GOLD HONOUR ROLL — OVERALL DIVISION CHAMPION',
  },
};

export async function generateOfficialCertificatePdf(input: OfficialCertificatePdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const isLandscape = input.variant !== 'STANDARD';
    const doc = new PDFDocument({
      size: 'A4',
      layout: isLandscape ? 'landscape' : 'portrait',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      info: { Title: `${input.title} - ${input.recipientName}`, Author: input.schoolName },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;
    const pal = VARIANT_PALETTES[input.variant] || VARIANT_PALETTES.STANDARD;

    // Background tint for Gold/Silver prestige certificates
    if (input.variant === 'GOLD_HONOUR_ROLL') {
      doc.rect(0, 0, W, H).fill('#FFFDF5');
    } else if (input.variant === 'SILVER_HONOUR_ROLL') {
      doc.rect(0, 0, W, H).fill('#F8FAFC');
    } else {
      doc.rect(0, 0, W, H).fill('#FFFFFF');
    }

    // Ornate double border
    doc.lineWidth(8).strokeColor(pal.outer).rect(18, 18, W - 36, H - 36).stroke();
    doc.lineWidth(2).strokeColor(pal.accent).rect(30, 30, W - 60, H - 60).stroke();
    doc.lineWidth(0.75).strokeColor(pal.inner).rect(36, 36, W - 72, H - 72).stroke();

    // Top banner accent bar
    doc.rect(36, 36, W - 72, 10).fill(pal.headerBg);

    let y = isLandscape ? 64 : 78;

    // School Logo (real configured logo only)
    if (input.logoBuffer && input.logoBuffer.length > 0) {
      try {
        doc.image(input.logoBuffer, W / 2 - 30, y, { width: 60, height: 60, fit: [60, 60] });
        y += 68;
      } catch {
        // skip invalid image bytes safely
      }
    }

    // School header
    doc.fillColor(pal.outer).font('Helvetica-Bold').fontSize(isLandscape ? 20 : 18).text(
      input.schoolName.toUpperCase(),
      60,
      y,
      { width: W - 120, align: 'center' }
    );
    y += isLandscape ? 24 : 23;
    if (input.schoolMotto) {
      doc.fillColor('#64748B').font('Helvetica-Oblique').fontSize(9.5).text(`"${input.schoolMotto}"`, 60, y, { width: W - 120, align: 'center' });
      y += 14;
    }
    const contactLine = [input.schoolAddress, input.schoolContact].filter(Boolean).join('  •  ');
    if (contactLine) {
      doc.fillColor('#64748B').font('Helvetica').fontSize(8.5).text(contactLine, 60, y, { width: W - 120, align: 'center' });
      y += 14;
    }

    // Award/Certificate badge pill
    y += isLandscape ? 10 : 18;
    const badgeW = Math.min(440, W - 160);
    doc.roundedRect(W / 2 - badgeW / 2, y, badgeW, 24, 12).fill(pal.badgeBg).strokeColor(pal.accent).lineWidth(1).stroke();
    doc.fillColor(pal.badgeText).font('Helvetica-Bold').fontSize(9.5).text(pal.label, W / 2 - badgeW / 2, y + 7, { width: badgeW, align: 'center' });
    y += isLandscape ? 38 : 44;

    // Certificate main title
    doc.fillColor('#0F172A').font('Times-Bold').fontSize(isLandscape ? 28 : 24).text(input.title, 60, y, { width: W - 120, align: 'center' });
    y += isLandscape ? 36 : 36;

    // Ornamental divider
    doc.moveTo(W / 2 - 120, y).lineTo(W / 2 + 120, y).lineWidth(1.5).strokeColor(pal.accent).stroke();
    y += isLandscape ? 18 : 26;

    // Presentation line
    doc.fillColor('#475569').font('Helvetica').fontSize(11).text(
      input.variant === 'STANDARD' ? 'This is to officially certify that' : 'This prestigious award is proudly presented to',
      60,
      y,
      { width: W - 120, align: 'center' }
    );
    y += isLandscape ? 20 : 26;

    // Recipient name
    doc.fillColor(pal.outer).font('Times-Bold').fontSize(isLandscape ? 30 : 26).text(
      input.recipientName.toUpperCase(),
      60,
      y,
      { width: W - 120, align: 'center' }
    );
    y += isLandscape ? 36 : 36;

    // Reg No & Class metadata strip
    const metaParts: string[] = [];
    if (input.registrationNo) metaParts.push(`Reg No: ${input.registrationNo}`);
    if (input.classLabel) metaParts.push(`Class: ${input.classLabel}`);
    if (input.academicPeriod) metaParts.push(`Period: ${input.academicPeriod}`);
    if (metaParts.length > 0) {
      doc.fillColor('#334155').font('Helvetica-Bold').fontSize(10).text(metaParts.join('   |   '), 60, y, { width: W - 120, align: 'center' });
      y += 22;
    }

    // Honour roll stats cards
    if (input.variant !== 'STANDARD' && (input.positionLabel || input.averageScore != null || input.rankingCategory)) {
      const boxW = Math.min(540, W - 160);
      doc.roundedRect(W / 2 - boxW / 2, y, boxW, 44, 6).fill(pal.badgeBg).strokeColor(pal.accent).lineWidth(1).stroke();
      const cw = boxW / 3;
      const bx = W / 2 - boxW / 2;
      doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(7.5);
      doc.text('POSITION ACHIEVED', bx, y + 8, { width: cw, align: 'center' });
      doc.text('ACADEMIC AVERAGE', bx + cw, y + 8, { width: cw, align: 'center' });
      doc.text('RANKING CATEGORY', bx + cw * 2, y + 8, { width: cw, align: 'center' });
      doc.fillColor(pal.badgeText).font('Helvetica-Bold').fontSize(12);
      doc.text(input.positionLabel || '—', bx, y + 21, { width: cw, align: 'center' });
      doc.text(input.averageScore != null ? `${Number(input.averageScore).toFixed(2)} / 20` : '—', bx + cw, y + 21, { width: cw, align: 'center' });
      doc.fontSize(9.5).text(input.rankingCategory || '—', bx + cw * 2, y + 23, { width: cw, align: 'center' });
      y += 58;
    }

    // Body text
    doc.fillColor('#1E293B').font('Times-Roman').fontSize(isLandscape ? 12.5 : 12).text(
      input.bodyText,
      isLandscape ? 90 : 72,
      y,
      { width: W - (isLandscape ? 180 : 144), align: 'center', lineGap: 5 }
    );

    // Reissue notice if amended copy
    if (input.reissueCount && input.reissueCount > 0) {
      doc.fillColor('#B45309').font('Helvetica-Bold').fontSize(8.5).text(
        `OFFICIAL COPY / REISSUE #${input.reissueCount}`,
        60,
        H - 170,
        { width: W - 120, align: 'center' }
      );
    }

    // Signature & optional authentic school stamp row
    const sigY = H - (isLandscape ? 126 : 152);
    doc.fillColor('#334155').font('Helvetica').fontSize(9).text(`Date Issued: ${input.issuedDate}`, 72, sigY + 18);
    doc.fillColor('#64748B').font('Helvetica').fontSize(8).text(`Ref: ${input.certificateNumber}`, 72, sigY + 32);

    // Optional genuine school stamp only when uploaded/configured
    if (input.stampBuffer && input.stampBuffer.length > 0) {
      try {
        doc.image(input.stampBuffer, W / 2 - 36, sigY - 8, { width: 72, height: 72, fit: [72, 72] });
      } catch {
        // omit silently
      }
    }

    // Authorized signatory line (never fabricates handwritten signature image)
    const sigLineX = W - 260;
    doc.moveTo(sigLineX, sigY + 26).lineTo(W - 72, sigY + 26).lineWidth(0.9).strokeColor('#334155').stroke();
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9.5).text(
      input.signatoryName || 'Authorized School Official',
      sigLineX,
      sigY + 30,
      { width: 188, align: 'center' }
    );
    doc.fillColor('#64748B').font('Helvetica').fontSize(8).text(
      input.signatoryTitle || 'Principal / Vice Principal / Secretariat',
      sigLineX,
      sigY + 42,
      { width: 188, align: 'center' }
    );

    // Footer verification bar
    doc.rect(36, H - 62, W - 72, 26).fill('#F1F5F9');
    doc.fillColor('#334155').font('Helvetica').fontSize(8).text(
      `Verification Code: ${input.verificationCode}   •   Verify authenticity at the KRR GLOBAL Public Verification Portal`,
      48,
      H - 53,
      { width: W - 96, align: 'center' }
    );

    // Watermarks for DRAFT / PENDING_APPROVAL / REVOKED
    if (input.status === 'DRAFT' || input.status === 'PENDING_APPROVAL') {
      doc.save();
      doc.rotate(-28, { origin: [W / 2, H / 2] });
      doc.fillOpacity(0.16).fillColor('#DC2626').font('Helvetica-Bold').fontSize(58).text(
        input.status === 'DRAFT' ? 'DRAFT — NOT ISSUED' : 'PENDING APPROVAL',
        W / 2 - 310,
        H / 2 - 30,
        { width: 620, align: 'center' }
      );
      doc.restore();
    } else if (input.status === 'REVOKED') {
      doc.save();
      doc.rotate(-28, { origin: [W / 2, H / 2] });
      doc.fillOpacity(0.24).fillColor('#991B1B').font('Helvetica-Bold').fontSize(72).text(
        'REVOKED',
        W / 2 - 260,
        H / 2 - 36,
        { width: 520, align: 'center' }
      );
      doc.restore();
      if (input.revokedReason) {
        doc.fillColor('#991B1B').font('Helvetica-Bold').fontSize(8.5).text(
          `REVOCATION REASON: ${input.revokedReason}`,
          60,
          H - 82,
          { width: W - 120, align: 'center' }
        );
      }
    }

    doc.end();
  });
}
