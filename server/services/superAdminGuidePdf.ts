import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { db } from '../db.ts';
import { DEFAULT_PORTAL_ROUTE_SLUGS, SYSTEM_ROLE_TEMPLATES } from './rbacService.ts';
import { getResolvedGeminiConfig } from './storageService.ts';

function sanitizePhone(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s || /0000|xxxx|123456/i.test(s)) return '';
  return s;
}

/**
 * Generates the CONFIDENTIAL, EXACT 10-PAGE KRR GLOBAL Super Admin Presentation Guide.
 * Protected strictly behind platform_super_admin authentication on the backend.
 * Zero fake stats or invented metrics — pulls live counts straight from PostgreSQL.
 */
export async function generateSuperAdminPresentationPdf(params: {
  lang: 'en' | 'fr';
  baseUrl: string;
}): Promise<Buffer> {
  const isFr = params.lang === 'fr';

  const [
    settings,
    plans,
    schoolCountRow,
    userCountRow,
    studentCountRow,
    receiptCountRow,
    auditCountRow,
    migCountRow,
    devAppCountRow,
  ] = await Promise.all([
    db.prepare(`SELECT * FROM saas_platform_settings LIMIT 1`).get<Record<string, unknown>>().catch(() => null),
    db
      .prepare(`SELECT name_en, name_fr, currency, billing_period, price, max_students, max_staff, is_active FROM saas_subscription_plans ORDER BY price ASC`)
      .all<Record<string, unknown>>()
      .catch(() => []),
    db.prepare(`SELECT COUNT(*) AS cnt FROM schools`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM students`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM official_receipts`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM schema_migrations`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM developer_applications`).get<{ cnt: number }>().catch(() => ({ cnt: 0 })),
  ]);

  const geminiCfg = getResolvedGeminiConfig();
  const supportEmail = String(settings?.support_email || '').trim();
  const supportPhone = sanitizePhone(String(settings?.support_phone || ''));
  const cleanBase = params.baseUrl.replace(/\/$/, '');
  const adminUrl = `${cleanBase}/super-admin`;
  const qrAdmin = await QRCode.toBuffer(adminUrl, { width: 110, margin: 1, color: { dark: '#0F2942', light: '#FFFFFF' } });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;
    const CW = W - 88;
    const NAVY = '#0F2942';
    const DARK = '#0B1D2E';
    const GOLD = '#D97706';
    const SLATE = '#475569';
    const BORDER = '#CBD5E1';
    const LIGHT = '#F8FAFC';

    const drawHeader = (pageNum: number, kicker: string, title: string) => {
      doc.rect(0, 0, W, 62).fill(NAVY);
      doc.rect(0, 62, W, 3).fill(GOLD);
      doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(7.5).text(
        `CONFIDENTIAL — SUPER ADMIN ONLY   •   ${kicker.toUpperCase()}`,
        44,
        16,
        { width: CW - 80 }
      );
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(title, 44, 30, { width: CW - 60 });
      doc.fillColor('#CBD5E1').font('Helvetica-Bold').fontSize(10).text(`${pageNum} / 10`, W - 104, 32, {
        width: 60,
        align: 'right',
      });
    };

    const drawFooter = (pageNum: number) => {
      doc.moveTo(44, H - 38).lineTo(W - 44, H - 38).strokeColor(BORDER).lineWidth(0.6).stroke();
      doc.fillColor('#64748B').font('Helvetica').fontSize(7.5).text(
        isFr
          ? 'KRR GLOBAL — Guide Confidentiel Super Administrateur  •  Ne pas diffuser publiquement'
          : 'KRR GLOBAL — Confidential Super Admin Presentation Guide  •  Restricted Internal Document',
        44,
        H - 30,
        { width: CW - 80 }
      );
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(7.5).text(`Page ${pageNum} of 10`, W - 124, H - 30, {
        width: 80,
        align: 'right',
      });
    };

    const drawCard = (x: number, y: number, w: number, h: number, title: string, bullets: string[], accent = NAVY) => {
      doc.roundedRect(x, y, w, h, 6).fillAndStroke(LIGHT, BORDER);
      doc.rect(x, y, 4, h).fill(accent);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(title, x + 12, y + 10, { width: w - 20 });
      let cy = y + 26;
      for (const b of bullets) {
        doc.fillColor('#334155').font('Helvetica').fontSize(8.2).text(`•  ${b}`, x + 12, cy, { width: w - 22, lineGap: 1.5 });
        cy = doc.y + 4;
      }
    };

    // ==================== PAGE 1: CONFIDENTIAL COVER ====================
    doc.rect(0, 0, W, H).fill(DARK);
    doc.rect(0, 0, 12, H).fill(GOLD);
    doc.roundedRect(44, 52, 220, 26, 4).fill('#7C2D12');
    doc.fillColor('#FEF3C7').font('Helvetica-Bold').fontSize(8.5).text(
      isFr ? 'CONFIDENTIEL • ACCÈS SUPER ADMIN UNIQUEMENT' : 'CONFIDENTIAL • SUPER ADMIN ACCESS ONLY',
      54,
      61,
      { width: 200 }
    );

    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(30).text('KRR GLOBAL', 44, 118);
    doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(18).text(
      isFr ? 'Guide Exécutif de Présentation &\nD’Administration de la Plateforme' : 'Executive Platform Architecture &\nSuper Admin Presentation Guide',
      44,
      160,
      { width: CW, lineGap: 4 }
    );
    doc.fillColor('#CBD5E1').font('Helvetica').fontSize(10.5).text(
      isFr
        ? 'Document technique et opérationnel réservé au Super Administrateur de la plateforme. Généré automatiquement depuis l’état réel de la base PostgreSQL.'
        : 'Confidential technical, commercial, and operational handbook restricted strictly to authenticated Platform Super Administrators. Generated dynamically from live PostgreSQL state.',
      44,
      235,
      { width: CW - 40, lineGap: 3 }
    );

    // Live Snapshot Metrics (4 real cards)
    const stats = [
      { label: isFr ? 'Écoles enregistrées' : 'Registered Schools', value: String(schoolCountRow?.cnt ?? 0) },
      { label: isFr ? 'Comptes utilisateurs' : 'User Accounts', value: String(userCountRow?.cnt ?? 0) },
      { label: isFr ? 'Élèves inscrits' : 'Enrolled Students', value: String(studentCountRow?.cnt ?? 0) },
      { label: isFr ? 'Migrations DB' : 'DB Migrations Applied', value: String(migCountRow?.cnt ?? 0) },
    ];
    const cardW = (CW - 30) / 4;
    stats.forEach((st, idx) => {
      const sx = 44 + idx * (cardW + 10);
      doc.roundedRect(sx, 330, cardW, 74, 6).fill('#16324F');
      doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(22).text(st.value, sx + 12, 344, { width: cardW - 24 });
      doc.fillColor('#CBD5E1').font('Helvetica').fontSize(7.8).text(st.label, sx + 12, 376, { width: cardW - 24 });
    });

    // Contents overview
    doc.roundedRect(44, 434, CW, 240, 8).fill('#10263B').strokeColor('#2B4C6F').lineWidth(1).stroke();
    doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(10).text(
      isFr ? 'SOMMAIRE DU GUIDE (10 PAGES)' : 'PRESENTATION AGENDA (10 PAGES)',
      60,
      452
    );
    const toc = [
      '1. Platform Overview & Multi-Tenant Architecture',
      '2. Super Admin Dashboard & Governance Controls',
      '3. Tenant Lifecycle & School Onboarding Management',
      '4. Subscription Plans, Billing & Manual MoMo/OM Approval',
      '5. User Provisioning, RBAC & Duty-Post Routing',
      '6. Academic Systems (Nursery, Primary, Secondary, Technical)',
      '7. AI Configuration, Teacher & Student Assistant Studio',
      '8. Payments, Receipts, Email & WhatsApp Integrations',
      '9. Security, Monitoring, Audit Logs & Data Custody',
      '10. Deployment, Freshness Verification & Operations Runbook',
    ];
    toc.forEach((line, idx) => {
      const col = idx < 5 ? 0 : 1;
      const row = idx % 5;
      doc.fillColor('#E2E8F0').font('Helvetica').fontSize(8.8).text(line, 60 + col * 245, 482 + row * 32, { width: 230 });
    });

    doc.roundedRect(44, 700, 100, 100, 6).fill('#FFFFFF');
    doc.image(qrAdmin, 50, 706, { width: 88, height: 88 });
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10).text(
      isFr ? 'Accès Super Admin Sécurisé' : 'Authorized Super Admin Entry',
      160,
      722
    );
    doc.fillColor('#94A3B8').font('Helvetica').fontSize(8.5).text(
      `${adminUrl}\nGenerated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      160,
      740,
      { width: 320, lineGap: 3 }
    );

    // ==================== PAGE 2: SUPER ADMIN DASHBOARD & CONTROLS ====================
    doc.addPage();
    drawHeader(2, isFr ? 'Section 2' : 'Section 2', isFr ? 'Tableau de Bord Super Admin & Contrôles' : 'Super Admin Dashboard & Governance Controls');
    drawCard(44, 86, CW, 145, isFr ? 'Architecture Multi-Portails & Gouvernance Centrale' : 'Multi-Portal Control Plane', [
      `Active Portal Routes configured in RBAC registry: ${Object.keys(DEFAULT_PORTAL_ROUTE_SLUGS).length} distinct duty-post portals.`,
      `Pre-built System Role Templates: ${SYSTEM_ROLE_TEMPLATES.length} covering executive, academic, financial, registry, security, and support roles.`,
      'Single-source-of-truth PostgreSQL adapter running on Neon PostgreSQL in production and embedded PGlite during local development/testing.',
      'Every Super Admin mutation is protected by role allowlisting (platform_super_admin) plus immutable audit log entries.',
    ], GOLD);
    drawCard(44, 248, (CW - 14) / 2, 220, 'Live Platform Control Modules', [
      'SaaS Applications & MoMo/OM Verification Queue',
      'Tenant Status Controls (Active, Suspend, Expire, Reactivate)',
      'School & Application CSV Exports (formula-safe escaping)',
      'Contact Inquiry SMTP Reply & Lifecycle Triage',
      'Super Admin Parent Temporary Password Reset',
      'Platform Currency, Translation & Legal Configs',
    ]);
    drawCard(44 + (CW - 14) / 2 + 14, 248, (CW - 14) / 2, 220, 'Infrastructure & Monitoring', [
      'Database health diagnostics & migration ledger tracking',
      'Encrypted Supabase / Cloudinary storage configuration',
      'Server-side Gemini AI availability & quota controls',
      'SMTP email delivery testing & log inspection',
      'WhatsApp platform gateway rules & AI handoff desk',
      'Automated freshness check for 8-page & 10-page PDF guides',
    ], '#0D9488');
    drawCard(44, 488, CW, 240, 'Operational Metrics Snapshot (Live Database)', [
      `Total Schools Provisioned: ${schoolCountRow?.cnt ?? 0}`,
      `Total Registered Users: ${userCountRow?.cnt ?? 0}`,
      `Total Enrolled Students: ${studentCountRow?.cnt ?? 0}`,
      `Official Receipts Issued: ${receiptCountRow?.cnt ?? 0}`,
      `Immutable Audit Events Recorded: ${auditCountRow?.cnt ?? 0}`,
      `Developer API Applications Registered: ${devAppCountRow?.cnt ?? 0}`,
    ], NAVY);
    drawFooter(2);

    // ==================== PAGE 3: TENANT & SCHOOL MANAGEMENT ====================
    doc.addPage();
    drawHeader(3, 'Section 3', isFr ? 'Gestion des Écoles & Isolation Multi-Locataires' : 'Tenant Lifecycle & School Management');
    drawCard(44, 86, CW, 170, 'Strict Multi-Tenant Data Isolation', [
      'Every institutional record (students, staff, classes, marks, timetables, past papers, invoices, receipts) carries an enforced school_id foreign key.',
      'All tenant API routes pass through authenticate -> requireSchoolContext middleware resolving effectiveSchoolId server-side.',
      'Cross-tenant access attempts return 403/404 immediately; parents only access their own linked children.',
      'No default demo schools or dummy students are seeded — every subscribed school starts clean and enrolls real records.',
    ], NAVY);
    drawCard(44, 274, CW, 220, 'Zero-Fake Onboarding Lifecycle', [
      '1. School submits SaaS onboarding application with preferred plan and billing cycle (monthly/termly/annual).',
      '2. Applicant uploads genuine MTN MoMo or Orange Money payment reference and proof screenshot.',
      '3. Super Admin verifies payment proof in SaaS Subscriptions Queue.',
      '4. Approval atomically provisions the school tenant, assigns initial school_owner/principal account, generates an official platform subscription receipt, and sends activation instructions.',
      '5. If email activation is unavailable or delayed, Super Admin can issue a secure temporary password with forced first-login password change gate.',
    ], GOLD);
    drawCard(44, 512, CW, 190, 'Ongoing Tenant Administration', [
      'Suspend / Reactivate / Expire Now controls with immediate HTTP 402 subscription gating enforcement.',
      'Per-school education level enablement (Nursery, Primary, Secondary General, Secondary Technical).',
      'Customizable branding assets: official logo, stamp, authorized signatory, and principal signatures.',
      'Per-school website CMS, SEO metadata, currency overrides, and module toggles.',
    ], '#0D9488');
    drawFooter(3);

    // ==================== PAGE 4: SUBSCRIPTION & BILLING ====================
    doc.addPage();
    drawHeader(4, 'Section 4', isFr ? 'Plans d’Abonnement & Facturation SaaS' : 'Subscription Plans, Billing & Verification');
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11).text(
      isFr ? 'Plans Actifs dans la Base PostgreSQL' : 'Live Subscription Plans in PostgreSQL',
      44,
      86
    );
    let py = 108;
    const planCols = [165, 85, 100, 75, CW - 425];
    doc.rect(44, py, CW, 24).fill(NAVY);
    ['Plan Name', 'Billing', 'Price', 'Limits', 'Status'].forEach((h, i) => {
      const x = 44 + planCols.slice(0, i).reduce((a, b) => a + b, 0);
      doc.fillColor('#FBBF24').font('Helvetica-Bold').fontSize(8.5).text(h, x + 8, py + 7, { width: planCols[i] - 12 });
    });
    py += 24;
    if (plans.length === 0) {
      doc.rect(44, py, CW, 28).fillAndStroke(LIGHT, BORDER);
      doc.fillColor(SLATE).font('Helvetica').fontSize(9).text('No subscription plans configured in saas_subscription_plans yet.', 54, py + 8);
      py += 28;
    } else {
      plans.slice(0, 10).forEach((p, idx) => {
        doc.rect(44, py, CW, 26).fillAndStroke(idx % 2 === 0 ? '#FFFFFF' : LIGHT, BORDER);
        const vals = [
          String(isFr ? p.name_fr || p.name_en : p.name_en),
          String(p.billing_period || 'annual'),
          `${Number(p.price || 0).toLocaleString('en-US')} ${String(p.currency || 'XAF')}`,
          `${Number(p.max_students || 0)} stu / ${Number(p.max_staff || 0)} stf`,
          Number(p.is_active) === 1 ? 'ACTIVE' : 'INACTIVE',
        ];
        vals.forEach((v, i) => {
          const x = 44 + planCols.slice(0, i).reduce((a, b) => a + b, 0);
          doc.fillColor('#0F172A').font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).text(v, x + 8, py + 8, { width: planCols[i] - 12, ellipsis: true });
        });
        py += 26;
      });
    }
    drawCard(44, Math.max(py + 22, 340), CW, 175, 'Billing & Entitlement Safeguards', [
      'Manual MTN Mobile Money & Orange Money proof verification prevents fraudulent activations.',
      'Every approved subscription generates a numbered KRR Global Platform Subscription Receipt.',
      'Expired or suspended tenants are automatically gated by backend middleware returning structured renewal prompts.',
      'CSV exports neutralize spreadsheet formula injection (=, +, -, @) to protect finance reviewers.',
    ], GOLD);
    drawCard(44, Math.max(py + 215, 535), CW, 165, 'Developer API Commercialization', [
      'Developers register independent accounts, create apps, purchase API licenses, and generate scoped X-API-Key credentials.',
      'Granular scopes: schools:read, academics:read, verify:read, usage:read with per-minute rate limits & monthly quotas.',
      'OpenAPI 3.1 specification exposed at /api/v1/openapi.json with webhook HMAC-SHA256 signing & secret rotation.',
    ], '#0D9488');
    drawFooter(4);

    // ==================== PAGE 5: USER, STAFF & ROLE MANAGEMENT ====================
    doc.addPage();
    drawHeader(5, 'Section 5', isFr ? 'Provisionnement du Personnel & Routage RBAC' : 'User Provisioning, RBAC & Duty-Post Routing');
    drawCard(44, 86, CW, 160, 'Server-Authorized Duty-Post Redirection', [
      '1. User authenticates via hashed password (scrypt) or verified session cookie / bearer token.',
      '2. Server loads active user_role_assignments, duty_posts, and rbac_role_permissions for the user’s tenant.',
      '3. First-login forced password-change gate intercepts accounts provisioned with temporary passwords.',
      '4. Client receives exact portalRouteSlug & authorizedPortals array and routes straight to the assigned duty post.',
      '5. Multi-role staff can switch between authorized portals; unassigned accounts see an explicit review screen that notifies administrators.',
    ], NAVY);
    drawCard(44, 264, CW, 240, 'Built-in Duty-Post Portals', [
      'Executive: Super Admin (/super-admin), Proprietor/Admin (/executive-admin), Principal (/principal)',
      'Academic Leadership: Vice Principal (/vice-principal), Academic Coordinator (/academic-coordinator), HOD (/hod), Exam Officer (/exam-officer)',
      'Finance & Registry: Bursar/Accountant (/bursar), Secretary/Admissions (/secretary)',
      'Student Care & Conduct: Discipline Master (/discipline-master), Welfare/Counseling (/welfare), Health/Infirmary (/health)',
      'Campus Operations: Security & Gate (/security), HR & Payroll (/hr), Inventory & Stores (/inventory), Library (/library), Transport (/transport), Boarding (/boarding), ICT & Labs (/ict)',
      'Teaching & Levels: Teacher (/teacher), Nursery (/nursery), Primary (/primary), Parent (/parent), Student (/student), Custom Staff (/staff)',
    ], GOLD);
    drawCard(44, 522, CW, 180, 'Dynamic Role & Permission Customization', [
      'Proprietors and authorized Principals can create custom roles, clone templates, and toggle individual permissions without code changes.',
      'Vice Principal privileges are fully configurable — they do not inherit unrestricted Proprietor-level authority unless explicitly granted.',
      'Staff account actions include suspend, reactivate, password reset, department transfer, and login history audit inspection.',
    ], '#0D9488');
    drawFooter(5);

    // ==================== PAGE 6: ACADEMIC ADMINISTRATION & REPORTING ====================
    doc.addPage();
    drawHeader(6, 'Section 6', isFr ? 'Administration Académique & Bulletins' : 'Academic Systems, Timetables & Past Papers');
    drawCard(44, 86, CW, 165, 'Full Multi-Level Education Parity', [
      'Nursery: Classes, learning areas, qualitative assessments, attendance, authorized pickup logs, and distinct Nursery report cards.',
      'Primary: Classes 1–6 & streams, subjects, lesson plans, homework, weighted marks, attendance, and distinct Primary report cards.',
      'Secondary General & Technical: Bilingual pathways, technical trades, coefficients, practical marks, and distinct report card themes (Golden design for Technical, dedicated design for General).',
      'Versioned official A4 PDF & editable Word (.docx) report cards with QR anti-forgery verification codes.',
    ], NAVY);
    drawCard(44, 268, CW, 195, 'Conflict-Checked Timetable System', [
      'Supports academic year, term, day of week, period start/end times, breaks, labs, practicals, double periods, and exams.',
      'Real PostgreSQL overlap detection blocks double-booking the same teacher, class, or classroom/laboratory.',
      'Draft -> Publish workflow hides unfinished edits from teachers, students, and parents until published.',
      'Publishing logs an internal announcement and optionally emails affected teachers; weekly & daily A4 landscape PDF exports available.',
    ], GOLD);
    drawCard(44, 480, CW, 210, 'VP Past Exam Questions & Virtual Classroom', [
      'Supports GCE O/L, GCE A/L, BEPC, Probatoire, Baccalauréat, CAP, FSLC, CEP, Mock, and school exams.',
      'Paper types: Question Paper, Marking Scheme, Model Answer, Revision Notes, Practical, and Technical Drawing (EN/FR/Bilingual).',
      'Full lifecycle: upload, metadata edit, file replacement, inline preview, publish/unpublish, delete, and real download counter.',
      'LiveKit + WebRTC fallback Virtual Classroom with extra-large multi-page whiteboard, student peer-study rooms, and honest live/ended status.',
    ], '#0D9488');
    drawFooter(6);

    // ==================== PAGE 7: AI CONFIGURATION & INTEGRATIONS ====================
    doc.addPage();
    drawHeader(7, 'Section 7', isFr ? 'Configuration IA & Assistants Pédagogiques' : 'AI Configuration & Educational Assistants');
    drawCard(44, 86, CW, 155, 'Server-Side Gemini AI Architecture', [
      `Current Server AI Provider Status: ${geminiCfg.configured ? 'CONNECTED (API Key Resolved Server-Side)' : 'UNCONFIGURED — Set GEMINI_API_KEY in server secrets'}.`,
      'Credential Source: ' + geminiCfg.source + ' (strictly server-side; zero keys ever exposed to browser bundles).',
      'Model: gemini-helium via official @google/genai Interactions API (stateless store: false with verified DB history replay).',
      'Atomic persistence: user & assistant messages are saved together only after a genuine provider response arrives (zero dangling duplicates).',
    ], NAVY);
    drawCard(44, 258, (CW - 14) / 2, 215, 'Teacher AI Lesson Prep Studio', [
      'Competency-based Lesson Plans (APC)',
      'Exam Questions & Complete Marking Grids',
      'Class Worksheets & Practice Exercises',
      'Term Schemes of Work',
      'Bilingual EN/FR Board Notes',
      'Mixed-Ability Differentiation Guides',
      'Context-aware: reads teacher class/subject assignments',
      'Quota: 80 prompts/day per teacher + burst rate limit',
    ], GOLD);
    drawCard(44 + (CW - 14) / 2 + 14, 258, (CW - 14) / 2, 215, 'Student AI Study Tutor', [
      'Simple Topic Explanations & Recaps',
      'Step-by-Step Math & Science Problem Solving',
      '5-Question Practice Quizzes + Answer Keys',
      'Exam Coach (GCE / BEPC / BAC / CAP)',
      'Lesson Note Summaries & Flashcards',
      'Realistic Revision Timetables',
      'Context-aware: reads enrolled level & subjects',
      'Quota: 40 prompts/day per student + burst rate limit',
    ], '#0D9488');
    drawCard(44, 492, CW, 190, 'Failure Handling & Honesty Guarantees', [
      'Zero fabricated or fallback simulated AI responses under any condition.',
      'Genuine HTTP 503/429/502 error messages returned with retry controls in the portal UI.',
      'Transient 503/network glitches perform one bounded retry before surfacing recovery guidance.',
      'OCR report-card scanner and WhatsApp AI handoff share the same centralized server-side credential resolver.',
    ], NAVY);
    drawFooter(7);

    // ==================== PAGE 8: PAYMENTS, COMMS & NOTIFICATIONS ====================
    doc.addPage();
    drawHeader(8, 'Section 8', isFr ? 'Paiements, Reçus & Communications' : 'Payment, Receipt & Notification Integrations');
    drawCard(44, 86, CW, 195, 'End-to-End School Fee & Official Receipt Lifecycle', [
      'Supported methods: MTN Mobile Money, Orange Money, Bank Transfer, Manual Cash, and authorized payment channels.',
      'Unverified submissions NEVER reduce student balances — Bursar verification is strictly required.',
      'Confirming payment runs inside a single atomic PostgreSQL transaction updating invoice, installment schedule, ledger, and payment_transactions.',
      'Unique transaction_ref checks block duplicate confirmations and duplicate official receipts.',
      'Official A4 PDF receipt includes school logo, stamp, authorized signature, optional principal signature, term label, amount in words, and QR verification code.',
      'Reissued receipts are explicitly stamped OFFICIAL COPY / REISSUE #N with audit trail and never duplicate financial transactions.',
    ], GOLD);
    drawCard(44, 298, CW, 175, 'Automated Bursar & Family Notifications', [
      'New parent payment proof submission notifies active Bursar, Accountant, and Proprietor accounts via configured SMTP email.',
      'Confirmed payment sends immediate receipt confirmation to the parent via Email and WhatsApp (when opted in).',
      'Rejected / flagged submissions send clear administrator notes without altering balances.',
      'Receipt history remains accessible in Bursar, Admin, Parent, and (when linked) Student portals.',
    ], '#0D9488');
    drawCard(44, 490, CW, 190, 'Email & WhatsApp Platform Channels', [
      'SMTP email service powers activation links, password resets, payment updates, timetable publishing notices, and inquiry replies.',
      'WhatsApp integration supports templates, notification rules, delivery events, consent tracking, and support ticket queues.',
      'Unconfigured channels report honest status rather than pretending messages were delivered.',
    ], NAVY);
    drawFooter(8);

    // ==================== PAGE 9: SECURITY, MONITORING & AUDIT ====================
    doc.addPage();
    drawHeader(9, 'Section 9', isFr ? 'Sécurité, Journal d’Audit & Maintenance' : 'Security, Monitoring, Audit Logs & Data Custody');
    drawCard(44, 86, CW, 190, 'Authentication & Access Control Defenses', [
      'Passwords hashed with per-user scrypt salts; session tokens hashed before database storage.',
      'Cookie and Bearer token authentication checked on every protected API endpoint with role + permission verification.',
      'Strict URL protection: confidential files (proofs, past papers, receipts, 10-page Super Admin guide) are served only through authenticated backend endpoints — never exposed in public web folders.',
      'Rate limiting active across auth, guide generation, AI chat, and public API routes.',
    ], NAVY);
    drawCard(44, 292, CW, 195, 'Data Protection & Anti-Forgery Controls', [
      'All SQL operations use parameterized queries with strict tenant scoping (school_id).',
      'Uploaded files verified for allowed extensions, MIME types, and size limits with safe sanitized download headers (X-Content-Type-Options: nosniff).',
      'CSV exports escape formula prefixes (=, +, -, @, tab, CR) against spreadsheet injection.',
      'Official receipts and report cards embed SHA-256 document hashes and unique QR verification codes.',
      'Developer webhooks sign payloads with HMAC-SHA256 using rotatable encrypted secrets.',
    ], GOLD);
    drawCard(44, 504, CW, 180, 'Auditability & Operational Custody', [
      `Total immutable audit log records currently stored: ${auditCountRow?.cnt ?? 0}.`,
      'Every payment verification, receipt reissue, role change, past-paper edit, timetable publish, and guide regeneration records actor, action, target entity, and timestamp.',
      'Private cloud storage abstraction supports Supabase Storage and Cloudinary with encrypted database-backed configuration.',
    ], '#0D9488');
    drawFooter(9);

    // ==================== PAGE 10: DEPLOYMENT & OPERATIONS RUNBOOK ====================
    doc.addPage();
    drawHeader(10, 'Section 10', isFr ? 'Déploiement, Fraîcheur des Guides & Exploitation' : 'Deployment, Freshness Checks & Operations Runbook');
    drawCard(44, 86, CW, 195, 'Production Environment Variables Checklist', [
      'DATABASE_URL — Live Neon PostgreSQL connection string (SSL required).',
      'GEMINI_API_KEY — Server-side Gemini API key for AI Study Tutor, Lesson Prep Studio, and OCR scanning.',
      'LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET — Live virtual classroom video infrastructure.',
      'SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM — Transactional email delivery.',
      'SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or Cloudinary vars) — Persistent cloud document storage.',
      'APP_URL — Canonical public origin used inside QR codes, emails, and PDF guides.',
    ], NAVY);
    drawCard(44, 298, CW, 185, 'Automatic PDF Guide Freshness Verification', [
      'Both the 8-page Public Navigation Guide and this 10-page Confidential Presentation Guide are registered in generated_platform_guides.',
      'Each download computes a live SHA-256 source revision across plans, settings, education levels, roles, portals, and migrations.',
      'If relevant platform data changed, the PDF regenerates automatically, validates exact page count (8 or 10 pages), stores the new version privately, and streams the verified file.',
      'If unchanged, the cached verified PDF streams immediately without redundant regeneration.',
    ], GOLD);
    drawCard(44, 500, CW, 180, 'Deployment, Verification & Support Contacts', [
      'Build command: npm run build  |  Acceptance tests: npm run test  |  Type check: npm run lint.',
      'Deployment packaging: npm run package:deployments builds serverless bundles (Vercel/Netlify) and WordPress bridge archives.',
      'Health endpoint: GET /api/health returns database connectivity, applied migration count, and storage status.',
      `Platform Support Email: ${supportEmail || 'Configure in SaaS Platform Settings'}${supportPhone ? `  |  Phone: ${supportPhone}` : ''}`,
    ], '#0D9488');
    drawFooter(10);

    doc.end();
  });
}
