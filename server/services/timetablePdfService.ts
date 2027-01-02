import PDFDocument from 'pdfkit';

export interface TimetablePdfSlot {
  id: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
  class_name: string;
  subject_name: string;
  teacher_name?: string | null;
  room_label?: string | null;
  term?: string | null;
  slot_type?: string | null;
  is_published?: number;
}

const DAY_LABELS_EN = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_LABELS_FR = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export async function generateTimetablePdf(params: {
  schoolName: string;
  schoolAddress?: string;
  schoolContact?: string;
  title: string;
  subtitle: string;
  term: string;
  viewMode: 'weekly' | 'daily';
  dayFilter?: number;
  lang: 'en' | 'fr';
  slots: TimetablePdfSlot[];
}): Promise<Buffer> {
  const isFr = params.lang === 'fr';
  const dayNames = isFr ? DAY_LABELS_FR : DAY_LABELS_EN;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 32 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = doc.page.width - 64;
    const navy = '#0F2942';
    const gold = '#D97706';
    const border = '#CBD5E1';
    const light = '#F8FAFC';

    // Header banner
    doc.rect(32, 32, pageW, 64).fill(navy);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(params.schoolName, 46, 44, {
      width: pageW - 220,
    });
    const metaLine = [params.schoolAddress, params.schoolContact].filter(Boolean).join('  •  ');
    if (metaLine) {
      doc.font('Helvetica').fontSize(8).fillColor('#CBD5E1').text(metaLine, 46, 66, { width: pageW - 220 });
    }
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#FBBF24').text(params.title, pageW - 190, 44, {
      width: 205,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(8.5).fillColor('#E2E8F0').text(
      `${params.subtitle}  •  ${params.term}`,
      pageW - 190,
      64,
      { width: 205, align: 'right' }
    );

    const startY = 112;
    const filtered = params.viewMode === 'daily' && params.dayFilter
      ? params.slots.filter((s) => Number(s.day_of_week) === Number(params.dayFilter))
      : params.slots;

    if (params.viewMode === 'daily') {
      const headers = isFr
        ? ['Horaire', 'Type', 'Classe', 'Matière', 'Enseignant', 'Salle']
        : ['Time', 'Type', 'Class', 'Subject', 'Teacher', 'Room / Lab'];
      const colWidths = [95, 78, 120, 175, 165, pageW - 633];
      let y = startY;
      doc.rect(32, y, pageW, 24).fill('#E2E8F0');
      let cx = 32;
      headers.forEach((h, idx) => {
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(8.5).text(h, cx + 6, y + 7, { width: colWidths[idx] - 10 });
        cx += colWidths[idx];
      });
      y += 24;

      if (filtered.length === 0) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(10).text(
          isFr ? 'Aucun créneau publié pour cette journée.' : 'No scheduled slots found for this day.',
          32,
          y + 18,
          { width: pageW, align: 'center' }
        );
      } else {
        for (let i = 0; i < filtered.length; i += 1) {
          const sl = filtered[i];
          if (y > doc.page.height - 56) {
            doc.addPage({ size: 'A4', layout: 'landscape', margin: 32 });
            y = 40;
          }
          const rowH = 26;
          doc.rect(32, y, pageW, rowH).fillAndStroke(i % 2 === 0 ? '#FFFFFF' : light, border);
          const vals = [
            `${sl.start_time} - ${sl.end_time}`,
            String(sl.slot_type || 'LESSON').replace(/_/g, ' '),
            sl.class_name,
            sl.subject_name,
            sl.teacher_name || '—',
            sl.room_label || '—',
          ];
          cx = 32;
          vals.forEach((v, idx) => {
            doc.fillColor('#0F172A').font(idx === 0 || idx === 3 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).text(v, cx + 6, y + 8, { width: colWidths[idx] - 10, ellipsis: true });
            cx += colWidths[idx];
          });
          y += rowH;
        }
      }
    } else {
      // Weekly Grid View (Mon - Sat if Saturday has slots, else Mon - Fri)
      const hasSat = filtered.some((s) => Number(s.day_of_week) === 6);
      const hasSun = filtered.some((s) => Number(s.day_of_week) === 7);
      const activeDays = [1, 2, 3, 4, 5];
      if (hasSat) activeDays.push(6);
      if (hasSun) activeDays.push(7);

      const timeKeys = Array.from(
        new Set(filtered.map((s) => `${s.start_time}-${s.end_time}`))
      ).sort();

      if (timeKeys.length === 0) {
        doc.fillColor('#64748B').font('Helvetica').fontSize(10).text(
          isFr ? 'Aucun créneau publié dans cet emploi du temps.' : 'No scheduled slots found in this timetable.',
          32,
          startY + 24,
          { width: pageW, align: 'center' }
        );
      } else {
        const timeColW = 86;
        const dayColW = (pageW - timeColW) / activeDays.length;
        let y = startY;

        // Grid Header
        doc.rect(32, y, pageW, 24).fill(navy);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5).text(
          isFr ? 'Horaire' : 'Time',
          38,
          y + 7,
          { width: timeColW - 10 }
        );
        activeDays.forEach((d, idx) => {
          doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(8.5).text(
            dayNames[d],
            32 + timeColW + idx * dayColW + 6,
            y + 7,
            { width: dayColW - 12, align: 'center' }
          );
        });
        y += 24;

        for (let ti = 0; ti < timeKeys.length; ti += 1) {
          const tk = timeKeys[ti];
          const [st, en] = tk.split('-');
          // Calculate row height based on max stacked slots in any day cell
          let maxCount = 1;
          for (const d of activeDays) {
            const count = filtered.filter((s) => Number(s.day_of_week) === d && `${s.start_time}-${s.end_time}` === tk).length;
            if (count > maxCount) maxCount = count;
          }
          const rowH = Math.max(42, maxCount * 36 + 8);
          if (y + rowH > doc.page.height - 42) {
            doc.addPage({ size: 'A4', layout: 'landscape', margin: 32 });
            y = 36;
          }

          doc.rect(32, y, timeColW, rowH).fillAndStroke('#F1F5F9', border);
          doc.fillColor(navy).font('Helvetica-Bold').fontSize(8).text(`${st}\n${en}`, 36, y + rowH / 2 - 10, {
            width: timeColW - 8,
            align: 'center',
          });

          activeDays.forEach((d, idx) => {
            const cellX = 32 + timeColW + idx * dayColW;
            const cellSlots = filtered.filter(
              (s) => Number(s.day_of_week) === d && `${s.start_time}-${s.end_time}` === tk
            );
            doc.rect(cellX, y, dayColW, rowH).fillAndStroke(cellSlots.length ? '#FFFFFF' : light, border);
            let innerY = y + 4;
            for (const sl of cellSlots) {
              const isBreak = String(sl.slot_type || '').toUpperCase() === 'BREAK';
              const isPractical = String(sl.slot_type || '').toUpperCase() === 'PRACTICAL';
              if (isBreak) {
                doc.rect(cellX + 3, innerY, dayColW - 6, 30).fill('#FEF3C7');
                doc.fillColor('#92400E').font('Helvetica-Bold').fontSize(7.5).text(
                  sl.subject_name || 'BREAK',
                  cellX + 6,
                  innerY + 10,
                  { width: dayColW - 12, align: 'center' }
                );
              } else {
                doc.rect(cellX + 3, innerY, dayColW - 6, 32).fill(isPractical ? '#ECFDF5' : '#EFF6FF');
                doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.2).text(
                  sl.subject_name,
                  cellX + 6,
                  innerY + 3,
                  { width: dayColW - 12, ellipsis: true }
                );
                const subLine = [sl.class_name, sl.room_label].filter(Boolean).join(' · ');
                doc.fillColor('#334155').font('Helvetica').fontSize(6.5).text(
                  subLine,
                  cellX + 6,
                  innerY + 13,
                  { width: dayColW - 12, ellipsis: true }
                );
                if (sl.teacher_name) {
                  doc.fillColor(gold).font('Helvetica').fontSize(6.2).text(
                    sl.teacher_name,
                    cellX + 6,
                    innerY + 22,
                    { width: dayColW - 12, ellipsis: true }
                  );
                }
              }
              innerY += 35;
            }
          });
          y += rowH;
        }
      }
    }

    doc.font('Helvetica').fontSize(7.5).fillColor('#64748B').text(
      `KRR GLOBAL  •  ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      32,
      doc.page.height - 26,
      { width: pageW, align: 'right' }
    );

    doc.end();
  });
}
