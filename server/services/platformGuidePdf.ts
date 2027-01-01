import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { db } from '../db.ts';
import { getPlatformSettings, parseJsonSafe } from './saasService.ts';

interface PlanSnapshot {
  id: number;
  name_en: string;
  name_fr: string;
  currency: string;
  billing_period: string;
  price: number;
  max_students: number;
  max_staff: number;
  features_json: string;
}

const PALETTE = {
  navy: '#0F172A',
  indigo: '#1E293B',
  brand: '#3730A3',
  brandLight: '#EEF2FF',
  accent: '#D97706',
  accentLight: '#FEF3C7',
  teal: '#0F766E',
  tealLight: '#CCFBF1',
  sky: '#0369A1',
  skyLight: '#E0F2FE',
  emerald: '#047857',
  emeraldLight: '#D1FAE5',
  slate: '#475569',
  muted: '#64748B',
  border: '#CBD5E1',
  bgSoft: '#F8FAFC',
  white: '#FFFFFF',
  rose: '#BE123C',
};

function fmtMoney(amount: number, currency: string): string {
  const n = Number(amount || 0);
  if (!Number.isFinite(n) || n <= 0) return 'Custom';
  try {
    return `${currency || 'XAF'} ${Math.round(n).toLocaleString('en-US')}`;
  } catch {
    return `${currency || 'XAF'} ${Math.round(n)}`;
  }
}

function cleanText(val: unknown, fallback = ''): string {
  const s = String(val ?? fallback).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  return s || fallback;
}

async function generateQrPng(url: string): Promise<Buffer | null> {
  try {
    return await QRCode.toBuffer(url, {
      type: 'png',
      width: 240,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  } catch {
    return null;
  }
}

function drawRoundedRect(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 0.75
) {
  doc.save();
  doc.roundedRect(x, y, w, h, r);
  if (fill && stroke) {
    doc.fillColor(fill).strokeColor(stroke).lineWidth(lineWidth).fillAndStroke();
  } else if (fill) {
    doc.fillColor(fill).fill();
  } else if (stroke) {
    doc.strokeColor(stroke).lineWidth(lineWidth).stroke();
  }
  doc.restore();
}

function drawHeaderAndFooter(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  totalPages: number,
  platformName: string,
  supportEmail: string,
  isFr: boolean
) {
  const W = doc.page.width;
  const H = doc.page.height;
  // Top thin accent bar
  doc.save();
  doc.rect(0, 0, W, 6).fill(PALETTE.brand);
  doc.rect(W - 140, 0, 140, 6).fill(PALETTE.accent);
  // Subtle running header
  doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.brand)
    .text(platformName.toUpperCase(), 42, 18, { continued: true })
    .font('Helvetica').fillColor(PALETTE.muted)
    .text(isFr ? '  |  Guide Officiel & Présentation des Écoles' : '  |  Official Platform Guide & School Brochure');
  doc.moveTo(42, 31).lineTo(W - 42, 31).strokeColor(PALETTE.border).lineWidth(0.5).stroke();

  // Footer
  doc.moveTo(42, H - 36).lineTo(W - 42, H - 36).strokeColor(PALETTE.border).lineWidth(0.5).stroke();
  doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.muted)
    .text(
      isFr
        ? `${platformName} — Plateforme Éducative Multi-Établissements  •  ${supportEmail}`
        : `${platformName} — Multi-Tenant Education Operating System  •  ${supportEmail}`,
      42,
      H - 27,
      { width: W - 160 }
    );
  doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.navy)
    .text(isFr ? `Page ${pageNum} / ${totalPages}` : `Page ${pageNum} of ${totalPages}`, W - 120, H - 27, {
      width: 78,
      align: 'right',
    });
  doc.restore();
}

function sectionBanner(
  doc: PDFKit.PDFDocument,
  kicker: string,
  title: string,
  subtitle: string,
  accentColor = PALETTE.brand
) {
  doc.font('Helvetica-Bold').fontSize(9).fillColor(accentColor).text(kicker.toUpperCase(), 42, 46);
  doc.font('Helvetica-Bold').fontSize(22).fillColor(PALETTE.navy).text(title, 42, 60, { width: 511 });
  const afterTitle = doc.y + 4;
  doc.font('Helvetica').fontSize(10).fillColor(PALETTE.slate).text(subtitle, 42, afterTitle, { width: 511, lineGap: 2 });
  const lineY = doc.y + 10;
  doc.save();
  doc.rect(42, lineY, 54, 3).fill(accentColor);
  doc.rect(100, lineY + 1, 453, 1).fill(PALETTE.border);
  doc.restore();
  return lineY + 16;
}

export async function generatePlatformGuidePdf(options: {
  lang?: 'en' | 'fr';
  baseUrl: string;
}): Promise<Buffer> {
  const isFr = options.lang === 'fr';
  const settings = await getPlatformSettings();
  const platformName = cleanText(settings.platform_name, 'KRR GLOBAL');
  const supportEmail = cleanText(settings.support_email, 'support@krrglobal.com');
  const rawPhone = cleanText(settings.support_phone, '');
  const showPhone = rawPhone && !rawPhone.includes('000000') && !rawPhone.includes('600 000') && !rawPhone.includes('6XX');
  const cleanBaseUrl = cleanText(settings.canonical_base_url || options.baseUrl, 'https://krrglobal.com').replace(/\/$/, '');
  const year = new Date().getFullYear();

  const plans = (await db
    .prepare(
      `SELECT id, name_en, name_fr, currency, billing_period, price, max_students, max_staff, features_json
       FROM saas_subscription_plans
       WHERE is_active = 1
       ORDER BY sort_order ASC, id ASC`
    )
    .all()) as PlanSnapshot[];

  const qrSubscribe = await generateQrPng(`${cleanBaseUrl}/?view=pricing`);
  const qrVerify = await generateQrPng(`${cleanBaseUrl}/?view=verify`);
  const totalPages = 8;

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 42, bottom: 42, left: 42, right: 42 },
      bufferPages: true,
      info: {
        Title: isFr
          ? `${platformName} — Guide Officiel & Présentation des Écoles`
          : `${platformName} — Official Platform Guide & School Brochure`,
        Author: platformName,
        Subject: isFr
          ? 'Système complet de gestion scolaire : Maternelle, Primaire, Secondaire, Classe Virtuelle, IA & API'
          : 'Complete School Management Platform: Nursery, Primary, Secondary, Live Virtual Classroom, AI & Developer API',
        Creator: `${platformName} Document Engine`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; // 595.28
    const H = doc.page.height; // 841.89

    // =========================================================================
    // PAGE 1 — IMPACT COVER
    // =========================================================================
    doc.rect(0, 0, W, H).fill(PALETTE.navy);
    // Decorative geometric shapes
    doc.save();
    doc.circle(W - 40, 120, 180).fill('#1E1B4B');
    doc.circle(80, H - 100, 160).fill('#172554');
    doc.rect(0, 0, 12, H).fill(PALETTE.accent);
    doc.restore();

    // Top badge
    drawRoundedRect(doc, 48, 58, 250, 26, 13, '#1E293B', PALETTE.accent, 1);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FDE68A')
      .text(
        isFr ? `ÉDITION ${year}  •  PRÊT POUR VOTRE ÉCOLE` : `${year} EDITION  •  BUILT FOR MODERN SCHOOLS`,
        62,
        66
      );

    // Brand name
    doc.font('Helvetica-Bold').fontSize(38).fillColor(PALETTE.white)
      .text(platformName.toUpperCase(), 48, 122, { width: 490 });

    // Catchy headline
    doc.font('Helvetica-Bold').fontSize(26).fillColor('#FDE68A')
      .text(
        isFr
          ? 'Un Seul Système.\nChaque Classe. Chaque Portail.\nZéro Tracas.'
          : 'One Smart Platform.\nEvery Class. Every Portal.\nZero Chaos.',
        48,
        180,
        { width: 490, lineGap: 5 }
      );

    // Subhead
    doc.font('Helvetica').fontSize(12).fillColor('#CBD5E1')
      .text(
        isFr
          ? 'Gérez la Maternelle, le Primaire et le Secondaire (Général & Technique), enseignez en direct dans votre propre classe virtuelle avec tableau blanc géant, générez des bulletins sécurisés par QR code, et offrez un assistant IA dédié aux élèves et aux enseignants.'
          : 'Run Nursery, Primary, and Secondary (General & Technical) schools effortlessly. Teach live in your built-in Virtual Classroom with an extra-large whiteboard, print anti-forgery QR report cards, and empower teachers and students with real AI tools.',
        48,
        298,
        { width: 485, lineGap: 4 }
      );

    // 4 Level pills
    const coverBadges = [
      { label: isFr ? 'MATERNELLE' : 'NURSERY', sub: isFr ? 'Design Botanique' : 'Botanical Teal', bg: '#0F766E' },
      { label: isFr ? 'PRIMAIRE' : 'PRIMARY', sub: isFr ? 'Bilingue Complet' : 'Royal Sky Edition', bg: '#0369A1' },
      { label: isFr ? 'TECHNIQUE' : 'TECHNICAL', sub: isFr ? 'Édition Dorée' : 'Golden Edition', bg: '#B45309' },
      { label: isFr ? 'GÉNÉRAL' : 'GENERAL', sub: isFr ? 'GCE / BEPC / BAC' : 'Midnight Navy', bg: '#3730A3' },
    ];
    let bx = 48;
    const by = 415;
    for (const b of coverBadges) {
      drawRoundedRect(doc, bx, by, 118, 52, 8, b.bg);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.white).text(b.label, bx + 10, by + 13, { width: 98 });
      doc.font('Helvetica').fontSize(7.5).fillColor('#E2E8F0').text(b.sub, bx + 10, by + 30, { width: 98 });
      bx += 126;
    }

    // Highlight strip on cover
    drawRoundedRect(doc, 48, 496, 496, 120, 12, '#1E293B', '#334155', 1);
    const highlights = isFr
      ? [
          ['Classe Virtuelle Intégrée', 'LiveKit + WebRTC, enregistrement vidéo/audio & tableau blanc géant'],
          ['IA Éducative Réelle', 'Préparation de cours pour enseignants & révision guidée pour élèves'],
          ['Paiements & Reçus QR', 'Suivi des frais, reçus officiels vérifiables & abonnements MoMo / OM'],
          ['Prêt pour Multi-Écoles', 'Isolation stricte par école, API développeur & mots de passe temporaires'],
        ]
      : [
          ['Built-in Live Classroom', 'LiveKit + WebRTC, local video/audio recording & extra-large whiteboard'],
          ['Real Education AI', 'Lesson prep studio for teachers & step-by-step study coach for students'],
          ['Fees & QR Verification', 'Real tuition tracking, anti-forgery receipts & MoMo / OM subscriptions'],
          ['True Multi-Tenant SaaS', 'Strict school isolation, Developer REST API & temp-password onboarding'],
        ];
    let hy = 514;
    for (let i = 0; i < highlights.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const hx = 68 + col * 240;
      const ry = hy + row * 48;
      doc.circle(hx + 4, ry + 5, 4).fill(PALETTE.accent);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.white).text(highlights[i][0], hx + 16, ry, { width: 205 });
      doc.font('Helvetica').fontSize(8).fillColor('#94A3B8').text(highlights[i][1], hx + 16, ry + 14, { width: 205 });
    }

    // Bottom QR + CTA box
    drawRoundedRect(doc, 48, 650, 496, 130, 12, PALETTE.white);
    if (qrSubscribe) {
      doc.image(qrSubscribe, 66, 664, { width: 100, height: 100 });
    }
    doc.font('Helvetica-Bold').fontSize(13).fillColor(PALETTE.navy)
      .text(
        isFr ? 'Prêt à moderniser votre établissement ?' : 'Ready to transform your school?',
        186,
        668,
        { width: 340 }
      );
    doc.font('Helvetica').fontSize(9.5).fillColor(PALETTE.slate)
      .text(
        isFr
          ? 'Scannez ce QR code ou visitez notre portail officiel pour comparer les formules, démarrer votre inscription et activer votre espace scolaire.'
          : 'Scan this QR code or visit our official website to explore live subscription plans, submit your school application, and launch your private school portal.',
        186,
        690,
        { width: 336, lineGap: 2 }
      );
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.brand).text(cleanBaseUrl, 186, 734, { width: 336 });
    doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.muted)
      .text(`${supportEmail}${showPhone ? `  •  ${rawPhone}` : ''}`, 186, 750, { width: 336 });

    // =========================================================================
    // PAGE 2 — WHY SCHOOLS CHOOSE KRR GLOBAL
    // =========================================================================
    doc.addPage();
    let y = sectionBanner(
      doc,
      isFr ? '01  •  Pourquoi Choisir Notre Plateforme' : '01  •  Why Schools Switch',
      isFr ? 'Remplacez 6 outils dispersés par une seule plateforme' : 'Replace 6 Scattered Tools With One Calm Workspace',
      isFr
        ? 'Conçu pour les fondateurs, proviseurs, directeurs, censeurs, économes, enseignants, élèves et parents — sans bricolage technique.'
        : 'Designed for school proprietors, principals, vice principals, bursars, teachers, students, and parents — with zero technical headaches.',
      PALETTE.brand
    );

    // Pain vs Solution comparison table
    const compRows = isFr
      ? [
          ['Ancienne méthode manuelle', 'Avec ' + platformName],
          ['Notes dispersées dans des fichiers Excel & carnets papier', 'Saisie centralisée brouillon -> soumission -> validation & bulletins instantanés'],
          ['Cours en ligne bricolés via liens Zoom / WhatsApp perdus', 'Classe virtuelle native en 1 clic, tableau blanc géant & enregistrement local'],
          ['Bulletins et reçus faciles à falsifier ou à photocopier', 'Codes QR uniques vérifiables en ligne sur le registre officiel'],
          ['Parents dans le flou sur les absences, devoirs et frais', 'Portail parent dédié : présences, résultats publiés, reçus & devoirs'],
          ['Maternelle et Primaire négligés par les logiciels secondaires', 'Parité complète Maternelle, Primaire & Secondaire avec designs dédiés'],
          ['Aucune aide rapide pour préparer les cours ou réviser', 'Assistants IA intégrés + banque d’anciens sujets téléchargeables'],
        ]
      : [
          ['The Old Fragmented Way', 'With ' + platformName],
          ['Marks scattered across Excel sheets and paper ledgers', 'Centralized draft → submit → approve grading with instant report cards'],
          ['Online classes duct-taped with lost Zoom / WhatsApp links', 'Built-in 1-click live classroom, extra-large whiteboard & local recording'],
          ['Paper report cards and receipts easy to alter or forge', 'Unique QR codes verifiable online against the school’s official ledger'],
          ['Parents left guessing about absences, homework, and fees', 'Dedicated Parent Portal with attendance, published results & receipts'],
          ['Nursery & Primary treated as an afterthought', 'Full Nursery, Primary & Secondary parity with custom report card designs'],
          ['No built-in study help or exam prep archive', 'Integrated AI Lesson Prep & Study Coach + VP Past Questions Repository'],
        ];

    drawRoundedRect(doc, 42, y, 250, 26, 6, '#FEE2E2');
    drawRoundedRect(doc, 300, y, 253, 26, 6, PALETTE.emeraldLight);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.rose).text(compRows[0][0], 54, y + 8, { width: 230 });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.emerald).text(compRows[0][1], 312, y + 8, { width: 230 });
    y += 32;

    for (let i = 1; i < compRows.length; i++) {
      const rowH = 38;
      drawRoundedRect(doc, 42, y, 250, rowH, 5, PALETTE.bgSoft, '#E2E8F0', 0.6);
      drawRoundedRect(doc, 300, y, 253, rowH, 5, '#F0FDF4', '#BBF7D0', 0.6);
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.slate).text(`✕  ${compRows[i][0]}`, 52, y + 9, { width: 230, lineGap: 2 });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(PALETTE.navy).text(`✓  ${compRows[i][1]}`, 310, y + 9, { width: 232, lineGap: 2 });
      y += rowH + 6;
    }

    y += 14;
    doc.font('Helvetica-Bold').fontSize(13).fillColor(PALETTE.navy)
      .text(isFr ? '6 Piliers Fondamentaux de Confiance' : '6 Core Pillars Schools Rely On', 42, y);
    y += 22;

    const pillars = isFr
      ? [
          ['Zéro Donnée Fictive', 'Chaque école démarre propre après activation. Vos élèves, classes, matières et frais sont 100 % réels.', PALETTE.teal, PALETTE.tealLight],
          ['Bilingue EN / FR Natif', 'Interface, bulletins, matières, et portails conçus pour les systèmes anglophones, francophones et bilingues.', PALETTE.sky, PALETTE.skyLight],
          ['Isolation Multi-Écoles', 'Les données de votre école restent strictement privées et séparées des autres établissements abonnés.', PALETTE.brand, PALETTE.brandLight],
          ['Mobile, Tablette & PWA', 'Fonctionne directement dans le navigateur et s’installe sur téléphone ou ordinateur comme une application.', PALETTE.accent, PALETTE.accentLight],
          ['Accès Rapide & Sécurisé', 'Mots de passe temporaires créés par l’admin avec changement obligatoire dès la première connexion.', PALETTE.emerald, PALETTE.emeraldLight],
          ['API & Webhooks Prêts', 'Connectez votre site WordPress, portail mobile ou ERP via notre API REST documentée OpenAPI 3.1.', PALETTE.indigo, '#E2E8F0'],
        ]
      : [
          ['Zero Fake Data', 'Every school starts clean on activation. Your learners, classes, subjects, and fees live in real PostgreSQL.', PALETTE.teal, PALETTE.tealLight],
          ['True EN / FR Bilingual', 'Built natively for Anglophone, Francophone, and bilingual education systems across every portal.', PALETTE.sky, PALETTE.skyLight],
          ['Strict Tenant Isolation', 'Your school’s student, staff, and financial records remain completely isolated from every other tenant.', PALETTE.brand, PALETTE.brandLight],
          ['Mobile, Tablet & PWA', 'Runs directly in any modern browser and installs smoothly onto phones, tablets, and desktops.', PALETTE.accent, PALETTE.accentLight],
          ['Temp-Password Onboarding', 'Admins can issue one-time temporary passwords for owners or parents — mandatory change on first login.', PALETTE.emerald, PALETTE.emeraldLight],
          ['OpenAPI Developer Ready', 'Connect WordPress sites, mobile apps, or ERPs using scoped API keys and HMAC-SHA256 webhooks.', PALETTE.indigo, '#E2E8F0'],
        ];

    for (let i = 0; i < pillars.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const px = 42 + col * 262;
      const py = y + row * 82;
      drawRoundedRect(doc, px, py, 249, 72, 8, pillars[i][3] as string, PALETTE.border, 0.5);
      doc.rect(px, py, 5, 72).fill(pillars[i][2] as string);
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(pillars[i][2] as string).text(pillars[i][0] as string, px + 15, py + 12, { width: 222 });
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.navy).text(pillars[i][1] as string, px + 15, py + 29, { width: 222, lineGap: 2 });
    }

    drawHeaderAndFooter(doc, 2, totalPages, platformName, supportEmail, isFr);

    // =========================================================================
    // PAGE 3 — NURSERY, PRIMARY & SECONDARY FULL PARITY
    // =========================================================================
    doc.addPage();
    y = sectionBanner(
      doc,
      isFr ? '02  •  Maternelle • Primaire • Secondaire' : '02  •  Nursery • Primary • Secondary',
      isFr ? 'Chaque cycle scolaire avec son propre design de bulletin' : 'Every Education Level — Distinct Official Report Cards',
      isFr
        ? 'Une parité fonctionnelle totale du jardin d’enfants jusqu’à la Terminale / Upper Sixth, avec des bulletins multi-pages professionnels et reconnaissables.'
        : 'Full database-backed operational parity from Nursery to Upper Sixth — complete with bespoke multi-page report card packets for each section.',
      PALETTE.teal
    );

    const levels = [
      {
        title: isFr ? 'Maternelle (Nursery)' : 'Nursery & Early Years',
        badge: isFr ? 'Édition Botanique Sarcelle & Miel' : 'Botanical Teal & Honey Edition',
        color: PALETTE.teal,
        bg: PALETTE.tealLight,
        items: isFr
          ? [
              'Création, modification & archivage des classes et domaines d’éveil',
              'Inscription individuelle ou import CSV en masse des tout-petits',
              'Présence quotidienne réelle auto-chargée & registre de remise aux parents',
              'Évaluations qualitatives (brouillon -> soumis -> validé par la direction)',
              'Workflow complet de promotion & bulletins multi-pages Botanique',
            ]
          : [
              'Create, edit & archive classes and developmental learning areas',
              'Single enrollment or bulk CSV import for young learners',
              'Auto-loaded daily attendance & authorized pickup collection logs',
              'Qualitative milestone grading (Draft → Submitted → Head Teacher Approved)',
              'Full promotions workflow & Botanical Teal multi-page report cards',
            ],
      },
      {
        title: isFr ? 'Primaire (Primary)' : 'Primary Education',
        badge: isFr ? 'Édition Bleu Royal & Terracotta' : 'Royal Sky & Terracotta Edition',
        color: PALETTE.sky,
        bg: PALETTE.skyLight,
        items: isFr
          ? [
              'CRUD complet des classes/niveaux et matières bilingues (EN/FR)',
              'Présence quotidienne réelle, fiches de leçons et devoirs (ajout/suppression)',
              'Pondération personnalisée des notes (%) & sauvegarde brouillon/soumission/validation',
              'Filtres de recherche élève, import CSV en masse & gestion des promotions',
              'Bulletins officiels bilingues multi-pages Bleu Royal & Terracotta avec QR code',
            ]
          : [
              'Full class/stream and bilingual subject CRUD (EN/FR names & coefficients)',
              'Real daily attendance, lesson plans, and homework (create & delete)',
              'Custom assessment weights (%) with Draft → Submit → Approve & Publish',
              'Pupil search, bulk CSV import, and Head Teacher promotions approval',
              'Official Royal Sky & Terracotta multi-page report cards with QR codes',
            ],
      },
      {
        title: isFr ? 'Secondaire Technique' : 'Secondary Technical Section',
        badge: isFr ? 'Édition Dorée Prestige' : 'Golden Prestige Edition',
        color: '#B45309',
        bg: PALETTE.accentLight,
        items: isFr
          ? [
              'Filières, spécialités, ateliers pratiques & matières professionnelles/théoriques',
              'Double évaluation théorie + pratique avec coefficients personnalisés',
              'Gestion des classes d’examen, moyennes pondérées & rangs automatiques',
              'Cahier de textes, banque d’anciens sujets & assistant IA pour travaux dirigés',
              'Bulletins officiels Édition Dorée avec sceau, signatures & QR anti-fraude',
            ]
          : [
              'Trades, specialties, workshop practicals, and technical subject catalogues',
              'Dual theory + practical grading with configurable subject coefficients',
              'Exam classes, automated weighted averages, ranks, and remarks',
              'Schemes of work, past exam papers repository & AI lesson prep assistant',
              'Prestige Golden Edition report cards with school seal, signatures & QR',
            ],
      },
      {
        title: isFr ? 'Secondaire Général' : 'Secondary General Section',
        badge: isFr ? 'Édition Bleu Nuit & Ardoise' : 'Midnight Navy & Forest Slate Edition',
        color: PALETTE.brand,
        bg: PALETTE.brandLight,
        items: isFr
          ? [
              'Sections Anglophone (Form 1–Upper Sixth) & Francophone (6e–Terminale)',
              'Validation hiérarchique des notes par les enseignants et la direction',
              'Suivi disciplinaire, présences, conseils de classe & promotions annuelles',
              'Scanner optique / vérification instantanée de bulletins déjà émis',
              'Bulletins officiels Bleu Nuit & Ardoise avec couverture, résultats & QR code',
            ]
          : [
              'Anglophone (Form 1–Upper Sixth) & Francophone (6e–Terminale) pathways',
              'Teacher submission + Vice Principal / Principal approval & publishing lock',
              'Attendance tracking, discipline records, and annual promotion rules',
              'Integrated report card QR scanner & official public verification ledger',
              'Midnight Navy & Forest Slate multi-page report cards with back cover',
            ],
      },
    ];

    for (const lv of levels) {
      const boxH = 148;
      drawRoundedRect(doc, 42, y, 511, boxH, 10, PALETTE.white, PALETTE.border, 0.8);
      doc.rect(42, y, 8, boxH).fill(lv.color);
      drawRoundedRect(doc, 62, y + 12, 235, 22, 11, lv.bg);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(lv.color).text(lv.badge.toUpperCase(), 72, y + 19, { width: 215 });
      doc.font('Helvetica-Bold').fontSize(14).fillColor(PALETTE.navy).text(lv.title, 310, y + 14, { width: 230, align: 'right' });

      let iy = y + 46;
      for (const item of lv.items) {
        doc.circle(68, iy + 4.5, 2.5).fill(lv.color);
        doc.font('Helvetica').fontSize(9).fillColor(PALETTE.slate).text(item, 78, iy, { width: 455 });
        iy += 19;
      }
      y += boxH + 14;
    }

    drawHeaderAndFooter(doc, 3, totalPages, platformName, supportEmail, isFr);

    // =========================================================================
    // PAGE 4 — LIVE VIRTUAL CLASSROOM, WHITEBOARD & AI SUITE
    // =========================================================================
    doc.addPage();
    y = sectionBanner(
      doc,
      isFr ? '03  •  Apprentissage Numérique & IA' : '03  •  Live Teaching & Smart Learning',
      isFr ? 'Classe Virtuelle Intégrée, Tableau Blanc Géant & IA' : 'Built-In Virtual Classroom, Giant Whiteboard & Real AI',
      isFr
        ? 'Enseignez directement depuis votre navigateur avec un clic sur « Démarrer le cours » — aucun logiciel externe obligatoire.'
        : 'Teachers launch live lessons with a single Start Class button and students join with Join Class — directly inside your own school platform.',
      PALETTE.sky
    );

    // Hero feature card: Virtual Classroom
    drawRoundedRect(doc, 42, y, 511, 152, 10, PALETTE.navy);
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#FDE68A')
      .text(isFr ? 'CLASSE VIRTUELLE EN DIRECT (LIVEKIT + WEBRTC)' : 'LIVE VIRTUAL CLASSROOM (LIVEKIT + WEBRTC FALLBACK)', 60, y + 16);
    doc.font('Helvetica-Bold').fontSize(16).fillColor(PALETTE.white)
      .text(isFr ? 'Une vraie salle de classe — sans quitter votre portail' : 'A Real Classroom Experience — Without Leaving Your Portal', 60, y + 34, { width: 470 });

    const vcBullets = isFr
      ? [
          'Enregistrement vidéo & audio local direct sur l’appareil de l’enseignant pour les absents',
          'Présences automatiques en direct, statut réel « En direct » / « Terminé » sans simulation',
          'Partage d’écran, chat modéré, main levée, sondages & ressources partagées avant/après le cours',
          'Salles d’étude collaboratives entre élèves copiées sur la vraie classe virtuelle',
        ]
      : [
          'Local video & audio lesson recording saved directly to the teacher’s device for absent learners',
          'True live/ended room status backed by the database with live attendance tracking',
          'Screen sharing, moderated chat, raised hands, polls & before/during/after lesson materials',
          'Student-to-student Peer Study Rooms powered by the exact same classroom workspace',
        ];
    let vcy = y + 66;
    for (const b of vcBullets) {
      doc.circle(65, vcy + 4.5, 2.8).fill(PALETTE.accent);
      doc.font('Helvetica').fontSize(9).fillColor('#E2E8F0').text(b, 76, vcy, { width: 458 });
      vcy += 19;
    }
    y += 170;

    // Two columns: Whiteboard & Past Questions
    drawRoundedRect(doc, 42, y, 248, 220, 10, PALETTE.bgSoft, PALETTE.border, 0.7);
    doc.rect(42, y, 248, 6).fill(PALETTE.teal);
    doc.font('Helvetica-Bold').fontSize(12.5).fillColor(PALETTE.navy)
      .text(isFr ? 'Tableau Blanc Géant' : 'Extra-Large Whiteboard', 56, y + 20, { width: 220 });
    const wbItems = isFr
      ? [
          'Mode plein écran immersif & panneaux repliables',
          'Surface quasi infinie avec panoramique fluide',
          'Zoom avant/arrière, ajuster à l’écran & réinitialiser',
          'Support souris, tactile, stylet & sensibilité pression',
          'Multi-pages indépendantes : ajouter, dupliquer, renommer, réordonner & supprimer',
          'Dessins techniques, mathématiques, schémas & exercices clairs',
        ]
      : [
          'True full-screen mode & collapsible side panels',
          'Expansive canvas with smooth pan & scroll navigation',
          'Zoom in/out, fit-to-screen, fit-to-content & reset',
          'Mouse, touch, stylus & pressure-sensitive pen support',
          'Multiple independent pages: add, duplicate, rename, reorder & delete',
          'Ideal for math proofs, technical drawings & diagrams',
        ];
    let wby = y + 48;
    for (const w of wbItems) {
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.slate).text(`•  ${w}`, 56, wby, { width: 220, lineGap: 1.5 });
      wby += 26;
    }

    drawRoundedRect(doc, 305, y, 248, 220, 10, PALETTE.bgSoft, PALETTE.border, 0.7);
    doc.rect(305, y, 248, 6).fill(PALETTE.accent);
    doc.font('Helvetica-Bold').fontSize(12.5).fillColor(PALETTE.navy)
      .text(isFr ? 'Anciens Sujets d’Examen' : 'Past Questions Repository', 319, y + 20, { width: 220 });
    const pqItems = isFr
      ? [
          'Téléversés par le Censeur / VP pour les classes d’examen',
          'Organisation par matière, classe, session & année',
          'Téléchargement réel et sécurisé depuis le portail élève',
          'Accès limité aux élèves autorisés de l’établissement',
          'Préparation efficace au GCE O/L, A/L, BEPC, Probatoire, BAC & FSLC',
          'Disponible également en métadonnées via API développeur',
        ]
      : [
          'Uploaded by the Vice Principal for exam-class learners',
          'Organized by subject, class, exam board & year',
          'Real authenticated downloads directly in Student Portal',
          'Strictly scoped to enrolled students of your school',
          'Supports GCE O/L, A/L, BEPC, Probatoire, BAC & FSLC',
          'Metadata accessible to partner sites via Developer API',
        ];
    let pqy = y + 48;
    for (const p of pqItems) {
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.slate).text(`•  ${p}`, 319, pqy, { width: 220, lineGap: 1.5 });
      pqy += 26;
    }

    y += 238;

    // AI Assistants Banner
    drawRoundedRect(doc, 42, y, 248, 175, 10, PALETTE.brandLight, PALETTE.brand, 0.8);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(PALETTE.brand)
      .text(isFr ? 'ASSISTANT IA ENSEIGNANTS' : 'TEACHER AI PREP STUDIO', 56, y + 16, { width: 220 });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(PALETTE.navy)
      .text(isFr ? 'Préparez vos cours 3× plus vite' : 'Cut Weekly Prep Time Dramatically', 56, y + 34, { width: 220 });
    doc.font('Helvetica').fontSize(8.8).fillColor(PALETTE.slate)
      .text(
        isFr
          ? '• Fiches de cours APC & plans détaillés\n• Sujets d’évaluation + barèmes de correction\n• Fiches d’exercices gradués par niveau\n• Progressions trimestrielles & annuelles\n• Conversations sauvegardées par enseignant'
          : '• Structured lesson plans (EN & FR)\n• Tests & quizzes with marking schemes\n• Graded worksheets for every ability level\n• 10-week term schemes of work\n• Private saved conversation history',
        56,
        y + 72,
        { width: 220, lineGap: 4 }
      );

    drawRoundedRect(doc, 305, y, 248, 175, 10, PALETTE.emeraldLight, PALETTE.emerald, 0.8);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(PALETTE.emerald)
      .text(isFr ? 'ASSISTANT IA ÉLÈVES' : 'STUDENT AI STUDY COACH', 319, y + 16, { width: 220 });
    doc.font('Helvetica-Bold').fontSize(13).fillColor(PALETTE.navy)
      .text(isFr ? 'Révisez à votre rythme, 24h/24' : 'Understand Every Topic, Step by Step', 319, y + 34, { width: 220 });
    doc.font('Helvetica').fontSize(8.8).fillColor(PALETTE.slate)
      .text(
        isFr
          ? '• Explications simples avec exemples concrets\n• Résolution guidée étape par étape\n• Questions d’entraînement type examen\n• Résumés clairs à partir de vos notes\n• Planning de révision personnalisé'
          : '• Plain-language topic explanations\n• Step-by-step math & science walkthroughs\n• Practice exam questions & feedback\n• Turn class notes into quick revision points\n• Personalized multi-week revision plans',
        319,
        y + 72,
        { width: 220, lineGap: 4 }
      );

    drawHeaderAndFooter(doc, 4, totalPages, platformName, supportEmail, isFr);

    // =========================================================================
    // PAGE 5 — HOW TO NAVIGATE EVERY PORTAL (QUICKSTART ROADMAP)
    // =========================================================================
    doc.addPage();
    y = sectionBanner(
      doc,
      isFr ? '04  •  Guide de Navigation' : '04  •  Navigation Roadmap',
      isFr ? 'Comment utiliser chaque portail en toute simplicité' : 'How Every Role Navigates the Platform',
      isFr
        ? 'Une vue claire pour aider votre équipe, vos enseignants, vos élèves et vos parents à être opérationnels dès le premier jour.'
        : 'Give this page to your staff, students, and parents — everyone lands directly inside the workspace designed for their exact role.',
      PALETTE.accent
    );

    const portals = isFr
      ? [
          ['Fondateur / Proviseur', 'Propriétaire d’école', 'Configure l’identité (logo, signatures), active Maternelle/Primaire/Secondaire, gère les utilisateurs & mots de passe temporaires, valide les promotions, suit les frais et exporte les élèves en CSV.', PALETTE.brand],
          ['Censeur / VP Académique', 'Direction pédagogique', 'Supervise les matières, classes, emplois du temps, approuve les notes soumises, publie les bulletins officiels avec QR code et téléverse les anciens sujets d’examen.', PALETTE.sky],
          ['Économe / Bursar', 'Finances & Scolarité', 'Crée les grilles tarifaires, enregistre les paiements, génère les reçus officiels vérifiables par QR, suit les impayés et gère la trésorerie de l’établissement.', PALETTE.emerald],
          ['Enseignant', 'Portail Pédagogique', 'Ouvre sa classe virtuelle en 1 clic, utilise le tableau blanc géant, enregistre ses cours, fait l’appel, saisit les notes (brouillon/soumission), partage les devoirs et utilise l’IA de préparation.', PALETTE.teal],
          ['Élève', 'Portail Élève', 'Rejoint les cours en direct, participe aux salles d’étude entre pairs, télécharge les anciens sujets, consulte ses notes publiées et révise avec son coach IA.', '#B45309'],
          ['Parent / Tuteur', 'Portail Parent', 'Se connecte (changement obligatoire si mot de passe temporaire), suit les présences, devoirs, bulletins officiels publiés et reçus de paiement de chaque enfant.', PALETTE.rose],
          ['Super Admin Plateforme', 'Contrôle SaaS Global', 'Vérifie les paiements MoMo / OM, active les écoles, suspend/prolonge les licences, génère des mots de passe temporaires pour propriétaires et parents, exporte les rapports CSV et télécharge ce guide PDF.', PALETTE.navy],
          ['Développeur / Partenaire', 'Portail API Commercial', 'Crée des applications, achète/gère des clés API scopées, fait tourner les secrets HMAC-SHA256 des webhooks, consulte les journaux d’appels en temps réel et intègre OpenAPI 3.1.', PALETTE.indigo],
        ]
      : [
          ['School Owner / Principal', 'Executive Workspace', 'Sets school logo & signatures, activates Nursery/Primary/Secondary levels, provisions staff & temp passwords, approves promotions, monitors fees, and exports student CSV backups.', PALETTE.brand],
          ['Vice Principal / Academic', 'Academic Oversight', 'Configures classes, streams, subjects, and grading scales; approves submitted marks; publishes QR report cards; uploads exam-class Past Questions.', PALETTE.sky],
          ['Bursar / Accounts', 'Fees & Receipts', 'Publishes fee structures, records tuition payments, issues tamper-proof QR receipts, tracks balances, and manages payment methods cleanly.', PALETTE.emerald],
          ['Teacher', 'Teaching Portal', 'Launches live classes in 1 click, teaches on the extra-large whiteboard, records lessons locally, takes attendance, saves/submits marks, posts homework & uses AI prep.', PALETTE.teal],
          ['Student', 'Learning Portal', 'Joins live lessons with one button, collaborates in Peer Study Rooms, downloads Past Questions, checks published grades, and studies with the AI Study Coach.', '#B45309'],
          ['Parent / Guardian', 'Family Portal', 'Logs in (changes temp password on first login), tracks each child’s real-time attendance, homework, official report cards, and verified payment receipts.', PALETTE.rose],
          ['Platform Super Admin', 'Global SaaS Control', 'Verifies MoMo/OM subscriptions, activates schools, issues temporary passwords for owners or parents, replies to inquiries via SMTP, exports CSVs & shares this PDF guide.', PALETTE.navy],
          ['Developer / Partner', 'Commercial API Portal', 'Manages apps, scoped API keys, secret rotation, HMAC-SHA256 webhook endpoints, live request usage logs, and OpenAPI 3.1 specs for WordPress/mobile/ERP integrations.', PALETTE.indigo],
        ];

    for (let i = 0; i < portals.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const px = 42 + col * 262;
      const py = y + row * 124;
      drawRoundedRect(doc, px, py, 249, 112, 8, PALETTE.white, PALETTE.border, 0.7);
      drawRoundedRect(doc, px, py, 249, 28, 8, portals[i][3] as string);
      doc.rect(px, py + 20, 249, 8).fill(portals[i][3] as string);
      doc.font('Helvetica-Bold').fontSize(10).fillColor(PALETTE.white).text(portals[i][0] as string, px + 12, py + 9, { width: 225 });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(portals[i][3] as string).text((portals[i][1] as string).toUpperCase(), px + 12, py + 36, { width: 225 });
      doc.font('Helvetica').fontSize(8.5).fillColor(PALETTE.slate).text(portals[i][2] as string, px + 12, py + 50, { width: 225, lineGap: 2 });
    }

    // Bottom Quick Tip bar
    const tipY = y + 4 * 124 + 8;
    drawRoundedRect(doc, 42, tipY, 511, 64, 8, PALETTE.accentLight, PALETTE.accent, 0.8);
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#92400E')
      .text(isFr ? 'ASTUCE DE DÉMARRAGE RAPIDE POUR LES PARENTS & PROPRIÉTAIRES' : 'FAST LOGIN TIP FOR NEW OWNERS & PARENTS', 58, tipY + 12);
    doc.font('Helvetica').fontSize(8.7).fillColor(PALETTE.navy)
      .text(
        isFr
          ? 'Si un propriétaire d’école ou un parent n’a pas reçu son email d’activation, le Super Admin ou l’admin de l’école peut générer un mot de passe temporaire sécurisé en 1 clic. À la première connexion, un écran obligatoire lui demande de choisir son propre mot de passe permanent.'
          : 'If a school owner or parent has not received their activation email, the Super Admin or school admin can generate a secure one-time temporary password in a single click. On first login, a mandatory screen prompts them to choose their own permanent password.',
        58,
        tipY + 27,
        { width: 478, lineGap: 2 }
      );

    drawHeaderAndFooter(doc, 5, totalPages, platformName, supportEmail, isFr);

    // =========================================================================
    // PAGE 6 — SECURITY, ANTI-FRAUD QR VERIFICATION & COMPLIANCE
    // =========================================================================
    doc.addPage();
    y = sectionBanner(
      doc,
      isFr ? '05  •  Sécurité & Fiabilité' : '05  •  Security & Anti-Forgery Trust',
      isFr ? 'Conçu pour protéger vos données et votre réputation' : 'Built to Protect Your School’s Data & Reputation',
      isFr
        ? 'Une architecture réelle sur PostgreSQL avec traçabilité complète, contrôle d’accès granulaire et vérification publique par QR code.'
        : 'Production-grade PostgreSQL architecture with full audit trails, strict access controls, and instant public QR verification.',
      PALETTE.emerald
    );

    const secCards = isFr
      ? [
          ['Mots de Passe Hachés (scrypt)', 'Aucun mot de passe n’est stocké en clair. Chaque mot de passe temporaire révoque immédiatement les anciennes sessions actives.'],
          ['Contrôle d’Accès par Rôle (RBAC)', 'Chaque membre du personnel ne voit que les menus et actions autorisés par son poste — enseignant, économe, censeur ou directeur.'],
          ['Isolation Stricte Multi-Écoles', 'Toutes les requêtes API filtrent par identifiant d’école (school_id). Aucune école ne peut voir ou modifier les données d’une autre.'],
          ['Exports CSV Sécurisés', 'Les exports élèves, écoles et candidatures sont protégés contre l’injection de formules tableur (RFC-4180).'],
          ['Journaux d’Audit Complets', 'Connexions, modifications de notes, validations MoMo/OM, réinitialisations de mot de passe et mises à jour sont horodatés.'],
          ['Aucune Publicité dans les Portails', 'Les espaces privés des élèves, parents, enseignants et administrations restent 100 % calmes et sans publicité.'],
        ]
      : [
          ['Salted scrypt Password Hashing', 'Passwords are never stored or returned in plain text. Issuing a temporary password immediately revokes old active sessions.'],
          ['Granular Role-Based Access (RBAC)', 'Staff members only see the portals, classes, and actions granted to their exact role — teacher, bursar, VP, or principal.'],
          ['Strict Multi-Tenant Isolation', 'Every tenant query is strictly scoped by school_id on the server. No school can ever read or modify another school’s records.'],
          ['Formula-Safe CSV Backups', 'Student, school, and application CSV exports are escaped against spreadsheet formula injection so teams can open them safely.'],
          ['Immutable Audit Trails', 'Logins, mark approvals, MoMo/OM verifications, temp-password resets, and settings changes are logged with actor and timestamp.'],
          ['Ad-Free Private School Portals', 'Teacher, student, parent, and admin portals stay completely focused, professional, and free from distracting advertisements.'],
        ];

    for (let i = 0; i < secCards.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const sx = 42 + col * 262;
      const sy = y + row * 94;
      drawRoundedRect(doc, sx, sy, 249, 82, 8, PALETTE.bgSoft, PALETTE.border, 0.7);
      doc.circle(sx + 20, sy + 22, 8).fill(PALETTE.emerald);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(PALETTE.white).text('✓', sx + 16.5, sy + 18);
      doc.font('Helvetica-Bold').fontSize(10).fillColor(PALETTE.navy).text(secCards[i][0], sx + 35, sy + 16, { width: 202 });
      doc.font('Helvetica').fontSize(8.4).fillColor(PALETTE.slate).text(secCards[i][1], sx + 15, sy + 39, { width: 220, lineGap: 2 });
    }

    y += 3 * 94 + 22;

    // QR Verification Showcase Box
    drawRoundedRect(doc, 42, y, 511, 200, 12, PALETTE.navy);
    doc.rect(42, y, 10, 200).fill(PALETTE.accent);
    if (qrVerify) {
      drawRoundedRect(doc, 72, y + 36, 124, 124, 10, PALETTE.white);
      doc.image(qrVerify, 80, y + 44, { width: 108, height: 108 });
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#FDE68A').text(isFr ? 'SCANNER POUR VÉRIFIER' : 'SCAN TO VERIFY', 72, y + 168, { width: 124, align: 'center' });
    }
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#FDE68A')
      .text(isFr ? 'VÉRIFICATION OFFICIELLE ANTI-FRAUDE' : 'OFFICIAL ANTI-FORGERY VERIFICATION', 220, y + 34);
    doc.font('Helvetica-Bold').fontSize(17).fillColor(PALETTE.white)
      .text(
        isFr ? 'Bulletins & Reçus impossibles à falsifier' : 'Every Report Card & Receipt Can Be Verified in Seconds',
        220,
        52 + y,
        { width: 310 }
      );
    doc.font('Helvetica').fontSize(9.2).fillColor('#CBD5E1')
      .text(
        isFr
          ? 'Chaque bulletin publié et chaque reçu de scolarité reçoit un code unique et une empreinte cryptographique stockés dans le registre officiel.\n\nLes parents, universités, employeurs et auditeurs peuvent scanner le QR code depuis n’importe quel téléphone pour confirmer instantanément l’authenticité, la moyenne, la date d’émission et le statut (VALIDE ou RÉVOQUÉ).'
          : 'Every published report card and tuition receipt receives a unique verification code and cryptographic hash stored in the official ledger.\n\nParents, universities, employers, and auditors simply scan the QR code from any phone to confirm authenticity, grade average, issuing school, date, and live status (VALID or REVOKED).',
        220,
        y + 100,
        { width: 310, lineGap: 2.5 }
      );

    drawHeaderAndFooter(doc, 6, totalPages, platformName, supportEmail, isFr);

    // =========================================================================
    // PAGE 7 — DEVELOPER API & ECOSYSTEM INTEGRATIONS
    // =========================================================================
    doc.addPage();
    y = sectionBanner(
      doc,
      isFr ? '06  •  API Développeur & Intégrations' : '06  •  Developer API & Integrations',
      isFr ? 'Connectez votre site web, WordPress ou application mobile' : 'Connect Websites, WordPress, Mobile Apps & ERPs',
      isFr
        ? 'Une vraie API REST commerciale sécurisée par clés API scopées, webhooks signés HMAC-SHA256 et spécification OpenAPI 3.1 en direct.'
        : 'A production REST API with scoped API keys, HMAC-SHA256 signed webhooks, live usage logs, and OpenAPI 3.1 documentation.',
      PALETTE.indigo
    );

    // Endpoints table
    const endpoints = [
      ['GET', '/api/v1/schools', 'schools:read', isFr ? 'Liste des écoles actives' : 'List active partner schools'],
      ['GET', '/api/v1/schools/{slug}/structure', 'academics:read', isFr ? 'Classes, filières & matières' : 'Classes, trades, streams & subjects'],
      ['GET', '/api/v1/schools/{slug}/grading-scales', 'academics:read', isFr ? 'Barèmes & seuils de notation' : 'Bilingual grading scales & bands'],
      ['GET', '/api/v1/schools/{slug}/fee-schedule', 'fees:read', isFr ? 'Grilles tarifaires & comptes MoMo' : 'Published fees & MoMo accounts'],
      ['GET', '/api/v1/schools/{slug}/announcements', 'schools:read', isFr ? 'Annonces publiques de l’école' : 'Active public school notices'],
      ['GET', '/api/v1/schools/{slug}/past-questions', 'academics:read', isFr ? 'Catalogue d’anciens sujets' : 'Past exam papers metadata'],
      ['GET', '/api/v1/verify/receipt/{code}', 'verify:read', isFr ? 'Vérification reçu officiel' : 'Verify tuition payment receipt'],
      ['GET', '/api/v1/verify/report-card/{code}', 'verify:read', isFr ? 'Vérification bulletin officiel' : 'Verify official report card QR'],
      ['POST', '/api/v1/admissions', 'admissions:write', isFr ? 'Dépôt de candidature élève' : 'Submit student admission online'],
      ['GET', '/api/v1/account/usage', 'usage:read', isFr ? 'Quota & statut abonnement API' : 'Quota & subscription metadata'],
    ];

    drawRoundedRect(doc, 42, y, 511, 24, 5, PALETTE.navy);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.white);
    doc.text(isFr ? 'MÉTHODE' : 'METHOD', 52, y + 8, { width: 48 });
    doc.text('ENDPOINT', 105, y + 8, { width: 205 });
    doc.text('SCOPE', 312, y + 8, { width: 92 });
    doc.text(isFr ? 'UTILITÉ' : 'PURPOSE', 406, y + 8, { width: 140 });
    y += 26;

    for (let i = 0; i < endpoints.length; i++) {
      const ep = endpoints[i];
      const bg = i % 2 === 0 ? PALETTE.white : PALETTE.bgSoft;
      drawRoundedRect(doc, 42, y, 511, 27, 2, bg, '#E2E8F0', 0.4);
      const methodColor = ep[0] === 'POST' ? PALETTE.accent : PALETTE.emerald;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(methodColor).text(ep[0], 52, y + 9, { width: 48 });
      doc.font('Courier-Bold').fontSize(7.5).fillColor(PALETTE.navy).text(ep[1], 105, y + 9, { width: 205 });
      doc.font('Courier').fontSize(7.2).fillColor(PALETTE.brand).text(ep[2], 312, y + 9, { width: 92 });
      doc.font('Helvetica').fontSize(7.8).fillColor(PALETTE.slate).text(ep[3], 406, y + 9, { width: 140 });
      y += 27;
    }

    y += 18;
    const devFeatures = [
      {
        title: isFr ? 'Gestion Complète des Clés & Webhooks' : 'Full Key & Webhook Lifecycle',
        desc: isFr
          ? 'Créez, supprimez et mettez en pause vos applications. Générez, renouvelez ou révoquez vos clés API (live & test). Faites tourner vos secrets de signature HMAC-SHA256 et consultez les journaux d’appels HTTP en temps réel.'
          : 'Create, pause, and delete apps. Issue, rotate, or revoke live & test API keys. Rotate HMAC-SHA256 webhook signing secrets anytime, send signed test payloads, and inspect real per-request usage logs.',
        color: PALETTE.brand,
        bg: PALETTE.brandLight,
      },
      {
        title: isFr ? 'Déploiement Multi-Hébergeurs Prêt' : 'Deploy Anywhere You Prefer',
        desc: isFr
          ? 'Packages de production prêts pour Vercel, Netlify, serveur Node.js dédié et pont WordPress officiel (thème & extension installables en ZIP) avec PostgreSQL (Neon / Cloud).'
          : 'Ready-to-deploy production bundles built for Vercel, Netlify, dedicated Node.js servers, and our installable WordPress Theme & Plugin ZIP bridge — backed by PostgreSQL (Neon or self-hosted).',
        color: PALETTE.teal,
        bg: PALETTE.tealLight,
      },
      {
        title: isFr ? 'Spécification OpenAPI 3.1 en Direct' : 'Live OpenAPI 3.1 Specification',
        desc: `${cleanBaseUrl}/api/v1/openapi.json  —  ` + (isFr
          ? 'Importez directement le schéma JSON dans Postman, Insomnia ou votre générateur SDK pour démarrer en quelques minutes.'
          : 'Import the live JSON schema straight into Postman, Insomnia, or your SDK generator to integrate in minutes.'),
        color: PALETTE.accent,
        bg: PALETTE.accentLight,
      },
    ];

    for (const df of devFeatures) {
      drawRoundedRect(doc, 42, y, 511, 78, 8, df.bg, PALETTE.border, 0.6);
      doc.rect(42, y, 6, 78).fill(df.color);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(df.color).text(df.title, 60, y + 13, { width: 474 });
      doc.font('Helvetica').fontSize(8.8).fillColor(PALETTE.navy).text(df.desc, 60, y + 32, { width: 474, lineGap: 2.5 });
      y += 90;
    }

    drawHeaderAndFooter(doc, 7, totalPages, platformName, supportEmail, isFr);

    // =========================================================================
    // PAGE 8 — LIVE PRICING PLANS, ONBOARDING STEPS & CTA
    // =========================================================================
    doc.addPage();
    y = sectionBanner(
      doc,
      isFr ? '07  •  Tarifs & Inscription' : '07  •  Plans & Getting Started',
      isFr ? 'Formules en Direct & Mise en Route en 4 Étapes' : 'Live Subscription Plans & 4-Step School Launch',
      isFr
        ? 'Tarifs transparents directement extraits de notre base officielle. Aucun frais caché, activation rapide après vérification MoMo / Orange Money.'
        : 'Transparent pricing pulled directly from our live database. Fast onboarding with Mobile Money / Orange Money verification.',
      PALETTE.accent
    );

    if (plans.length > 0) {
      const displayPlans = plans.slice(0, 4);
      const colW = displayPlans.length === 1 ? 511 : displayPlans.length === 2 ? 248 : 162;
      const gap = displayPlans.length <= 2 ? 15 : 12;
      let px = 42;
      const cardH = 195;

      for (let i = 0; i < displayPlans.length; i++) {
        const p = displayPlans[i];
        const isPop = i === 1 || (displayPlans.length === 1);
        drawRoundedRect(
          doc,
          px,
          y,
          colW,
          cardH,
          9,
          isPop ? PALETTE.navy : PALETTE.white,
          isPop ? PALETTE.accent : PALETTE.border,
          isPop ? 1.5 : 0.7
        );
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor(isPop ? '#FDE68A' : PALETTE.brand)
          .text(cleanText(isFr ? p.name_fr || p.name_en : p.name_en), px + 12, y + 14, { width: colW - 24 });
        doc.font('Helvetica-Bold').fontSize(15).fillColor(isPop ? PALETTE.white : PALETTE.navy)
          .text(fmtMoney(p.price, p.currency), px + 12, y + 40, { width: colW - 24 });
        doc.font('Helvetica').fontSize(7.5).fillColor(isPop ? '#CBD5E1' : PALETTE.muted)
          .text(cleanText(p.billing_period, 'ANNUAL').toLowerCase(), px + 12, y + 60, { width: colW - 24 });
        doc.font('Helvetica').fontSize(7.5).fillColor(isPop ? '#E2E8F0' : PALETTE.slate)
          .text(
            `${isFr ? 'Facturation' : 'Billing'}: ${cleanText(p.billing_period, 'ANNUAL')}\n${isFr ? 'Élèves max' : 'Max learners'}: ${Number(p.max_students) > 0 ? p.max_students : isFr ? 'Illimité' : 'Unlimited'}\n${isFr ? 'Personnel max' : 'Max staff'}: ${Number(p.max_staff) > 0 ? p.max_staff : isFr ? 'Illimité' : 'Unlimited'}`,
            px + 12,
            y + 78,
            { width: colW - 24, lineGap: 2.5 }
          );

        const feats = parseJsonSafe<string[]>(p.features_json, []).slice(0, 3);
        let fy = y + 126;
        for (const ft of feats) {
          doc.font('Helvetica').fontSize(7.2).fillColor(isPop ? '#F1F5F9' : PALETTE.slate)
            .text(`✓ ${cleanText(ft).slice(0, 48)}`, px + 12, fy, { width: colW - 24 });
          fy += 18;
        }
        px += colW + gap;
      }
      y += cardH + 22;
    } else {
      drawRoundedRect(doc, 42, y, 511, 76, 8, PALETTE.bgSoft, PALETTE.border, 0.7);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(PALETTE.navy)
        .text(isFr ? 'Consultez les formules en direct en ligne' : 'View Live Plans Online', 58, y + 18);
      doc.font('Helvetica').fontSize(9).fillColor(PALETTE.slate)
        .text(`${cleanBaseUrl}/?view=pricing  •  ${supportEmail}`, 58, y + 40);
      y += 96;
    }

    // 4-step Onboarding Timeline
    doc.font('Helvetica-Bold').fontSize(13.5).fillColor(PALETTE.navy)
      .text(isFr ? 'Lancez votre école en 4 étapes simples' : 'Launch Your School in 4 Simple Steps', 42, y);
    y += 24;

    const steps = isFr
      ? [
          ['1', 'Choisissez votre formule', 'Sélectionnez le plan adapté à la taille de votre école et remplissez le formulaire en ligne.'],
          ['2', 'Payez par MoMo / OM', 'Réglez votre abonnement et déposez la référence de transaction pour vérification rapide.'],
          ['3', 'Activez votre accès', 'Recevez votre reçu officiel KRR et connectez-vous (ou utilisez un mot de passe temporaire émis par le Super Admin).'],
          ['4', 'Configurez & Enseignez', 'Activez Maternelle/Primaire/Secondaire, importez vos élèves en CSV et démarrez vos cours en direct !'],
        ]
      : [
          ['1', 'Pick Your Plan', 'Choose the subscription tier matching your school size and complete the quick online application.'],
          ['2', 'Pay via MoMo / OM', 'Send payment using MTN MoMo or Orange Money and submit your transaction reference for fast verification.'],
          ['3', 'Activate & Sign In', 'Receive your official KRR receipt and activate your owner account (or sign in with a temp password issued by Super Admin).'],
          ['4', 'Launch & Teach Live', 'Enable Nursery, Primary & Secondary, import learners via CSV, and launch your first live class!'],
        ];

    let sx = 42;
    for (const st of steps) {
      drawRoundedRect(doc, sx, y, 121, 134, 8, PALETTE.bgSoft, PALETTE.border, 0.7);
      doc.circle(sx + 60, y + 26, 15).fill(PALETTE.brand);
      doc.font('Helvetica-Bold').fontSize(12).fillColor(PALETTE.white).text(st[0], sx + 45, y + 20, { width: 30, align: 'center' });
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.navy).text(st[1], sx + 10, y + 50, { width: 101, align: 'center' });
      doc.font('Helvetica').fontSize(7.8).fillColor(PALETTE.slate).text(st[2], sx + 10, y + 76, { width: 101, align: 'center', lineGap: 2 });
      sx += 130;
    }

    y += 160;

    // Final Big CTA Card
    drawRoundedRect(doc, 42, y, 511, 162, 12, PALETTE.navy);
    doc.rect(42, y, 511, 6).fill(PALETTE.accent);
    if (qrSubscribe) {
      drawRoundedRect(doc, 64, y + 26, 110, 110, 8, PALETTE.white);
      doc.image(qrSubscribe, 71, y + 33, { width: 96, height: 96 });
    }
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#FDE68A')
      .text(isFr ? 'Passez au numérique dès aujourd’hui' : 'Bring Your School Online Today', 194, y + 28, { width: 335 });
    doc.font('Helvetica').fontSize(10).fillColor('#E2E8F0')
      .text(
        isFr
          ? 'Rejoignez une plateforme honnête, complète et conçue pour grandir avec vos élèves, vos enseignants et vos familles.'
          : 'Switch to a modern, transparent, all-in-one platform built to grow calmly alongside your learners, teachers, and families.',
        194,
        y + 58,
        { width: 335, lineGap: 2.5 }
      );
    doc.font('Helvetica-Bold').fontSize(10).fillColor(PALETTE.white)
      .text(`${isFr ? 'Site officiel' : 'Official Portal'}:  ${cleanBaseUrl}`, 194, y + 102, { width: 335 });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#CBD5E1')
      .text(`${isFr ? 'Email support' : 'Support Email'}:  ${supportEmail}`, 194, y + 120, { width: 335 });
    if (showPhone) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#CBD5E1')
        .text(`${isFr ? 'Téléphone' : 'Phone / WhatsApp'}:  ${rawPhone}`, 194, y + 137, { width: 335 });
    }

    drawHeaderAndFooter(doc, 8, totalPages, platformName, supportEmail, isFr);

    doc.end();
  });
}
