import assert from 'assert';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

async function runAcceptanceSuite() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'krr-global-test-'));
  const origCwd = process.cwd();
  process.chdir(tempRoot);

  const { db, getDatabaseAdapter, initializeDatabase, resetDatabaseAdapterForTesting } = await import(
    path.join(origCwd, 'server/db.ts')
  );
  const { createExpressApp } = await import(path.join(origCwd, 'server/app.ts'));
  const { migrateSqliteToPostgres } = await import(path.join(origCwd, 'server/services/migrationService.ts'));
  const { hashToken } = await import(path.join(origCwd, 'server/security.ts'));
  const { getDefaultPublicPagesForSchool } = await import(path.join(origCwd, 'server/routes/academicAndConfig.ts'));

  await initializeDatabase();

  const app = createExpressApp();

  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api`;

  async function req(url: string, opts: RequestInit = {}) {
    const r = await fetch(`${base}${url}`, opts);
    const text = await r.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // binary/csv
    }
    return { status: r.status, json, text, headers: r.headers };
  }

  try {
    // 0. Enforce exact 6-email Super Admin allowlist
    for (const badEmail of ['superadmin@krrglobal.test', 'kreboy603@gmail.com']) {
      const deniedSetup = await req('/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Unauthorized Claim',
          email: badEmail,
          phone: '+237670000001',
          password: 'SuperPassword123!',
        }),
      });
      assert.strictEqual(deniedSetup.status, 403, `Unauthorized Super Admin email ${badEmail} must be rejected with 403`);
    }

    const setupRes = await req('/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Platform Super Admin',
        email: 'madeccco@gmail.com',
        phone: '+237670000000',
        password: 'SuperPassword123!',
      }),
    });
    assert.strictEqual(setupRes.status, 201, 'Authorized initial Super Admin setup failed');
    const superToken = String(setupRes.json.token);

    // Unauthenticated /auth/setup must be locked even for another allowlisted email once claimed
    const lockedSecondClaim = await req('/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Second Claim Without Auth',
        email: 'archinova360@gmail.com',
        phone: '+237670000002',
        password: 'SuperPassword123!',
      }),
    });
    assert.strictEqual(lockedSecondClaim.status, 403, 'Unauthenticated /auth/setup must lock after first authorized claim');

    // Authenticated Super Admin provisioning must reject non-allowlisted emails and permit allowlisted ones
    const badGrant = await req('/saas/super-admins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        fullName: 'Non Allowlisted Admin',
        email: 'hacker@test.com',
        phone: '+237670000003',
        password: 'SuperPassword123!',
      }),
    });
    assert.strictEqual(badGrant.status, 403, 'Non-allowlisted email must be rejected on POST /api/saas/super-admins');

    const goodGrant = await req('/saas/super-admins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        fullName: 'Second Authorized Admin',
        email: 'kreboya603@gmail.com',
        phone: '+237670000004',
        password: 'SuperPassword123!',
      }),
    });
    assert.strictEqual(goodGrant.status, 201, 'Allowlisted email kreboya603@gmail.com must succeed on POST /api/saas/super-admins');

    // Verify uninitialized platform blocks non-Super-Admin access with 403 PORTAL_NOT_INITIALIZED
    const blockedBeforeInit = await req('/auth/register-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolId: 1,
        fullName: 'Early Parent',
        email: 'early.parent@test.com',
        phone: '+237670000099',
        password: 'Password123!',
      }),
    });
    assert.strictEqual(blockedBeforeInit.status, 403, 'Uninitialized platform must block non-Super-Admin registration');
    assert.strictEqual(blockedBeforeInit.json.code, 'PORTAL_NOT_INITIALIZED');

    // Initialize platform as Super Admin so institutional portals open for Sections 1–59
    const initRes = await req('/saas/initialize-platform', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(initRes.status, 200, `Platform initialization failed: ${initRes.text}`);
    assert.strictEqual(initRes.json.platformInitialized, true);

    const blockedPubReg = await req('/auth/register-school', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolName: 'Unapproved Bypass School',
        ownerName: 'Hack Owner',
        ownerEmail: 'bypass@hack.test',
        password: 'Password123!',
      }),
    });
    assert.strictEqual(
      blockedPubReg.status,
      403,
      'Unauthenticated POST /auth/register-school must be blocked; schools require Super Admin payment verification'
    );

    // 1. Register School A & School B via authenticated Super Admin provisioning
    const sA = await req('/auth/register-school', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        schoolName: 'Horizon Bilingual College',
        country: 'CM',
        currency: 'XAF',
        city: 'Douala',
        ownerName: 'Principal Alice',
        ownerEmail: 'alice@horizon.test',
        ownerPhone: '+237670000001',
        password: 'Password123!',
      }),
    });
    assert.strictEqual(sA.status, 201, 'School A registration failed');
    const tokenA = String(sA.json.token);

    const sB = await req('/auth/register-school', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        schoolName: 'Apex Lycee',
        country: 'CM',
        currency: 'XAF',
        city: 'Yaounde',
        ownerName: 'Principal Bob',
        ownerEmail: 'bob@apex.test',
        ownerPhone: '+237670000002',
        password: 'Password123!',
      }),
    });
    assert.strictEqual(sB.status, 201, 'School B registration failed');
    const tokenB = String(sB.json.token);
    const schoolAId = (sA.json.school as { id: number }).id;

    // 1b. Verify newly registered schools start completely clean (zero auto-seeded students, classes, subjects, or fake fees)
    const initialStructA = await req('/school/academic-structure', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(initialStructA.status, 200);
    const initialClassesA = (initialStructA.json.classes || []) as Array<{ name: string }>;
    assert.strictEqual(initialClassesA.length, 0, 'New school must start with 0 auto-seeded classes');
    const initialCfgA = await req('/school/academics-config', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(initialCfgA.status, 200);
    assert.strictEqual(((initialCfgA.json.subjects || []) as unknown[]).length, 0, 'New school must start with 0 auto-seeded subjects');
    assert.strictEqual(((initialCfgA.json.feeStructures || []) as unknown[]).length, 0, 'New school must start with 0 auto-seeded fee structures');
    const initialPoliciesA = await req('/installments/policies', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(initialPoliciesA.status, 200);
    assert.strictEqual(((initialPoliciesA.json.policies || []) as unknown[]).length, 0, 'New school must start with 0 auto-seeded installment policies');

    // Explicitly seed School A & School B test fixtures via real server helpers / APIs for subsequent end-to-end test scenarios
    const { ensureCompleteCameroonClassesForSchool } = await import(
      path.join(origCwd, 'server/services/feeSnapshotService.ts')
    );
    const schoolBId = (sB.json.school as { id: number }).id;
    const yearA = (await db.prepare(`SELECT id FROM academic_years WHERE school_id = ? LIMIT 1`).get(schoolAId)) as { id: number };
    const yearB = (await db.prepare(`SELECT id FROM academic_years WHERE school_id = ? LIMIT 1`).get(schoolBId)) as { id: number };
    await ensureCompleteCameroonClassesForSchool(schoolAId, yearA.id);
    await ensureCompleteCameroonClassesForSchool(schoolBId, yearB.id);

    const fixtureSubjects = [
      ['Mathematics', 'MATH', 4.0],
      ['English Language', 'ENG', 3.0],
      ['French Language', 'FR', 3.0],
      ['Sciences / Physics & Chemistry', 'SCI', 3.0],
      ['History & Civics', 'HIST', 2.0],
      ['Computer Science / ICT', 'ICT', 2.0],
    ] as const;
    for (const [name, code, coef] of fixtureSubjects) {
      await db
        .prepare(`INSERT INTO subjects (school_id, name, code, coefficient) VALUES (?, ?, ?, ?)`)
        .run(schoolAId, name, code, coef);
    }
    await db
      .prepare(
        `INSERT INTO fee_structures (school_id, academic_year_id, class_id, category, title, amount, currency, due_date, is_mandatory)
         VALUES (?, ?, NULL, 'REGISTRATION', 'Annual Registration & Enrollment Fee', 25000, 'XAF', '2026-09-15', 1),
                (?, ?, NULL, 'TUITION', 'Annual Tuition Fee', 150000, 'XAF', '2027-03-31', 1)`
      )
      .run(schoolAId, yearA.id, schoolAId, yearA.id);
    await db
      .prepare(
        `INSERT INTO installment_policies (
          school_id, academic_year_id, name, min_initial_payment_pct, num_installments,
          min_installment_amount, max_period_days, grace_days, allow_custom_dates, is_active
        ) VALUES (?, ?, 'Standard 3-Tranche School Fee Plan', 30, 3, 15000, 210, 5, 1, 1)`
      )
      .run(schoolAId, yearA.id);

    // 2. Configure School A MTN MoMo
    const momoRes = await req('/school/payment-accounts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        method: 'MTN_MOMO',
        accountHolderName: 'Horizon Bilingual College',
        phoneNumber: '+237677112233',
        instructions: 'Send exact fee amount.',
        isActive: true,
      }),
    });
    assert.strictEqual(momoRes.status, 200);

    // Create a Teacher in School A to test RBAC payment confirmation block
    const teacherRes = await req('/school/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        fullName: 'Teacher Marc',
        email: 'marc@horizon.test',
        role: 'teacher',
        password: 'Password123!',
      }),
    });
    assert.strictEqual(teacherRes.status, 201);
    const teacherLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'marc@horizon.test', password: 'Password123!' }),
    });
    const teacherToken = String(teacherLogin.json.token);

    // 3. Register Parent under School A
    const pReg = await req('/auth/register-parent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schoolId: schoolAId,
        fullName: 'Parent Jean',
        email: 'jean@parent.test',
        phone: '+237690112233',
        password: 'Password123!',
      }),
    });
    assert.strictEqual(pReg.status, 201);
    const parentToken = String(pReg.json.token);

    // 4. Save draft then submit child admission
    const draft = await req('/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken}` },
      body: JSON.stringify({ studentFullName: 'Clara Jean', submitNow: false }),
    });
    assert.strictEqual(draft.status, 201);
    assert.strictEqual(draft.json.status, 'DRAFT');

    const admId = Number(draft.json.id);
    const subAdm = await req(`/admissions/${admId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken}` },
      body: JSON.stringify({ submitNow: true }),
    });
    assert.strictEqual(subAdm.json.status, 'SUBMITTED');

    // Approve admission
    const cfg = await req('/school/academics-config', { headers: { Authorization: `Bearer ${tokenA}` } });
    const firstClassId = (cfg.json.classes as Array<{ id: number }>)[0].id;
    const approve = await req(`/admissions/${admId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ action: 'APPROVE', assignedClassId: firstClassId }),
    });
    assert.strictEqual(approve.status, 200);
    const studentId = Number(approve.json.studentId);

    // Cross-tenant isolation check
    const crossTenant = await req(`/students/${studentId}/academics`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(crossTenant.status, 404, 'Cross-tenant access must be isolated');

    // Activate installment plan on first invoice
    const invRes = await req('/invoices', { headers: { Authorization: `Bearer ${parentToken}` } });
    const invoices = invRes.json.invoices as Array<{ id: number; total_amount: number }>;
    assert(invoices.length > 0, 'Invoices should be auto-generated on enrollment');
    const invoiceId = invoices[0].id;

    const polRes = await req('/installments/policies', { headers: { Authorization: `Bearer ${parentToken}` } });
    const policies = polRes.json.policies as Array<{ id: number }>;
    const planRes = await req('/installments/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken}` },
      body: JSON.stringify({ invoiceId, policyId: policies[0].id }),
    });
    assert.strictEqual(planRes.status, 201);

    // 5. Reject disguised fake PDF upload (magic byte check)
    const badForm = new FormData();
    badForm.append('studentId', String(studentId));
    badForm.append('invoiceId', String(invoiceId));
    badForm.append('paymentMethod', 'MTN_MOMO');
    badForm.append('amountSubmitted', '15000');
    badForm.append('senderNumber', '+237677009900');
    badForm.append('transactionRef', 'TX-FAKE-FILE');
    badForm.append('transactionDate', '2026-12-09');
    badForm.append('proof', new Blob(['NOT_A_REAL_PDF'], { type: 'application/pdf' }), 'fake.pdf');
    const badUpload = await fetch(`${base}/payments/submissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${parentToken}` },
      body: badForm,
    });
    assert.strictEqual(badUpload.status, 400, 'Disguised file upload must be rejected');

    // 6. Valid PNG payment proof upload -> PENDING_ADMINISTRATOR_VERIFICATION
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const goodForm = new FormData();
    goodForm.append('studentId', String(studentId));
    goodForm.append('invoiceId', String(invoiceId));
    goodForm.append('paymentMethod', 'MTN_MOMO');
    goodForm.append('amountSubmitted', '15000');
    goodForm.append('senderNumber', '+237677009900');
    goodForm.append('transactionRef', 'MP261209.TEST.001');
    goodForm.append('transactionDate', '2026-12-09');
    goodForm.append('proof', new Blob([validPng], { type: 'image/png' }), 'momo.png');
    const goodUpload = await fetch(`${base}/payments/submissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${parentToken}` },
      body: goodForm,
    });
    assert.strictEqual(goodUpload.status, 201);
    const subJson = (await goodUpload.json()) as { id: number; status: string };
    assert.strictEqual(subJson.status, 'PENDING_ADMINISTRATOR_VERIFICATION');

    // Verify pending submission did NOT increase confirmed revenue or reduce outstanding balance
    const dashBefore = await req('/finance/dashboard', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(
      (dashBefore.json.revenue as { total_confirmed_revenue: number }).total_confirmed_revenue,
      0,
      'Pending submission must NOT increase confirmed revenue'
    );
    const invBefore = await req('/invoices', { headers: { Authorization: `Bearer ${parentToken}` } });
    assert.strictEqual(
      (invBefore.json.summary as { confirmedPaid: number }).confirmedPaid,
      0,
      'Pending submission must NOT increase confirmed paid'
    );
    const recBefore = await req('/receipts', { headers: { Authorization: `Bearer ${parentToken}` } });
    assert.strictEqual((recBefore.json.receipts as unknown[]).length, 0, 'No receipt before confirmation');

    // 7. Teacher RBAC must NOT confirm payments
    const teacherAttempt = await req(`/payments/submissions/${subJson.id}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ action: 'CONFIRM' }),
    });
    assert.strictEqual(teacherAttempt.status, 403, 'Teacher must be blocked from confirming payment');

    // 8. Authorized Administrator confirms payment -> Ledger + Immediate PDF Receipt + QR verification
    const confirmRes = await req(`/payments/submissions/${subJson.id}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ action: 'CONFIRM' }),
    });
    assert.strictEqual(confirmRes.status, 200);
    const verificationCode = String(confirmRes.json.verificationCode);
    const receiptId = Number(confirmRes.json.receiptId);

    // Check confirmed revenue updated & receipt PDF immediately downloadable
    const dashAfter = await req('/finance/dashboard', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(
      (dashAfter.json.revenue as { total_confirmed_revenue: number }).total_confirmed_revenue,
      15000,
      'Confirmed revenue must equal 15000'
    );
    const pdfResp = await fetch(`${base}/receipts/${receiptId}/pdf`, {
      headers: { Authorization: `Bearer ${parentToken}` },
    });
    assert.strictEqual(pdfResp.status, 200);
    assert.strictEqual(pdfResp.headers.get('content-type'), 'application/pdf');

    // Check duplicate transaction reference rejection
    const dupForm = new FormData();
    dupForm.append('studentId', String(studentId));
    dupForm.append('invoiceId', String(invoiceId));
    dupForm.append('paymentMethod', 'MTN_MOMO');
    dupForm.append('amountSubmitted', '15000');
    dupForm.append('senderNumber', '+237677009900');
    dupForm.append('transactionRef', 'MP261209.TEST.001');
    dupForm.append('transactionDate', '2026-12-09');
    dupForm.append('proof', new Blob([validPng], { type: 'image/png' }), 'momo2.png');
    const dupUpload = await fetch(`${base}/payments/submissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${parentToken}` },
      body: dupForm,
    });
    assert.strictEqual(dupUpload.status, 409, 'Duplicate confirmed transaction ref must be blocked');

    // Check rejected submission generates NO paid receipt
    const rejForm = new FormData();
    rejForm.append('studentId', String(studentId));
    rejForm.append('invoiceId', String(invoiceId));
    rejForm.append('paymentMethod', 'MTN_MOMO');
    rejForm.append('amountSubmitted', '5000');
    rejForm.append('senderNumber', '+237677009900');
    rejForm.append('transactionRef', 'MP261209.TEST.REJ');
    rejForm.append('transactionDate', '2026-12-09');
    rejForm.append('proof', new Blob([validPng], { type: 'image/png' }), 'momo3.png');
    const rejSub = await fetch(`${base}/payments/submissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${parentToken}` },
      body: rejForm,
    });
    const rejSubJson = (await rejSub.json()) as { id: number };
    const rejAction = await req(`/payments/submissions/${rejSubJson.id}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ action: 'REJECT', reasonOrNote: 'No funds received in MoMo ledger' }),
    });
    assert.strictEqual(rejAction.status, 200);
    const recAfterRej = await req('/receipts', { headers: { Authorization: `Bearer ${parentToken}` } });
    assert.strictEqual((recAfterRej.json.receipts as unknown[]).length, 1, 'Rejected submission must not generate receipt');

    // Check public QR verification endpoint
    const verifyPublic = await req(`/public/verify-receipt/${verificationCode}`);
    assert.strictEqual(verifyPublic.status, 200);
    assert.strictEqual(verifyPublic.json.verified, true);

    // 9. Direct Student Enrollment & Batch Enrollment
    const teacherParentsBlock = await req('/parents', { headers: { Authorization: `Bearer ${teacherToken}` } });
    assert.strictEqual(teacherParentsBlock.status, 403, 'Teachers must not access full parent directory endpoint');

    const parentsList = await req('/parents', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(parentsList.status, 200);
    const parentJeanId = (parentsList.json.parents as Array<{ id: number; email: string }>).find(
      (p) => p.email === 'jean@parent.test'
    )?.id;
    assert(parentJeanId, 'Registered parent should appear in /api/parents');

    // Direct enrollment creating a brand-new parent portal account
    const directNew = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentFullName: 'Samuel Tchoupo',
        classId: firstClassId,
        dateOfBirth: '2014-05-12',
        gender: 'Male',
        parentFullName: 'Marie Tchoupo',
        parentEmail: 'marie.tchoupo@parent.test',
        parentPhone: '+237677445566',
        parentPassword: 'Password123!',
      }),
    });
    assert.strictEqual(directNew.status, 201, 'Direct student enrollment with new parent should succeed');
    assert.strictEqual(directNew.json.parentCreated, true);
    assert((directNew.json.invoiceCount as number) > 0, 'Direct enrollment should generate mandatory invoices');

    // Verify new parent can sign in and see their enrolled child + invoices
    const marieLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'marie.tchoupo@parent.test', password: 'Password123!' }),
    });
    assert.strictEqual(marieLogin.status, 200);
    const marieToken = String(marieLogin.json.token);
    const marieInv = await req('/invoices', { headers: { Authorization: `Bearer ${marieToken}` } });
    assert((marieInv.json.invoices as unknown[]).length > 0, 'Directly enrolled student parent should see invoices');

    // Direct enrollment linking to an existing parent
    const directExisting = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentFullName: 'Lucas Jean',
        classId: firstClassId,
        existingParentId: parentJeanId,
      }),
    });
    assert.strictEqual(directExisting.status, 201);
    assert.strictEqual(directExisting.json.parentCreated, false);

    // Batch enrollment with two siblings sharing one new parent email
    const batchOk = await req('/students/enroll-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        entries: [
          {
            studentFullName: 'Amina Bello',
            classId: firstClassId,
            parentFullName: 'Ibrahim Bello',
            parentEmail: 'ibrahim@parent.test',
            parentPhone: '+237677889900',
            parentPassword: 'Password123!',
          },
          {
            studentFullName: 'Yusuf Bello',
            classId: firstClassId,
            parentFullName: 'Ibrahim Bello',
            parentEmail: 'ibrahim@parent.test',
            parentPhone: '+237677889900',
            parentPassword: 'Password123!',
          },
        ],
      }),
    });
    assert.strictEqual(batchOk.status, 201);
    assert.strictEqual(batchOk.json.enrolledCount, 2, 'Batch enrollment should enroll both siblings atomically');

    // Batch atomic rollback if any row collides with another school or staff email
    const countBeforeFail = ((await req('/students', { headers: { Authorization: `Bearer ${tokenA}` } })).json.students as unknown[])
      .length;
    const batchFail = await req('/students/enroll-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        entries: [
          {
            studentFullName: 'Rollback Check Student',
            classId: firstClassId,
            parentFullName: 'Valid Temp Parent',
            parentEmail: 'temp.valid@parent.test',
            parentPassword: 'Password123!',
          },
          {
            studentFullName: 'Conflict Student',
            classId: firstClassId,
            parentFullName: 'Principal Bob',
            parentEmail: 'bob@apex.test',
            parentPassword: 'Password123!',
          },
        ],
      }),
    });
    assert.strictEqual(batchFail.status, 409, 'Cross-tenant email conflict must fail the batch');
    const countAfterFail = ((await req('/students', { headers: { Authorization: `Bearer ${tokenA}` } })).json.students as unknown[])
      .length;
    assert.strictEqual(countAfterFail, countBeforeFail, 'Failed batch must roll back earlier rows atomically');

    // 10. Section 16: Multi-System Cameroonian Academic Structure (Anglophone + Francophone General & Technical)
    const seedAngTech = await req('/school/pathways/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ presetKey: 'ANGLOPHONE_TECHNICAL' }),
    });
    assert.strictEqual(seedAngTech.status, 201);

    const seedFrTech = await req('/school/pathways/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ presetKey: 'FRANCOPHONE_TECHNICAL' }),
    });
    assert.strictEqual(seedFrTech.status, 201);

    const seedFrGen = await req('/school/pathways/preset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ presetKey: 'FRANCOPHONE_GENERAL' }),
    });
    assert.strictEqual(seedFrGen.status, 201);

    const structRes = await req('/school/academic-structure', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(structRes.status, 200);
    const allClasses = structRes.json.classes as Array<{
      id: number;
      name: string;
      education_system: string;
      pathway_type: string;
      is_active: number;
    }>;
    assert(
      allClasses.some((c) => c.name === 'Year 7' && c.education_system === 'ANGLOPHONE' && c.pathway_type === 'TECHNICAL'),
      'Anglophone Technical Year 1-7 must be supported'
    );
    assert(
      allClasses.some((c) => c.name === 'Première Année de Probatoire' && c.education_system === 'FRANCOPHONE' && c.pathway_type === 'TECHNICAL'),
      'Francophone Technical classes must preserve authentic names without forced 1:1 equivalence'
    );
    assert(
      allClasses.some((c) => c.name === '6ème' && c.education_system === 'FRANCOPHONE' && c.pathway_type === 'GENERAL'),
      'Francophone General classes must be supported'
    );

    // Block deletion of class with enrolled students (409), allow safe deactivation instead
    const delEnrolledClass = await req(`/school/classes/${firstClassId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(delEnrolledClass.status, 409, 'Deleting a class with enrolled students must be blocked');

    const unusedClass = allClasses.find((c) => c.name === 'Year 7');
    assert(unusedClass);
    const deactUnused = await req(`/school/classes/${unusedClass.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ isActive: false, capacity: 45 }),
    });
    assert.strictEqual(deactUnused.status, 200);

    // 11. Sections 17-18: Dynamic Multi-Class Fees, Optional Fees, Snapshot Protection & Adjustments
    const cfgLatest = await req('/school/academics-config', { headers: { Authorization: `Bearer ${tokenA}` } });
    const yearId = (cfgLatest.json.academicYears as Array<{ id: number }>)[0].id;
    const year1Tech = allClasses.find((c) => c.name === 'Year 1' && c.education_system === 'ANGLOPHONE')!;

    // Add mandatory workshop fee targeting Year 1 Technical AND optional Transport fee
    const workshopFeeRes = await req('/school/fee-structures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        classIds: [year1Tech.id],
        category: 'PRACTICAL_WORKSHOP',
        title: 'Technical Workshop Levy',
        amount: 25000,
        dueDate: '2026-12-31',
        isMandatory: true,
      }),
    });
    assert.strictEqual(workshopFeeRes.status, 201);
    const workshopFeeId = Number(workshopFeeRes.json.id);

    const optFeeRes = await req('/school/fee-structures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        classId: year1Tech.id,
        category: 'TRANSPORT',
        title: 'Optional School Bus',
        amount: 40000,
        dueDate: '2026-12-31',
        isMandatory: false,
      }),
    });
    assert.strictEqual(optFeeRes.status, 201);

    // Enroll student into Year 1 Technical -> snapshot locks current fees, optional fee NOT auto-billed
    const techEnroll = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentFullName: 'Etienne Technical',
        classId: year1Tech.id,
        studentCategory: 'NEW',
        parentFullName: 'Paul Technical',
        parentEmail: 'paul.tech@parent.test',
        parentPhone: '+237677554433',
        parentPassword: 'Password123!',
      }),
    });
    assert.strictEqual(techEnroll.status, 201);
    const techStudentId = Number(techEnroll.json.studentId);
    const billedBeforeEdit = Number(techEnroll.json.totalBilled);

    // Edit Workshop fee upward for future enrollments -> existing student snapshot & total must stay unchanged!
    const editWorkshop = await req(`/school/fee-structures/${workshopFeeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ amount: 35000, title: 'Technical Workshop Levy (Updated)' }),
    });
    assert.strictEqual(editWorkshop.status, 200);

    const snapCheck = await req(`/students/${techStudentId}/fee-snapshot`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(snapCheck.status, 200);
    const snapshots = snapCheck.json.snapshots as Array<{ total_billed: number; fee_items_json: string }>;
    assert.strictEqual(snapshots[0].total_billed, billedBeforeEdit, 'Future fee edit must NOT alter historical student fee snapshot');
    assert(!snapshots[0].fee_items_json.includes('Optional School Bus'), 'Optional fees must NOT be auto-billed');

    // Fee adjustment requires reason (400 if blank, 201 when reason provided)
    const techStudentInv = await req('/invoices', { headers: { Authorization: `Bearer ${tokenA}` } });
    const etienneInv = (techStudentInv.json.invoices as Array<{ id: number; student_id: number; total_amount: number }>).find(
      (i) => i.student_id === techStudentId
    )!;
    const adjFail = await req('/school/fee-adjustments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ studentId: techStudentId, invoiceId: etienneInv.id, adjustmentType: 'DISCOUNT', amountDelta: 5000, reason: '' }),
    });
    assert.strictEqual(adjFail.status, 400, 'Fee adjustment without reason must be rejected');

    const adjOk = await req('/school/fee-adjustments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentId: techStudentId,
        invoiceId: etienneInv.id,
        adjustmentType: 'DISCOUNT',
        amountDelta: 5000,
        reason: 'Sibling Tuition Waiver Approved',
      }),
    });
    assert.strictEqual(adjOk.status, 201);
    assert.strictEqual(Number(adjOk.json.newTotal), etienneInv.total_amount - 5000);

    // Publish Fee Schedule & verify PDF + CSV exports
    const pubSched = await req('/school/fee-schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ academicYearId: yearId, title: '2026-2027 Fee Schedule', publishNow: true }),
    });
    assert.strictEqual(pubSched.status, 201);

    const csvExport = await req('/school/fee-schedules/export?format=csv', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(csvExport.status, 200);
    assert(csvExport.text.includes('Technical Workshop Levy'), 'CSV export must contain school fee rows');

    const pdfExport = await req('/school/fee-schedules/export?format=pdf', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(pdfExport.status, 200);
    assert.strictEqual(pdfExport.headers.get('content-type'), 'application/pdf');

    // 12. Section 19: Branding Upload (PNG + Sanitized SVG) & Expanded Profile
    const logoForm = new FormData();
    logoForm.append('assetType', 'MAIN_LOGO');
    logoForm.append('asset', new Blob([validPng], { type: 'image/png' }), 'school-logo.png');
    const logoUp = await fetch(`${base}/school/branding-assets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: logoForm,
    });
    assert.strictEqual(logoUp.status, 201);

    const maliciousSvg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10" onclick="evil()"/></svg>';
    const svgForm = new FormData();
    svgForm.append('assetType', 'BANNER');
    svgForm.append('asset', new Blob([maliciousSvg], { type: 'image/svg+xml' }), 'banner.svg');
    const svgUp = await fetch(`${base}/school/branding-assets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: svgForm,
    });
    assert.strictEqual(svgUp.status, 201);
    const svgJson = (await svgUp.json()) as { id: number };
    const fetchedSvg = await req(`/public/branding-assets/${svgJson.id}`);
    assert.strictEqual(fetchedSvg.status, 200);
    assert(!fetchedSvg.text.includes('<script'), 'SVG sanitizer must strip script tags');
    assert(!fetchedSvg.text.includes('onclick='), 'SVG sanitizer must strip event handler attributes');

    // 13. Section 20: Official Versioned Digital Signatures & Signed Receipt Verification
    const drawnPngBytes = Buffer.concat([validPng, Buffer.alloc(32, 0)]);
    const drawnPngBase64 = `data:image/png;base64,${drawnPngBytes.toString('base64')}`;
    const sig1 = await req('/school/signatures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        adminFullName: 'Principal Alice',
        officialDesignation: 'Principal',
        signatureMode: 'DRAWN',
        signatureDataUrl: drawnPngBase64,
      }),
    });
    assert.strictEqual(sig1.status, 201);
    assert.strictEqual(sig1.json.version, 1);

    const sig2 = await req('/school/signatures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        adminFullName: 'Principal Alice M.',
        officialDesignation: 'Executive Principal',
        signatureMode: 'DRAWN',
        signatureDataUrl: drawnPngBase64,
      }),
    });
    assert.strictEqual(sig2.status, 201);
    assert.strictEqual(sig2.json.version, 2);

    // Submit & confirm a payment on Etienne's invoice to verify v2 signature linkage
    const etPayForm = new FormData();
    etPayForm.append('studentId', String(techStudentId));
    etPayForm.append('invoiceId', String(etienneInv.id));
    etPayForm.append('paymentMethod', 'MTN_MOMO');
    etPayForm.append('amountSubmitted', '10000');
    etPayForm.append('senderNumber', '+237677554433');
    etPayForm.append('transactionRef', 'MP261209.SIG.V2');
    etPayForm.append('transactionDate', '2026-12-09');
    etPayForm.append('proof', new Blob([validPng], { type: 'image/png' }), 'sig_proof.png');
    const etSubRes = await fetch(`${base}/payments/submissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: etPayForm,
    });
    assert.strictEqual(etSubRes.status, 201);
    const etSubJson = (await etSubRes.json()) as { id: number };
    const etConfirm = await req(`/payments/submissions/${etSubJson.id}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ action: 'CONFIRM' }),
    });
    assert.strictEqual(etConfirm.status, 200);
    const signedVerify = await req(`/public/verify-receipt/${String(etConfirm.json.verificationCode)}`);
    assert.strictEqual(signedVerify.status, 200);
    const vReceipt = signedVerify.json.receipt as Record<string, unknown>;
    assert.strictEqual(vReceipt.approving_admin_name, 'Principal Alice');
    assert.strictEqual(vReceipt.signature_config_version, 2);
    assert.strictEqual(vReceipt.signature_verification_status, 'VALID');
    assert(String(vReceipt.document_sha256).length === 64, 'Signed receipt must have SHA-256 digest');

    // 14. Section 21 & RBAC: Public Pages, AdSense Validation, Readiness Checklist & RBAC Blocks
    const teacherPageBlock = await req('/school/public-pages/home', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ titleEn: 'Unauthorized Edit' }),
    });
    assert.strictEqual(teacherPageBlock.status, 403, 'Teachers must be blocked from editing public website pages');

    const badAdsense = await req('/school/website-ads', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ adsensePublisherId: 'invalid-id', adsEnabled: true }),
    });
    assert.strictEqual(badAdsense.status, 400, 'Invalid AdSense publisher ID format must be rejected');

    const goodAdsense = await req('/school/website-ads', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        adsensePublisherId: 'ca-pub-1234567890123456',
        adsEnabled: true,
        cookieConsentEnabled: true,
        placements: { header: false, sidebar: true, in_content: false, footer: false },
      }),
    });
    assert.strictEqual(goodAdsense.status, 200);

    const pubSchool = await req(`/public/schools/${(sA.json.school as { slug: string }).slug}`);
    assert.strictEqual(pubSchool.status, 200);
    assert((pubSchool.json.pages as unknown[]).length >= 10, 'Public school microsite must expose core & legal pages');
    assert(pubSchool.json.publishedFeeSchedule, 'Public school microsite must expose published fee schedule');

    const readiness = await req('/school/website-readiness', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(readiness.status, 200);
    assert.strictEqual(typeof readiness.json.readinessScore, 'number');

    // 15. Sections 25–31: Technical Trades, General Streams/Series, Curriculum & Weights, Student Enrolment, Report Cards, Trade Fees & Ad Isolation
    // Seed Anglophone starter trades (BC, MM, EPS, BT) + create custom Francophone trade & level without forced 1:1 equivalence
    const seedTrades = await req('/school/trades/seed-presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ systemCode: 'ANGLOPHONE', codes: ['BC', 'MM', 'EPS', 'BT'] }),
    });
    assert.strictEqual(seedTrades.status, 201);
    assert.strictEqual(Number(seedTrades.json.added), 4);

    const frTradeRes = await req('/school/trades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        systemCode: 'FRANCOPHONE',
        code: 'MECA_AUTO',
        nameEn: 'Automotive Mechanics (FR)',
        nameFr: 'Mécanique Automobile',
        practicalFocus: 'Atelier diagnostic moteur',
      }),
    });
    assert.strictEqual(frTradeRes.status, 201);

    // Seed General Streams & Francophone Series
    const seedStreams = await req('/school/streams/seed-presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(seedStreams.status, 201);
    assert(Number(seedStreams.json.added) >= 4);

    // Create subjects for Building Construction (BC), Bespoke Tailoring (BT), and Science Stream (SCI)
    const createSubj = async (code: string, nameEn: string, nameFr: string, subjectType: string, defaultHasPractical: boolean, coefficient = 3) => {
      const r = await req('/school/subjects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ code, nameEn, nameFr, subjectType, defaultHasPractical, coefficient }),
      });
      assert.strictEqual(r.status, 201, `Failed to create subject ${code}`);
      return Number(r.json.id);
    };

    const masonryId = await createSubj('BC_MAS', 'Masonry & Concrete Work', 'Maçonnerie', 'PRACTICAL', true, 4);
    const techDrawId = await createSubj('BC_DRA', 'Architectural Drawing', 'Dessin Technique', 'TECHNICAL_THEORY', true, 3);
    const tailoringId = await createSubj('BT_PAT', 'Pattern Drafting & Garment Lab', 'Patronage et Couture', 'PRACTICAL', true, 4);
    const physicsId = await createSubj('PHY_ADV', 'Advanced Physics', 'Physique Avancée', 'CORE', true, 4);
    const chemId = await createSubj('CHE_ADV', 'Chemistry', 'Chimie', 'CORE', true, 3);
    const ictElecId = await createSubj('ICT_OPT', 'Applied Computing Elective', 'Informatique Optionnelle', 'ELECTIVE', false, 2);
    const litElecId = await createSubj('LIT_OPT', 'World Literature Elective', 'Littérature Optionnelle', 'ELECTIVE', false, 2);

    const currOverview = await req('/school/curriculum/overview', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(currOverview.status, 200);
    const tradesList = currOverview.json.trades as Array<{ id: number; code: string; system_code: string }>;
    const streamsList = currOverview.json.streams as Array<{ id: number; code: string; system_code: string }>;

    const bcTrade = tradesList.find((t) => t.code === 'BC' && t.system_code === 'ANGLOPHONE')!;
    const btTrade = tradesList.find((t) => t.code === 'BT' && t.system_code === 'ANGLOPHONE')!;
    const sciStream = streamsList.find((s) => s.code === 'SCI' && s.system_code === 'ANGLOPHONE')!;
    const serieC = streamsList.find((s) => s.code === 'SERIE_C' && s.system_code === 'FRANCOPHONE')!;
    assert(bcTrade && btTrade && sciStream && serieC);

    // Restrict Science stream maxElectives to 1 to test stream elective cap enforcement
    await req(`/school/streams/${sciStream.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ minElectives: 0, maxElectives: 1 }),
    });

    // Validation tests: weights != 100 -> 400; self-prerequisite -> 400
    const badWeights = await req('/school/curriculum/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'TECHNICAL',
        tradeId: bcTrade.id,
        subjectId: masonryId,
        caWeightPct: 30,
        practicalWeightPct: 30,
        examWeightPct: 30,
      }),
    });
    assert.strictEqual(badWeights.status, 400, 'Curriculum weights not summing to 100 must be rejected');

    const selfPrereq = await req('/school/curriculum/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'TECHNICAL',
        tradeId: bcTrade.id,
        subjectId: masonryId,
        prerequisiteSubjectId: masonryId,
        caWeightPct: 20,
        practicalWeightPct: 40,
        examWeightPct: 40,
      }),
    });
    assert.strictEqual(selfPrereq.status, 400, 'Self-prerequisite must be rejected');

    // Create published curriculum version & assign distinct subjects to BC vs BT vs SCI
    const curVer1 = await req('/school/curriculum/versions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ academicYearId: yearId, title: '2026-2027 Master Curriculum', publishNow: true }),
    });
    assert.strictEqual(curVer1.status, 201);
    const curVer1Id = Number(curVer1.json.id);

    const assignSubj = async (payload: Record<string, unknown>) => {
      const r = await req('/school/curriculum/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ academicYearId: yearId, curriculumVersionId: curVer1Id, ...payload }),
      });
      assert.strictEqual(r.status, 201);
      return Number(r.json.id);
    };

    const bcMasonryAssignId = await assignSubj({
      educationSystem: 'ANGLOPHONE',
      pathwayType: 'TECHNICAL',
      tradeId: bcTrade.id,
      subjectId: masonryId,
      isCompulsory: true,
      coefficient: 4,
      caWeightPct: 20,
      practicalWeightPct: 40,
      examWeightPct: 40,
      hasPractical: true,
    });
    await assignSubj({
      educationSystem: 'ANGLOPHONE',
      pathwayType: 'TECHNICAL',
      tradeId: bcTrade.id,
      subjectId: techDrawId,
      isCompulsory: true,
      coefficient: 3,
      caWeightPct: 30,
      practicalWeightPct: 20,
      examWeightPct: 50,
      hasPractical: true,
    });
    await assignSubj({
      educationSystem: 'ANGLOPHONE',
      pathwayType: 'TECHNICAL',
      tradeId: btTrade.id,
      subjectId: tailoringId,
      isCompulsory: true,
      coefficient: 4,
      caWeightPct: 20,
      practicalWeightPct: 50,
      examWeightPct: 30,
      hasPractical: true,
    });
    await assignSubj({
      educationSystem: 'ANGLOPHONE',
      pathwayType: 'GENERAL',
      streamId: sciStream.id,
      subjectId: physicsId,
      isCompulsory: true,
      coefficient: 4,
      caWeightPct: 25,
      practicalWeightPct: 25,
      examWeightPct: 50,
      hasPractical: true,
    });
    await assignSubj({
      educationSystem: 'ANGLOPHONE',
      pathwayType: 'GENERAL',
      streamId: sciStream.id,
      subjectId: ictElecId,
      isCompulsory: false,
      coefficient: 2,
      caWeightPct: 40,
      practicalWeightPct: 0,
      examWeightPct: 60,
      hasPractical: false,
    });
    await assignSubj({
      educationSystem: 'ANGLOPHONE',
      pathwayType: 'GENERAL',
      streamId: sciStream.id,
      subjectId: litElecId,
      isCompulsory: false,
      coefficient: 2,
      caWeightPct: 40,
      practicalWeightPct: 0,
      examWeightPct: 60,
      hasPractical: false,
    });

    // Duplicate assignment conflict check -> 409
    const dupAssign = await req('/school/curriculum/assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'TECHNICAL',
        tradeId: bcTrade.id,
        subjectId: masonryId,
        caWeightPct: 30,
        practicalWeightPct: 30,
        examWeightPct: 40,
      }),
    });
    assert.strictEqual(dupAssign.status, 409, 'Duplicate subject in same trade scope must be blocked');

    // Trade-specific fee rule scoped exclusively to BC vs BT
    const bcFeeRes = await req('/school/fee-structures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        classId: year1Tech.id,
        tradeId: bcTrade.id,
        category: 'PRACTICAL_WORKSHOP',
        title: 'BC Masonry Cement & Tools Levy',
        amount: 18000,
        dueDate: '2026-12-31',
        isMandatory: true,
      }),
    });
    assert.strictEqual(bcFeeRes.status, 201);

    // Parent registers child into Building Construction (BC) via admission -> Admin approves -> verify trade fee & BC subjects only
    const bcAdm = await req('/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken}` },
      body: JSON.stringify({
        studentFullName: 'Benoit Mason',
        requestedClassId: year1Tech.id,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'TECHNICAL',
        tradeId: bcTrade.id,
        submitNow: true,
      }),
    });
    assert.strictEqual(bcAdm.status, 201);
    const bcApprove = await req(`/admissions/${Number(bcAdm.json.id)}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ action: 'APPROVE', assignedClassId: year1Tech.id, tradeId: bcTrade.id }),
    });
    assert.strictEqual(bcApprove.status, 200);
    const bcStudentId = Number(bcApprove.json.studentId);

    // Enroll BT student -> must NOT receive BC Masonry Cement & Tools Levy or BC Masonry subject
    const btEnroll = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentFullName: 'Sylvie Tailor',
        classId: year1Tech.id,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'TECHNICAL',
        tradeId: btTrade.id,
        existingParentId: parentJeanId,
      }),
    });
    assert.strictEqual(btEnroll.status, 201);
    const btStudentId = Number(btEnroll.json.studentId);

    const bcSnap = await req(`/students/${bcStudentId}/fee-snapshot`, { headers: { Authorization: `Bearer ${tokenA}` } });
    const btSnap = await req(`/students/${btStudentId}/fee-snapshot`, { headers: { Authorization: `Bearer ${tokenA}` } });
    const bcSnapItems = (bcSnap.json.snapshots as Array<{ fee_items_json: string }>)[0].fee_items_json;
    const btSnapItems = (btSnap.json.snapshots as Array<{ fee_items_json: string }>)[0].fee_items_json;
    assert(bcSnapItems.includes('BC Masonry Cement & Tools Levy'), 'BC student must receive BC-scoped workshop fee');
    assert(!btSnapItems.includes('BC Masonry Cement & Tools Levy'), 'BT student must NOT be billed BC-scoped workshop fee');

    // Trade deletion protection when student enrolled -> 409
    const delTradeBlocked = await req(`/school/trades/${bcTrade.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(delTradeBlocked.status, 409, 'Deleting a trade with enrolled students must be blocked');

    // Verify BC student's registered subjects contain BC_MAS + BC_DRA and NOT BT_PAT
    const bcSubjects = await req(`/students/${bcStudentId}/subjects`, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(bcSubjects.status, 200);
    const bcEnrolled = bcSubjects.json.enrolled as Array<{ subject_id: number; subject_code_snapshot: string }>;
    assert(bcEnrolled.some((e) => e.subject_id === masonryId), 'BC student must be auto-enrolled in BC Masonry');
    assert(!bcEnrolled.some((e) => e.subject_id === tailoringId), 'BC student must NOT be enrolled in BT Tailoring');

    // General Science stream student with elective selection & cap enforcement
    const form4Class = allClasses.find((c) => c.name === 'Form 4' && c.education_system === 'ANGLOPHONE' && c.pathway_type === 'GENERAL')!;
    const sciEnrollTooMany = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentFullName: 'Too Many Electives',
        classId: form4Class.id,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'GENERAL',
        streamId: sciStream.id,
        selectedElectiveIds: [ictElecId, litElecId],
        existingParentId: parentJeanId,
      }),
    });
    assert.strictEqual(sciEnrollTooMany.status, 400, 'Exceeding stream max_electives must be rejected');

    const sciEnrollOk = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentFullName: 'Nadia Science',
        classId: form4Class.id,
        educationSystem: 'ANGLOPHONE',
        pathwayType: 'GENERAL',
        streamId: sciStream.id,
        selectedElectiveIds: [ictElecId],
        existingParentId: parentJeanId,
      }),
    });
    assert.strictEqual(sciEnrollOk.status, 201);
    const sciStudentId = Number(sciEnrollOk.json.studentId);

    // Teacher RBAC: assign Teacher Marc ONLY to Year 1 Technical BC Masonry; verify block on unassigned subject & curriculum edits
    const teacherCurrEditBlock = await req('/school/trades', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ systemCode: 'ANGLOPHONE', code: 'HACK', nameEn: 'Hack Trade' }),
    });
    assert.strictEqual(teacherCurrEditBlock.status, 403, 'Teachers must be blocked from creating trades/curriculum');

    const usersRes = await req('/school/staff', { headers: { Authorization: `Bearer ${tokenA}` } });
    const marcStaff = (usersRes.json.staff as Array<{ id: number; email: string }>).find((u) => u.email === 'marc@horizon.test')!;
    const assignTeacherRes = await req('/school/teacher-assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        teacherUserId: marcStaff.id,
        classId: year1Tech.id,
        subjectId: masonryId,
        academicYearId: yearId,
        tradeId: bcTrade.id,
      }),
    });
    assert.strictEqual(assignTeacherRes.status, 201);

    // Teacher blocked from grading unassigned subject (techDrawId)
    const teacherUnassignedGrade = await req('/academic-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({
        studentId: bcStudentId,
        subjectId: techDrawId,
        term: 'Term 1',
        caScore: 15,
        practicalScore: 16,
        examScore: 14,
      }),
    });
    assert.strictEqual(teacherUnassignedGrade.status, 403, 'Teacher cannot grade unassigned subject');

    // Cannot grade unregistered subject (tailoringId) for BC student even as Principal -> 400
    const unregGrade = await req('/academic-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        studentId: bcStudentId,
        subjectId: tailoringId,
        term: 'Term 1',
        caScore: 15,
        practicalScore: 16,
        examScore: 14,
      }),
    });
    assert.strictEqual(unregGrade.status, 400, 'Cannot record grade for subject student is not registered in');

    // Teacher records CA + Practical + Written Exam for BC Masonry (20% CA + 40% Prac + 40% Exam):
    // 15*0.2 + 18*0.4 + 14*0.4 = 3 + 7.2 + 5.6 = 15.8; weighted = 15.8 * 4 = 63.2
    const teacherGradeOk = await req('/academic-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({
        studentId: bcStudentId,
        subjectId: masonryId,
        term: 'Term 1',
        caScore: 15,
        practicalScore: 18,
        examScore: 14,
        isPublished: true,
      }),
    });
    assert.strictEqual(teacherGradeOk.status, 201);
    assert.strictEqual(Number(teacherGradeOk.json.totalScore), 15.8);
    assert.strictEqual(Number(teacherGradeOk.json.weightedScore), 63.2);

    // Modify future curriculum weight/coef -> historical report card keeps snapshot coefficient 4 and total 15.8!
    await req(`/school/curriculum/assignments/${bcMasonryAssignId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ coefficient: 7, caWeightPct: 10, practicalWeightPct: 50, examWeightPct: 40 }),
    });

    const bcReportJson = await req(`/students/${bcStudentId}/report-card?term=Term%201&format=json`, {
      headers: { Authorization: `Bearer ${parentToken}` },
    });
    assert.strictEqual(bcReportJson.status, 200);
    const rcSubjects = bcReportJson.json.subjects as Array<{ subjectId: number; coefficient: number; totalScore: number }>;
    assert(!rcSubjects.some((s) => s.subjectId === tailoringId), 'Report card must not include subjects from other trades');
    const rcMasonry = rcSubjects.find((s) => s.subjectId === masonryId)!;
    assert.strictEqual(rcMasonry.coefficient, 4, 'Historical report card must retain snapshot coefficient');
    assert.strictEqual(rcMasonry.totalScore, 15.8, 'Historical report card must retain computed score');

    const bcReportPdf = await fetch(`${base}/students/${bcStudentId}/report-card?term=Term%201&format=pdf`, {
      headers: { Authorization: `Bearer ${parentToken}` },
    });
    assert.strictEqual(bcReportPdf.status, 200);
    assert.strictEqual(bcReportPdf.headers.get('content-type'), 'application/pdf');
    const rcPdfText = Buffer.from(await bcReportPdf.arrayBuffer()).toString('latin1');
    assert(rcPdfText.startsWith('%PDF-'), 'Report card PDF must be valid PDF bytes');

    const rcVerCode = String(bcReportJson.json.verificationCode || '');
    assert(rcVerCode.startsWith('KRR-RC-'), 'Generated report card must carry a KRR-RC verification code');

    // 16. Report Card Scanner & Anti-Fraud Verification System (Configurable Rules + Public QR Verify + Revocation)
    const pubVerifyRc = await req(`/public/verify-report-card/${encodeURIComponent(rcVerCode)}`);
    assert.strictEqual(pubVerifyRc.status, 200);
    assert.strictEqual(pubVerifyRc.json.verified, true);
    assert.strictEqual((pubVerifyRc.json.reportCard as { weighted_average: number }).weighted_average, 15.8);

    // Teacher blocked from editing anti-fraud scanner config (403); Admin allowed (200)
    const teacherScannerCfg = await req('/school/report-card-scanner/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ average_tolerance: 0.2 }),
    });
    assert.strictEqual(teacherScannerCfg.status, 403, 'Teacher must not modify anti-fraud scanner rules');

    const adminScannerCfg = await req('/school/report-card-scanner/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        average_tolerance: 0.2,
        check_arithmetic_consistency: true,
        detect_visual_tampering: true,
        allow_public_qr_verification: true,
      }),
    });
    assert.strictEqual(adminScannerCfg.status, 200);
    assert.strictEqual((adminScannerCfg.json.config as { average_tolerance: number }).average_tolerance, 0.2);

    // Scan valid report card verification code -> AUTHENTIC
    const scanValid = await req('/school/report-card-scanner/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        verificationCode: rcVerCode,
        claimedStudentName: 'Benoit Mason',
        claimedAverage: 15.8,
        scanSource: 'QR_CODE',
      }),
    });
    assert.strictEqual(scanValid.status, 201);
    assert.strictEqual(scanValid.json.verdict, 'AUTHENTIC');

    // Scan with tampered average -> FRAUD_DETECTED
    const scanTampered = await req('/school/report-card-scanner/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        verificationCode: rcVerCode,
        claimedStudentName: 'Benoit Mason',
        claimedAverage: 19.5,
        scanSource: 'UPLOAD',
      }),
    });
    assert.strictEqual(scanTampered.status, 201);
    assert.strictEqual(scanTampered.json.verdict, 'FRAUD_DETECTED', 'Tampered average vs registry must trigger FRAUD_DETECTED');
    assert((scanTampered.json.fraudFlags as string[]).includes('OFFICIAL_RECORD_AVERAGE_MISMATCH'));

    // Overview lists issued records & scans; revoking record invalidates public verify and future scans
    const scannerOverview = await req('/school/report-card-scanner/overview', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(scannerOverview.status, 200);
    const issuedRec = (scannerOverview.json.issuedRecords as Array<{ id: number; verification_code: string }>).find(
      (r) => r.verification_code === rcVerCode
    )!;
    assert(issuedRec);

    const revokeRec = await req(`/school/report-card-scanner/records/${issuedRec.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'REVOKED', reason: 'Superseded by corrected transcript' }),
    });
    assert.strictEqual(revokeRec.status, 200);

    const pubVerifyRevoked = await req(`/public/verify-report-card/${encodeURIComponent(rcVerCode)}`);
    assert.strictEqual(pubVerifyRevoked.status, 200);
    assert.strictEqual(pubVerifyRevoked.json.verified, false);

    const scanRevoked = await req('/school/report-card-scanner/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ verificationCode: rcVerCode, scanSource: 'QR_CODE' }),
    });
    assert.strictEqual(scanRevoked.status, 201);
    assert.strictEqual(scanRevoked.json.verdict, 'FRAUD_DETECTED');

    // Reinstate record and confirm review workflow on tampered scan
    await req(`/school/report-card-scanner/records/${issuedRec.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'VALID' }),
    });
    const reviewScan = await req(`/school/report-card-scanner/scans/${Number(scanTampered.json.scanId)}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ reviewStatus: 'CONFIRMED_FRAUD', reviewNotes: 'Verified manipulated PDF average' }),
    });
    assert.strictEqual(reviewScan.status, 200);

    // Copy curriculum to a new Academic Year & verify Curriculum CSV (UTF-8 BOM) + PDF exports
    const nextYearRes = await req('/school/academic-years', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: '2027-2028', startDate: '2027-09-01', endDate: '2028-06-30', isCurrent: false }),
    });
    assert.strictEqual(nextYearRes.status, 201);
    const copyCurriculum = await req('/school/curriculum/versions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: Number(nextYearRes.json.id),
        title: '2027-2028 Rolled Over Curriculum',
        copyFromYearId: yearId,
        publishNow: false,
      }),
    });
    assert.strictEqual(copyCurriculum.status, 201);
    assert((copyCurriculum.json.copiedAssignments as number) >= 6, 'Copy-from-prior-year must duplicate curriculum rows');

    const curCsvResp = await fetch(`${base}/school/curriculum/export?format=csv`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(curCsvResp.status, 200);
    const curCsvBuf = Buffer.from(await curCsvResp.arrayBuffer());
    assert.strictEqual(curCsvBuf.subarray(0, 3).toString('hex'), 'efbbbf', 'Curriculum CSV export must include UTF-8 BOM for Excel');
    assert(curCsvBuf.toString('utf8').includes('BC_MAS'));

    const curPdf = await fetch(`${base}/school/curriculum/export?format=pdf`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(curPdf.status, 200);
    assert.strictEqual(curPdf.headers.get('content-type'), 'application/pdf');

    // Verify Nadia Science student has physics + ICT elective and NOT literature elective
    const sciSubjs = await req(`/students/${sciStudentId}/subjects`, { headers: { Authorization: `Bearer ${tokenA}` } });
    const sciEnrolled = sciSubjs.json.enrolled as Array<{ subject_id: number }>;
    assert(sciEnrolled.some((e) => e.subject_id === physicsId));
    assert(sciEnrolled.some((e) => e.subject_id === ictElecId));
    assert(!sciEnrolled.some((e) => e.subject_id === litElecId));

    // Section 31 Static Code & Layout Check: Verify ZERO advertising/AdSense markers exist inside Admin, Parent, Student, Auth, Payment, or Receipt code
    const adminSrc = fs.readFileSync(path.join(origCwd, 'src/components/AdminDashboard.tsx'), 'utf8');
    const parentSrc = fs.readFileSync(path.join(origCwd, 'src/components/ParentPortal.tsx'), 'utf8');
    const studentSrc = fs.readFileSync(path.join(origCwd, 'src/components/StudentPortal.tsx'), 'utf8');
    const opsSrc = fs.readFileSync(path.join(origCwd, 'src/components/admin/SchoolOperationsPanel.tsx'), 'utf8');
    const publicSrc = fs.readFileSync(path.join(origCwd, 'src/components/PublicPortal.tsx'), 'utf8');
    assert(!adminSrc.includes('data-adsense-slot') && !adminSrc.includes('adsbygoogle'), 'AdminDashboard must never render ad slots');
    assert(!parentSrc.includes('data-adsense-slot') && !parentSrc.includes('adsbygoogle'), 'ParentPortal must never render ad slots');
    assert(!studentSrc.includes('data-adsense-slot') && !studentSrc.includes('adsbygoogle'), 'StudentPortal must never render ad slots');
    assert(!opsSrc.includes('data-adsense-slot') && !opsSrc.includes('adsbygoogle'), 'SchoolOperationsPanel must never render ad slots');
    assert(
      !publicSrc.includes('data-adsense-slot') &&
        !publicSrc.includes('adsbygoogle') &&
        !publicSrc.includes('AdSenseUnit') &&
        !publicSrc.includes('renderAdSlot'),
      'PublicPortal must contain zero advertisement placeholder slots or dynamic ad scripts'
    );

    // 32. Password Change, Forgot Password (no raw token leak) & Reset Password (invalidates sessions)
    const forgotRes = await req('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jean@parent.test' }),
    });
    assert.strictEqual(forgotRes.status, 200);
    assert(!('token' in forgotRes.json) && !('resetToken' in forgotRes.json), 'Forgot-password must never leak raw tokens');
    const parentUserRow = (await db.prepare(`SELECT id FROM users WHERE email = ?`).get('jean@parent.test')) as { id: number };
    const storedResetCnt = (
      (await db.prepare(`SELECT COUNT(*) AS cnt FROM password_reset_tokens WHERE user_id = ?`).get(parentUserRow.id)) as {
        cnt: number;
      }
    ).cnt;
    assert(storedResetCnt >= 1, 'Hashed reset token must be persisted');

    const rawResetSecret = 'reset_test_secret_123456';
    await db
      .prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, datetime('now', '+1 hour'))`)
      .run(parentUserRow.id, hashToken(rawResetSecret));
    const resetRes = await req('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: rawResetSecret, newPassword: 'ParentReset2026!' }),
    });
    assert.strictEqual(resetRes.status, 200);
    const oldParentSessAfterReset = await req('/students', { headers: { Authorization: `Bearer ${parentToken}` } });
    assert.strictEqual(oldParentSessAfterReset.status, 401, 'Old sessions must be revoked upon password reset');

    const newParentLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jean@parent.test', password: 'ParentReset2026!' }),
    });
    assert.strictEqual(newParentLogin.status, 200);
    const parentToken2 = String(newParentLogin.json.token);

    const changePwRes = await req('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken2}` },
      body: JSON.stringify({ currentPassword: 'ParentReset2026!', newPassword: 'ParentChanged2026!' }),
    });
    assert.strictEqual(changePwRes.status, 200);

    // 33. Student Portal Provisioning + Strict IDOR & RBAC Isolation
    const stuAcctRes = await req(`/school/students/${bcStudentId}/account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ email: 'bc.student@horizon.test', password: 'StudentPass123!' }),
    });
    assert.strictEqual(stuAcctRes.status, 201);

    const stuLoginRes = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bc.student@horizon.test', password: 'StudentPass123!' }),
    });
    assert.strictEqual(stuLoginRes.status, 200);
    const stuToken = String(stuLoginRes.json.token);

    const stuPortalRes = await req('/student/portal', { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(stuPortalRes.status, 200);
    assert.strictEqual((stuPortalRes.json.student as { id: number }).id, bcStudentId);

    // Student IDOR/RBAC verification: cannot read sibling/other student directory, subjects, report card, or submit payments
    const stuDirRes = await req('/students', { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(stuDirRes.status, 200);
    assert.strictEqual((stuDirRes.json.students as Array<{ id: number }>).length, 1, 'Student /students directory must return ONLY self');
    assert.strictEqual((stuDirRes.json.students as Array<{ id: number }>)[0].id, bcStudentId);

    const stuOtherAcad = await req(`/students/${sciStudentId}/academics`, { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(stuOtherAcad.status, 403, 'Student must be blocked from another student academics');
    const stuOtherSubjs = await req(`/students/${sciStudentId}/subjects`, { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(stuOtherSubjs.status, 403, 'Student must be blocked from another student subjects');
    const stuOtherRc = await req(`/students/${sciStudentId}/report-card`, { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(stuOtherRc.status, 403, 'Student must be blocked from another student report card');
    const stuOtherTranscript = await req(`/students/${sciStudentId}/transcript`, { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(stuOtherTranscript.status, 403, 'Student must be blocked from another student transcript');

    const stuPlanBlock = await req('/installments/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuToken}` },
      body: JSON.stringify({ invoiceId: 1 }),
    });
    assert.strictEqual(stuPlanBlock.status, 403, 'Students cannot create payment plans');

    // Teacher RBAC: blocked from unassigned class attendance, rankings, and unassigned student academics
    const teacherUnassignedStu = await req(`/students/${sciStudentId}/academics`, { headers: { Authorization: `Bearer ${teacherToken}` } });
    assert.strictEqual(teacherUnassignedStu.status, 403, 'Teacher cannot view unassigned class student academics');
    const teacherUnassignedAtt = await req('/school/attendance/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({
        classId: form4Class.id,
        attendanceDate: '2026-10-12',
        records: [{ studentId: sciStudentId, status: 'PRESENT' }],
      }),
    });
    assert.strictEqual(teacherUnassignedAtt.status, 403, 'Teacher cannot mark attendance for unassigned class');

    // 34. Attendance, HR/Departments, Timetable, Events, Leave Approval, Discipline, Rankings, Transcript, Messaging & Modules
    const teacherAttOk = await req('/school/attendance/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({
        classId: year1Tech.id,
        attendanceDate: '2026-10-12',
        records: [{ studentId: bcStudentId, status: 'PRESENT', note: 'On time' }],
      }),
    });
    assert.strictEqual(teacherAttOk.status, 201);
    assert.strictEqual(teacherAttOk.json.saved, 1);

    const deptRes = await req('/school/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ code: 'CIVIL', nameEn: 'Civil & Building Trades', nameFr: 'Génie Civil' }),
    });
    assert.strictEqual(deptRes.status, 201);

    const hrProfileRes = await req(`/school/staff/${marcStaff.id}/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ departmentId: deptRes.json.id, staffCode: 'STF-001', jobTitle: 'Workshop Instructor' }),
    });
    assert.strictEqual(hrProfileRes.status, 200);

    const staffAttRes = await req('/school/staff-attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ userId: marcStaff.id, attendanceDate: '2026-10-12', status: 'PRESENT' }),
    });
    assert.strictEqual(staffAttRes.status, 201);

    const ttRes = await req('/school/timetable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        academicYearId: yearId,
        classId: year1Tech.id,
        subjectId: masonryId,
        teacherUserId: marcStaff.id,
        dayOfWeek: 1,
        startTime: '08:00',
        endTime: '10:00',
        roomLabel: 'Workshop A',
      }),
    });
    assert.strictEqual(ttRes.status, 201);

    const evRes = await req('/school/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ titleEn: 'Technical Open Day', titleFr: 'Journée Portes Ouvertes', startDate: '2026-11-15', location: 'Main Campus' }),
    });
    assert.strictEqual(evRes.status, 201);

    const leaveCreate = await req('/school/leave-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken2}` },
      body: JSON.stringify({ studentId, leaveType: 'MEDICAL', startDate: '2026-10-15', endDate: '2026-10-16', reason: 'Clinic appointment' }),
    });
    assert.strictEqual(leaveCreate.status, 201);
    const leaveApprove = await req(`/school/leave-requests/${leaveCreate.json.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'APPROVED', reviewNote: 'Excused absence noted' }),
    });
    assert.strictEqual(leaveApprove.status, 200);

    const discCreate = await req('/school/disciplinary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ studentId: bcStudentId, incidentDate: '2026-10-12', category: 'SAFETY', severity: 'LOW', description: 'Forgot safety boots in lab' }),
    });
    assert.strictEqual(discCreate.status, 201);

    const rankRes = await req(`/school/classes/${year1Tech.id}/rankings?term=Term%201`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
    });
    assert.strictEqual(rankRes.status, 200);
    assert((rankRes.json.rankings as Array<{ studentId: number; rank: number }>).some((r) => r.studentId === bcStudentId && r.rank === 1));

    const transcriptRes = await req(`/students/${bcStudentId}/transcript`, { headers: { Authorization: `Bearer ${stuToken}` } });
    assert.strictEqual(transcriptRes.status, 200);
    assert.strictEqual(Number(transcriptRes.json.cumulativeAverage), 15.8);

    // Direct messaging + strict block on student->parent messaging
    const msgBlock = await req('/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuToken}` },
      body: JSON.stringify({ recipientUserId: parentUserRow.id, subject: 'Hi', body: 'Direct' }),
    });
    assert.strictEqual(msgBlock.status, 403, 'Students cannot directly message parents/other students');

    const msgOk = await req('/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuToken}` },
      body: JSON.stringify({ recipientUserId: marcStaff.id, subject: 'Practical Question', body: 'Do we bring PPE tomorrow?' }),
    });
    assert.strictEqual(msgOk.status, 201);

    // 35. Optional Module Toggles + Library/Resources/Transport/Boarding
    const bkRes = await req('/school/library/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ title: 'Masonry Craft Handbook', author: 'J. Doe', copiesTotal: 2 }),
    });
    assert.strictEqual(bkRes.status, 201);
    const lnRes = await req('/school/library/loans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ bookId: bkRes.json.id, studentId: bcStudentId, dueDate: '2026-11-01' }),
    });
    assert.strictEqual(lnRes.status, 201);
    const retRes = await req(`/school/library/loans/${lnRes.json.id}/return`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(retRes.status, 200);

    const trRoute = await req('/school/transport/routes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ routeName: 'Bonaberi Express', annualFee: 50000 }),
    });
    assert.strictEqual(trRoute.status, 201);
    const trAlloc = await req('/school/transport/allocations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ routeId: trRoute.json.id, studentId: bcStudentId, pickupStop: 'Rond Point' }),
    });
    assert.strictEqual(trAlloc.status, 201);

    const disableLib = await req('/school/modules', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ libraryEnabled: false }),
    });
    assert.strictEqual(disableLib.status, 200);
    const blockedLibAdd = await req('/school/library/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ title: 'Blocked While Disabled' }),
    });
    assert.strictEqual(blockedLibAdd.status, 403, 'Library writes must be blocked when module is disabled');

    // 36. Bilingual 26 Public Pages Inventory Check
    const defaultPages26 = getDefaultPublicPagesForSchool({ id: schoolAId, name: 'Horizon Bilingual College', country: 'CM', city: 'Douala' });
    assert(defaultPages26.length >= 26, `Expected >= 26 bilingual public pages, got ${defaultPages26.length}`);

    // 37. Super Admin SaaS Settings, Mobile Money Config, Plan CRUD & Dynamic Public Portal
    const putSaasSet = await req('/saas/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        platform_name: 'KRR GLOBAL SaaS',
        mtn_momo_enabled: true,
        mtn_momo_number: '+237677998877',
        mtn_momo_account_name: 'KRR Billing Ltd',
        orange_money_enabled: true,
        orange_money_number: '+237699112233',
        orange_money_account_name: 'KRR Billing OM',
        seo_title: 'KRR GLOBAL Commercial SaaS Platform',
        adsense_enabled: true,
        adsense_publisher_id: 'ca-pub-9876543210987654',
      }),
    });
    assert.strictEqual(putSaasSet.status, 200);

    const pubPortal = await req('/public/saas-portal');
    assert.strictEqual(pubPortal.status, 200);
    const pubSettings = pubPortal.json.settings as {
      platform_name: string;
      mtn_momo_number: string;
      seo_title: string;
      adsense_publisher_id: string;
    };
    assert.strictEqual(pubSettings.platform_name, 'KRR GLOBAL SaaS');
    assert.strictEqual(pubSettings.mtn_momo_number, '+237677998877');
    assert.strictEqual(pubSettings.seo_title, 'KRR GLOBAL Commercial SaaS Platform');
    assert.strictEqual(pubSettings.adsense_publisher_id, 'ca-pub-9876543210987654');

    const createPlanRes = await req('/saas/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        code: 'TINY_STARTER',
        name_en: 'Tiny Starter Plan',
        name_fr: 'Pack Démarrage',
        billing_period: 'MONTHLY',
        duration_days: 30,
        price: 45000,
        currency: 'XAF',
        max_students: 1,
        max_staff: 2,
        storage_limit_mb: 512,
        allowed_modules: { admissions: true, fees: true, academics: true, library: false },
        features: ['Up to 1 student', 'Up to 2 staff accounts'],
        grace_period_days: 0,
        expired_mode: 'READ_ONLY',
      }),
    });
    assert.strictEqual(createPlanRes.status, 201);
    const tinyPlanId = (createPlanRes.json.plan as { id: number }).id;

    const patchPlanRes = await req(`/saas/plans/${tinyPlanId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ price: 50000, description_en: 'Updated starter description' }),
    });
    assert.strictEqual(patchPlanRes.status, 200);
    assert.strictEqual((patchPlanRes.json.plan as { price: number }).price, 50000);

    // Create & delete a disposable plan cleanly
    const tempPlanRes = await req('/saas/plans', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ code: 'DISPOSABLE_PLAN', name_en: 'Disposable', price: 10000 }),
    });
    assert.strictEqual(tempPlanRes.status, 201);
    const delTempPlan = await req(`/saas/plans/${(tempPlanRes.json.plan as { id: number }).id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(delTempPlan.status, 200);
    assert.strictEqual(delTempPlan.json.deleted, true);

    // 38. Strict 7-Step Onboarding Workflow & Payment Verification Control
    const appRes = await req('/public/school-applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: tinyPlanId,
        schoolName: 'St. Jude Polytechnic',
        schoolType: 'TECHNICAL_SECONDARY',
        city: 'Bafoussam',
        country: 'CM',
        schoolPhone: '+237675551122',
        adminFullName: 'Director Jude',
        adminEmail: 'jude@stjude.test',
        adminPhone: '+237675551122',
        password: 'JudePassword123!',
      }),
    });
    assert.strictEqual(appRes.status, 201);
    assert.strictEqual(appRes.json.status, 'PENDING_PAYMENT');
    const judeAppId = Number(appRes.json.id);
    const judeAppNum = String(appRes.json.applicationNumber);

    // Pending school admin CANNOT sign in before Super Admin confirms payment
    const prematureLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jude@stjude.test', password: 'JudePassword123!' }),
    });
    assert.strictEqual(prematureLogin.status, 401, 'Pending school admin must not log in before Super Admin confirmation');

    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );

    // Upload supporting authorization doc
    const docFd = new FormData();
    docFd.append('adminEmail', 'jude@stjude.test');
    docFd.append('docType', 'AUTHORIZATION_LETTER');
    docFd.append('file', new Blob([pngBytes], { type: 'image/png' }), 'ministry_auth.png');
    const docUpload = await fetch(`${base}/public/school-applications/${judeAppNum}/documents`, {
      method: 'POST',
      body: docFd,
    });
    assert.strictEqual(docUpload.status, 201);

    // Upload first Mobile Money proof
    const proofFd1 = new FormData();
    proofFd1.append('adminEmail', 'jude@stjude.test');
    proofFd1.append('paymentMethod', 'MTN_MOMO');
    proofFd1.append('amountSubmitted', '50000');
    proofFd1.append('transactionRef', 'SAAS-MOMO-001');
    proofFd1.append('paymentDate', '2026-09-01');
    proofFd1.append('senderNumber', '+237675551122');
    proofFd1.append('proof', new Blob([pngBytes], { type: 'image/png' }), 'momo_proof.png');
    const proofUp1 = await fetch(`${base}/public/school-applications/${judeAppNum}/payment-proof`, {
      method: 'POST',
      body: proofFd1,
    });
    assert.strictEqual(proofUp1.status, 201);
    const proofJson1 = (await proofUp1.json()) as { status: string };
    assert.strictEqual(proofJson1.status, 'PAYMENT_UNDER_REVIEW');

    // Duplicate transaction ref rejected (409)
    const proofFdDup = new FormData();
    proofFdDup.append('adminEmail', 'jude@stjude.test');
    proofFdDup.append('paymentMethod', 'MTN_MOMO');
    proofFdDup.append('amountSubmitted', '50000');
    proofFdDup.append('transactionRef', 'SAAS-MOMO-001');
    proofFdDup.append('proof', new Blob([pngBytes], { type: 'image/png' }), 'dup.png');
    const proofDupRes = await fetch(`${base}/public/school-applications/${judeAppNum}/payment-proof`, {
      method: 'POST',
      body: proofFdDup,
    });
    assert.strictEqual(proofDupRes.status, 409, 'Duplicate Mobile Money transaction reference must be rejected');

    // Tracker requires matching email
    const badTrack = await req('/public/school-applications/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationNumber: judeAppNum, adminEmail: 'wrong@email.test' }),
    });
    assert.strictEqual(badTrack.status, 404);
    const goodTrack = await req('/public/school-applications/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationNumber: judeAppNum, adminEmail: 'jude@stjude.test' }),
    });
    assert.strictEqual(goodTrack.status, 200);
    assert.strictEqual((goodTrack.json.submissions as Array<unknown>).length, 1);

    // Super Admin Request Info -> Reject -> Applicant uploads corrected proof -> Super Admin Confirm & Activate
    const reqInfoRes = await req(`/saas/applications/${judeAppId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ action: 'REQUEST_INFO', reasonOrNote: 'Please confirm MoMo sender name' }),
    });
    assert.strictEqual(reqInfoRes.status, 200);
    assert.strictEqual(reqInfoRes.json.status, 'ADDITIONAL_INFO_REQUIRED');

    const rejectRes = await req(`/saas/applications/${judeAppId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ action: 'REJECT', reasonOrNote: 'Wrong transaction amount screenshot' }),
    });
    assert.strictEqual(rejectRes.status, 200);
    assert.strictEqual(rejectRes.json.status, 'PAYMENT_REJECTED');

    // Applicant re-submits valid proof
    const proofFd2 = new FormData();
    proofFd2.append('adminEmail', 'jude@stjude.test');
    proofFd2.append('paymentMethod', 'ORANGE_MONEY');
    proofFd2.append('amountSubmitted', '50000');
    proofFd2.append('transactionRef', 'SAAS-OM-002');
    proofFd2.append('senderNumber', '+237695551122');
    proofFd2.append('proof', new Blob([pngBytes], { type: 'image/png' }), 'om_proof.png');
    const proofUp2 = await fetch(`${base}/public/school-applications/${judeAppNum}/payment-proof`, {
      method: 'POST',
      body: proofFd2,
    });
    assert.strictEqual(proofUp2.status, 201);

    const activateRes = await req(`/saas/applications/${judeAppId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ action: 'CONFIRM_ACTIVATE', confirmedAmount: 50000, reasonOrNote: 'Verified in Orange Money statement' }),
    });
    assert.strictEqual(activateRes.status, 200);
    assert.strictEqual(activateRes.json.status, 'ACTIVE');
    const judeSchoolId = Number(activateRes.json.schoolId);

    // Calling CONFIRM_ACTIVATE a second time must be blocked (409) to avoid duplicate school creation
    const dupActivate = await req(`/saas/applications/${judeAppId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ action: 'CONFIRM_ACTIVATE' }),
    });
    assert.strictEqual(dupActivate.status, 409, 'Double activation of same application must return 409');

    // Linked plan cannot be hard deleted -> safely archived instead
    const archiveLinkedPlan = await req(`/saas/plans/${tinyPlanId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(archiveLinkedPlan.status, 200);
    assert.strictEqual(archiveLinkedPlan.json.archived, true);

    // Activated School Owner can now sign in!
    const judeLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jude@stjude.test', password: 'JudePassword123!' }),
    });
    assert.strictEqual(judeLogin.status, 200);
    const judeToken = String(judeLogin.json.token);

    // 39. Quota Enforcement, Plan Module Gating, Expiry/Suspension & Renewal Upgrade
    // Library module is disabled on TINY_STARTER -> 403
    const blockedLibByPlan = await req('/school/library/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({ title: 'Blocked By Plan' }),
    });
    assert.strictEqual(blockedLibByPlan.status, 403, 'Modules disabled by subscription plan must return 403');

    // Staff quota: max_staff = 2 (Owner = 1, 1st added staff = 2 -> OK; 2nd added staff = 3 -> 402)
    const judeStaff1 = await req('/school/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({ fullName: 'Bursar Paul', email: 'paul@stjude.test', role: 'bursar', password: 'Password123!' }),
    });
    assert.strictEqual(judeStaff1.status, 201);
    const judeStaff2 = await req('/school/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({ fullName: 'Extra Staff', email: 'extra@stjude.test', role: 'teacher', password: 'Password123!' }),
    });
    assert.strictEqual(judeStaff2.status, 402, 'Exceeding plan max_staff must return 402');

    // Student quota: max_students = 1 — verify newly subscribed tenant starts empty and creates its own class
    const judeAcadCfg = await req('/school/academics-config', { headers: { Authorization: `Bearer ${judeToken}` } });
    assert.strictEqual(((judeAcadCfg.json.classes || []) as unknown[]).length, 0, 'Newly subscribed school must start with 0 auto-seeded classes');
    const judeYearId = ((judeAcadCfg.json.academicYears || []) as Array<{ id: number }>)[0]?.id;
    assert(judeYearId, 'Newly subscribed school must have one current academic year');
    const judeClassCreate = await req('/school/classes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({ academicYearId: judeYearId, name: 'Form 1', capacity: 40 }),
    });
    assert.strictEqual(judeClassCreate.status, 201, `Creating first class for St Jude failed: ${JSON.stringify(judeClassCreate.json)}`);
    const judeClassId = Number(judeClassCreate.json.id ?? (judeClassCreate.json.class as { id: number } | undefined)?.id);
    assert(judeClassId > 0, 'Expected created class id for St Jude');
    const judeStu1 = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({
        studentFullName: 'First St Jude Student',
        classId: judeClassId,
        parentFullName: 'Parent One',
        parentEmail: 'p1@stjude.test',
        parentPhone: '+237670101010',
        parentPassword: 'Password123!',
      }),
    });
    assert.strictEqual(judeStu1.status, 201);

    const judeStu2 = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({
        studentFullName: 'Second St Jude Student',
        classId: judeClassId,
        parentFullName: 'Parent Two',
        parentEmail: 'p2@stjude.test',
        parentPhone: '+237670202020',
        parentPassword: 'Password123!',
      }),
    });
    assert.strictEqual(judeStu2.status, 402, 'Exceeding plan max_students must return 402');

    // Tenant submits self-renewal / upgrade proof to STANDARD_BILINGUAL
    const allPlansRes = await req('/saas/plans', { headers: { Authorization: `Bearer ${superToken}` } });
    const stdPlan = (allPlansRes.json.plans as Array<{ id: number; code: string; price: number }>).find(
      (p) => p.code === 'STANDARD_BILINGUAL'
    )!;
    const renewFd = new FormData();
    renewFd.append('planId', String(stdPlan.id));
    renewFd.append('purpose', 'UPGRADE');
    renewFd.append('paymentMethod', 'MTN_MOMO');
    renewFd.append('amountSubmitted', String(stdPlan.price));
    renewFd.append('transactionRef', 'SAAS-UPG-009');
    renewFd.append('senderNumber', '+237675551122');
    renewFd.append('proof', new Blob([pngBytes], { type: 'image/png' }), 'upgrade.png');
    const renewSubmitRes = await fetch(`${base}/school/subscription/renewal-proof`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${judeToken}` },
      body: renewFd,
    });
    assert.strictEqual(renewSubmitRes.status, 201);

    // Expire school -> check status blocks writes -> Super Admin approves upgrade -> writes & higher quota succeed
    const expireRes = await req(`/saas/schools/${judeSchoolId}/subscription-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ action: 'EXPIRE', notes: 'Test expiry enforcement' }),
    });
    assert.strictEqual(expireRes.status, 200);

    const judeSubCheck = await req('/school/subscription', { headers: { Authorization: `Bearer ${judeToken}` } });
    assert.strictEqual(judeSubCheck.json.effectiveStatus, 'EXPIRED');
    const pendingRenewalId = (judeSubCheck.json.payments as Array<{ id: number }>)[0].id;

    const upgradeApprove = await req(`/saas/schools/${judeSchoolId}/subscription-action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        action: 'CHANGE_PLAN',
        planId: stdPlan.id,
        paymentSubmissionId: pendingRenewalId,
        confirmedAmount: stdPlan.price,
        notes: 'Verified upgrade MoMo payment',
      }),
    });
    assert.strictEqual(upgradeApprove.status, 200);
    assert.strictEqual(upgradeApprove.json.status, 'ACTIVE');

    const judeStu2AfterUpgrade = await req('/students/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${judeToken}` },
      body: JSON.stringify({
        studentFullName: 'Second St Jude Student',
        classId: judeClassId,
        parentFullName: 'Parent Two',
        parentEmail: 'p2@stjude.test',
        parentPhone: '+237670202020',
        parentPassword: 'Password123!',
      }),
    });
    assert.strictEqual(judeStu2AfterUpgrade.status, 201, 'Upgraded plan should allow enrolling additional students');

    // 40. Public SaaS Storefront & Super Admin Hygiene Checks
    const saasPanelSrc = fs.readFileSync(path.join(origCwd, 'src/components/admin/SaasPlatformPanel.tsx'), 'utf8');
    assert(!saasPanelSrc.includes('adsbygoogle'), 'Super Admin SaaS panel must never render ads');
    assert(
      !publicSrc.includes('php-core/public/install.php') && !publicSrc.includes('Multi-Platform Deployment Targets'),
      'Public homepage must remain commercial SaaS focused without developer deployment guides'
    );

    // 41. Section 12: Teacher Provisioning, Account Controls, Password Reset, Dedicated Teacher Marks Workflow & Digital Report Cards
    const teacherSelfProvBlock = await req('/school/teachers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ fullName: 'Rogue Teacher', email: 'rogue@horizon.test', password: 'Password123!' }),
    });
    assert.strictEqual(teacherSelfProvBlock.status, 403, 'Teachers cannot provision teacher accounts');

    const unauthProvBlock = await req('/school/teachers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'Unauth Teacher', email: 'unauth@horizon.test', password: 'Password123!' }),
    });
    assert.strictEqual(unauthProvBlock.status, 401, 'Unauthenticated users cannot provision teachers');

    const provTeacherRes = await req('/school/teachers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        fullName: 'Prof. Claire Ndongo',
        email: 'claire.ndongo@horizon.test',
        phone: '+237677112233',
        password: 'TeacherInit123!',
        teacherIdNumber: 'TCH-2026-888',
        specialization: 'Sciences & Physics',
        qualifications: 'DIPET II',
        assignments: [
          {
            classId: form4Class.id,
            subjectId: physicsId,
            academicYearId: yearId,
            term: 'Term 2',
            marksDeadline: '2026-12-20',
          },
        ],
      }),
    });
    assert.strictEqual(provTeacherRes.status, 201, 'Admin teacher provisioning must succeed');
    const claireId = Number(provTeacherRes.json.id);
    assert.strictEqual(provTeacherRes.json.teacherIdNumber, 'TCH-2026-888');

    // Login as Claire -> check dashboard scoping -> reset password by admin -> old token revoked -> login new password
    const claireLogin1 = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'claire.ndongo@horizon.test', password: 'TeacherInit123!' }),
    });
    assert.strictEqual(claireLogin1.status, 200);
    const claireToken1 = String(claireLogin1.json.token);

    const claireDash1 = await req('/teacher/dashboard', { headers: { Authorization: `Bearer ${claireToken1}` } });
    assert.strictEqual(claireDash1.status, 200);
    const assignedClassIds = (claireDash1.json.classes as Array<{ id: number }>).map((c) => c.id);
    assert(assignedClassIds.includes(form4Class.id), 'Claire must see assigned Form 4 class');
    assert(!assignedClassIds.includes(year1Tech.id), 'Claire must NOT see unassigned Year 1 Technical class');

    // Reset password securely
    const adminResetPw = await req(`/school/teachers/${claireId}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ newPassword: 'TeacherNewPass456!' }),
    });
    assert.strictEqual(adminResetPw.status, 200);

    const oldTokenCheck = await req('/teacher/dashboard', { headers: { Authorization: `Bearer ${claireToken1}` } });
    assert.strictEqual(oldTokenCheck.status, 401, 'Admin password reset must revoke active teacher sessions');

    // Suspend & verify login fails, then reactivate
    const suspendRes = await req(`/school/teachers/${claireId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'SUSPENDED' }),
    });
    assert.strictEqual(suspendRes.status, 200);

    const blockedLoginSuspended = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'claire.ndongo@horizon.test', password: 'TeacherNewPass456!' }),
    });
    assert.strictEqual(blockedLoginSuspended.status, 403, 'Suspended teacher must be blocked from login');

    const reactivateRes = await req(`/school/teachers/${claireId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'ACTIVE', fullName: 'Prof. Claire Ndongo-Mbarga' }),
    });
    assert.strictEqual(reactivateRes.status, 200);

    const claireLogin2 = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'claire.ndongo@horizon.test', password: 'TeacherNewPass456!' }),
    });
    assert.strictEqual(claireLogin2.status, 200);
    const claireToken2 = String(claireLogin2.json.token);

    // After an admin-issued password reset, backend must enforce PASSWORD_CHANGE_REQUIRED until updated
    const claireBlockedBeforeChange = await req(`/teacher/marks?classId=${form4Class.id}&subjectId=${physicsId}&term=Term%202`, {
      headers: { Authorization: `Bearer ${claireToken2}` },
    });
    assert.strictEqual(claireBlockedBeforeChange.status, 403);
    assert.strictEqual(claireBlockedBeforeChange.json.code, 'PASSWORD_CHANGE_REQUIRED');

    const claireChangeRes = await req('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${claireToken2}` },
      body: JSON.stringify({ currentPassword: 'TeacherNewPass456!', newPassword: 'TeacherFinalPass789!' }),
    });
    assert.strictEqual(claireChangeRes.status, 200, `Claire password change failed: ${claireChangeRes.text}`);

    // Teacher RBAC: blocked from reading or entering marks for unassigned class
    const unauthMarksFetch = await req(`/teacher/marks?classId=${year1Tech.id}&subjectId=${masonryId}&term=Term%202`, {
      headers: { Authorization: `Bearer ${claireToken2}` },
    });
    assert.strictEqual(unauthMarksFetch.status, 403, 'Teacher cannot access marks sheet of unassigned class');

    // Teacher loads assigned marks sheet, saves DRAFT with CA + Class Test + Assignment + Exam + comment
    const authMarksFetch = await req(`/teacher/marks?classId=${form4Class.id}&subjectId=${physicsId}&term=Term%202`, {
      headers: { Authorization: `Bearer ${claireToken2}` },
    });
    assert.strictEqual(authMarksFetch.status, 200);

    const saveDraftMarks = await req('/teacher/marks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${claireToken2}` },
      body: JSON.stringify({
        classId: form4Class.id,
        subjectId: physicsId,
        academicYearId: yearId,
        term: 'Term 2',
        submitNow: false,
        entries: [
          {
            studentId: sciStudentId,
            assessmentType: 'TERM_COMPOSITE',
            caScore: 15,
            classTestScore: 16,
            assignmentScore: 17,
            practicalScore: 0,
            examScore: 16,
            maxScore: 20,
            assessmentDate: '2026-12-10',
            remarks: 'Consistent analytical progress',
          },
        ],
      }),
    });
    assert.strictEqual(saveDraftMarks.status, 201, `saveDraftMarks failed: ${saveDraftMarks.text}`);
    assert.strictEqual(saveDraftMarks.json.submissionStatus, 'DRAFT');

    // Submit batch to Admin
    const submitBatch = await req('/teacher/marks/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${claireToken2}` },
      body: JSON.stringify({ classId: form4Class.id, subjectId: physicsId, academicYearId: yearId, term: 'Term 2' }),
    });
    assert.strictEqual(submitBatch.status, 200);
    assert.strictEqual(submitBatch.json.submissionStatus, 'SUBMITTED');

    // Admin monitors progress, returns for correction -> teacher updates -> resubmits -> Admin publishes
    const adminProgress = await req(`/school/marks-submissions?classId=${form4Class.id}&term=Term%202`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(adminProgress.status, 200);
    assert((adminProgress.json.entries as Array<{ submission_status: string }>).some((e) => e.submission_status === 'SUBMITTED'));

    const returnMarks = await req('/school/marks-submissions/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        action: 'RETURN_FOR_CORRECTION',
        classId: form4Class.id,
        subjectId: physicsId,
        academicYearId: yearId,
        term: 'Term 2',
        note: 'Verify practical weighting entry',
      }),
    });
    assert.strictEqual(returnMarks.status, 200);
    assert.strictEqual(returnMarks.json.status, 'RETURNED_FOR_CORRECTION');

    const resubmitMarks = await req('/teacher/marks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${claireToken2}` },
      body: JSON.stringify({
        classId: form4Class.id,
        subjectId: physicsId,
        academicYearId: yearId,
        term: 'Term 2',
        submitNow: true,
        entries: [
          {
            studentId: sciStudentId,
            assessmentType: 'TERM_COMPOSITE',
            caScore: 16,
            classTestScore: 17,
            assignmentScore: 17,
            practicalScore: 15,
            examScore: 17,
            maxScore: 20,
            assessmentDate: '2026-12-11',
            remarks: 'Excellent term mastery',
          },
        ],
      }),
    });
    assert.strictEqual(resubmitMarks.status, 201);
    assert.strictEqual(resubmitMarks.json.submissionStatus, 'SUBMITTED');

    const publishMarks = await req('/school/marks-submissions/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        action: 'PUBLISH',
        classId: form4Class.id,
        subjectId: physicsId,
        academicYearId: yearId,
        term: 'Term 2',
        note: 'Verified and approved for Term 2 report cards',
      }),
    });
    assert.strictEqual(publishMarks.status, 200);
    assert.strictEqual(publishMarks.json.status, 'PUBLISHED');

    // Digital Report Card JSON + PDF reflect new marks & remarks, plus teacher/class report cards endpoint
    const classRcs = await req(`/school/classes/${form4Class.id}/report-cards?term=Term%202`, {
      headers: { Authorization: `Bearer ${claireToken2}` },
    });
    assert.strictEqual(classRcs.status, 200);
    assert((classRcs.json.reportCards as Array<{ studentId: number; publishedCount: number }>).some((c) => c.studentId === sciStudentId && c.publishedCount >= 1));

    const sciRcPdf = await fetch(`${base}/students/${sciStudentId}/report-card?term=Term%202&format=pdf`, {
      headers: { Authorization: `Bearer ${claireToken2}` },
    });
    assert.strictEqual(sciRcPdf.status, 200);
    assert.strictEqual(sciRcPdf.headers.get('content-type'), 'application/pdf');

    const teacherPortalSrc = fs.readFileSync(path.join(origCwd, 'src/components/TeacherPortal.tsx'), 'utf8');
    const teacherMgmtSrc = fs.readFileSync(path.join(origCwd, 'src/components/admin/TeacherManagementPanel.tsx'), 'utf8');
    assert(!teacherPortalSrc.includes('adsbygoogle') && !teacherMgmtSrc.includes('adsbygoogle'), 'Teacher portals must never render ads');

    // =========================================================================
    // SECTION 42: COMMERCIAL DEVELOPER API MARKETPLACE & /api/v1/* ENDPOINTS
    // =========================================================================
    const apiCatalog = await req('/public/developer-api/catalog');
    assert.strictEqual(apiCatalog.status, 200);
    const apiPlans = apiCatalog.json.plans as Array<{ id: number; code: string; allowed_scopes: string[] }>;
    assert(apiPlans.length >= 3, 'Default commercial API plans must be seeded');
    const proPlan = apiPlans.find((p) => p.code === 'DEV_PRO') || apiPlans[0];

    const openApiRes = await req('/v1/openapi.json');
    assert.strictEqual(openApiRes.status, 200);
    assert.strictEqual(openApiRes.json.openapi, '3.1.0');

    // Developer registers & submits Mobile Money order with proof file
    const devReg = await req('/developer/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Dev Partner One',
        companyName: 'EduSync Africa',
        email: 'dev1@edusync.test',
        phone: '+237677990011',
        websiteUrl: 'https://edusync.example.org',
        intendedUseCase: 'University integration & fee verification portal',
        password: 'DevPassword123!',
      }),
    });
    assert.strictEqual(devReg.status, 201, 'Developer registration failed');
    const devToken = String(devReg.json.token);

    const orderForm = new FormData();
    orderForm.append('planId', String(proPlan.id));
    orderForm.append('paymentMethod', 'MTN_MOMO');
    orderForm.append('transactionRef', 'DEV.MOMO.2026.0001');
    orderForm.append('senderNumber', '+237677990011');
    orderForm.append('paymentDate', '2026-12-12');
    orderForm.append('proofFile', new Blob([validPng], { type: 'image/png' }), 'api_proof.png');
    const ordRes = await fetch(`${base}/developer/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${devToken}` },
      body: orderForm,
    });
    const ordJson = (await ordRes.json()) as Record<string, unknown>;
    assert.strictEqual(ordRes.status, 201, 'Developer API order submission failed');
    const devOrderId = Number(ordJson.id);

    // Duplicate transaction ref must be rejected (409)
    const dupOrdForm = new FormData();
    dupOrdForm.append('planId', String(proPlan.id));
    dupOrdForm.append('paymentMethod', 'MTN_MOMO');
    dupOrdForm.append('transactionRef', 'DEV.MOMO.2026.0001');
    const dupOrdRes = await fetch(`${base}/developer/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${devToken}` },
      body: dupOrdForm,
    });
    assert.strictEqual(dupOrdRes.status, 409, 'Duplicate developer transaction ref must return 409');

    // Non-super-admin RBAC must be blocked from reviewing API orders
    const unauthOverview = await req('/saas/developer-api/overview', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(unauthOverview.status, 403, 'School admin must not access Super Admin API marketplace');

    // Super Admin approves order -> activates developer API subscription
    const approveOrder = await req(`/saas/developer-api/orders/${devOrderId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ action: 'APPROVE', reviewNote: 'MoMo payment confirmed.' }),
    });
    assert.strictEqual(approveOrder.status, 200);
    const devSubId = Number(approveOrder.json.subscriptionId);

    // Developer issues read-only key first (no admissions:write scope)
    const keyCreate1 = await req('/developer/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
      body: JSON.stringify({
        subscriptionId: devSubId,
        schoolId: schoolAId,
        keyName: 'Read-Only Key',
        scopes: ['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read'],
      }),
    });
    assert.strictEqual(keyCreate1.status, 201);
    const key1Id = Number(keyCreate1.json.id);
    const rawKey1 = String(keyCreate1.json.apiKey);
    assert(rawKey1.startsWith('krr_live_'), 'Issued API key must start with krr_live_');

    // Verify dashboard masks key and never returns rawKey1 again
    const devDash = await req('/developer/dashboard', { headers: { Authorization: `Bearer ${devToken}` } });
    assert.strictEqual(devDash.status, 200);
    assert(!devDash.text.includes(rawKey1), 'Raw API key must never be stored or re-exposed after issuance');

    // Consume live /api/v1/* endpoints with X-API-Key
    const v1Usage = await req('/v1/account/usage', { headers: { 'X-API-Key': rawKey1 } });
    assert.strictEqual(v1Usage.status, 200);
    assert(v1Usage.headers.get('x-ratelimit-limit'), 'X-RateLimit-Limit header required');
    assert(v1Usage.headers.get('x-quota-remaining'), 'X-Quota-Remaining header required');

    const v1Schools = await req('/v1/schools', { headers: { 'X-API-Key': rawKey1 } });
    assert.strictEqual(v1Schools.status, 200);
    const v1SchoolSlug = String(((v1Schools.json.schools as Array<{ slug: string }>)[0] || {}).slug || '');
    assert(v1SchoolSlug.length > 0);

    const v1Struct = await req(`/v1/schools/${v1SchoolSlug}/structure`, { headers: { 'X-API-Key': rawKey1 } });
    assert.strictEqual(v1Struct.status, 200);
    assert(Array.isArray(v1Struct.json.classes));

    const v1Fee = await req(`/v1/schools/${v1SchoolSlug}/fee-schedule`, { headers: { 'X-API-Key': rawKey1 } });
    assert.strictEqual(v1Fee.status, 200);

    const v1VerifyRcp = await req(`/v1/verify/receipt/${verificationCode}`, { headers: { 'X-API-Key': rawKey1 } });
    assert.strictEqual(v1VerifyRcp.status, 200);
    assert.strictEqual(v1VerifyRcp.json.verified, true);

    // Missing scope must be rejected (403)
    const blockedWrite = await req('/v1/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': rawKey1 },
      body: JSON.stringify({
        schoolSlug: v1SchoolSlug,
        studentFullName: 'Scope Blocked Student',
        parentFullName: 'Test Parent',
        parentEmail: 'scope@test.org',
        parentPhone: '+237670000999',
      }),
    });
    assert.strictEqual(blockedWrite.status, 403, 'Key without admissions:write must receive 403');

    // Issue second key with admissions:write -> submit admission via /api/v1/admissions
    const keyCreate2 = await req('/developer/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
      body: JSON.stringify({
        subscriptionId: devSubId,
        schoolId: schoolAId,
        keyName: 'Write Admissions Key',
        scopes: ['usage:read', 'admissions:write'],
      }),
    });
    assert.strictEqual(keyCreate2.status, 201);
    const rawKey2 = String(keyCreate2.json.apiKey);

    const v1Admission = await req('/v1/admissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${rawKey2}` },
      body: JSON.stringify({
        schoolSlug: v1SchoolSlug,
        studentFullName: 'API Enrolled Student',
        gender: 'Female',
        parentFullName: 'API Guardian',
        parentEmail: 'apiguardian@test.org',
        parentPhone: '+237670008888',
      }),
    });
    assert.strictEqual(v1Admission.status, 201, 'Programmatic admission via /api/v1/admissions failed');
    assert.strictEqual(v1Admission.json.status, 'SUBMITTED');

    // Key rotation invalidates old key & authorizes new rotated key
    const rotRes = await req(`/developer/keys/${key1Id}/rotate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${devToken}` },
    });
    assert.strictEqual(rotRes.status, 200);
    const rotatedKey1 = String(rotRes.json.apiKey);
    assert.notStrictEqual(rotatedKey1, rawKey1);

    const oldKeyRejected = await req('/v1/schools', { headers: { 'X-API-Key': rawKey1 } });
    assert.strictEqual(oldKeyRejected.status, 401, 'Old rotated API key must immediately fail');

    const newKeyAccepted = await req('/v1/schools', { headers: { 'X-API-Key': rotatedKey1 } });
    assert.strictEqual(newKeyAccepted.status, 200, 'Rotated API key must authenticate');

    // Super Admin revokes key -> blocks immediately
    const adminRevoke = await req(`/saas/developer-api/keys/${key1Id}/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(adminRevoke.status, 200);

    const revokedKeyRejected = await req('/v1/schools', { headers: { 'X-API-Key': rotatedKey1 } });
    assert.strictEqual(revokedKeyRejected.status, 401, 'Revoked API key must immediately fail');

    // School announcements GET/POST/DELETE check (prevents undefined announcements array crash)
    const annCreate = await req('/school/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ title: 'Term 2 Closing Notice', body: 'Closing ceremony on Friday.', isPublic: true }),
    });
    assert.strictEqual(annCreate.status, 201);
    const annId = Number(annCreate.json.id);

    const annList = await req('/school/announcements', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(annList.status, 200);
    assert(Array.isArray(annList.json.announcements), 'GET /school/announcements must return announcements array');
    assert((annList.json.announcements as Array<{ id: number }>).some((a) => a.id === annId));

    const annDel = await req(`/school/announcements/${annId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(annDel.status, 200);

    // Ensure Developer API UI modules contain zero ad code
    const devPortalSrc = fs.readFileSync(path.join(origCwd, 'src/components/DeveloperApiPortal.tsx'), 'utf8');
    const devAdminSrc = fs.readFileSync(path.join(origCwd, 'src/components/admin/DeveloperApiAdminPanel.tsx'), 'utf8');
    assert(!devPortalSrc.includes('adsbygoogle') && !devAdminSrc.includes('adsbygoogle'), 'Developer API views must never render ads');

    // 43. WordPress Bridge & Non-Destructive Snapshot Export Verification
    const wpManifest = await req('/wp-bridge/manifest');
    assert.strictEqual(wpManifest.status, 200);
    assert.strictEqual(wpManifest.json.platform, 'KRR GLOBAL');

    const wpSnapDenied = await req('/wp-bridge/export-snapshot', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(wpSnapDenied.status, 403, 'School owner must not export platform-wide WP migration snapshot');

    const wpSnapOk = await req('/wp-bridge/export-snapshot', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(wpSnapOk.status, 200);
    assert(typeof wpSnapOk.json.sha256 === 'string' && wpSnapOk.json.sha256.length === 64, 'WP snapshot export must include SHA-256 digest');
    assert.strictEqual(wpSnapOk.json.nonDestructive, true);

    // 44. Public Contact Form SMTP-Only Enforcement & Encrypted Super Admin SMTP Config
    const badInquiry = await req('/public/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: 'A', email: 'not-an-email', subject: 'Hi', message: 'short' }),
    });
    assert.strictEqual(badInquiry.status, 400, 'Invalid contact inquiry must return 400');

    // Without SMTP configured, contact form MUST fail closed with 503 (never silently fake delivery)
    const noSmtpInquiry = await req('/public/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inquiryType: 'SCHOOL_ONBOARDING',
        fullName: 'Principal Emmanuel',
        email: 'emmanuel@school.test',
        phone: '+237677445566',
        schoolName: 'College Moderne Test',
        subject: 'Multi-Campus Onboarding Inquiry',
        message: 'We would like to onboard three campuses onto KRR GLOBAL with MTN MoMo.',
      }),
    });
    assert.strictEqual(noSmtpInquiry.status, 503, `Contact form must fail closed (503) when SMTP is unconfigured (got ${noSmtpInquiry.status})`);
    assert.strictEqual(noSmtpInquiry.json.code, 'SMTP_NOT_CONFIGURED');

    // Verify public settings expose ONLY safe boolean contact_smtp_configured (no credentials)
    const pubSaasPortalRes = await req('/public/saas-portal');
    assert.strictEqual(pubSaasPortalRes.status, 200);
    assert.strictEqual(
      (pubSaasPortalRes.json.settings as { contact_smtp_configured?: boolean }).contact_smtp_configured,
      false,
      'Public settings must accurately report contact_smtp_configured: false when SMTP is unset'
    );

    // Super Admin saves encrypted SMTP override settings -> masked readback never leaks password
    const saveSmtpRes = await req('/infrastructure/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        smtp_host_override: 'smtp.example.test',
        smtp_port_override: 587,
        smtp_secure_override: false,
        smtp_user_override: 'mailer@example.test',
        smtp_pass_override: 'SuperSecretSmtpPass!2026',
        smtp_from_override: 'noreply@example.test',
        smtp_sender_name: 'KRR GLOBAL Test Mailer',
      }),
    });
    assert.strictEqual(saveSmtpRes.status, 200, 'Super Admin must be able to save SMTP settings');
    const smtpRead = saveSmtpRes.json.settings as {
      smtp_host_override: string;
      smtp_pass_masked: string;
      smtp_pass_configured: boolean;
      smtp_pass_encrypted?: string;
    };
    assert.strictEqual(smtpRead.smtp_host_override, 'smtp.example.test');
    assert.strictEqual(smtpRead.smtp_pass_configured, true);
    assert.strictEqual(smtpRead.smtp_pass_masked, '••••••••');
    assert.strictEqual(smtpRead.smtp_pass_encrypted, undefined, 'Encrypted SMTP password must never be leaked in API responses');

    // Clear test SMTP override so later sections see clean unconfigured state
    const clearSmtpRes = await req('/infrastructure/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        smtp_host_override: '',
        smtp_user_override: '',
        smtp_from_override: '',
        clearSmtpPassword: true,
      }),
    });
    assert.strictEqual(clearSmtpRes.status, 200);

    const nonSuperInqRead = await req('/saas/inquiries', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(nonSuperInqRead.status, 403, 'School owner must not read platform-wide contact inquiries');

    const superInqList = await req('/saas/inquiries', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(superInqList.status, 200);

    // =========================================================================
    // 45. Unified Multi-Format Cloud Document & Media Vault (/api/files/*)
    // =========================================================================
    const sampleFiles: Array<{ name: string; mime: string; content: Buffer; bucket: string }> = [
      {
        name: 'official_circular.pdf',
        mime: 'application/pdf',
        content: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n'),
        bucket: 'school-documents',
      },
      {
        name: 'syllabus.docx',
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        content: Buffer.from('PK\x03\x04\x14\x00[Content_Types].xml word/document.xml', 'latin1'),
        bucket: 'school-documents',
      },
      {
        name: 'fee_sheet.xlsx',
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: Buffer.from('PK\x03\x04\x14\x00[Content_Types].xml xl/workbook.xml', 'latin1'),
        bucket: 'school-documents',
      },
      {
        name: 'orientation.pptx',
        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        content: Buffer.from('PK\x03\x04\x14\x00[Content_Types].xml ppt/presentation.xml', 'latin1'),
        bucket: 'school-documents',
      },
      {
        name: 'badge.png',
        mime: 'image/png',
        content: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]),
        bucket: 'profile-images',
      },
      {
        name: 'roster.csv',
        mime: 'text/csv',
        content: Buffer.from('name,class\nAlice,Form 1\n', 'utf8'),
        bucket: 'general-attachments',
      },
    ];

    const uploadedUuids: string[] = [];
    for (const sf of sampleFiles) {
      const fd = new FormData();
      fd.append('file', new Blob([new Uint8Array(sf.content)], { type: sf.mime }), sf.name);
      fd.append('bucket', sf.bucket);
      fd.append('entityType', 'acceptance_test');
      const upRes = await req('/files/upload', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
        body: fd,
      });
      assert.strictEqual(upRes.status, 201, `Upload failed for ${sf.name}: ${upRes.text}`);
      const fileRec = upRes.json.file as { file_uuid: string; storage_bucket: string; sha256: string };
      assert(fileRec.file_uuid && fileRec.sha256.length === 64);
      uploadedUuids.push(fileRec.file_uuid);
    }

    // Reject disguised executable payload (.exe MZ header uploaded as .pdf)
    const badExeFd = new FormData();
    badExeFd.append('file', new Blob([new Uint8Array(Buffer.from('MZ\x90\x00badbinary'))], { type: 'application/pdf' }), 'malware.pdf');
    badExeFd.append('bucket', 'school-documents');
    const badExeRes = await req('/files/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: badExeFd,
    });
    assert.strictEqual(badExeRes.status, 400, 'Disguised executable upload must be blocked with 400');

    // Cross-tenant file download & signed-url must be denied (403)
    const firstFileUuid = uploadedUuids[0];
    const crossSigned = await req(`/files/${firstFileUuid}/signed-url`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(crossSigned.status, 403, 'School B must not obtain signed URL for School A private file');

    const crossDownload = await req(`/files/${firstFileUuid}/download`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.strictEqual(crossDownload.status, 403, 'School B must not download School A private file');

    // Same-tenant signed URL & download succeed
    const ownSigned = await req(`/files/${firstFileUuid}/signed-url`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(ownSigned.status, 200);
    assert(typeof ownSigned.json.url === 'string' && ownSigned.json.url.length > 0);

    const ownDownload = await req(`/files/${firstFileUuid}/download`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(ownDownload.status, 200);
    assert(ownDownload.text.includes('%PDF-1.4'));

    // =========================================================================
    // 46. Infrastructure Control Centre RBAC, Encrypted SMTP, User Suspension,
    //     Verified Backups, Maintenance Mode & Audit Logging
    // =========================================================================
    const nonSuperInfra = await req('/infrastructure/overview', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(nonSuperInfra.status, 403, 'School owner must be blocked from Infrastructure Control Centre');

    const superInfra = await req('/infrastructure/overview', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(superInfra.status, 200, 'Platform Super Admin must access Infrastructure overview');
    assert(superInfra.json.database && superInfra.json.storage && superInfra.json.settings);

    const dbTablesRes = await req('/infrastructure/database/tables', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(dbTablesRes.status, 200);
    assert(Number(dbTablesRes.json.tableCount) >= 40, 'All KRR GLOBAL schema tables must be inspected');

    // Store encrypted SMTP override password and verify plaintext is never exposed
    const secretSmtpPass = 'SuperSecretSmtpPass_2026!';
    const putInfra = await req('/infrastructure/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        smtp_host_override: 'smtp.example.org',
        smtp_port_override: 587,
        smtp_user_override: 'mailer@krrglobal.online',
        smtp_pass_override: secretSmtpPass,
        smtp_from_override: 'noreply@krrglobal.online',
        auth_min_password_length: 8,
        auth_max_failed_attempts: 6,
      }),
    });
    assert.strictEqual(putInfra.status, 200);
    assert(!putInfra.text.includes(secretSmtpPass), 'SMTP password must never be echoed back in plaintext');
    assert.strictEqual((putInfra.json.settings as { smtp_pass_masked: string }).smtp_pass_masked, '••••••••');

    // Trigger verified cloud snapshot backup & download
    const backupTrigger = await req('/infrastructure/backups/trigger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ notes: 'Acceptance Section 46 backup' }),
    });
    assert.strictEqual(backupTrigger.status, 201);
    const backupRec = backupTrigger.json.backup as { backup_id: string; checksum_sha256: string; tables_count: number };
    assert(backupRec.backup_id.startsWith('bkp_') && backupRec.checksum_sha256.length === 64 && backupRec.tables_count >= 40);

    const backupDownload = await req(`/infrastructure/backups/${backupRec.backup_id}/download`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(backupDownload.status, 200);
    const parsedBackup = JSON.parse(backupDownload.text) as { tables: Record<string, unknown[]> };
    assert(Array.isArray(parsedBackup.tables?.schools) && parsedBackup.tables.schools.length >= 2);

    // User suspension immediately invalidates sessions, and cannot suspend self
    const selfSuspend = await req('/infrastructure/auth/users/1/status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.strictEqual(selfSuspend.status, 400, 'Super Admin must not suspend own active account');

    const toggleParentSuspend = await req(`/infrastructure/auth/users/${parentUserRow.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.strictEqual(toggleParentSuspend.status, 200);

    const suspendedCheck = await req('/students', { headers: { Authorization: `Bearer ${parentToken2}` } });
    assert.strictEqual(suspendedCheck.status, 401, 'Suspended user sessions must be immediately rejected');

    await req(`/infrastructure/auth/users/${parentUserRow.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: true }),
    });

    // Maintenance Mode returns 503 for general traffic while allowing Super Admin & login
    const maintOn = await req('/infrastructure/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        maintenance_mode: true,
        maintenance_message: 'Upgrading database to Neon PostgreSQL.',
      }),
    });
    assert.strictEqual(maintOn.status, 200);

    const tenantDuringMaint = await req('/public/schools', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(tenantDuringMaint.status, 503, 'Maintenance mode must return 503 to non-super-admin traffic');

    const superDuringMaint = await req('/infrastructure/overview', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(superDuringMaint.status, 200, 'Super Admin must retain Infrastructure access during maintenance');

    const maintOff = await req('/infrastructure/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ maintenance_mode: false }),
    });
    assert.strictEqual(maintOff.status, 200);

    const auditLogsRes = await req('/infrastructure/audit-logs', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(auditLogsRes.status, 200);
    assert(Array.isArray(auditLogsRes.json.logs) && auditLogsRes.json.logs.length >= 3);

    // =========================================================================
    // 48. Enterprise RBAC Catalog, Role Cloning, Duty Posts, User Provisioning,
    //     Mandatory First-Login Password Gate & Portal Fallback Alerts
    // =========================================================================
    const catalogRes = await req('/rbac/catalog', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(catalogRes.status, 200, 'School owner must load enterprise RBAC catalog');
    const catalogRoles = catalogRes.json.roles as Array<{
      id: number;
      code: string;
      school_id: number | null;
      portal_key: string;
      permissions: string[];
    }>;
    const bursarTemplate = catalogRoles.find((r) => r.code === 'bursar' && r.school_id === null);
    assert(bursarTemplate, 'Built-in bursar system template must be seeded in RBAC catalog');
    assert(
      (catalogRes.json.permissions as Array<{ permission_key: string }>).some(
        (p) => p.permission_key === 'payroll:manage'
      ),
      'Enterprise permission catalog must include payroll:manage'
    );

    // Non-Platform-Super-Admin must clone global templates instead of editing them directly
    const directTemplateEdit = await req(`/rbac/roles/${bursarTemplate.id}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ permissions: ['dashboard:view'] }),
    });
    assert.strictEqual(directTemplateEdit.status, 403, 'School owner must clone global template before modifying permissions');

    const cloneRoleRes = await req(`/rbac/roles/${bursarTemplate.id}/clone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        code: 'assistant_bursar_custom',
        nameEn: 'Assistant Bursar (Cashbook)',
        nameFr: 'Économe Adjoint (Caisse)',
        portalKey: 'bursar_portal',
      }),
    });
    assert.strictEqual(cloneRoleRes.status, 201, `Role clone failed: ${cloneRoleRes.text}`);
    const clonedRoleId = Number(cloneRoleRes.json.id);

    // Restrict cloned role permissions: allow finance:view + expenses:manage, withhold payroll:view
    const updateClonedPerms = await req(`/rbac/roles/${clonedRoleId}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        permissions: ['dashboard:view', 'reports:view', 'finance:view', 'expenses:manage', 'students:view'],
        portalKey: 'bursar_portal',
      }),
    });
    assert.strictEqual(updateClonedPerms.status, 200);

    // Organisational Duty Posts with reporting hierarchy
    const postsBefore = await req('/org/duty-posts', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(postsBefore.status, 200);
    const bursarPost = (postsBefore.json.dutyPosts as Array<{ id: number; code: string }>).find(
      (dp) => dp.code === 'BURSAR'
    );
    assert(bursarPost, 'School defaults must include BURSAR duty post');

    const createPostRes = await req('/org/duty-posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        code: 'DEPUTY_BURSAR',
        titleEn: 'Deputy Bursar',
        titleFr: 'Économe Adjoint',
        category: 'FINANCE',
        defaultRoleId: clonedRoleId,
        portalKey: 'bursar_portal',
        reportsToPostId: bursarPost.id,
        approvalAuthorityLevel: 3,
      }),
    });
    assert.strictEqual(createPostRes.status, 201, `Duty post creation failed: ${createPostRes.text}`);
    const deputyBursarPostId = Number(createPostRes.json.id);

    const postsAfter = await req('/org/duty-posts', { headers: { Authorization: `Bearer ${tokenA}` } });
    const createdPostRow = (postsAfter.json.dutyPosts as Array<{ id: number; reports_to_post_id: number | null }>).find(
      (dp) => dp.id === deputyBursarPostId
    );
    assert.strictEqual(createdPostRow?.reports_to_post_id, bursarPost.id, 'Duty post reporting line must persist');

    // Provision staff account via User Provisioning Center (blank password -> single-use activation link email, NEVER temporaryPassword)
    const provisionRes = await req('/users/provision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        fullName: 'Grace Ndongo',
        email: 'grace.bursar@horizon.test',
        phone: '+237677990011',
        role: 'assistant_bursar_custom',
        dutyPostId: deputyBursarPostId,
        portalKey: 'bursar_portal',
      }),
    });
    assert.strictEqual(provisionRes.status, 201, `User provisioning failed: ${provisionRes.text}`);
    assert.strictEqual(provisionRes.json.temporaryPassword, undefined, 'Provisioning response must NEVER contain temporaryPassword');
    assert.strictEqual(provisionRes.json.activationMethod, 'ACTIVATION_LINK_EMAIL');
    const provisionedUserId = Number(provisionRes.json.id);
    assert.strictEqual(provisionRes.json.mustChangePassword, true);

    const dbActivationTok = (await db
      .prepare(`SELECT id, token_hash, verified_at FROM account_verification_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1`)
      .get(provisionedUserId)) as { id: number; token_hash: string; verified_at: string | null } | undefined;
    assert(dbActivationTok && dbActivationTok.token_hash && !dbActivationTok.verified_at, 'Hashed activation token must be persisted');

    // Bind a known test secret via hashToken to exercise single-use activation endpoint end-to-end
    const graceActivationToken = 'test-grace-activation-token-12345';
    await db
      .prepare(`UPDATE account_verification_tokens SET token_hash = ? WHERE id = ?`)
      .run(hashToken(graceActivationToken), dbActivationTok.id);

    const activateGraceRes = await req('/auth/activate-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: graceActivationToken, newPassword: 'GraceActivated!2026' }),
    });
    assert.strictEqual(activateGraceRes.status, 200, `Account activation failed: ${activateGraceRes.text}`);

    // Replaying the single-use activation token must be rejected
    const replayActivateRes = await req('/auth/activate-account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: graceActivationToken, newPassword: 'GraceReplayAttempt!2026' }),
    });
    assert.strictEqual(replayActivateRes.status, 400, 'Replaying used activation token must fail');

    const dbUserCheck = (await db
      .prepare(`SELECT password_hash, must_change_password FROM users WHERE id = ?`)
      .get(provisionedUserId)) as { password_hash: string; must_change_password: number };
    assert(!dbUserCheck.password_hash.includes('GraceActivated!2026'), 'Stored password hash must never contain plaintext password');
    assert.strictEqual(Number(dbUserCheck.must_change_password), 0);

    // Ensure GET /users never leaks password_hash or temporaryPassword
    const usersDirectoryRes = await req('/users', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(usersDirectoryRes.status, 200);
    assert(!usersDirectoryRes.text.includes('password_hash'), 'GET /users must never leak password_hash');
    assert(!usersDirectoryRes.text.includes('temporaryPassword'), 'GET /users must never leak temporaryPassword');

    // Activated login: returns assignedPortal = 'bursar_portal' & cloned RBAC permissions
    const graceLogin1 = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'grace.bursar@horizon.test', password: 'GraceActivated!2026' }),
    });
    assert.strictEqual(graceLogin1.status, 200);
    const graceToken1 = String(graceLogin1.json.token);
    const graceUser1 = graceLogin1.json.user as {
      must_change_password: number;
      assignedPortal: string;
      permissions: string[];
    };
    assert.strictEqual(graceUser1.must_change_password, 0);
    assert.strictEqual(graceUser1.assignedPortal, 'bursar_portal');
    assert(graceUser1.permissions.includes('expenses:manage') && !graceUser1.permissions.includes('payroll:view'));

    // Live cloned-role RBAC enforcement: Grace can view expenses, blocked from payroll
    const graceExpRes = await req('/finance/expenses', { headers: { Authorization: `Bearer ${graceToken1}` } });
    assert.strictEqual(graceExpRes.status, 200);
    const gracePayRes = await req('/hr/payroll', { headers: { Authorization: `Bearer ${graceToken1}` } });
    assert.strictEqual(gracePayRes.status, 403, 'Cloned custom role without payroll:view must be denied payroll');

    // Admin password reset revokes active sessions and issues single-use reset link token (never temporaryPassword)
    const adminResetRes = await req(`/users/${provisionedUserId}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(adminResetRes.status, 200);
    assert.strictEqual(adminResetRes.json.temporaryPassword, undefined, 'Reset response must NEVER contain temporaryPassword');
    assert.strictEqual(adminResetRes.json.resetMethod, 'RESET_LINK_EMAIL');

    const graceOldSessionCheck = await req('/auth/me', { headers: { Authorization: `Bearer ${graceToken1}` } });
    assert.strictEqual(graceOldSessionCheck.status, 401, 'Admin password reset must immediately revoke active sessions');

    const dbResetTok = (await db
      .prepare(`SELECT id, token_hash, used_at FROM password_reset_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1`)
      .get(provisionedUserId)) as { id: number; token_hash: string; used_at: string | null } | undefined;
    assert(dbResetTok && dbResetTok.token_hash && !dbResetTok.used_at, 'Hashed reset token must be persisted');

    const graceResetToken = 'test-grace-reset-token-98765';
    await db
      .prepare(`UPDATE password_reset_tokens SET token_hash = ? WHERE id = ?`)
      .run(hashToken(graceResetToken), dbResetTok.id);

    const completeGraceReset = await req('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: graceResetToken, newPassword: 'GraceNewPassword!99' }),
    });
    assert.strictEqual(completeGraceReset.status, 200, `Reset completion failed: ${completeGraceReset.text}`);

    const replayResetRes = await req('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: graceResetToken, newPassword: 'GraceReplayPwd!99' }),
    });
    assert.strictEqual(replayResetRes.status, 400, 'Replaying single-use reset token must fail');

    const graceLogin2 = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'grace.bursar@horizon.test', password: 'GraceNewPassword!99' }),
    });
    assert.strictEqual(graceLogin2.status, 200);
    assert.strictEqual((graceLogin2.json.user as { must_change_password: number }).must_change_password, 0);
    const graceToken2 = String(graceLogin2.json.token);

    // Account suspension revokes sessions immediately & blocks login until reactivated
    const suspendGrace = await req(`/users/${provisionedUserId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ isActive: false, suspendedReason: 'End-of-term audit review' }),
    });
    assert.strictEqual(suspendGrace.status, 200);
    const graceSuspendedSession = await req('/auth/me', { headers: { Authorization: `Bearer ${graceToken2}` } });
    assert.strictEqual(graceSuspendedSession.status, 401, 'Suspending user must revoke active session immediately');

    const graceBlockedLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'grace.bursar@horizon.test', password: 'GraceNewPassword!99' }),
    });
    assert.strictEqual(graceBlockedLogin.status, 403, 'Suspended user must be blocked at login');

    await req(`/users/${provisionedUserId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ isActive: true }),
    });

    // Unconfigured portal fallback alert: custom role with non-existent portalKey routes to staff_workspace + creates OPEN alert
    const customPortalRoleRes = await req('/rbac/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        code: 'campus_chaplain_test',
        nameEn: 'Campus Chaplain',
        nameFr: 'Aumônier',
        portalKey: 'unmapped_chaplain_portal',
        permissions: ['dashboard:view'],
      }),
    });
    assert.strictEqual(customPortalRoleRes.status, 201);

    const provChaplain = await req('/users/provision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        fullName: 'Chaplain Paul',
        email: 'chaplain@horizon.test',
        password: 'ChaplainPass!123',
        role: 'campus_chaplain_test',
        portalKey: 'unmapped_chaplain_portal',
      }),
    });
    assert.strictEqual(provChaplain.status, 201);

    const chaplainLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'chaplain@horizon.test', password: 'ChaplainPass!123' }),
    });
    assert.strictEqual(chaplainLogin.status, 200);
    const chaplainUser = chaplainLogin.json.user as { assignedPortal: string; portalNeedsConfig: boolean };
    assert.strictEqual(chaplainUser.assignedPortal, 'staff_workspace', 'Unmapped portal must safely fall back to staff_workspace');
    assert.strictEqual(chaplainUser.portalNeedsConfig, true, 'Unmapped portal must flag portalNeedsConfig');

    const catalogWithAlert = await req('/rbac/catalog', { headers: { Authorization: `Bearer ${tokenA}` } });
    const portalAlerts = catalogWithAlert.json.portalAlerts as Array<{ id: number; requested_portal_key: string; status: string }>;
    const openAlert = portalAlerts.find((a) => a.requested_portal_key === 'unmapped_chaplain_portal' && a.status === 'OPEN');
    assert(openAlert, 'Login to unconfigured portal must raise an OPEN portal_config_alerts notification');

    const resolveAlert = await req(`/rbac/portal-alerts/${openAlert.id}/resolve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(resolveAlert.status, 200);

    // =========================================================================
    // 49. Strict Cross-Department Negative RBAC Isolation & Departmental Operations
    // =========================================================================
    async function provisionAndLogin(fullName: string, email: string, role: string, portalKey: string) {
      const pr = await req('/users/provision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({
          fullName,
          email,
          role,
          portalKey,
          password: 'DeptPassword!2026',
          mustChangePassword: false,
        }),
      });
      assert.strictEqual(pr.status, 201, `Failed provisioning ${role}: ${pr.text}`);
      const lg = await req('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'DeptPassword!2026' }),
      });
      assert.strictEqual(lg.status, 200);
      return {
        id: Number(pr.json.id),
        token: String(lg.json.token),
        user: lg.json.user as { assignedPortal: string; permissions: string[] },
      };
    }

    const principalAcc = await provisionAndLogin('Principal Nkeng', 'principal_ops@horizon.test', 'principal', 'principal_portal');
    const bursarAcc = await provisionAndLogin('Bursar Esther', 'bursar_ops@horizon.test', 'bursar', 'bursar_portal');
    const hrAcc = await provisionAndLogin('HR Officer Brice', 'hr_ops@horizon.test', 'hr_officer', 'hr_portal');
    const storeAcc = await provisionAndLogin('Storekeeper Eric', 'store_ops@horizon.test', 'inventory_officer', 'inventory_portal');
    const secAcc = await provisionAndLogin('Security Guard Leo', 'sec_ops@horizon.test', 'security_personnel', 'security_portal');
    const secretaryAcc = await provisionAndLogin('Secretary Nadine', 'secr_ops@horizon.test', 'school_secretary', 'secretary_portal');

    assert.strictEqual(principalAcc.user.assignedPortal, 'principal_portal');
    assert.strictEqual(bursarAcc.user.assignedPortal, 'bursar_portal');
    assert.strictEqual(hrAcc.user.assignedPortal, 'hr_portal');
    assert.strictEqual(storeAcc.user.assignedPortal, 'inventory_portal');
    assert.strictEqual(secAcc.user.assignedPortal, 'security_portal');
    assert.strictEqual(secretaryAcc.user.assignedPortal, 'secretary_portal');

    // Negative RBAC isolation matrix
    assert.strictEqual((await req('/finance/expenses', { headers: { Authorization: `Bearer ${teacherToken}` } })).status, 403);
    assert.strictEqual((await req('/hr/payroll', { headers: { Authorization: `Bearer ${teacherToken}` } })).status, 403);
    assert.strictEqual((await req('/security/overview', { headers: { Authorization: `Bearer ${teacherToken}` } })).status, 403);
    assert.strictEqual((await req('/audit-logs', { headers: { Authorization: `Bearer ${teacherToken}` } })).status, 403);
    assert.strictEqual((await req('/finance/summary-reports', { headers: { Authorization: `Bearer ${secAcc.token}` } })).status, 403);
    assert.strictEqual((await req('/hr/payroll', { headers: { Authorization: `Bearer ${secAcc.token}` } })).status, 403);
    assert.strictEqual((await req('/security/overview', { headers: { Authorization: `Bearer ${bursarAcc.token}` } })).status, 403);
    assert.strictEqual((await req('/welfare/records', { headers: { Authorization: `Bearer ${bursarAcc.token}` } })).status, 403);

    // 49a. Bursar Cashbook Expense & Summary Financial Report
    const expPost = await req('/finance/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bursarAcc.token}` },
      body: JSON.stringify({
        category: 'UTILITIES',
        title: 'Campus Generator Diesel Supply',
        amount: 35000,
        paymentMethod: 'CASH',
        payeeName: 'TotalEnergies Douala',
        expenseDate: '2026-12-10',
      }),
    });
    assert.strictEqual(expPost.status, 201);
    assert(String(expPost.json.expenseRef).startsWith('EXP-'));

    const finSummary = await req('/finance/summary-reports', {
      headers: { Authorization: `Bearer ${bursarAcc.token}` },
    });
    assert.strictEqual(finSummary.status, 200);
    const finTotals = finSummary.json.totals as { totalCollected: number; totalExpenses: number; netCashflow: number };
    assert(finTotals.totalExpenses >= 35000);
    assert.strictEqual(finTotals.netCashflow, finTotals.totalCollected - finTotals.totalExpenses);

    // 49b. HR & Payroll Batch Generation + Update
    const genPayroll = await req('/hr/payroll/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hrAcc.token}` },
      body: JSON.stringify({ payPeriod: '2026-12' }),
    });
    assert.strictEqual(genPayroll.status, 201);
    assert(Number(genPayroll.json.createdCount) >= 1);

    const payrollList = await req('/hr/payroll?payPeriod=2026-12', {
      headers: { Authorization: `Bearer ${hrAcc.token}` },
    });
    assert.strictEqual(payrollList.status, 200);
    const payrollRows = payrollList.json.payrollRecords as Array<{ id: number }>;
    assert(payrollRows.length >= 1);

    const payUpdate = await req(`/hr/payroll/${payrollRows[0].id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hrAcc.token}` },
      body: JSON.stringify({
        baseSalary: 180000,
        allowances: 25000,
        deductions: 5000,
        paymentStatus: 'PAID',
        paymentRef: 'SAL-202612-001',
      }),
    });
    assert.strictEqual(payUpdate.status, 200);
    assert.strictEqual(payUpdate.json.netPay, 200000);
    assert.strictEqual(payUpdate.json.paymentStatus, 'PAID');

    // 49c. Inventory, Negative Stock Guard & Procurement Approval
    const supPost = await req('/inventory/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storeAcc.token}` },
      body: JSON.stringify({ name: 'Cameroon Paper & Lab Supplies', phone: '+237677551122', category: 'STATIONERY' }),
    });
    assert.strictEqual(supPost.status, 201);

    const itemPost = await req('/inventory/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storeAcc.token}` },
      body: JSON.stringify({
        name: 'A4 Exam Answer Booklets (Pack)',
        category: 'STATIONERY',
        unit: 'PACK',
        quantityOnHand: 20,
        reorderLevel: 5,
        unitCost: 4500,
        supplierId: supPost.json.id,
      }),
    });
    assert.strictEqual(itemPost.status, 201);
    const invItemId = Number(itemPost.json.id);

    const stockOutOk = await req('/inventory/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storeAcc.token}` },
      body: JSON.stringify({ itemId: invItemId, movementType: 'STOCK_OUT', quantity: 5, referenceNote: 'Mock exams' }),
    });
    assert.strictEqual(stockOutOk.status, 201);
    assert.strictEqual(stockOutOk.json.newQty, 15);

    const stockOutOver = await req('/inventory/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storeAcc.token}` },
      body: JSON.stringify({ itemId: invItemId, movementType: 'STOCK_OUT', quantity: 50 }),
    });
    assert.strictEqual(stockOutOver.status, 400, 'Inventory stock-out cannot drive quantity below zero');

    const prPost = await req('/inventory/purchase-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storeAcc.token}` },
      body: JSON.stringify({
        supplierId: supPost.json.id,
        title: 'Procurement of 40 Answer Booklet Packs',
        estimatedTotal: 180000,
        justification: 'First term official exams stock replenishment',
      }),
    });
    assert.strictEqual(prPost.status, 201);
    const prId = Number(prPost.json.id);

    // Storekeeper cannot self-approve procurement
    const storeSelfApprove = await req(`/inventory/purchase-requests/${prId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${storeAcc.token}` },
      body: JSON.stringify({ decision: 'APPROVED' }),
    });
    assert.strictEqual(storeSelfApprove.status, 403, 'Storekeeper must not approve own procurement request');

    const principalApprovePr = await req(`/inventory/purchase-requests/${prId}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({ decision: 'APPROVED', reviewNote: 'Cleared for exam readiness.' }),
    });
    assert.strictEqual(principalApprovePr.status, 200);
    assert.strictEqual(principalApprovePr.json.status, 'APPROVED');

    // 49d. Campus Security & Gate Control
    const visIn = await req('/security/visitors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secAcc.token}` },
      body: JSON.stringify({
        visitorName: 'Inspector Mbarga',
        idDocumentNumber: 'CNI-114422',
        purpose: 'Regional Ministry Inspection',
        hostStaffName: 'Principal Nkeng',
      }),
    });
    assert.strictEqual(visIn.status, 201);
    const visOut = await req(`/security/visitors/${visIn.json.id}/checkout`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${secAcc.token}` },
    });
    assert.strictEqual(visOut.status, 200);

    const secInc = await req('/security/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secAcc.token}` },
      body: JSON.stringify({
        location: 'East Perimeter Gate',
        category: 'ACCESS_CONTROL',
        severity: 'LOW',
        description: 'Gate floodlight bulb replacement required',
      }),
    });
    assert.strictEqual(secInc.status, 201);
    assert.strictEqual(
      (
        await req(`/security/incidents/${secInc.json.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secAcc.token}` },
          body: JSON.stringify({ status: 'RESOLVED', actionTaken: 'Replaced LED floodlight.' }),
        })
      ).status,
      200
    );
    assert.strictEqual(
      (
        await req('/security/patrols', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secAcc.token}` },
          body: JSON.stringify({ checkpointName: 'Science Lab Block', status: 'ALL_CLEAR' }),
        })
      ).status,
      201
    );
    assert.strictEqual(
      (
        await req('/security/pickups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secAcc.token}` },
          body: JSON.stringify({ studentId, guardianName: 'Parent Jean', relationship: 'PARENT', idVerified: true }),
        })
      ).status,
      201
    );

    // 49e. School Secretary Correspondence, Verifiable Certificates & Public Registry Lookup
    const corrPost = await req('/secretary/correspondence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretaryAcc.token}` },
      body: JSON.stringify({
        direction: 'OUTGOING',
        subject: 'Official Term Calendar Circular',
        senderOrRecipient: 'MINESEC Regional Delegation',
        category: 'MINISTRY',
      }),
    });
    assert.strictEqual(corrPost.status, 201);

    const certPost = await req('/secretary/certificates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretaryAcc.token}` },
      body: JSON.stringify({
        studentId,
        certificateType: 'ENROLLMENT_ATTESTATION',
        title: 'Official Certificate of School Attendance 2026/2027',
      }),
    });
    assert.strictEqual(certPost.status, 201);
    const certId = Number(certPost.json.id);
    const certCode = String(certPost.json.verificationCode);
    assert(certCode.startsWith('KRR-CERT-'));

    // Draft certificate must NOT be publicly verifiable before official issuance
    const publicDraftCheck = await req(`/public/verify-certificate/${certCode}`);
    assert.strictEqual(publicDraftCheck.status, 404);

    // Approve and officially issue the certificate draft
    const approveCert = await req(`/secretary/certificates/${certId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secretaryAcc.token}` },
    });
    assert.strictEqual(approveCert.status, 200);
    const issueCert = await req(`/secretary/certificates/${certId}/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretaryAcc.token}` },
      body: JSON.stringify({}),
    });
    assert.strictEqual(issueCert.status, 200);

    const publicCertValid = await req(`/public/verify-certificate/${certCode}`);
    assert.strictEqual(publicCertValid.status, 200);
    assert.strictEqual(publicCertValid.json.verified, true);

    // Parent can view issued certificate for their linked child (re-login after Section 46 suspension reset)
    const parentReLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jean@parent.test', password: 'ParentChanged2026!' }),
    });
    assert.strictEqual(parentReLogin.status, 200);
    const parentToken3 = String(parentReLogin.json.token);

    const parentCerts = await req('/secretary/certificates', {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(parentCerts.status, 200);
    assert(
      (parentCerts.json.certificates as Array<{ verification_code: string }>).some(
        (c) => c.verification_code === certCode
      ),
      'Parent must view issued official certificates for linked child'
    );

    // Revoking certificate marks public lookup unverified
    const revokeCert = await req(`/secretary/certificates/${certId}/revoke`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretaryAcc.token}` },
      body: JSON.stringify({ reason: 'Superseded by updated class placement certificate' }),
    });
    assert.strictEqual(revokeCert.status, 200);

    const publicCertRevoked = await req(`/public/verify-certificate/${certCode}`);
    assert.strictEqual(publicCertRevoked.status, 200);
    assert.strictEqual(publicCertRevoked.json.verified, false);
    assert.strictEqual((publicCertRevoked.json.certificate as { status: string }).status, 'REVOKED');

    // 49f. Student Welfare, Student Lifecycle Promotion & Parent Meeting Requests
    const welfarePost = await req('/welfare/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({
        studentId,
        category: 'COUNSELING',
        summary: 'Study habit coaching & exam confidence check-in',
        interventionPlan: 'Bi-weekly counselor follow-up',
      }),
    });
    assert.strictEqual(welfarePost.status, 201);
    assert.strictEqual(
      (
        await req(`/welfare/records/${welfarePost.json.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
          body: JSON.stringify({ status: 'RESOLVED' }),
        })
      ).status,
      200
    );

    const schoolCfg2 = await req('/school/academics-config', { headers: { Authorization: `Bearer ${principalAcc.token}` } });
    const allSchoolClasses = schoolCfg2.json.classes as Array<{ id: number }>;
    const secondClassId = allSchoolClasses.find((c) => c.id !== firstClassId)?.id ?? firstClassId;

    const promoRes = await req(`/students/${studentId}/lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({
        eventType: 'PROMOTED',
        toClassId: secondClassId,
        reason: 'Passed end-of-year promotion council',
      }),
    });
    assert.strictEqual(promoRes.status, 201);

    const lifecycleList = await req(`/students/${studentId}/lifecycle`, {
      headers: { Authorization: `Bearer ${principalAcc.token}` },
    });
    assert.strictEqual(lifecycleList.status, 200);
    assert(
      (lifecycleList.json.events as Array<{ event_type: string }>).some((e) => e.event_type === 'PROMOTED'),
      'Student lifecycle timeline must include PROMOTED event'
    );

    // Parent requests meeting -> Secretary confirms
    const pMtgPost = await req('/parent-meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${parentToken3}` },
      body: JSON.stringify({
        studentId,
        preferredDate: '2026-12-18',
        preferredTime: '10:30',
        subject: 'Discuss mid-term study support',
        notes: 'Available Friday morning',
      }),
    });
    assert.strictEqual(pMtgPost.status, 201);

    const pMtgConfirm = await req(`/parent-meetings/${pMtgPost.json.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretaryAcc.token}` },
      body: JSON.stringify({ status: 'CONFIRMED', staffResponse: 'Confirmed for Friday 10:30 AM at Registry Desk.' }),
    });
    assert.strictEqual(pMtgConfirm.status, 200);

    // Executive tasks, meetings, executive summary & centralized enterprise audit logs
    const execTaskPost = await req('/executive/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({
        title: 'Finalize First Term Report Card Moderation',
        priority: 'HIGH',
        assignedToUserId: secretaryAcc.id,
      }),
    });
    assert.strictEqual(execTaskPost.status, 201);
    assert.strictEqual(
      (
        await req(`/executive/tasks/${execTaskPost.json.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretaryAcc.token}` },
          body: JSON.stringify({ status: 'COMPLETED' }),
        })
      ).status,
      200
    );

    const execSummaryRes = await req('/reports/executive-summary', {
      headers: { Authorization: `Bearer ${principalAcc.token}` },
    });
    assert.strictEqual(execSummaryRes.status, 200);
    assert(Number(execSummaryRes.json.activeStudents) >= 1 && Number(execSummaryRes.json.activeStaff) >= 6);

    const tenantAuditLogs = await req('/audit-logs', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(tenantAuditLogs.status, 200);
    assert(
      (tenantAuditLogs.json.logs as Array<{ action: string }>).some((l) => l.action === 'CERTIFICATE_ISSUED'),
      'Centralized enterprise audit log must record CERTIFICATE_ISSUED'
    );

    // =========================================================================
    // 50. Configurable Grading Scales, Overlap Validation & Score Evaluation
    // =========================================================================
    const rcCfgBefore = await req('/school/report-card-config', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(rcCfgBefore.status, 200);
    assert(Array.isArray(rcCfgBefore.json.commentCategories) && (rcCfgBefore.json.commentCategories as unknown[]).length >= 1);

    // Overlapping bands must be rejected with 400
    const badScaleRes = await req('/school/report-card-config/grading-scales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        nameEn: 'Broken Overlap Scale',
        nameFr: 'Barème Invalide',
        maxScore: 20,
        passingScore: 10,
        bands: [
          { minScore: 0, maxScore: 12, gradeLetter: 'C', gpaPoints: 2, remarkEn: 'Fair', remarkFr: 'Passable', isPassing: true },
          { minScore: 10, maxScore: 20, gradeLetter: 'A', gpaPoints: 4, remarkEn: 'Excellent', remarkFr: 'Excellent', isPassing: true },
        ],
      }),
    });
    assert.strictEqual(badScaleRes.status, 400, 'Overlapping grading scale bands must be rejected');

    // Valid non-overlapping bilingual scale succeeds and evaluates score accurately
    const goodScaleRes = await req('/school/report-card-config/grading-scales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        nameEn: 'Custom Bilingual 20-Point Scale',
        nameFr: 'Barème Bilingue Personnalisé /20',
        educationSystem: 'ALL',
        maxScore: 20,
        passingScore: 10,
        isDefault: true,
        bands: [
          { minScore: 16, maxScore: 20, gradeLetter: 'A+', gpaPoints: 4.0, remarkEn: 'Distinction', remarkFr: 'Très Bien', isPassing: true, sortOrder: 1 },
          { minScore: 10, maxScore: 15.99, gradeLetter: 'B', gpaPoints: 3.0, remarkEn: 'Good', remarkFr: 'Bien', isPassing: true, sortOrder: 2 },
          { minScore: 0, maxScore: 9.99, gradeLetter: 'D', gpaPoints: 1.0, remarkEn: 'Remedial', remarkFr: 'Insuffisant', isPassing: false, sortOrder: 3 },
        ],
      }),
    });
    assert.strictEqual(goodScaleRes.status, 201, `Valid scale save failed: ${goodScaleRes.text}`);

    const scoreEvalRes = await req('/school/report-card-config/test-score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ score: 17.5, educationSystem: 'ALL' }),
    });
    assert.strictEqual(scoreEvalRes.status, 200);
    assert.strictEqual(scoreEvalRes.json.gradeLetter, 'A+');
    assert.strictEqual(scoreEvalRes.json.remarkFr, 'Très Bien');

    // =========================================================================
    // 51. Bilingual EN/FR Governance, Class Language Overrides & Translations
    // =========================================================================
    const firstCommentCat = (rcCfgBefore.json.commentCategories as Array<{ id: number }>)[0];
    // Missing French comment while bilingualEnabled is true must fail (400)
    const missingFrComment = await req('/school/report-card-config/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        categoryId: firstCommentCat.id,
        commentEn: 'Strong analytical participation',
        commentFr: '',
      }),
    });
    assert.strictEqual(missingFrComment.status, 400, 'Bilingual comment bank entry missing French text must fail with 400');

    const validBiComment = await req('/school/report-card-config/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        categoryId: firstCommentCat.id,
        commentEn: 'Strong analytical participation',
        commentFr: 'Forte participation analytique',
      }),
    });
    assert.strictEqual(validBiComment.status, 201);

    const clsLangPatch = await req(`/classes/${firstClassId}/language`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ languageMode: 'fr', terminologyMode: 'francophone', academicSection: 'FRANCOPHONE' }),
    });
    assert.strictEqual(clsLangPatch.status, 200);

    const transPut = await req('/translations', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        locale: 'fr',
        translationKey: 'reportCard.councilDecision',
        valueText: 'Décision Officielle du Conseil de Classe',
      }),
    });
    assert.strictEqual(transPut.status, 200);
    const transGet = await req(`/translations?schoolId=${schoolAId}`, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(transGet.status, 200);
    assert.strictEqual(
      ((transGet.json.fr as Record<string, string>) || {})['reportCard.councilDecision'],
      'Décision Officielle du Conseil de Classe'
    );

    // =========================================================================
    // 52. Cameroon XAF Currency Default, Verified FX & Historical Snapshots
    // =========================================================================
    const platCurrencies = await req('/platform/currencies');
    assert.strictEqual(platCurrencies.status, 200);
    const xafEntry = (platCurrencies.json.currencies as Array<{ code: string; symbol: string; decimal_precision: number }>).find(
      (c) => c.code === 'XAF'
    );
    assert(xafEntry && xafEntry.symbol === 'FCFA' && xafEntry.decimal_precision === 0, 'Platform catalog must default XAF to FCFA precision 0');

    // School in CM cannot arbitrarily switch currency to EUR unless Super Admin enables it
    const deniedCurrSwitch = await req('/school/currency-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ currency: 'EUR' }),
    });
    assert.strictEqual(deniedCurrSwitch.status, 403, 'Tenant currency switch without Super Admin authorization must fail');

    // Record expense and inspect existing invoice while school currency is XAF
    const xafInvsBefore = await req('/invoices', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(xafInvsBefore.status, 200);
    const xafInvId = Number((xafInvsBefore.json.invoices as Array<{ id: number }>)[0].id);

    const xafExpPost = await req('/finance/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        category: 'SUPPLIES',
        title: 'XAF Chalk & Paper Purchase',
        amount: 18500,
        expenseDate: '2026-12-10',
      }),
    });
    assert.strictEqual(xafExpPost.status, 201);
    const xafExpId = Number(xafExpPost.json.id);

    // Super Admin authorizes USD & EUR for schoolA, then school switches currency to USD
    const allowMulti = await req(`/saas/schools/${schoolAId}/currency-permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ allowedCurrencies: ['XAF', 'USD', 'EUR'], multiCurrencyEnabled: true }),
    });
    assert.strictEqual(allowMulti.status, 200);

    const switchUsd = await req('/school/currency-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ currency: 'USD' }),
    });
    assert.strictEqual(switchUsd.status, 200);
    assert.strictEqual((switchUsd.json.config as { currency: string }).currency, 'USD');

    // Historical XAF invoice & expense preserve immutable XAF / FCFA snapshots!
    const histInvRow = (await db
      .prepare(`SELECT currency_snapshot, currency_label_snapshot FROM student_invoices WHERE id = ?`)
      .get(xafInvId)) as { currency_snapshot: string; currency_label_snapshot: string };
    assert.strictEqual(histInvRow.currency_snapshot, 'XAF');
    assert.strictEqual(histInvRow.currency_label_snapshot, 'FCFA');

    const histExpRow = (await db
      .prepare(`SELECT currency, currency_label_snapshot FROM school_expenses WHERE id = ?`)
      .get(xafExpId)) as { currency: string; currency_label_snapshot: string };
    assert.strictEqual(histExpRow.currency, 'XAF');
    assert.strictEqual(histExpRow.currency_label_snapshot, 'FCFA');

    // Missing FX rate returns 400 (never fabricated), verified rate converts accurately
    const missingFx = await req('/school/fx-convert?amount=100&from=GBP&to=XAF', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(missingFx.status, 400, 'Missing exchange rate must fail instead of fabricating conversion');

    const addFx = await req('/exchange-rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ baseCurrency: 'USD', quoteCurrency: 'XAF', rate: 615, effectiveDate: '2026-12-10', source: 'BEAC_OFFICIAL' }),
    });
    assert.strictEqual(addFx.status, 201);

    const verifiedFx = await req('/school/fx-convert?amount=100&from=USD&to=XAF', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(verifiedFx.status, 200);
    assert.strictEqual(Number(verifiedFx.json.convertedAmount), 61500);

    // =========================================================================
    // 53. Report Card Conduct, Workflow Transitions, Multi-Page PDF & Amendments
    // =========================================================================
    const conductPut = await req(`/students/${studentId}/conduct`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({
        term: 'Term 3',
        justifiedAbsencesHours: 2,
        unjustifiedAbsencesHours: 0,
        latenessCount: 1,
        warningsCount: 0,
        reprimandsCount: 0,
        suspensionsDays: 0,
        conductRating: 'VERY_GOOD',
        workAppreciationEn: 'Consistent laboratory diligence',
        workAppreciationFr: 'Assiduité exemplaire au laboratoire',
        classTeacherComment: 'Keep maintaining high precision in mathematics.',
        principalComment: 'Approved for honours progression.',
        councilDecision: 'Promoted with Honours / Admis avec Tableau d’Honneur',
      }),
    });
    assert.strictEqual(conductPut.status, 200, `Conduct update failed: ${conductPut.text}`);

    // SUBMIT -> VERIFY -> APPROVE (parent must still be blocked 403 prior to PUBLISH)
    assert.strictEqual(
      (
        await req(`/students/${studentId}/report-card/workflow`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
          body: JSON.stringify({ action: 'SUBMIT', term: 'Term 3' }),
        })
      ).status,
      200
    );
    assert.strictEqual(
      (
        await req(`/students/${studentId}/report-card/workflow`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
          body: JSON.stringify({ action: 'VERIFY', term: 'Term 3' }),
        })
      ).status,
      200
    );
    assert.strictEqual(
      (
        await req(`/students/${studentId}/report-card/workflow`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
          body: JSON.stringify({ action: 'APPROVE', term: 'Term 3' }),
        })
      ).status,
      200
    );

    const parentBlockedBeforePub = await req(`/students/${studentId}/report-card?term=Term%203&format=json`, {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(parentBlockedBeforePub.status, 403, 'Parent must be blocked from unpublished report cards');

    // AMEND before publish or without reason must fail
    const badAmendNoReason = await req(`/students/${studentId}/report-card/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({ action: 'PUBLISH', term: 'Term 3' }),
    });
    assert.strictEqual(badAmendNoReason.status, 200, `Publish failed: ${badAmendNoReason.text}`);
    assert.strictEqual(badAmendNoReason.json.workflowStatus, 'PUBLISHED');
    assert.strictEqual(Number(badAmendNoReason.json.versionNumber), 1);

    // Parent now sees PUBLISHED v1 packet & can download multi-page PDF
    const parentPubRes = await req(`/students/${studentId}/report-card?term=Term%203&format=json`, {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(parentPubRes.status, 200, `Parent published packet failed: ${parentPubRes.text}`);
    assert.strictEqual((parentPubRes.json.packet as { workflowStatus: string; versionNumber: number })?.workflowStatus, 'PUBLISHED');
    assert.strictEqual((parentPubRes.json.packet as { versionNumber: number })?.versionNumber, 1);

    const parentPdfRes = await fetch(`${base}/students/${studentId}/report-card?term=Term%203&format=pdf`, {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(parentPdfRes.status, 200);
    const pdfBytes = Buffer.from(await parentPdfRes.arrayBuffer());
    assert(pdfBytes.subarray(0, 5).toString('utf8') === '%PDF-', 'Generated multi-page report card must be a valid PDF');

    // AMEND without reason -> 400; AMEND with reason -> creates v2 DRAFT while parent still sees v1 PUBLISHED!
    const amendMissingReason = await req(`/students/${studentId}/report-card/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({ action: 'AMEND', term: 'Term 3', amendmentReason: '' }),
    });
    assert.strictEqual(amendMissingReason.status, 400, 'AMEND without amendmentReason must fail with 400');

    const amendV2 = await req(`/students/${studentId}/report-card/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({ action: 'AMEND', term: 'Term 3', amendmentReason: 'Correcting Term 3 chemistry practical rounding' }),
    });
    assert.strictEqual(amendV2.status, 200);
    assert.strictEqual(amendV2.json.workflowStatus, 'DRAFT');
    assert.strictEqual(Number(amendV2.json.versionNumber), 2);

    const parentVersionsRes = await req(`/students/${studentId}/report-card/versions?term=Term%203`, {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(parentVersionsRes.status, 200);
    const visibleVers = parentVersionsRes.json.versions as Array<{ version_number: number; workflow_status: string }>;
    assert(visibleVers.every((v) => v.workflow_status === 'PUBLISHED'), 'Parents must only see PUBLISHED report card versions');
    assert(visibleVers.some((v) => Number(v.version_number) === 1), 'v1 PUBLISHED snapshot must remain accessible');

    // =========================================================================
    // 54. Report Card Draft Editing, Override Audit, Approval Gating & A4 DOCX
    // =========================================================================
    const pubPacketSubjects = ((parentPubRes.json.packet as { subjects?: Array<{ subjectId: number; subjectName: string }> })?.subjects || []);
    const fallbackSubjRow = (await db
      .prepare(`SELECT id FROM subjects WHERE school_id = ? ORDER BY id ASC LIMIT 1`)
      .get(schoolAId)) as { id: number } | undefined;
    const overrideSubjectId = Number(pubPacketSubjects[0]?.subjectId ?? fallbackSubjRow?.id ?? 0);
    assert(overrideSubjectId > 0, 'A valid school subject must exist for draft override testing');

    // v2 is currently DRAFT (from amendV2 above): official download & Word export MUST return 403!
    const draftPdfBlocked = await fetch(`${base}/students/${studentId}/report-card?term=Term%203&format=pdf&download=1`, {
      headers: { Authorization: `Bearer ${principalAcc.token}` },
    });
    assert.strictEqual(draftPdfBlocked.status, 403, 'Official PDF download of DRAFT v2 must be gated (403)');

    const draftDocxBlocked = await fetch(`${base}/students/${studentId}/report-card?term=Term%203&format=docx`, {
      headers: { Authorization: `Bearer ${principalAcc.token}` },
    });
    assert.strictEqual(draftDocxBlocked.status, 403, 'Official DOCX export of DRAFT v2 must be gated (403)');

    // Inline draft edit via PATCH /api/students/:id/report-card/draft
    const draftEditRes = await req(`/students/${studentId}/report-card/draft`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
      body: JSON.stringify({
        term: 'Term 3',
        conduct: {
          conductRating: 'EXCELLENT',
          conductCommentEn: 'Exemplary laboratory discipline and leadership.',
          conductCommentFr: 'Discipline exemplaire et esprit d’initiative.',
          classTeacherComment: 'Updated draft teacher appraisal after rounding correction.',
          principalComment: 'Verified for official Term 3 publication.',
          councilDecision: 'Promoted with Honours / Tableau d’Honneur',
        },
        gradeOverrides: [
          {
            subjectId: overrideSubjectId,
            caScore: 17,
            examScore: 18,
            totalScore: 17.5,
            remarks: 'Honours distinction after practical re-check',
            reason: 'Practical script re-totaled in staff council',
          },
        ],
      }),
    });
    assert.strictEqual(draftEditRes.status, 200, `Draft edit failed: ${draftEditRes.text}`);
    assert(draftEditRes.json.translationCheck !== undefined, 'Draft edit must return translationCheck summary');
    assert.strictEqual(Number(draftEditRes.json.overrideCount), 1);

    const overrideAuditRow = (await db
      .prepare(
        `SELECT student_id, subject_id, reason FROM report_card_grade_overrides
         WHERE school_id = ? AND student_id = ? AND subject_id = ? AND term = 'Term 3'
         ORDER BY id DESC LIMIT 1`
      )
      .get(schoolAId, studentId, overrideSubjectId)) as { student_id: number; subject_id: number; reason: string } | undefined;
    assert(overrideAuditRow && overrideAuditRow.reason.includes('Practical script'), 'Grade override audit row must be persisted');

    // Transition v2 DRAFT -> SUBMIT -> VERIFY -> APPROVE -> PUBLISH
    for (const action of ['SUBMIT', 'VERIFY', 'APPROVE', 'PUBLISH']) {
      const wfStep = await req(`/students/${studentId}/report-card/workflow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${principalAcc.token}` },
        body: JSON.stringify({ action, term: 'Term 3' }),
      });
      assert.strictEqual(wfStep.status, 200, `Workflow ${action} on v2 failed: ${wfStep.text}`);
    }

    // Now v2 PDF download & genuine A4 .docx export succeed with Content-Disposition + Content-Length
    const v2PdfDownload = await fetch(`${base}/students/${studentId}/report-card/versions/2/pdf?term=Term%203&download=1`, {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(v2PdfDownload.status, 200);
    assert(
      (v2PdfDownload.headers.get('content-disposition') || '').includes('attachment'),
      'PDF download=1 must send attachment Content-Disposition header'
    );
    assert(Number(v2PdfDownload.headers.get('content-length') || 0) > 100, 'PDF download must include Content-Length');
    const v2PdfBuf = Buffer.from(await v2PdfDownload.arrayBuffer());
    assert.strictEqual(v2PdfBuf.subarray(0, 5).toString('utf8'), '%PDF-');

    const v2DocxRes = await fetch(`${base}/students/${studentId}/report-card/versions/2/docx?term=Term%203`, {
      headers: { Authorization: `Bearer ${parentToken3}` },
    });
    assert.strictEqual(v2DocxRes.status, 200, 'Published v2 Word (.docx) export must succeed');
    assert(
      (v2DocxRes.headers.get('content-disposition') || '').includes('.docx'),
      'Word export must expose .docx filename in Content-Disposition'
    );
    const docxBuf = Buffer.from(await v2DocxRes.arrayBuffer());
    assert.strictEqual(docxBuf.subarray(0, 2).toString('utf8'), 'PK', 'DOCX export must be a valid ZIP archive');

    // Parse ZIP central directory to extract word/document.xml and verify A4 twips (11906 x 16838)
    const extractZipTextEntry = (zipBuf: Buffer, targetName: string): string => {
      let eocdOffset = -1;
      for (let i = zipBuf.length - 22; i >= 0 && i >= zipBuf.length - 65558; i--) {
        if (zipBuf.readUInt32LE(i) === 0x06054b50) {
          eocdOffset = i;
          break;
        }
      }
      assert(eocdOffset >= 0, 'ZIP EOCD header not found in DOCX');
      const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
      let cdPtr = zipBuf.readUInt32LE(eocdOffset + 16);
      for (let idx = 0; idx < totalEntries; idx++) {
        assert.strictEqual(zipBuf.readUInt32LE(cdPtr), 0x02014b50, 'Invalid ZIP central directory entry');
        const compMethod = zipBuf.readUInt16LE(cdPtr + 10);
        const compSize = zipBuf.readUInt32LE(cdPtr + 20);
        const nameLen = zipBuf.readUInt16LE(cdPtr + 28);
        const extraLen = zipBuf.readUInt16LE(cdPtr + 30);
        const commentLen = zipBuf.readUInt16LE(cdPtr + 32);
        const localOffset = zipBuf.readUInt32LE(cdPtr + 42);
        const entryName = zipBuf.subarray(cdPtr + 46, cdPtr + 46 + nameLen).toString('utf8');
        if (entryName === targetName) {
          const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
          const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
          const dataStart = localOffset + 30 + localNameLen + localExtraLen;
          const rawSlice = zipBuf.subarray(dataStart, dataStart + compSize);
          const outBuf = compMethod === 0 ? rawSlice : zlib.inflateRawSync(rawSlice);
          return outBuf.toString('utf8');
        }
        cdPtr += 46 + nameLen + extraLen + commentLen;
      }
      throw new Error(`ZIP entry ${targetName} not found in DOCX`);
    };

    const documentXml = extractZipTextEntry(docxBuf, 'word/document.xml');
    assert(documentXml.includes('w:w="11906"'), 'DOCX A4 width (11906 twips) must be encoded in word/document.xml');
    assert(documentXml.includes('w:h="16838"'), 'DOCX A4 height (16838 twips) must be encoded in word/document.xml');

    // =========================================================================
    // 55. Visual Cover Designer Layout Save, Duplicate & Version History Restore
    // =========================================================================
    const currentTpl = rcCfgBefore.json.template as {
      name: string;
      coverLayout: {
        front: Record<string, unknown>;
        back: Record<string, unknown>;
      };
    };
    const customCoverLayout = {
      ...currentTpl.coverLayout,
      front: {
        ...currentTpl.coverLayout.front,
        marginMm: 14,
        borderHex: '#1D4ED8',
      },
      back: {
        ...currentTpl.coverLayout.back,
        marginMm: 14,
        showQrVerification: true,
      },
    };
    const tplSaveRes = await req('/school/report-card-config/template', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        name: 'KRR Designer Cover v2',
        bannerColor: '#0F2942',
        accentColor: '#1D4ED8',
        coverLayout: customCoverLayout,
        versionLabel: 'Designer Acceptance Snapshot',
      }),
    });
    assert.strictEqual(tplSaveRes.status, 200, `Template coverLayout save failed: ${tplSaveRes.text}`);

    const tplDupRes = await req('/school/report-card-config/template/duplicate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: 'KRR Designer Copy' }),
    });
    assert.strictEqual(tplDupRes.status, 201, `Template duplicate failed: ${tplDupRes.text}`);

    const tplVersRes = await req('/school/report-card-config/template/versions', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(tplVersRes.status, 200);
    const tplVersions = tplVersRes.json.versions as Array<{ id: number; version_number: number }>;
    assert(tplVersions.length >= 2, 'Template version history must record save and duplicate snapshots');

    const restoreTargetId = tplVersions[tplVersions.length - 1].id;
    const tplRestoreRes = await req(`/school/report-card-config/template/versions/${restoreTargetId}/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(tplRestoreRes.status, 200, `Template version restore failed: ${tplRestoreRes.text}`);

    // =========================================================================
    // 56. Subscription Expiration Enforcement (HTTP 402) & Expiry Reminders
    // =========================================================================
    const savedSchoolASub = (await db
      .prepare(`SELECT id, status, ends_at, grace_ends_at FROM school_subscriptions WHERE school_id = ? ORDER BY id DESC LIMIT 1`)
      .get(schoolAId)) as { id: number; status: string; ends_at: string; grace_ends_at: string | null } | undefined;
    assert(savedSchoolASub, 'School A must have a subscription row');

    const pastEndsIso = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const pastGraceIso = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await db
      .prepare(`UPDATE school_subscriptions SET ends_at = ?, grace_ends_at = ? WHERE id = ?`)
      .run(pastEndsIso, pastGraceIso, savedSchoolASub.id);

    try {
      const blockedTenantRes = await req('/students', {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(blockedTenantRes.status, 402, `Expired subscription must block tenant routes with 402, got ${blockedTenantRes.status}`);
      assert.strictEqual(blockedTenantRes.json.code, 'SUBSCRIPTION_EXPIRED');

      // Billing endpoint must remain reachable (200) for renewal proof submission
      const allowedBillingRes = await req('/school/subscription', {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.strictEqual(allowedBillingRes.status, 200, 'Subscription renewal screen must remain accessible when expired');

      // Tenant student data must remain 100% preserved in the database
      const preservedCnt = (await db
        .prepare(`SELECT COUNT(*) AS cnt FROM students WHERE school_id = ?`)
        .get(schoolAId)) as { cnt: number };
      assert(Number(preservedCnt.cnt) >= 1, 'Expired subscription must preserve all student records');

      // Trigger automated subscription expiry reminders twice -> must persist & deduplicate
      const remRun1 = await req('/saas/subscription-notifications/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}` },
      });
      assert.strictEqual(remRun1.status, 200, `Expiry reminder run failed: ${remRun1.text}`);

      const notifCount1 = Number(
        (
          (await db
            .prepare(`SELECT COUNT(*) AS cnt FROM subscription_notifications WHERE school_id = ?`)
            .get(schoolAId)) as { cnt: number }
        ).cnt
      );
      assert(notifCount1 >= 1, 'Overdue subscription notification log must be persisted');

      const remRun2 = await req('/saas/subscription-notifications/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}` },
      });
      assert.strictEqual(remRun2.status, 200);
      const notifCount2 = Number(
        (
          (await db
            .prepare(`SELECT COUNT(*) AS cnt FROM subscription_notifications WHERE school_id = ?`)
            .get(schoolAId)) as { cnt: number }
        ).cnt
      );
      assert.strictEqual(notifCount2, notifCount1, 'Immediate re-run must deduplicate existing subscription reminders');

      const saasNotifList = await req('/saas/subscription-notifications', {
        headers: { Authorization: `Bearer ${superToken}` },
      });
      assert.strictEqual(saasNotifList.status, 200);
      assert((saasNotifList.json.notifications as unknown[]).length >= 1);
    } finally {
      // Always restore School A active subscription so subsequent tests resume cleanly
      await db
        .prepare(`UPDATE school_subscriptions SET status = ?, ends_at = ?, grace_ends_at = ? WHERE id = ?`)
        .run(savedSchoolASub.status, savedSchoolASub.ends_at, savedSchoolASub.grace_ends_at, savedSchoolASub.id);
    }

    const restoredTenantRes = await req('/students', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.strictEqual(restoredTenantRes.status, 200, 'Restoring active subscription must immediately restore tenant access');

    // =========================================================================
    // 57. Developer Apps, Sandbox/Live Keys & Expiry, Grading Scales & Webhooks
    // =========================================================================
    const devAppRes = await req('/developer/apps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
      body: JSON.stringify({
        name: 'Cameroon Parent Sync App',
        description: 'Mobile report-card and grading scale synchronization',
        websiteUrl: 'https://sync.edusync.example.org',
        callbackUrl: 'https://sync.edusync.example.org/oauth/callback',
        environment: 'test',
      }),
    });
    assert.strictEqual(devAppRes.status, 201, `Developer app creation failed: ${devAppRes.text}`);
    const devAppId = Number((devAppRes.json.application as { id: number }).id);

    const sandboxKeyRes = await req('/developer/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
      body: JSON.stringify({
        subscriptionId: devSubId,
        schoolId: schoolAId,
        applicationId: devAppId,
        keyName: 'Sandbox Grading Sync Key',
        environment: 'test',
        expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        scopes: ['usage:read', 'schools:read', 'academics:read'],
      }),
    });
    assert.strictEqual(sandboxKeyRes.status, 201, `Sandbox API key creation failed: ${sandboxKeyRes.text}`);
    const sandboxKeyId = Number(sandboxKeyRes.json.id);
    const rawSandboxKey = String(sandboxKeyRes.json.apiKey);
    assert(rawSandboxKey.startsWith('krr_test_'), 'Test environment API key must start with krr_test_');

    // Consume new /api/v1/schools/:slug/grading-scales product endpoint
    const v1ScalesRes = await req(`/v1/schools/${v1SchoolSlug}/grading-scales`, {
      headers: { 'X-API-Key': rawSandboxKey },
    });
    assert.strictEqual(v1ScalesRes.status, 200, `Grading scales API endpoint failed: ${v1ScalesRes.text}`);
    assert(Array.isArray(v1ScalesRes.json.scales) && (v1ScalesRes.json.scales as unknown[]).length >= 1);

    // Backdate sandbox key expires_at -> must reject with 401
    await db
      .prepare(`UPDATE developer_api_keys SET expires_at = ? WHERE id = ?`)
      .run(new Date(Date.now() - 3600_000).toISOString(), sandboxKeyId);
    const expiredKeyRes = await req(`/v1/schools/${v1SchoolSlug}/grading-scales`, {
      headers: { 'X-API-Key': rawSandboxKey },
    });
    assert.strictEqual(expiredKeyRes.status, 401, 'Expired developer API key must be rejected with 401');

    // Signed Webhooks CRUD (SSR-safe HTTPS endpoint)
    const webhookCreate = await req('/developer/webhooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
      body: JSON.stringify({
        applicationId: devAppId,
        url: 'https://hooks.edusync.example.org/krr-events',
        events: ['report_card.published', 'fee.receipt.issued'],
        description: 'Primary event listener',
      }),
    });
    assert.strictEqual(webhookCreate.status, 201, `Webhook create failed: ${webhookCreate.text}`);
    assert(String(webhookCreate.json.signingSecret || '').startsWith('whsec_'), 'Webhook create must reveal whsec_ signing secret once');
    const webhookId = Number((webhookCreate.json.webhook as { id: number }).id);

    const webhookPatch = await req(`/developer/webhooks/${webhookId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
      body: JSON.stringify({ isActive: false, description: 'Paused listener' }),
    });
    assert.strictEqual(webhookPatch.status, 200);

    const webhookDeliveries = await req(`/developer/webhooks/${webhookId}/deliveries`, {
      headers: { Authorization: `Bearer ${devToken}` },
    });
    assert.strictEqual(webhookDeliveries.status, 200);
    assert(Array.isArray(webhookDeliveries.json.deliveries));

    const webhookDel = await req(`/developer/webhooks/${webhookId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${devToken}` },
    });
    assert.strictEqual(webhookDel.status, 200);

    // =========================================================================
    // 58. Infrastructure Secrets & Environment Configuration Audit Endpoint
    // =========================================================================
    const secretsAuditRes = await req('/infrastructure/secrets-status', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(secretsAuditRes.status, 200, `Secrets status audit failed: ${secretsAuditRes.text}`);
    const secretsArr = secretsAuditRes.json.secrets as Array<{ key: string; configured: boolean; probeStatus: string }>;
    assert(Array.isArray(secretsArr) && secretsArr.length >= 4, 'Secrets audit must return structured service descriptors');
    assert(secretsArr.every((s) => typeof s.configured === 'boolean' && typeof s.probeStatus === 'string'));

    // =========================================================================
    // 59. Multi-Portal Auth, DB Super Admin Allowlist, Password Gate,
    //     Username Login, Session Revocation, Portal Disable & Parent Linking
    // =========================================================================
    const allowListRes = await req('/saas/super-admin-allowlist', {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    assert.strictEqual(allowListRes.status, 200, `Allowlist GET failed: ${allowListRes.text}`);
    const allowEntries = allowListRes.json.allowlist as Array<{
      id: number;
      email: string;
      is_active: number;
      email_verified: number;
    }>;
    const expectedAllowlist = [
      'madeccco@gmail.com',
      'archinova360@gmail.com',
      'reboyakasah59@gmail.com',
      'infomadeccconstruction@gmail.com',
      'madeccconstruction@gmail.com',
      'kreboya603@gmail.com',
      'archinova075@gmail.com',
      'madecccons@gmail.com',
      'aiinternationalnewschannels@gmail.com',
    ];
    for (const em of expectedAllowlist) {
      assert(allowEntries.some((a) => a.email.toLowerCase() === em), `Missing official allowlist email: ${em}`);
    }

    // Re-auth password required on allowlist mutation
    const noReauthAdd = await req('/saas/super-admin-allowlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ email: 'temp.super@krrglobal.test', fullName: 'Temp Super' }),
    });
    assert.strictEqual(noReauthAdd.status, 401, 'Allowlist POST without re-auth password must return 401');

    const addedAllow = await req('/saas/super-admin-allowlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        email: 'temp.super@krrglobal.test',
        fullName: 'Temp Super',
        currentPassword: 'SuperPassword123!',
      }),
    });
    assert.strictEqual(addedAllow.status, 201, `Allowlist POST failed: ${addedAllow.text}`);
    assert.strictEqual(addedAllow.json.emailVerified, false, 'New allowlist email must require verification first');
    const tempAllowId = Number(addedAllow.json.id);

    // Unverified added email cannot yet be granted Super Admin account
    const unverifiedGrant = await req('/saas/super-admins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({
        fullName: 'Temp Unverified',
        email: 'temp.super@krrglobal.test',
        phone: '+237670001111',
        password: 'SuperPassword123!',
      }),
    });
    assert.strictEqual(unverifiedGrant.status, 403, 'Unverified allowlist email must be blocked from Super Admin creation');

    // Cleanly remove temp allowlist entry with re-auth
    const delTempAllow = await req(`/saas/super-admin-allowlist/${tempAllowId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ currentPassword: 'SuperPassword123!' }),
    });
    assert.strictEqual(delTempAllow.status, 200, `Allowlist DELETE failed: ${delTempAllow.text}`);

    // Final active verified Super Admin protection (keep madeccco@gmail.com as the active caller until last)
    const callerEntry = allowEntries.find((a) => a.email.toLowerCase() === 'madeccco@gmail.com')!;
    const otherEntries = allowEntries.filter((a) => a.id !== callerEntry.id);
    for (const entry of otherEntries) {
      const deact = await req(`/saas/super-admin-allowlist/${entry.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ isActive: false, currentPassword: 'SuperPassword123!' }),
      });
      assert.strictEqual(deact.status, 200, `Deactivating allowlist id ${entry.id} failed: ${deact.text}`);
    }
    const finalBlock = await req(`/saas/super-admin-allowlist/${callerEntry.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ currentPassword: 'SuperPassword123!' }),
    });
    assert.strictEqual(finalBlock.status, 400, 'Must block deleting the final active verified Super Admin email');
    const finalDeactBlock = await req(`/saas/super-admin-allowlist/${callerEntry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
      body: JSON.stringify({ isActive: false, currentPassword: 'SuperPassword123!' }),
    });
    assert.strictEqual(finalDeactBlock.status, 400, 'Must block deactivating the final active verified Super Admin email');
    // Restore the 5 deactivated official entries
    for (const entry of otherEntries) {
      const react = await req(`/saas/super-admin-allowlist/${entry.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}` },
        body: JSON.stringify({ isActive: true, currentPassword: 'SuperPassword123!' }),
      });
      assert.strictEqual(react.status, 200, `Restoring allowlist id ${entry.id} failed: ${react.text}`);
    }

    const activeSuperToken = superToken;

    // Public portal directory must expose safe routes including /welfare and never leak PII/passwords
    const entryRes = await req('/public/portal-entry');
    assert.strictEqual(entryRes.status, 200);
    const portalsList = entryRes.json.portals as Array<{ portal_key: string; route_slug: string }>;
    assert(portalsList.some((p) => p.portal_key === 'welfare_portal' && p.route_slug === '/welfare'), 'welfare_portal /welfare missing from portal directory');
    assert(!entryRes.text.includes('password_hash') && !entryRes.text.includes('kreboya603@gmail.com'), 'Public portal entry leaked sensitive data');

    // Provision Welfare Officer with unique username + mustChangePassword=true
    const schoolIdFor59 = schoolAId;
    const provWelfare = await req('/users/provision', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeSuperToken}`,
        'X-School-Id': String(schoolIdFor59),
      },
      body: JSON.stringify({
        fullName: 'Welfare Officer Jane',
        email: 'welfare.jane@horizon.test',
        username: 'welfare.jane',
        phone: '+237670112233',
        role: 'welfare_officer',
        portalKey: 'welfare_portal',
        password: 'TempPassword123!',
        mustChangePassword: true,
      }),
    });
    assert.strictEqual(provWelfare.status, 201, `Welfare provisioning failed: ${provWelfare.text}`);
    const welfareUserId = Number(provWelfare.json.id);

    // Login using username
    const welfareLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'welfare.jane',
        password: 'TempPassword123!',
        targetPortalSlug: '/welfare',
      }),
    });
    assert.strictEqual(welfareLogin.status, 200, `Username login failed: ${welfareLogin.text}`);
    const welfareToken = String(welfareLogin.json.token);

    // Mandatory first-login password change gate blocks protected APIs with 403 PASSWORD_CHANGE_REQUIRED
    const blockedBeforePwChange = await req('/students', {
      headers: { Authorization: `Bearer ${welfareToken}` },
    });
    assert.strictEqual(blockedBeforePwChange.status, 403);
    assert.strictEqual(blockedBeforePwChange.json.code, 'PASSWORD_CHANGE_REQUIRED');

    // Change password unlocks account
    const welfareChangePwRes = await req('/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${welfareToken}` },
      body: JSON.stringify({ currentPassword: 'TempPassword123!', newPassword: 'NewStrongPassword99!' }),
    });
    assert.strictEqual(welfareChangePwRes.status, 200, `Password change failed: ${welfareChangePwRes.text}`);

    const meWelfare = await req('/auth/me', {
      headers: { Authorization: `Bearer ${welfareToken}` },
    });
    assert.strictEqual(meWelfare.status, 200);
    assert.strictEqual((meWelfare.json.user as Record<string, unknown>).portal_key, 'welfare_portal');

    // Revoke Sessions immediately invalidates bearer token
    const revokeRes = await req(`/users/${welfareUserId}/revoke-sessions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeSuperToken}`, 'X-School-Id': String(schoolIdFor59) },
    });
    assert.strictEqual(revokeRes.status, 200, `Revoke sessions failed: ${revokeRes.text}`);
    const afterRevoke = await req('/auth/me', { headers: { Authorization: `Bearer ${welfareToken}` } });
    assert.strictEqual(afterRevoke.status, 401, 'Revoked session token must return 401');

    // Disabling welfare_portal blocks access with 403 PORTAL_DISABLED
    const disablePortal = await req('/rbac/portals', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeSuperToken}`,
        'X-School-Id': String(schoolIdFor59),
      },
      body: JSON.stringify({
        portalKey: 'welfare_portal',
        titleEn: 'Welfare & Guidance Portal',
        titleFr: 'Portail Bien-être et Orientation',
        routeSlug: '/welfare',
        isActive: false,
        allowedModules: ['overview', 'messaging'],
      }),
    });
    assert.strictEqual(disablePortal.status, 200, `Disable portal failed: ${disablePortal.text}`);
    const loginDisabledPortal = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'welfare.jane', password: 'NewStrongPassword99!' }),
    });
    assert.strictEqual(loginDisabledPortal.status, 403, 'Disabled portal must block login with 403');
    assert.strictEqual(loginDisabledPortal.json.code, 'PORTAL_DISABLED');

    // Re-enable welfare_portal
    await req('/rbac/portals', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeSuperToken}`,
        'X-School-Id': String(schoolIdFor59),
      },
      body: JSON.stringify({
        portalKey: 'welfare_portal',
        titleEn: 'Welfare & Guidance Portal',
        titleFr: 'Portail Bien-être et Orientation',
        routeSlug: '/welfare',
        isActive: true,
        allowedModules: ['overview', 'messaging'],
      }),
    });

    // Parent self-registration with pending student link request (strict isolation until approved)
    const sampleStudent = (await db
      .prepare(`SELECT id, student_reg_no FROM students WHERE school_id = ? LIMIT 1`)
      .get(schoolIdFor59)) as { id: number; student_reg_no: string } | undefined;
    if (sampleStudent) {
      const parentRegRes = await req('/auth/register-parent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: schoolIdFor59,
          fullName: 'Pending Guardian Mary',
          email: 'pending.mary@horizon.test',
          phone: '+237677009988',
          password: 'ParentPassword123!',
          studentRegNo: sampleStudent.student_reg_no,
          relationship: 'MOTHER',
        }),
      });
      assert.strictEqual(parentRegRes.status, 201, `Parent self-reg failed: ${parentRegRes.text}`);
      const pendingParentToken = String(parentRegRes.json.token);

      const studentsBefore = await req('/students', {
        headers: { Authorization: `Bearer ${pendingParentToken}` },
      });
      assert.strictEqual(studentsBefore.status, 200);
      assert.strictEqual(
        ((studentsBefore.json.students as unknown[]) || []).length,
        0,
        'Unverified parent must not see student records while link request is PENDING'
      );

      const queueRes = await req('/school/parent-link-requests', {
        headers: { Authorization: `Bearer ${activeSuperToken}`, 'X-School-Id': String(schoolIdFor59) },
      });
      assert.strictEqual(queueRes.status, 200);
      const pendingReq = (queueRes.json.requests as Array<{ id: number; parent_email: string; status: string }>).find(
        (r) => r.parent_email === 'pending.mary@horizon.test' && r.status === 'PENDING'
      );
      assert(pendingReq, 'Pending parent-student link request must appear in staff queue');

      const approveLink = await req(`/school/parent-link-requests/${pendingReq.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeSuperToken}`,
          'X-School-Id': String(schoolIdFor59),
        },
        body: JSON.stringify({ decision: 'APPROVED', studentId: sampleStudent.id, reviewNote: 'ID verified' }),
      });
      assert.strictEqual(approveLink.status, 200, `Approving link request failed: ${approveLink.text}`);

      const studentsAfter = await req('/students', {
        headers: { Authorization: `Bearer ${pendingParentToken}` },
      });
      assert.strictEqual(studentsAfter.status, 200);
      assert(
        ((studentsAfter.json.students as Array<{ id: number }>) || []).some((st) => st.id === sampleStudent.id),
        'Parent must see linked student after staff approval'
      );
    }

    // Non-enumerating forgot-password + single-use reset token revokes old sessions
    const fpExisting = await req('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'welfare.jane' }),
    });
    const fpMissing = await req('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'nobody.at.all@krrglobal.test' }),
    });
    assert.strictEqual(fpExisting.status, 200);
    assert.strictEqual(fpMissing.status, 200);
    assert.strictEqual(fpExisting.json.message, fpMissing.json.message, 'Forgot-password must be non-enumerating');
    assert(!fpExisting.text.includes('token'), 'Forgot-password must never return raw reset token');

    const wLoginBeforeReset = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'welfare.jane', password: 'NewStrongPassword99!' }),
    });
    const oldWelfareToken = String(wLoginBeforeReset.json.token);
    const manualResetRaw = 'test_reset_token_sec59_unique_value';
    await db
      .prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`)
      .run(welfareUserId, hashToken(manualResetRaw), new Date(Date.now() + 3600_000).toISOString());

    const doReset = await req('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: manualResetRaw, newPassword: 'FinalResetPassword77!' }),
    });
    assert.strictEqual(doReset.status, 200, `Reset password failed: ${doReset.text}`);
    const welfareOldTokenCheck = await req('/auth/me', { headers: { Authorization: `Bearer ${oldWelfareToken}` } });
    assert.strictEqual(welfareOldTokenCheck.status, 401, 'Old session token must be invalidated after password reset');

    // 59b. Strict School-vs-Super-Admin Authority Boundaries
    // School owner (tokenA) cannot edit super_admin portal or claim /super-admin slug
    const schoolEditSuperPortal = await req('/rbac/portals', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        portalKey: 'super_admin',
        titleEn: 'Hijacked Super Portal',
        routeSlug: '/super-admin',
        isActive: true,
        allowedModules: ['overview'],
      }),
    });
    assert.strictEqual(schoolEditSuperPortal.status, 403, 'School admin must be blocked from editing super_admin portal');

    const schoolClaimSuperSlug = await req('/rbac/portals', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        portalKey: 'welfare_portal',
        titleEn: 'Welfare Spoof',
        routeSlug: '/super-admin',
        isActive: true,
        allowedModules: ['overview'],
      }),
    });
    assert.strictEqual(schoolClaimSuperSlug.status, 403, 'School admin must be blocked from claiming /super-admin route slug');

    // School admin RBAC catalog must hide platform_super_admin role & super_admin portal, and scope user_count to School A
    const schoolACatalog = await req('/rbac/catalog', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(schoolACatalog.status, 200, `School A catalog failed: ${schoolACatalog.text}`);
    const catRolesA = schoolACatalog.json.roles as Array<{ code: string; user_count: number }>;
    const catPortalsA = schoolACatalog.json.portals as Array<{ portal_key: string }>;
    assert(!catRolesA.some((r) => r.code === 'platform_super_admin'), 'School catalog must not expose platform_super_admin role');
    assert(!catPortalsA.some((p) => p.portal_key === 'super_admin'), 'School catalog must not expose super_admin portal');
    const ownerRoleCountA = catRolesA.find((r) => r.code === 'school_owner')?.user_count;
    assert.strictEqual(Number(ownerRoleCountA), 1, `School A owner user_count must be scoped to School A (got ${ownerRoleCountA})`);

    // Non-Super-Admin cannot lock/unlock schools or mutate global SaaS settings
    const schoolLockAttempt = await req(`/saas/schools/${schoolAId}/initialization`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ institutionInitialized: false }),
    });
    assert.strictEqual(schoolLockAttempt.status, 403, 'School admin must not call /saas/schools/:id/initialization');

    const schoolGlobalSettings = await req('/saas/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ allowPublicParentRegistration: false }),
    });
    assert.strictEqual(schoolGlobalSettings.status, 403, 'School admin must not mutate global /saas/settings');

    // Non-Super-Admin cannot sign in via /super-admin dedicated portal URL
    const nonSuperAdminPortalLogin = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'alice@horizon.test',
        password: 'Password123!',
        targetPortalSlug: '/super-admin',
      }),
    });
    assert.strictEqual(nonSuperAdminPortalLogin.status, 403, 'Non-Super-Admin login via /super-admin must return 403');
    assert.strictEqual(nonSuperAdminPortalLogin.json.code, 'PORTAL_ROLE_MISMATCH');

    // Super Admin global portal disable (kill-switch) overrides School A local is_active=1
    const globalDisableWelfare = await req('/rbac/portals', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeSuperToken}` },
      body: JSON.stringify({
        portalKey: 'welfare_portal',
        titleEn: 'Welfare & Guidance Portal',
        titleFr: 'Portail Bien-être et Orientation',
        routeSlug: '/welfare',
        isActive: false,
        allowedModules: ['overview', 'messaging'],
      }),
    });
    assert.strictEqual(globalDisableWelfare.status, 200, `Global disable welfare_portal failed: ${globalDisableWelfare.text}`);
    const welfareBlockedByGlobal = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'welfare.jane',
        password: 'FinalResetPassword77!',
        targetPortalSlug: '/welfare',
      }),
    });
    assert.strictEqual(welfareBlockedByGlobal.status, 403, 'Global portal kill-switch must block school user even when school override is active');
    assert.strictEqual(welfareBlockedByGlobal.json.code, 'PORTAL_DISABLED');

    // Restore global welfare_portal
    const globalEnableWelfare = await req('/rbac/portals', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeSuperToken}` },
      body: JSON.stringify({
        portalKey: 'welfare_portal',
        titleEn: 'Welfare & Guidance Portal',
        titleFr: 'Portail Bien-être et Orientation',
        routeSlug: '/welfare',
        isActive: true,
        allowedModules: ['overview', 'messaging'],
      }),
    });
    assert.strictEqual(globalEnableWelfare.status, 200, `Global re-enable welfare_portal failed: ${globalEnableWelfare.text}`);

    // Super Admin locking School A blocks School A login with 403 PORTAL_NOT_INITIALIZED without affecting School B
    const lockSchoolA = await req(`/saas/schools/${schoolAId}/initialization`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeSuperToken}` },
      body: JSON.stringify({ institutionInitialized: false }),
    });
    assert.strictEqual(lockSchoolA.status, 200, `Lock School A failed: ${lockSchoolA.text}`);
    const aliceWhileLocked = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'alice@horizon.test', password: 'Password123!' }),
    });
    assert.strictEqual(aliceWhileLocked.status, 403, 'Locked school owner login must return 403');
    assert.strictEqual(aliceWhileLocked.json.code, 'PORTAL_NOT_INITIALIZED');

    const schoolBStillOk = await req('/school/settings', { headers: { Authorization: `Bearer ${tokenB}` } });
    assert.strictEqual(schoolBStillOk.status, 200, 'Locking School A must not affect School B');

    const unlockSchoolA = await req(`/saas/schools/${schoolAId}/initialization`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeSuperToken}` },
      body: JSON.stringify({ institutionInitialized: true }),
    });
    assert.strictEqual(unlockSchoolA.status, 200, `Unlock School A failed: ${unlockSchoolA.text}`);
    const aliceAfterUnlock = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'alice@horizon.test', password: 'Password123!' }),
    });
    assert.strictEqual(aliceAfterUnlock.status, 200, 'Unlocked school owner login must succeed');

    // 59c. Duty Post Auto-Assignment & Configurable report_cards:export (Secretary, VP, Super Admin)
    const secrLoginCheck = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'secr_ops@horizon.test', password: 'DeptPassword!2026' }),
    });
    assert.strictEqual(secrLoginCheck.status, 200, `Secretary re-login failed: ${secrLoginCheck.text}`);
    const secrUser = secrLoginCheck.json.user as {
      assignedPortal: string;
      dutyPost?: { code: string } | null;
      permissions: string[];
    };
    assert.strictEqual(secrUser.assignedPortal, 'secretary_portal');
    assert.strictEqual(
      secrUser.dutyPost?.code,
      'SECRETARY',
      `Secretary must be auto-assigned SECRETARY duty post (got ${JSON.stringify(secrUser.dutyPost)})`
    );
    assert(
      Array.isArray(secrUser.permissions) && secrUser.permissions.includes('report_cards:export'),
      'Secretary must receive report_cards:export permission by default'
    );

    const vpAcc = await provisionAndLogin('VP Samuel', 'vp_ops@horizon.test', 'vice_principal', 'vice_principal_portal');
    const vpLoginCheck = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'vp_ops@horizon.test', password: 'DeptPassword!2026' }),
    });
    assert.strictEqual(vpLoginCheck.status, 200, `VP re-login failed: ${vpLoginCheck.text}`);
    const vpUser = vpLoginCheck.json.user as {
      assignedPortal: string;
      dutyPost?: { code: string } | null;
      permissions: string[];
    };
    assert.strictEqual(vpUser.assignedPortal, 'vice_principal_portal');
    assert.strictEqual(
      vpUser.dutyPost?.code,
      'VICE_PRINCIPAL',
      `Vice Principal must be auto-assigned VICE_PRINCIPAL duty post (got ${JSON.stringify(vpUser.dutyPost)})`
    );
    assert(
      vpAcc.user.permissions.includes('report_cards:export'),
      'Vice Principal must receive report_cards:export permission by default'
    );

    // Secretary & VP can export published report card v2 PDF & DOCX by default
    const secrPdfOk = await fetch(`${base}/students/${studentId}/report-card/versions/2/pdf?term=Term%203&download=1`, {
      headers: { Authorization: `Bearer ${secrLoginCheck.json.token}` },
    });
    assert.strictEqual(secrPdfOk.status, 200, `Secretary PDF export should succeed by default (got ${secrPdfOk.status})`);
    const secrDocxOk = await fetch(`${base}/students/${studentId}/report-card/versions/2/docx?term=Term%203`, {
      headers: { Authorization: `Bearer ${secrLoginCheck.json.token}` },
    });
    assert.strictEqual(secrDocxOk.status, 200, `Secretary DOCX export should succeed by default (got ${secrDocxOk.status})`);
    const vpPdfOk = await fetch(`${base}/students/${studentId}/report-card/versions/2/pdf?term=Term%203&download=1`, {
      headers: { Authorization: `Bearer ${vpLoginCheck.json.token}` },
    });
    assert.strictEqual(vpPdfOk.status, 200, `VP PDF export should succeed by default (got ${vpPdfOk.status})`);

    // Super Admin revokes report_cards:export from school_secretary -> export returns 403
    const superCatForExport = await req('/rbac/catalog', { headers: { Authorization: `Bearer ${activeSuperToken}` } });
    assert.strictEqual(superCatForExport.status, 200);
    const secrRoleRow = (superCatForExport.json.roles as Array<{ id: number; code: string; permissions: string[] }>).find(
      (r) => r.code === 'school_secretary'
    );
    assert(secrRoleRow, 'school_secretary role must exist in catalog');
    const originalSecrPerms = [...secrRoleRow.permissions];
    const withoutExport = originalSecrPerms.filter((p) => p !== 'report_cards:export');
    const revokeExportRes = await req(`/rbac/roles/${secrRoleRow.id}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeSuperToken}` },
      body: JSON.stringify({ permissions: withoutExport }),
    });
    assert.strictEqual(revokeExportRes.status, 200, `Super Admin revoke report_cards:export failed: ${revokeExportRes.text}`);

    const secrPdfBlocked = await fetch(`${base}/students/${studentId}/report-card/versions/2/pdf?term=Term%203&download=1`, {
      headers: { Authorization: `Bearer ${secrLoginCheck.json.token}` },
    });
    assert.strictEqual(secrPdfBlocked.status, 403, 'Secretary PDF export must be 403 after report_cards:export is revoked');
    const secrDocxBlocked = await fetch(`${base}/students/${studentId}/report-card/versions/2/docx?term=Term%203`, {
      headers: { Authorization: `Bearer ${secrLoginCheck.json.token}` },
    });
    assert.strictEqual(secrDocxBlocked.status, 403, 'Secretary DOCX export must be 403 after report_cards:export is revoked');

    // Restore report_cards:export to school_secretary -> export succeeds again
    const restoreRes = await req(`/rbac/roles/${secrRoleRow.id}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeSuperToken}` },
      body: JSON.stringify({ permissions: originalSecrPerms }),
    });
    assert.strictEqual(restoreRes.status, 200, `Restore report_cards:export failed: ${restoreRes.text}`);
    const secrPdfRestored = await fetch(`${base}/students/${studentId}/report-card/versions/2/pdf?term=Term%203&download=1`, {
      headers: { Authorization: `Bearer ${secrLoginCheck.json.token}` },
    });
    assert.strictEqual(secrPdfRestored.status, 200, 'Secretary PDF export must succeed again after permission is restored');

    // Newly added specialized portals, roles & duty posts are seeded and auto-configured cleanly
    const updatedCatalog = await req('/rbac/catalog', { headers: { Authorization: `Bearer ${activeSuperToken}` } });
    assert.strictEqual(updatedCatalog.status, 200);
    const catalogPortals = new Set(
      (updatedCatalog.json.portals as Array<{ portal_key: string }>).map((p) => p.portal_key)
    );
    for (const pKey of ['health_portal', 'transport_portal', 'boarding_portal', 'ict_portal']) {
      assert(catalogPortals.has(pKey), `Catalog must include newly added portal: ${pKey}`);
    }
    const newCatalogRoles = updatedCatalog.json.roles as Array<{ code: string; portal_key?: string; permissions: string[] }>;
    const nurseRole = newCatalogRoles.find((r) => r.code === 'school_nurse');
    assert(nurseRole, 'school_nurse role must exist in catalog');
    assert.strictEqual(nurseRole.portal_key, 'health_portal', 'school_nurse must default to health_portal');
    const archRole = newCatalogRoles.find((r) => r.code === 'archivist');
    assert(archRole, 'archivist role must exist in catalog');
    assert.strictEqual(archRole.portal_key, 'secretary_portal', 'archivist must default to secretary_portal');
    assert(
      archRole.permissions.includes('report_cards:export'),
      'archivist must receive report_cards:export permission by default'
    );
    for (const rCode of [
      'guidance_counselor',
      'transport_coordinator',
      'boarding_master',
      'ict_officer',
      'cashier',
      'class_master',
      'sports_coordinator',
      'communications_officer',
    ]) {
      assert(newCatalogRoles.some((r) => r.code === rCode), `Role ${rCode} must be seeded in catalog`);
    }

    const schoolDutyPostsRes = await req('/org/duty-posts', { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.strictEqual(schoolDutyPostsRes.status, 200);
    const dutyPostCodes = new Set(
      (schoolDutyPostsRes.json.dutyPosts as Array<{ code: string }>).map((d) => d.code)
    );
    for (const dpCode of [
      'SCHOOL_NURSE',
      'ARCHIVIST',
      'TRANSPORT_COORDINATOR',
      'BOARDING_MASTER',
      'ICT_OFFICER',
      'CASHIER',
      'CLASS_MASTER',
      'GUIDANCE_COUNSELOR',
      'SPORTS_COORDINATOR',
      'COMMUNICATIONS_OFFICER',
      'SCHOOL_ADMINISTRATOR',
      'ACADEMIC_COORDINATOR',
      'HR_OFFICER',
    ]) {
      assert(dutyPostCodes.has(dpCode), `Duty post ${dpCode} must be seeded for school`);
    }

    // =========================================================================
    // 47. Production Fail-Closed Neon Guard & SQLite -> PostgreSQL Migration
    // =========================================================================
    const wasPostgres = db.isPostgres;
    const savedEnv = {
      NODE_ENV: process.env.NODE_ENV,
      VERCEL: process.env.VERCEL,
      DB_DRIVER: process.env.DB_DRIVER,
      DATABASE_URL: process.env.DATABASE_URL,
      K_SERVICE: process.env.K_SERVICE,
      FORCE_PROD_DB_GUARD: process.env.FORCE_PROD_DB_GUARD,
    };

    // Close HTTP server and Section 1-46 DB cleanly before testing adapter switching
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();

    try {
      // 47a. Production fail-closed guard on Vercel & Netlify (no silent local fallback without DATABASE_URL)
      process.env.NODE_ENV = 'production';
      process.env.DB_DRIVER = '';
      process.env.DATABASE_URL = '';
      process.env.FORCE_PROD_DB_GUARD = '1';
      resetDatabaseAdapterForTesting();
      assert.throws(
        () => getDatabaseAdapter(),
        /DATABASE_URL.*required in production/,
        'Production mode without DATABASE_URL must fail closed'
      );

      // Netlify runtime without DATABASE_URL must also fail closed
      delete process.env.FORCE_PROD_DB_GUARD;
      process.env.NETLIFY = 'true';
      resetDatabaseAdapterForTesting();
      assert.throws(
        () => getDatabaseAdapter(),
        /DATABASE_URL.*required in production/,
        'Netlify without DATABASE_URL must fail closed'
      );
      delete process.env.NETLIFY;

      // AI Studio Cloud Run preview (K_SERVICE=ais-*) starts cleanly with embedded PostgreSQL (PGlite)
      process.env.K_SERVICE = 'ais-pre-deploy-check';
      process.env.PGLITE_MEMORY = '1';
      resetDatabaseAdapterForTesting();
      await initializeDatabase();
      const cloudRunPreviewAdapter = getDatabaseAdapter();
      assert.strictEqual(
        cloudRunPreviewAdapter.driver,
        'PGLITE_POSTGRES',
        'AI Studio Cloud Run preview container must start cleanly with PGlite PostgreSQL'
      );
      // Verify PostgreSQL serial sequence auto-increment works cleanly
      const nextSchoolRes = await db
        .prepare(`INSERT INTO schools (slug, name, country, currency) VALUES (?, ?, 'CM', 'XAF')`)
        .run('post-migration-college', 'Post Migration Bilingual College');
      assert(Number(nextSchoolRes.lastInsertRowid) > 0, 'PostgreSQL sequence must auto-increment cleanly');
      await cloudRunPreviewAdapter.close();
      delete process.env.PGLITE_MEMORY;
      resetDatabaseAdapterForTesting();
      if (savedEnv.K_SERVICE === undefined) {
        delete process.env.K_SERVICE;
      } else {
        process.env.K_SERVICE = savedEnv.K_SERVICE;
      }

      // 47b. Confirm legacy SQLite migration helper cleanly refuses SQLite
      await assert.rejects(
        () => migrateSqliteToPostgres({ dryRun: true }),
        /SQLite has been completely removed/i,
        'SQLite migration helper must report complete SQLite removal'
      );
    } finally {
      process.env.NODE_ENV = savedEnv.NODE_ENV;
      process.env.VERCEL = savedEnv.VERCEL;
      process.env.DB_DRIVER = savedEnv.DB_DRIVER;
      process.env.DATABASE_URL = savedEnv.DATABASE_URL;
      delete process.env.NETLIFY;
      delete process.env.PGLITE_MEMORY;
      if (savedEnv.K_SERVICE === undefined) {
        delete process.env.K_SERVICE;
      } else {
        process.env.K_SERVICE = savedEnv.K_SERVICE;
      }
      if (savedEnv.FORCE_PROD_DB_GUARD === undefined) {
        delete process.env.FORCE_PROD_DB_GUARD;
      } else {
        process.env.FORCE_PROD_DB_GUARD = savedEnv.FORCE_PROD_DB_GUARD;
      }
      resetDatabaseAdapterForTesting();
    }

    console.log(
      `ALL KRR GLOBAL CRITICAL ACCEPTANCE TESTS PASSED (SECTIONS 1–59: POSTGRESQL-ONLY NEON/PGLITE + MULTI-PORTAL AUTH/ALLOWLIST + REPORT CARD DOCX/DESIGNER + SUBSCRIPTION 402 + DEV APPS/WEBHOOKS + SECRETS AUDIT).`
    );
  } finally {
    try {
      server.close();
    } catch {
      // already closed
    }
    try {
      await db.close();
    } catch {
      // already closed
    }
    process.chdir(origCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

runAcceptanceSuite().catch((err) => {
  console.error('Acceptance test failed:', err);
  process.exit(1);
});
