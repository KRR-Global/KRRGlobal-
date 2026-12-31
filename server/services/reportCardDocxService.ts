import QRCode from 'qrcode';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { BRANDING_DIR, db, DOCUMENTS_DIR, SIGNATURES_DIR } from '../db.ts';
import { getDesignTheme } from './reportCardDesignProfiles.ts';
import type { CoverBlock, ReportCardPacket } from './reportCardService.ts';
import { readLegacyOrCloudBuffer } from './storageService.ts';

// A4 Portrait exact dimensions in twips (210mm x 297mm)
export const A4_WIDTH_TWIPS = 11906;
export const A4_HEIGHT_TWIPS = 16838;

function mmToTwips(mm: number): number {
  return Math.round(mm * 56.6929);
}

function cleanHex(hex: string | undefined, fallback = '0F2942'): string {
  const s = String(hex || '').replace(/^#/, '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(s) ? s : fallback;
}

function alignFromStr(align?: string): (typeof AlignmentType)[keyof typeof AlignmentType] {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  return AlignmentType.LEFT;
}

async function resolveImageForDocx(
  storedFilename: string | undefined,
  schoolId: number,
  legacyDir: string
): Promise<{ data: Buffer; type: 'png' | 'jpg' } | null> {
  if (!storedFilename) return null;
  try {
    const res = await readLegacyOrCloudBuffer({
      storedFilename,
      schoolId,
      legacyDir,
    });
    const buf = res.buffer;
    if (!buf || buf.length < 8) return null;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!isPng && !isJpg) return null;
    return { data: buf, type: isPng ? 'png' : 'jpg' };
  } catch {
    return null;
  }
}

function cellBorder(color = 'CBD5E1', size = 4) {
  return {
    top: { style: BorderStyle.SINGLE, size, color },
    bottom: { style: BorderStyle.SINGLE, size, color },
    left: { style: BorderStyle.SINGLE, size, color },
    right: { style: BorderStyle.SINGLE, size, color },
  };
}

function noBorders() {
  return {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
}

function safeBlock(blocks: CoverBlock[], id: string): CoverBlock | undefined {
  return blocks.find((b) => b.id === id);
}

export async function generateMultiPageReportCardDocx(packet: ReportCardPacket): Promise<Buffer> {
  const schoolId = packet.school.id;
  const qrBuffer = packet.qrPayload
    ? await QRCode.toBuffer(packet.qrPayload, {
        type: 'png',
        width: 112,
        margin: 1,
        color: { dark: '#0F2942', light: '#FFFFFF' },
      })
    : null;

  const [
    mainLogoImg,
    coatOfArmsImg,
    frontBannerImg,
    stampImg,
    sigImg,
    campusImg,
    labImg,
    campus2Img,
    tradeImg,
    workshopImg,
    studentPhotoRow,
  ] = await Promise.all([
    resolveImageForDocx(packet.brandingAssets.MAIN_LOGO?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.COAT_OF_ARMS?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.FRONT_BANNER?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.STAMP?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.signatures[0]?.storedFilename, schoolId, SIGNATURES_DIR),
    resolveImageForDocx(packet.brandingAssets.CAMPUS_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.LAB_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.CAMPUS_PHOTO_2?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.TRADE_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    resolveImageForDocx(packet.brandingAssets.WORKSHOP_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    packet.student.photoDocumentId
      ? (db
          .prepare(`SELECT stored_filename FROM documents WHERE id = ? AND school_id = ?`)
          .get(packet.student.photoDocumentId, schoolId) as Promise<{ stored_filename: string } | undefined>)
      : Promise.resolve(undefined),
  ]);

  const studentPhotoImg = studentPhotoRow?.stored_filename
    ? await resolveImageForDocx(studentPhotoRow.stored_filename, schoolId, DOCUMENTS_DIR)
    : null;

  const activeTheme = packet.designTheme || getDesignTheme(packet.designProfile || packet.template.headerStyle);
  const bannerHex = cleanHex(packet.template.bannerColor || activeTheme.bannerColor, '0F2942');
  const accentHex = cleanHex(packet.template.accentColor || activeTheme.accentColor, '15803D');
  const surfaceHex = cleanHex(activeTheme.surfaceBgHex, 'F8FAFC');
  const borderHex = cleanHex(activeTheme.isGolden ? activeTheme.secondaryAccentHex : activeTheme.borderHex, 'CBD5E1');
  const coverLayout = packet.template.coverLayout;
  const marginMm = Math.min(28, Math.max(8, Number(coverLayout?.front?.marginMm ?? 12)));
  const marginTwips = mmToTwips(marginMm);

  const isOfficial = packet.workflowStatus === 'APPROVED' || packet.workflowStatus === 'PUBLISHED';

  const children: Array<Paragraph | Table> = [];
  let pageCountRendered = 0;

  const addPageBreakIfNeeded = () => {
    if (pageCountRendered > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
    pageCountRendered += 1;
  };

  const buildBilingualHeaderTable = () => {
    const centerImg = coatOfArmsImg || mainLogoImg;
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 41, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: packet.template.ministryNameFr || 'RÉPUBLIQUE DU CAMEROUN / MINISTRY OF EDUCATION',
                      bold: true,
                      size: 15,
                      color: '0F172A',
                    }),
                  ],
                }),
                ...(packet.template.regionalDelegationFr
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: packet.template.regionalDelegationFr, size: 14, color: '475569' })],
                      }),
                    ]
                  : []),
                ...(packet.template.divisionalDelegationFr
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: packet.template.divisionalDelegationFr, size: 14, color: '475569' })],
                      }),
                    ]
                  : []),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: packet.school.shortName || packet.school.name,
                      bold: true,
                      size: 15,
                      color: bannerHex,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 18, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              verticalAlign: VerticalAlign.CENTER,
              children: centerImg
                ? [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new ImageRun({
                          type: centerImg.type,
                          data: centerImg.data,
                          transformation: { width: 52, height: 52 },
                        }),
                      ],
                    }),
                  ]
                : [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [new TextRun({ text: packet.school.shortName || 'KRR', bold: true, size: 18, color: bannerHex })],
                    }),
                  ],
            }),
            new TableCell({
              width: { size: 41, type: WidthType.PERCENTAGE },
              borders: noBorders(),
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: packet.template.ministryNameEn || 'PEACE - WORK - FATHERLAND',
                      bold: true,
                      size: 15,
                      color: '0F172A',
                    }),
                  ],
                }),
                ...(packet.template.regionalDelegationEn
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: packet.template.regionalDelegationEn, size: 14, color: '475569' })],
                      }),
                    ]
                  : []),
                ...(packet.template.divisionalDelegationEn
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: packet.template.divisionalDelegationEn, size: 14, color: '475569' })],
                      }),
                    ]
                  : []),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: packet.school.name, bold: true, size: 15, color: bannerHex })],
                }),
              ],
            }),
          ],
        }),
      ],
    });
  };

  const pageOrder = packet.template.pageOrder?.length
    ? packet.template.pageOrder
    : ['front_cover', 'academic_pages', 'grading_reference', 'comment_bank', 'back_cover'];

  for (const section of pageOrder) {
    // =========================================================================
    // 1. FRONT COVER
    // =========================================================================
    if (section === 'front_cover' && packet.template.includeFrontCover) {
      addPageBreakIfNeeded();
      const frontBlocks = coverLayout?.front?.blocks || [];
      const titleBlk = safeBlock(frontBlocks, 'report_title');
      const headerBlk = safeBlock(frontBlocks, 'ministry_header');
      const bannerBlk = safeBlock(frontBlocks, 'school_banner');
      const badgeBlk = safeBlock(frontBlocks, 'class_badge');
      const idBlk = safeBlock(frontBlocks, 'student_card');
      const footerBlk = safeBlock(frontBlocks, 'cover_footer');

      const frontBannerHex = cleanHex(bannerBlk?.bgHex || bannerBlk?.colorHex, bannerHex);
      const frontAccentHex = cleanHex(coverLayout?.front?.borderHex, accentHex);

      if (!isOfficial) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [
              new TextRun({
                text: `DRAFT PREVIEW (${packet.workflowStatus}) — NOT OFFICIAL`,
                bold: true,
                size: 18,
                color: 'B45309',
              }),
            ],
          })
        );
      }

      if (!headerBlk || headerBlk.visible !== false) {
        children.push(buildBilingualHeaderTable());
      }

      if (frontBannerImg) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 100 },
            children: [
              new ImageRun({
                type: frontBannerImg.type,
                data: frontBannerImg.data,
                transformation: { width: 520, height: 90 },
              }),
            ],
          })
        );
      }

      if (!bannerBlk || bannerBlk.visible !== false) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  ...(mainLogoImg
                    ? [
                        new TableCell({
                          width: { size: 16, type: WidthType.PERCENTAGE },
                          shading: { type: ShadingType.CLEAR, fill: frontBannerHex },
                          borders: cellBorder(frontAccentHex, 8),
                          verticalAlign: VerticalAlign.CENTER,
                          children: [
                            new Paragraph({
                              alignment: AlignmentType.CENTER,
                              children: [
                                new ImageRun({
                                  type: mainLogoImg.type,
                                  data: mainLogoImg.data,
                                  transformation: { width: 50, height: 50 },
                                }),
                              ],
                            }),
                          ],
                        }),
                      ]
                    : []),
                  new TableCell({
                    width: { size: mainLogoImg ? 84 : 100, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, fill: frontBannerHex },
                    borders: cellBorder(frontAccentHex, 8),
                    margins: { top: 140, bottom: 140, left: 180, right: 180 },
                    children: [
                      new Paragraph({
                        alignment: alignFromStr(bannerBlk?.align || 'center'),
                        children: [
                          new TextRun({
                            text: bannerBlk?.customTextEn || packet.school.name,
                            bold: true,
                            size: Math.round((bannerBlk?.fontSizePt || 16) * 2),
                            color: 'FFFFFF',
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: alignFromStr(bannerBlk?.align || 'center'),
                        children: [
                          new TextRun({
                            text:
                              bannerBlk?.customTextFr ||
                              packet.template.schoolMottoEn ||
                              packet.school.slogan ||
                              '',
                            italics: true,
                            size: 18,
                            color: 'E2E8F0',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          })
        );
      }

      if (!titleBlk || titleBlk.visible !== false) {
        const titleText =
          titleBlk?.customTextEn ||
          (packet.languageMode === 'fr'
            ? 'BULLETIN DE NOTES OFFICIEL'
            : packet.languageMode === 'en'
            ? 'OFFICIAL ACADEMIC REPORT CARD'
            : 'BULLETIN DE NOTES OFFICIEL / OFFICIAL ACADEMIC REPORT CARD');
        children.push(
          new Paragraph({
            alignment: alignFromStr(titleBlk?.align || 'center'),
            spacing: { before: 200, after: 60 },
            children: [
              new TextRun({
                text: titleText,
                bold: true,
                size: Math.round((titleBlk?.fontSizePt || 18) * 2),
                color: cleanHex(titleBlk?.colorHex, bannerHex),
              }),
            ],
          }),
          new Paragraph({
            alignment: alignFromStr(titleBlk?.align || 'center'),
            spacing: { after: 160 },
            children: [
              new TextRun({
                text: `${packet.term}  •  ${packet.academicYearName}  •  Version ${packet.versionNumber} (${packet.workflowStatus})`,
                size: 20,
                color: '475569',
              }),
            ],
          })
        );
      }

      if (!badgeBlk || badgeBlk.visible !== false) {
        children.push(
          new Table({
            width: { size: 42, type: WidthType.PERCENTAGE },
            alignment: AlignmentType.CENTER,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: cellBorder(frontAccentHex, 16),
                    shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                    margins: { top: 100, bottom: 100, left: 160, right: 160 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: packet.student.classBadgeLabel,
                            bold: true,
                            size: 28,
                            color: bannerHex,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: packet.student.className,
                            size: 18,
                            color: '475569',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { after: 160 }, children: [] })
        );
      }

      if (!idBlk || idBlk.visible !== false) {
        const bioPairs: Array<[string, string]> = [
          ['Full Name / Nom Complet', packet.student.fullName],
          ['Registration No. / Matricule', packet.student.studentRegNo],
          ['Class & Section / Classe', `${packet.student.className} (${packet.student.academicSection})`],
          [
            'Date & Place of Birth / Né(e) le',
            [packet.student.dateOfBirth, packet.student.placeOfBirth].filter(Boolean).join(' — ') || 'N/A',
          ],
          [
            'Gender & Nationality / Sexe',
            [packet.student.gender, packet.student.nationality].filter(Boolean).join(' · ') || 'N/A',
          ],
          ['Pathway / Filière', packet.student.tradeOrStreamLabel || packet.student.pathwayType],
          [
            'Parent / Guardian',
            `${packet.student.parentName} (${packet.student.guardianPhone || packet.student.parentPhone || 'N/A'})`,
          ],
        ];

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    columnSpan: studentPhotoImg ? 3 : 2,
                    shading: { type: ShadingType.CLEAR, fill: frontAccentHex },
                    borders: cellBorder(frontAccentHex, 6),
                    margins: { top: 80, bottom: 80, left: 120, right: 120 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: 'STUDENT IDENTIFICATION / FICHE DE L’ÉLÈVE',
                            bold: true,
                            size: 19,
                            color: 'FFFFFF',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              ...bioPairs.map((pair, idx) => {
                const cells = [
                  new TableCell({
                    width: { size: 34, type: WidthType.PERCENTAGE },
                    borders: cellBorder('CBD5E1', 4),
                    shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                    margins: { top: 65, bottom: 65, left: 100, right: 100 },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: pair[0], bold: true, size: 17, color: '475569' })],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: studentPhotoImg ? 44 : 66, type: WidthType.PERCENTAGE },
                    borders: cellBorder('CBD5E1', 4),
                    margins: { top: 65, bottom: 65, left: 100, right: 100 },
                    children: [
                      new Paragraph({
                        children: [new TextRun({ text: pair[1], size: 18, color: '0F172A' })],
                      }),
                    ],
                  }),
                ];
                if (studentPhotoImg && idx === 0) {
                  cells.push(
                    new TableCell({
                      rowSpan: bioPairs.length,
                      width: { size: 22, type: WidthType.PERCENTAGE },
                      borders: cellBorder('CBD5E1', 4),
                      verticalAlign: VerticalAlign.CENTER,
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          children: [
                            new ImageRun({
                              type: studentPhotoImg.type,
                              data: studentPhotoImg.data,
                              transformation: { width: 88, height: 108 },
                            }),
                          ],
                        }),
                      ],
                    })
                  );
                }
                return new TableRow({ children: cells });
              }),
            ],
          }),
          new Paragraph({ spacing: { after: 160 }, children: [] })
        );
      }

      if (!footerBlk || footerBlk.visible !== false) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  ...(qrBuffer
                    ? [
                        new TableCell({
                          width: { size: 16, type: WidthType.PERCENTAGE },
                          shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                          borders: cellBorder('CBD5E1', 4),
                          verticalAlign: VerticalAlign.CENTER,
                          children: [
                            new Paragraph({
                              alignment: AlignmentType.CENTER,
                              children: [
                                new ImageRun({
                                  type: 'png',
                                  data: qrBuffer,
                                  transformation: { width: 56, height: 56 },
                                }),
                              ],
                            }),
                          ],
                        }),
                      ]
                    : []),
                  new TableCell({
                    width: { size: qrBuffer ? 84 : 100, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                    borders: cellBorder('CBD5E1', 4),
                    margins: { top: 80, bottom: 80, left: 120, right: 120 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: `Verification Code: ${packet.verificationCode}`,
                            bold: true,
                            size: 18,
                            color: bannerHex,
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: `${packet.school.city ? packet.school.city + ' · ' : ''}${packet.school.phone || ''} ${
                              packet.school.email ? '· ' + packet.school.email : ''
                            }`,
                            size: 16,
                            color: '475569',
                          }),
                        ],
                      }),
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: packet.template.footerNoteEn || packet.template.footerNoteFr || '',
                            size: 15,
                            color: '64748B',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          })
        );
      }
    }

    // =========================================================================
    // 2. ACADEMIC EVALUATION PAGES
    // =========================================================================
    if (section === 'academic_pages') {
      addPageBreakIfNeeded();
      children.push(buildBilingualHeaderTable());
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: bannerHex },
                  borders: cellBorder(bannerHex, 6),
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `${activeTheme.headerTagEn} — ${packet.term} (${packet.academicYearName})`,
                          bold: true,
                          size: 20,
                          color: 'FFFFFF',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: surfaceHex },
                  borders: cellBorder(borderHex, activeTheme.isGolden ? 8 : 4),
                  margins: { top: 70, bottom: 70, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `${packet.student.fullName}  |  ID: ${packet.student.studentRegNo}  |  Class: ${packet.student.className}`,
                          bold: true,
                          size: 17,
                          color: '0F172A',
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Stream/Trade: ${packet.student.tradeOrStreamLabel || packet.student.pathwayType}  |  Scale: /${packet.gradingScale.maxScore}  |  Code: ${packet.verificationCode}`,
                          size: 16,
                          color: '475569',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 100 }, children: [] })
      );

      // Nursery Early Years Developmental Milestones Table (real recorded assessments)
      if (
        packet.designProfile === 'NURSERY' &&
        Array.isArray(packet.nurseryAssessments) &&
        packet.nurseryAssessments.length > 0
      ) {
        const nurWidths = [36, 20, 44];
        const nurHeaders = ['Learning Area / Domaine', 'Indicator / Niveau', 'Observation'];
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: 'Early Years Developmental Milestones / Acquis de Développement (Maternelle)',
                bold: true,
                size: 17,
                color: bannerHex,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                tableHeader: true,
                children: nurHeaders.map((h, i) =>
                  new TableCell({
                    width: { size: nurWidths[i], type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, fill: surfaceHex },
                    borders: cellBorder(borderHex, 4),
                    margins: { top: 55, bottom: 55, left: 70, right: 70 },
                    children: [
                      new Paragraph({
                        alignment: i === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
                        children: [new TextRun({ text: h, bold: true, size: 15, color: bannerHex })],
                      }),
                    ],
                  })
                ),
              }),
              ...packet.nurseryAssessments.map((na, idx) => {
                const fill = idx % 2 === 1 ? surfaceHex : 'FFFFFF';
                const areaLabel =
                  packet.languageMode === 'fr'
                    ? na.areaNameFr || na.areaNameEn
                    : packet.languageMode === 'en'
                      ? na.areaNameEn
                      : `${na.areaNameEn}${na.areaNameFr ? ` / ${na.areaNameFr}` : ''}`;
                const indLabel =
                  packet.languageMode === 'fr'
                    ? na.indicatorLabelFr || na.indicatorLabelEn || na.indicatorCode
                    : packet.languageMode === 'en'
                      ? na.indicatorLabelEn || na.indicatorCode
                      : `${na.indicatorLabelEn || na.indicatorCode}${na.indicatorLabelFr ? ` / ${na.indicatorLabelFr}` : ''}`;
                const vals = [areaLabel, indLabel, na.teacherComment || '—'];
                return new TableRow({
                  children: vals.map((val, cIdx) =>
                    new TableCell({
                      width: { size: nurWidths[cIdx], type: WidthType.PERCENTAGE },
                      shading: { type: ShadingType.CLEAR, fill },
                      borders: cellBorder(borderHex, 4),
                      margins: { top: 48, bottom: 48, left: 70, right: 70 },
                      children: [
                        new Paragraph({
                          alignment: cIdx === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
                          children: [
                            new TextRun({
                              text: val,
                              bold: cIdx === 0 || cIdx === 1,
                              size: 14,
                              color: cIdx === 1 ? accentHex : '0F172A',
                            }),
                          ],
                        }),
                      ],
                    })
                  ),
                });
              }),
            ],
          }),
          new Paragraph({ spacing: { after: 110 }, children: [] })
        );
      }

      // Subject Marks Table
      const colWidths = [26, 7, 7, 7, 8, 6, 7, 7, 7, 9, 9];
      const headers = ['Subject / Matière', 'CA', 'Prac', 'Exam', 'Score', 'Coef', 'Wtd', 'Grade', 'Comp', 'Min/Max', 'Rank / Obs'];

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          layout: TableLayoutType.FIXED,
          rows: [
            new TableRow({
              tableHeader: true,
              children: headers.map((h, i) =>
                new TableCell({
                  width: { size: colWidths[i], type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: 'E2E8F0' },
                  borders: cellBorder('94A3B8', 4),
                  margins: { top: 60, bottom: 60, left: 50, right: 50 },
                  children: [
                    new Paragraph({
                      alignment: i === 0 || i === 10 ? AlignmentType.LEFT : AlignmentType.CENTER,
                      children: [new TextRun({ text: h, bold: true, size: 15, color: '0F172A' })],
                    }),
                  ],
                })
              ),
            }),
            ...packet.subjects.map((r, idx) => {
              const fill = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
              const minMaxTxt =
                r.classMinScore !== null && r.classMaxScore !== null
                  ? `${r.classMinScore.toFixed(0)}/${r.classMaxScore.toFixed(0)}`
                  : '-';
              const rem = packet.languageMode === 'fr' ? r.remarkFr : r.remarkEn;
              const vals = [
                `${r.subjectCode} · ${packet.languageMode === 'fr' ? r.subjectNameFr : r.subjectName}`,
                r.hasResult ? r.caScore.toFixed(1) : '-',
                r.hasResult ? r.practicalScore.toFixed(1) : '-',
                r.hasResult ? r.examScore.toFixed(1) : '-',
                r.hasResult ? r.totalScore.toFixed(2) : '-',
                r.coefficient.toFixed(1),
                r.hasResult ? r.weightedScore.toFixed(1) : '-',
                r.gradeLetter,
                r.competencyCode || '-',
                minMaxTxt,
                `${r.subjectRank ? `#${r.subjectRank} ` : ''}${rem}`.trim(),
              ];
              return new TableRow({
                children: vals.map((val, cIdx) =>
                  new TableCell({
                    width: { size: colWidths[cIdx], type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, fill },
                    borders: cellBorder('CBD5E1', 4),
                    margins: { top: 50, bottom: 50, left: 50, right: 50 },
                    children: [
                      new Paragraph({
                        alignment: cIdx === 0 || cIdx === 10 ? AlignmentType.LEFT : AlignmentType.CENTER,
                        children: [
                          new TextRun({
                            text: val,
                            bold: cIdx === 4 || cIdx === 7,
                            size: 15,
                            color: cIdx === 7 && !r.isPassing && r.hasResult ? 'B91C1C' : '0F172A',
                          }),
                        ],
                      }),
                    ],
                  })
                ),
              });
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 120 }, children: [] })
      );

      // Summary & Conduct 2-column grid
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                  borders: cellBorder('CBD5E1', 4),
                  margins: { top: 90, bottom: 90, left: 110, right: 110 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({ text: 'TERM SUMMARY / BILAN TRIMESTRIEL', bold: true, size: 17, color: bannerHex }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Weighted Average / Moyenne: ${packet.summary.weightedAverage.toFixed(2)} / ${packet.gradingScale.maxScore} (${packet.summary.overallGradeLetter})`,
                          bold: true,
                          size: 16,
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Total Coef: ${packet.summary.totalCoefficient.toFixed(1)}  |  Weighted Total: ${packet.summary.totalWeightedScore.toFixed(2)}`,
                          size: 16,
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Class Rank / Rang: ${
                            packet.summary.classRank ? `${packet.summary.classRank} / ${packet.summary.classSize}` : 'N/A'
                          }  |  Class Avg: ${packet.summary.classAverage !== null ? packet.summary.classAverage.toFixed(2) : 'N/A'}`,
                          size: 16,
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Class Min/Max: ${packet.summary.classLowestAvg ?? '-'} / ${packet.summary.classHighestAvg ?? '-'}  |  Annual Avg: ${
                            packet.summary.annualAverage !== null ? packet.summary.annualAverage.toFixed(2) : 'N/A'
                          }`,
                          size: 16,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                  borders: cellBorder('CBD5E1', 4),
                  margins: { top: 90, bottom: 90, left: 110, right: 110 },
                  children: packet.template.includeConductSection
                    ? [
                        new Paragraph({
                          children: [
                            new TextRun({ text: 'CONDUCT & DISCIPLINE / CONDUITE', bold: true, size: 17, color: accentHex }),
                          ],
                        }),
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: `Unjustified Absences: ${packet.conduct.unjustifiedAbsences}  |  Justified: ${packet.conduct.justifiedAbsences}`,
                              size: 16,
                            }),
                          ],
                        }),
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: `Late Arrivals: ${packet.conduct.lateArrivals}  |  Suspensions: ${packet.conduct.suspensions}`,
                              size: 16,
                            }),
                          ],
                        }),
                        new Paragraph({
                          children: [new TextRun({ text: `Conduct Rating: ${packet.conduct.conductRating}`, size: 16 })],
                        }),
                        new Paragraph({
                          children: [
                            new TextRun({
                              text: `Council Decision: ${packet.conduct.councilDecision || '-'}`,
                              bold: true,
                              size: 16,
                            }),
                          ],
                        }),
                      ]
                    : [
                        new Paragraph({
                          children: [new TextRun({ text: 'Conduct Section Disabled', size: 16, color: '64748B' })],
                        }),
                      ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 100 }, children: [] })
      );

      // Comments + Signatures
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  columnSpan: 2,
                  borders: cellBorder('CBD5E1', 4),
                  margins: { top: 80, bottom: 80, left: 110, right: 110 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: 'Class Teacher Comment / Appréciation du Professeur Principal:',
                          bold: true,
                          size: 16,
                          color: bannerHex,
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 80 },
                      children: [
                        new TextRun({
                          text: packet.conduct.classTeacherComment || packet.summary.overallRemarkEn || '-',
                          size: 17,
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: 'Principal Observation / Visa du Chef d’Établissement:',
                          bold: true,
                          size: 16,
                          color: bannerHex,
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text:
                            packet.conduct.principalComment ||
                            packet.conduct.councilDecision ||
                            'Approved by School Administration.',
                          size: 17,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                  borders: cellBorder('CBD5E1', 4),
                  margins: { top: 80, bottom: 80, left: 110, right: 110 },
                  children: [
                    ...(qrBuffer
                      ? [
                          new Paragraph({
                            children: [
                              new ImageRun({
                                type: 'png',
                                data: qrBuffer,
                                transformation: { width: 58, height: 58 },
                              }),
                            ],
                          }),
                        ]
                      : []),
                    new Paragraph({
                      children: [
                        new TextRun({ text: `Code: ${packet.verificationCode}`, bold: true, size: 16, color: bannerHex }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({ text: `SHA-256: ${packet.snapshotHash.slice(0, 28)}...`, size: 14, color: '475569' }),
                      ],
                    }),
                    new Paragraph({
                      children: [new TextRun({ text: packet.school.issuerDeclaration, size: 14, color: '475569' })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                  borders: cellBorder('CBD5E1', 4),
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 80, bottom: 80, left: 110, right: 110 },
                  children: [
                    ...(stampImg || sigImg
                      ? [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [
                              ...(stampImg
                                ? [
                                    new ImageRun({
                                      type: stampImg.type,
                                      data: stampImg.data,
                                      transformation: { width: 48, height: 48 },
                                    }),
                                    new TextRun({ text: '  ' }),
                                  ]
                                : []),
                              ...(sigImg
                                ? [
                                    new ImageRun({
                                      type: sigImg.type,
                                      data: sigImg.data,
                                      transformation: { width: 110, height: 34 },
                                    }),
                                  ]
                                : []),
                            ],
                          }),
                        ]
                      : []),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({
                          text: packet.signatures[0]?.fullName || packet.school.authorizedSignatoryName || 'School Principal',
                          bold: true,
                          size: 16,
                        }),
                      ],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new TextRun({
                          text:
                            packet.signatures[0]?.designation ||
                            packet.school.authorizedSignatoryTitle ||
                            'Principal / Chef d’Établissement',
                          size: 15,
                          color: '475569',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }

    // =========================================================================
    // 3. GRADING REFERENCE
    // =========================================================================
    if (section === 'grading_reference' && packet.template.includeGradingReference) {
      addPageBreakIfNeeded();
      children.push(buildBilingualHeaderTable());
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 100 },
          children: [
            new TextRun({
              text: `BILINGUAL GRADING REFERENCE / GRILLE D’ÉVALUATION — ${packet.gradingScale.nameEn} (/${packet.gradingScale.maxScore})`,
              bold: true,
              size: 20,
              color: bannerHex,
            }),
          ],
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              tableHeader: true,
              children: ['Range', 'Grade', 'GPA', 'Remark (EN)', 'Appréciation (FR)', 'Status'].map((h) =>
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: 'E2E8F0' },
                  borders: cellBorder('94A3B8', 4),
                  margins: { top: 60, bottom: 60, left: 70, right: 70 },
                  children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 15 })] })],
                })
              ),
            }),
            ...packet.gradingScale.bands.map((b) =>
              new TableRow({
                children: [
                  `${b.minInclusive ? '[' : '('}${b.minScore} - ${b.maxScore}${b.maxInclusive ? ']' : ')'}`,
                  b.gradeLetter,
                  b.gpaPoints.toFixed(1),
                  b.remarkEn,
                  b.remarkFr,
                  b.isPassing ? 'PASS / ADMIS' : 'REMEDIAL',
                ].map((val, cIdx) =>
                  new TableCell({
                    borders: cellBorder('CBD5E1', 4),
                    margins: { top: 55, bottom: 55, left: 70, right: 70 },
                    children: [new Paragraph({ children: [new TextRun({ text: val, bold: cIdx === 1, size: 15 })] })],
                  })
                ),
              })
            ),
          ],
        }),
        new Paragraph({
          spacing: { before: 160, after: 80 },
          children: [
            new TextRun({
              text: 'COMPETENCY REMARKS / APPRÉCIATION PAR COMPÉTENCES',
              bold: true,
              size: 18,
              color: accentHex,
            }),
          ],
        }),
        ...packet.competencyRemarks.map(
          (c) =>
            new Paragraph({
              spacing: { after: 60 },
              children: [
                new TextRun({ text: `${c.code} (${c.minScore}–${c.maxScore}): `, bold: true, size: 16, color: accentHex }),
                new TextRun({ text: `${c.labelEn} / ${c.labelFr} — `, bold: true, size: 16 }),
                new TextRun({ text: `${c.descriptionEn} / ${c.descriptionFr}`, size: 15, color: '475569' }),
              ],
            })
        ),
        new Paragraph({
          spacing: { before: 120, after: 80 },
          children: [
            new TextRun({
              text: 'PERFORMANCE LEVEL DESCRIPTORS / NIVEAUX DE PERFORMANCE',
              bold: true,
              size: 18,
              color: bannerHex,
            }),
          ],
        }),
        ...packet.performanceLevels.map(
          (p) =>
            new Paragraph({
              spacing: { after: 60 },
              children: [
                new TextRun({ text: `${p.titleEn} | ${p.titleFr}: `, bold: true, size: 16 }),
                new TextRun({ text: `${p.summaryEn} (${p.summaryFr})`, size: 15, color: '475569' }),
              ],
            })
        )
      );
    }

    // =========================================================================
    // 4. BILINGUAL COMMENT BANK
    // =========================================================================
    if (section === 'comment_bank' && packet.template.includeCommentBank) {
      addPageBreakIfNeeded();
      children.push(buildBilingualHeaderTable());
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 100 },
          children: [
            new TextRun({
              text: 'BILINGUAL TEACHER COMMENT BANK / BANQUE D’APPRÉCIATIONS BILINGUES',
              bold: true,
              size: 20,
              color: bannerHex,
            }),
          ],
        })
      );

      for (const cat of packet.commentCategories) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    columnSpan: 3,
                    shading: { type: ShadingType.CLEAR, fill: cleanHex(cat.headerColor, '1E3A8A') },
                    borders: cellBorder(cleanHex(cat.headerColor, '1E3A8A'), 4),
                    margins: { top: 65, bottom: 65, left: 90, right: 90 },
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({ text: `${cat.titleFr} / ${cat.titleEn}`, bold: true, size: 16, color: 'FFFFFF' }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
              ...cat.items.map((item) =>
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 14, type: WidthType.PERCENTAGE },
                      borders: cellBorder('CBD5E1', 4),
                      margins: { top: 50, bottom: 50, left: 60, right: 60 },
                      children: [new Paragraph({ children: [new TextRun({ text: item.code, bold: true, size: 15 })] })],
                    }),
                    new TableCell({
                      width: { size: 43, type: WidthType.PERCENTAGE },
                      borders: cellBorder('CBD5E1', 4),
                      margins: { top: 50, bottom: 50, left: 60, right: 60 },
                      children: [new Paragraph({ children: [new TextRun({ text: item.commentFr, size: 15 })] })],
                    }),
                    new TableCell({
                      width: { size: 43, type: WidthType.PERCENTAGE },
                      borders: cellBorder('CBD5E1', 4),
                      margins: { top: 50, bottom: 50, left: 60, right: 60 },
                      children: [new Paragraph({ children: [new TextRun({ text: item.commentEn, size: 15 })] })],
                    }),
                  ],
                })
              ),
            ],
          }),
          new Paragraph({ spacing: { after: 100 }, children: [] })
        );
      }
    }

    // =========================================================================
    // 5. BACK COVER
    // =========================================================================
    if (section === 'back_cover' && packet.template.includeBackCover) {
      addPageBreakIfNeeded();
      const backBlocks = coverLayout?.back?.blocks || [];
      const backHeadBlk = safeBlock(backBlocks, 'back_headline');
      const backPhotosBlk = safeBlock(backBlocks, 'school_photos');

      if (mainLogoImg) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            children: [
              new ImageRun({
                type: mainLogoImg.type,
                data: mainLogoImg.data,
                transformation: { width: 64, height: 64 },
              }),
            ],
          })
        );
      }

      children.push(
        new Paragraph({
          alignment: alignFromStr(backHeadBlk?.align || 'center'),
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: backHeadBlk?.customTextEn || packet.template.backCoverHeadlineEn || packet.school.name,
              bold: true,
              size: Math.round((backHeadBlk?.fontSizePt || 16) * 2),
              color: cleanHex(backHeadBlk?.colorHex, bannerHex),
            }),
          ],
        }),
        new Paragraph({
          alignment: alignFromStr(backHeadBlk?.align || 'center'),
          spacing: { after: 140 },
          children: [
            new TextRun({
              text: backHeadBlk?.customTextFr || packet.template.backCoverHeadlineFr || packet.school.slogan || '',
              italics: true,
              size: 20,
              color: accentHex,
            }),
          ],
        }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
                  borders: cellBorder('CBD5E1', 4),
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 80 },
                      children: [new TextRun({ text: packet.template.backCoverBodyEn, size: 17 })],
                    }),
                    new Paragraph({
                      children: [new TextRun({ text: packet.template.backCoverBodyFr, size: 17, color: '475569' })],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 120 }, children: [] })
      );

      if (packet.template.backCoverProgrammes.length > 0) {
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: 'ACADEMIC PROGRAMMES / FILIÈRES D’ENSEIGNEMENT',
                bold: true,
                size: 18,
                color: bannerHex,
              }),
            ],
          }),
          ...packet.template.backCoverProgrammes.slice(0, 12).map(
            (prog) =>
              new Paragraph({
                spacing: { after: 40 },
                children: [new TextRun({ text: `• ${prog}`, size: 16, color: '334155' })],
              })
          ),
          new Paragraph({ spacing: { after: 100 }, children: [] })
        );
      }

      const photoSlots = [
        { img: campusImg, caption: coverLayout?.back?.photoCaptions?.CAMPUS_PHOTO || 'Main Campus' },
        { img: labImg, caption: coverLayout?.back?.photoCaptions?.LAB_PHOTO || 'Science & Computing Lab' },
        { img: campus2Img, caption: coverLayout?.back?.photoCaptions?.CAMPUS_PHOTO_2 || 'Secondary Block' },
        { img: tradeImg, caption: coverLayout?.back?.photoCaptions?.TRADE_PHOTO || 'Technical Trade Showcase' },
        { img: workshopImg, caption: coverLayout?.back?.photoCaptions?.WORKSHOP_PHOTO || 'Practical Workshop' },
      ].filter((p) => Boolean(p.img));

      if (photoSlots.length > 0 && (!backPhotosBlk || backPhotosBlk.visible !== false)) {
        const pairRows: TableRow[] = [];
        for (let i = 0; i < photoSlots.length; i += 2) {
          const left = photoSlots[i];
          const right = photoSlots[i + 1];
          pairRows.push(
            new TableRow({
              children: [
                new TableCell({
                  width: { size: right ? 50 : 100, type: WidthType.PERCENTAGE },
                  borders: cellBorder('CBD5E1', 4),
                  margins: { top: 80, bottom: 80, left: 80, right: 80 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [
                        new ImageRun({
                          type: left.img!.type,
                          data: left.img!.data,
                          transformation: { width: 220, height: 120 },
                        }),
                      ],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 40 },
                      children: [new TextRun({ text: left.caption, size: 15, color: '475569' })],
                    }),
                  ],
                }),
                ...(right
                  ? [
                      new TableCell({
                        width: { size: 50, type: WidthType.PERCENTAGE },
                        borders: cellBorder('CBD5E1', 4),
                        margins: { top: 80, bottom: 80, left: 80, right: 80 },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            children: [
                              new ImageRun({
                                type: right.img!.type,
                                data: right.img!.data,
                                transformation: { width: 220, height: 120 },
                              }),
                            ],
                          }),
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { before: 40 },
                            children: [new TextRun({ text: right.caption, size: 15, color: '475569' })],
                          }),
                        ],
                      }),
                    ]
                  : []),
              ],
            })
          );
        }
        children.push(
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: pairRows }),
          new Paragraph({ spacing: { after: 120 }, children: [] })
        );
      }

      // Back cover contact box
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: bannerHex },
                  borders: cellBorder(bannerHex, 6),
                  margins: { top: 100, bottom: 100, left: 140, right: 140 },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: packet.school.name, bold: true, size: 19, color: 'FFFFFF' })],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: [packet.school.address, packet.school.city, packet.school.region, packet.school.country]
                            .filter(Boolean)
                            .join(', '),
                          size: 16,
                          color: 'E2E8F0',
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: [
                            packet.school.phone ? `Tel: ${packet.school.phone}` : '',
                            packet.school.email ? `Email: ${packet.school.email}` : '',
                            packet.school.website ? `Web: ${packet.school.website}` : '',
                          ]
                            .filter(Boolean)
                            .join('  |  '),
                          size: 16,
                          color: 'E2E8F0',
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `Document Ref: ${packet.verificationCode} · SHA-256: ${packet.snapshotHash.slice(0, 24)}...`,
                          size: 14,
                          color: 'CBD5E1',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    creator: packet.school.name || 'KRR GLOBAL',
    title: `Report Card - ${packet.student.fullName} (${packet.term})`,
    description: `Official Bilingual Report Card (${packet.verificationCode})`,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_TWIPS,
              height: A4_HEIGHT_TWIPS,
            },
            margin: {
              top: marginTwips,
              bottom: marginTwips,
              left: marginTwips,
              right: marginTwips,
            },
            ...(activeTheme.isGolden || activeTheme.profile === 'NURSERY' || activeTheme.profile === 'PRIMARY'
              ? {
                  borders: {
                    pageBorderTop: { style: activeTheme.isGolden ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: activeTheme.isGolden ? 12 : 8, color: borderHex, space: 18 },
                    pageBorderBottom: { style: activeTheme.isGolden ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: activeTheme.isGolden ? 12 : 8, color: borderHex, space: 18 },
                    pageBorderLeft: { style: activeTheme.isGolden ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: activeTheme.isGolden ? 12 : 8, color: borderHex, space: 18 },
                    pageBorderRight: { style: activeTheme.isGolden ? BorderStyle.DOUBLE : BorderStyle.SINGLE, size: activeTheme.isGolden ? 12 : 8, color: borderHex, space: 18 },
                  },
                }
              : {}),
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${packet.school.shortName || packet.school.name}  •  ${packet.student.fullName} (${packet.student.studentRegNo})`,
                    size: 14,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${packet.verificationCode}  |  Page `,
                    size: 14,
                    color: '64748B',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 14, color: '64748B' }),
                  new TextRun({ text: ' / ', size: 14, color: '64748B' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 14, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return Buffer.from(buffer);
}
