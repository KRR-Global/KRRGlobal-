import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

async function runEducationLevelsE2E() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'krr-edu-levels-e2e-'));
  const origCwd = process.cwd();
  process.chdir(tempRoot);

  const { db, initializeDatabase } = await import(path.join(origCwd, 'server/db.ts'));
  const { createExpressApp } = await import(path.join(origCwd, 'server/app.ts'));
  const { hashPassword } = await import(path.join(origCwd, 'server/security.ts'));

  await initializeDatabase();
  const app = createExpressApp();
  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}/api`;

  async function req(url: string, opts: RequestInit = {}) {
    const r = await fetch(`${base}${url}`, opts);
    const contentType = r.headers.get('content-type') || '';
    if (contentType.includes('application/pdf')) {
      const buf = Buffer.from(await r.arrayBuffer());
      return { status: r.status, json: {} as Record<string, unknown>, text: '', buffer: buf, headers: r.headers };
    }
    const text = await r.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // non-json
    }
    return { status: r.status, json, text, buffer: Buffer.alloc(0), headers: r.headers };
  }

  async function login(email: string, password: string) {
    const r = await req('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.strictEqual(r.status, 200, `Login failed for ${email}: ${r.text}`);
    return { token: String(r.json.token), user: r.json.user as Record<string, unknown> };
  }

  const authHeaders = (token: string, extra?: Record<string, string>) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...(extra || {}),
  });

  try {
    console.log('1) Setting up Super Admin & verifying default education levels...');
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
    assert.strictEqual(setupRes.status, 201, `Setup failed: ${setupRes.text}`);
    const superToken = String(setupRes.json.token);

    // Open institutional portals
    await db.prepare(`UPDATE saas_platform_settings SET platform_initialized = 1 WHERE id = 1`).run();

    const lvlRes = await req('/super-admin/education-levels', {
      headers: authHeaders(superToken),
    });
    assert.strictEqual(lvlRes.status, 200, `GET /super-admin/education-levels failed: ${lvlRes.text}`);
    const levels = lvlRes.json.levels as Array<{ id: number; code: string }>;
    const nurseryLvl = levels.find((l) => l.code === 'NURSERY');
    const primaryLvl = levels.find((l) => l.code === 'PRIMARY');
    const secondaryLvl = levels.find((l) => l.code === 'SECONDARY');
    assert(nurseryLvl && primaryLvl && secondaryLvl, 'Default NURSERY, PRIMARY, SECONDARY levels must be seeded');
    assert.strictEqual((lvlRes.json.nurseryLearningAreas as unknown[]).length, 12, '12 default nursery learning areas expected');
    assert.strictEqual((lvlRes.json.nurseryScales as unknown[]).length, 5, '5 default nursery qualitative scales expected');

    // Create custom level & toggle it off
    const createCustom = await req('/super-admin/education-levels', {
      method: 'POST',
      headers: authHeaders(superToken),
      body: JSON.stringify({
        code: 'VOCATIONAL',
        name_en: 'Vocational Training',
        name_fr: 'Formation Professionnelle',
        assessment_model: 'NUMERIC_WEIGHTED',
      }),
    });
    assert.strictEqual(createCustom.status, 201, `Create custom level failed: ${createCustom.text}`);
    const customLvlId = Number((createCustom.json.level as { id: number }).id);

    const patchCustom = await req(`/super-admin/education-levels/${customLvlId}`, {
      method: 'PATCH',
      headers: authHeaders(superToken),
      body: JSON.stringify({ is_active: false, description: 'Temporarily paused' }),
    });
    assert.strictEqual(patchCustom.status, 200, `Patch custom level failed: ${patchCustom.text}`);
    assert.strictEqual(Number((patchCustom.json.level as { is_active: number }).is_active), 0);

    // Seed School A (existing secondary school) & School B (tenant isolation test)
    console.log('2) Creating School A & School B and testing secondary preservation...');
    const sAIns = await db
      .prepare(
        `INSERT INTO schools (name, slug, city, email, phone, school_type, is_active, subscription_plan, subscription_status, institution_initialized)
         VALUES ('Alpha Bilingual Complex', 'alpha-complex', 'Douala', 'alpha@krr.test', '+237671111111', 'COMBINED', 1, 'STANDARD', 'ACTIVE', 1)`
      )
      .run();
    const schoolAId = Number(sAIns.lastInsertRowid);

    const sBIns = await db
      .prepare(
        `INSERT INTO schools (name, slug, city, email, phone, school_type, is_active, subscription_plan, subscription_status, institution_initialized)
         VALUES ('Beta Academy', 'beta-academy', 'Yaounde', 'beta@krr.test', '+237672222222', 'SECONDARY', 1, 'STANDARD', 'ACTIVE', 1)`
      )
      .run();
    const schoolBId = Number(sBIns.lastInsertRowid);

    // Academic year for both schools
    const ayAIns = await db
      .prepare(`INSERT INTO academic_years (school_id, name, start_date, end_date, is_current) VALUES (?, '2026/2027', '2026-09-01', '2027-06-30', 1)`)
      .run(schoolAId);
    const ayAId = Number(ayAIns.lastInsertRowid);
    await db
      .prepare(`INSERT INTO academic_years (school_id, name, start_date, end_date, is_current) VALUES (?, '2026/2027', '2026-09-01', '2027-06-30', 1)`)
      .run(schoolBId);

    // Create School A principal, bursar (no medical access), nursery teacher (scoped to NURSERY only), School B principal
    const pwHash = hashPassword('Passw0rd!123');
    await db
      .prepare(`INSERT INTO users (school_id, full_name, email, phone, password_hash, role, is_active, must_change_password) VALUES (?, 'Alpha Principal', 'principal.a@krr.test', '+237670100001', ?, 'principal', 1, 0)`)
      .run(schoolAId, pwHash);
    await db
      .prepare(`INSERT INTO users (school_id, full_name, email, phone, password_hash, role, is_active, must_change_password) VALUES (?, 'Alpha Bursar', 'bursar.a@krr.test', '+237670100002', ?, 'bursar', 1, 0)`)
      .run(schoolAId, pwHash);
    const nTeacherIns = await db
      .prepare(`INSERT INTO users (school_id, full_name, email, phone, password_hash, role, is_active, must_change_password) VALUES (?, 'Alpha Nursery Teacher', 'nursery.a@krr.test', '+237670100003', ?, 'nursery_teacher', 1, 0)`)
      .run(schoolAId, pwHash);
    const nurseryTeacherId = Number(nTeacherIns.lastInsertRowid);
    await db
      .prepare(`INSERT INTO users (school_id, full_name, email, phone, password_hash, role, is_active, must_change_password) VALUES (?, 'Beta Principal', 'principal.b@krr.test', '+237670200001', ?, 'principal', 1, 0)`)
      .run(schoolBId, pwHash);
    await db
      .prepare(`INSERT INTO users (school_id, full_name, email, phone, password_hash, role, is_active, must_change_password) VALUES (?, 'Family Parent', 'parent.family@krr.test', '+237670300001', ?, 'parent', 1, 0)`)
      .run(schoolAId, pwHash);
    await db
      .prepare(`INSERT INTO users (school_id, full_name, email, phone, password_hash, role, is_active, must_change_password) VALUES (?, 'Other Parent', 'parent.other@krr.test', '+237670300002', ?, 'parent', 1, 0)`)
      .run(schoolAId, pwHash);

    const principalA = await login('principal.a@krr.test', 'Passw0rd!123');
    const bursarA = await login('bursar.a@krr.test', 'Passw0rd!123');
    const nurseryTeacher = await login('nursery.a@krr.test', 'Passw0rd!123');
    const principalB = await login('principal.b@krr.test', 'Passw0rd!123');
    const familyParent = await login('parent.family@krr.test', 'Passw0rd!123');
    const otherParent = await login('parent.other@krr.test', 'Passw0rd!123');

    // Initially School A has NO Nursery assigned -> should return 403 EDUCATION_LEVEL_NOT_AUTHORIZED
    console.log('3) Verifying unassigned education level returns 403...');
    const blockedNursery = await req('/school/education/classes?levelCode=NURSERY', {
      headers: authHeaders(principalA.token),
    });
    assert.strictEqual(blockedNursery.status, 403, `Expected 403 when NURSERY not assigned, got ${blockedNursery.status}: ${blockedNursery.text}`);
    assert.strictEqual(blockedNursery.json.code, 'EDUCATION_LEVEL_NOT_AUTHORIZED');

    // Assign NURSERY, PRIMARY, SECONDARY to School A; only SECONDARY to School B
    const assignA = await req(`/super-admin/education-levels/schools/${schoolAId}`, {
      method: 'PUT',
      headers: authHeaders(superToken),
      body: JSON.stringify({
        levels: [
          { education_level_id: nurseryLvl!.id, is_active: true, naming_scheme: 'NURSERY_1_3', language_mode: 'bilingual' },
          { education_level_id: primaryLvl!.id, is_active: true, naming_scheme: 'CLASS_1_6', language_mode: 'bilingual' },
          { education_level_id: secondaryLvl!.id, is_active: true, naming_scheme: 'STANDARD', language_mode: 'bilingual' },
        ],
      }),
    });
    assert.strictEqual(assignA.status, 200, `Assign levels to School A failed: ${assignA.text}`);

    const assignB = await req(`/super-admin/education-levels/schools/${schoolBId}`, {
      method: 'PUT',
      headers: authHeaders(superToken),
      body: JSON.stringify({
        levels: [{ education_level_id: secondaryLvl!.id, is_active: true, naming_scheme: 'STANDARD', language_mode: 'en' }],
      }),
    });
    assert.strictEqual(assignB.status, 200);

    // Scope nursery teacher strictly to NURSERY
    const scopeRes = await req('/school/education/role-scopes', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({ user_id: nurseryTeacherId, levelCode: 'NURSERY', can_view: true, can_manage: true }),
    });
    assert.strictEqual(scopeRes.status, 201, `Role scope creation failed: ${scopeRes.text}`);

    // Apply Nursery & Primary presets to School A
    console.log('4) Applying Nursery & Primary presets...');
    const nPreset = await req('/school/education/apply-preset', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({ levelCode: 'NURSERY', namingScheme: 'NURSERY_1_3' }),
    });
    assert.strictEqual(nPreset.status, 200, `Nursery preset failed: ${nPreset.text}`);

    const pPreset = await req('/school/education/apply-preset', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({ levelCode: 'PRIMARY', namingScheme: 'CLASS_1_6', streams: ['A', 'B'] }),
    });
    assert.strictEqual(pPreset.status, 200, `Primary preset failed: ${pPreset.text}`);

    const nClassesRes = await req('/school/education/classes?levelCode=NURSERY', { headers: authHeaders(principalA.token) });
    assert.strictEqual(nClassesRes.status, 200);
    const nClasses = nClassesRes.json.classes as Array<{ id: number; name: string }>;
    assert(nClasses.length >= 3, `Expected >= 3 Nursery classes, got ${nClasses.length}`);

    const pClassesRes = await req('/school/education/classes?levelCode=PRIMARY', { headers: authHeaders(principalA.token) });
    assert.strictEqual(pClassesRes.status, 200);
    const pClasses = pClassesRes.json.classes as Array<{ id: number; name: string; stream_label: string }>;
    assert(pClasses.length >= 12, `Expected >= 12 Primary class-streams (6x2), got ${pClasses.length}`);

    // Test RBAC role_education_level_scopes: nurseryTeacher CANNOT access PRIMARY
    console.log('5) Verifying staff level scope RBAC...');
    const teacherPrimaryDenied = await req('/school/education/classes?levelCode=PRIMARY', {
      headers: authHeaders(nurseryTeacher.token),
    });
    assert.strictEqual(teacherPrimaryDenied.status, 403, `Nursery teacher must be denied PRIMARY access, got ${teacherPrimaryDenied.status}`);

    // Test Nursery learner registration + AES-256-GCM encryption of medical/allergy note
    console.log('6) Testing Nursery workflow & encrypted medical privacy...');
    const secretAllergy = 'Severe peanut anaphylaxis - EpiPen in bag';
    const nLearnerRes = await req('/school/education/students', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        levelCode: 'NURSERY',
        full_name: 'Chloe Mbah',
        date_of_birth: '2023-04-12',
        gender: 'Female',
        class_id: nClasses[0].id,
        parent_name: 'Family Parent',
        parent_email: 'parent.family@krr.test',
        parent_phone: '+237670300001',
        medical_allergies: secretAllergy,
        blood_group: 'O+',
        authorized_collectors: [{ name: 'Aunt Grace', phone: '+237670999888', relationship: 'Aunt' }],
      }),
    });
    assert.strictEqual(nLearnerRes.status, 201, `Nursery learner registration failed: ${nLearnerRes.text}`);
    const chloeId = Number(nLearnerRes.json.studentId);

    // Check raw ciphertext in DB (must NOT contain plaintext allergy!)
    const rawExt = (await db
      .prepare(`SELECT medical_allergies_enc FROM student_extended_profiles WHERE student_id = ?`)
      .get(chloeId)) as { medical_allergies_enc: string };
    assert(rawExt.medical_allergies_enc.length > 10, 'Encrypted allergy field must be stored');
    assert(!rawExt.medical_allergies_enc.includes('peanut'), 'Medical allergy MUST be encrypted at rest in DB');

    // Authorized principal sees decrypted medical allergy
    const prinStudents = await req('/school/education/students?levelCode=NURSERY', { headers: authHeaders(principalA.token) });
    const chloePrin = (prinStudents.json.students as Array<Record<string, unknown>>).find((s) => Number(s.id) === chloeId)!;
    assert.strictEqual(chloePrin.medical_allergies, secretAllergy);

    // Unauthorized bursar sees [RESTRICTED]
    const bursarStudents = await req('/school/education/students?levelCode=NURSERY', { headers: authHeaders(bursarA.token) });
    assert.strictEqual(bursarStudents.status, 200);
    const chloeBursar = (bursarStudents.json.students as Array<Record<string, unknown>>).find((s) => Number(s.id) === chloeId)!;
    assert.strictEqual(chloeBursar.medical_allergies, '[RESTRICTED]', 'Unauthorized role MUST receive [RESTRICTED]');
    assert.strictEqual(chloeBursar.blood_group, '[RESTRICTED]');

    // Nursery attendance & collection log
    const attRes = await req('/school/education/nursery/attendance', {
      method: 'POST',
      headers: authHeaders(nurseryTeacher.token),
      body: JSON.stringify({
        attendance_date: '2026-10-05',
        class_id: nClasses[0].id,
        entries: [{ student_id: chloeId, status: 'PRESENT', note: 'Cheerful morning arrival' }],
      }),
    });
    assert.strictEqual(attRes.status, 200, `Nursery attendance failed: ${attRes.text}`);

    const colRes = await req('/school/education/nursery/collection-logs', {
      method: 'POST',
      headers: authHeaders(nurseryTeacher.token),
      body: JSON.stringify({
        student_id: chloeId,
        attendance_date: '2026-10-05',
        check_in_at: '07:45',
        dropped_by_name: 'Aunt Grace',
        relationship: 'Aunt',
        authorized_person_ref: '+237670999888',
        verified_id_check: true,
        notes: 'Verified collector ID card',
      }),
    });
    assert.strictEqual(colRes.status, 201, `Collection log failed: ${colRes.text}`);

    // Nursery qualitative assessment + Head Teacher approval + lock check
    const areasRes = await req('/school/education/nursery/learning-areas', { headers: authHeaders(nurseryTeacher.token) });
    const areas = areasRes.json.learningAreas as Array<{ id: number; code: string }>;
    assert(areas.length >= 12, 'Expected 12 nursery learning areas');

    const saveAssess = await req('/school/education/nursery/assessments', {
      method: 'POST',
      headers: authHeaders(nurseryTeacher.token),
      body: JSON.stringify({
        student_id: chloeId,
        term_label: 'Term 1',
        items: areas.slice(0, 4).map((a, idx) => ({
          learning_area_id: a.id,
          indicator_code: idx === 0 ? 'EXCELLENT' : 'VERY_GOOD',
          teacher_comment: 'Shows steady joyful progress.',
        })),
      }),
    });
    assert.strictEqual(saveAssess.status, 200, `Nursery assessment save failed: ${saveAssess.text}`);

    const approveAssess = await req('/school/education/nursery/assessments/approve', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({ student_id: chloeId, term_label: 'Term 1' }),
    });
    assert.strictEqual(approveAssess.status, 200, `Nursery assessment approval failed: ${approveAssess.text}`);

    // Teacher attempting to overwrite approved assessment should be blocked with 403
    const overwriteBlocked = await req('/school/education/nursery/assessments', {
      method: 'POST',
      headers: authHeaders(nurseryTeacher.token),
      body: JSON.stringify({
        student_id: chloeId,
        term_label: 'Term 1',
        items: [{ learning_area_id: areas[0].id, indicator_code: 'NEEDS_IMPROVEMENT', teacher_comment: 'Tamper attempt' }],
      }),
    });
    assert.strictEqual(overwriteBlocked.status, 403, `Teacher must not overwrite approved nursery assessment, got ${overwriteBlocked.status}`);

    // Generate Nursery report card & real PDF
    const genRc = await req('/school/education/nursery/report-cards/generate', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        student_id: chloeId,
        term_label: 'Term 1',
        teacher_comment: 'Chloe participates warmly in group songs.',
        head_teacher_comment: 'Delightful term. Keep up the curiosity!',
        approve: true,
      }),
    });
    assert.strictEqual(genRc.status, 201, `Nursery report card generation failed: ${genRc.text}`);
    const rcId = Number((genRc.json.reportCard as { id: number }).id);

    const nPdf = await req(`/school/education/nursery/report-cards/${rcId}/pdf?lang=bilingual`, {
      headers: { Authorization: `Bearer ${principalA.token}` },
    });
    assert.strictEqual(nPdf.status, 200, `Nursery PDF download failed: ${nPdf.status}`);
    assert.strictEqual(nPdf.buffer.subarray(0, 4).toString('ascii'), '%PDF', 'Nursery report must be a valid PDF');
    assert(nPdf.buffer.length > 1000, 'Nursery PDF should be non-trivial');

    // Test Primary workflow
    console.log('7) Testing Primary workflow, CSV import, weighted marks & A4 PDF...');
    const pSubjectsRes = await req('/school/education/primary/subjects', { headers: authHeaders(principalA.token) });
    const pSubjects = pSubjectsRes.json.subjects as Array<{ id: number; name: string }>;
    assert(pSubjects.length >= 14, `Expected >= 14 Primary subjects, got ${pSubjects.length}`);

    const class1A = pClasses.find((c) => c.name.includes('1') && c.stream_label === 'A') || pClasses[0];
    const class2A = pClasses.find((c) => c.name.includes('2') && c.stream_label === 'A') || pClasses[1];

    // Primary pupil under same parent as Chloe (multi-child family!)
    const pPupilRes = await req('/school/education/students', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        levelCode: 'PRIMARY',
        full_name: 'David Mbah',
        date_of_birth: '2019-08-20',
        gender: 'Male',
        class_id: class1A.id,
        parent_name: 'Family Parent',
        parent_email: 'parent.family@krr.test',
        parent_phone: '+237670300001',
      }),
    });
    assert.strictEqual(pPupilRes.status, 201, `Primary pupil registration failed: ${pPupilRes.text}`);
    const davidId = Number(pPupilRes.json.studentId);

    // CSV bulk import
    const bulkRes = await req('/school/education/students/bulk-import', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        levelCode: 'PRIMARY',
        students: [
          { full_name: 'Amara Ndong', gender: 'Female', class_id: class1A.id, parent_name: 'Parent Amara', parent_phone: '+237675000001' },
          { full_name: 'Kevin Fru', gender: 'Male', class_id: class1A.id, parent_name: 'Parent Kevin', parent_phone: '+237675000002' },
        ],
      }),
    });
    assert.strictEqual(bulkRes.status, 200, `Bulk import failed: ${bulkRes.text}`);
    assert.strictEqual(Number(bulkRes.json.importedCount), 2);

    // Lesson plan & homework
    const lpRes = await req('/school/education/primary/lesson-plans', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        class_id: class1A.id,
        subject_id: pSubjects[0].id,
        term_label: 'Term 1',
        week_number: 1,
        title: 'Counting & Place Value',
        objectives: 'Count reliably from 1 to 100',
      }),
    });
    assert.strictEqual(lpRes.status, 201, `Lesson plan creation failed: ${lpRes.text}`);

    const hwRes = await req('/school/education/primary/homework', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        class_id: class1A.id,
        subject_id: pSubjects[0].id,
        term_label: 'Term 1',
        title: 'Place Value Practice Sheet',
        due_date: '2026-10-15',
        max_score: 20,
      }),
    });
    assert.strictEqual(hwRes.status, 201, `Homework creation failed: ${hwRes.text}`);

    // Weighted marks entry (default 30% CA + 70% Exam) -> 16*0.3 + 18*0.7 = 4.8 + 12.6 = 17.4
    const marksRes = await req('/school/education/primary/results', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        class_id: class1A.id,
        subject_id: pSubjects[0].id,
        term_label: 'Term 1',
        entries: [{ student_id: davidId, ca_score: 16, exam_score: 18, remarks: 'Excellent grasp' }],
      }),
    });
    assert.strictEqual(marksRes.status, 200, `Primary results save failed: ${marksRes.text}`);

    const approveMarks = await req('/school/education/primary/results/approve', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({ class_id: class1A.id, subject_id: pSubjects[0].id, term_label: 'Term 1' }),
    });
    assert.strictEqual(approveMarks.status, 200, `Primary results approve failed: ${approveMarks.text}`);

    const pPdf = await req(`/school/education/primary/report-cards/${davidId}/pdf?termLabel=Term%201&lang=bilingual`, {
      headers: { Authorization: `Bearer ${principalA.token}` },
    });
    assert.strictEqual(pPdf.status, 200, `Primary PDF download failed: ${pPdf.status}`);
    assert.strictEqual(pPdf.buffer.subarray(0, 4).toString('ascii'), '%PDF', 'Primary report must be a valid PDF');
    assert(pPdf.buffer.length > 1000, 'Primary PDF should be non-trivial');

    // Test Universal Promotion Engine (PENDING -> Approve -> atomic academic_history)
    console.log('8) Testing Universal Promotion Engine...');
    const candRes = await req('/school/education/promotions/candidates?levelCode=PRIMARY', {
      headers: authHeaders(principalA.token),
    });
    assert.strictEqual(candRes.status, 200, `Promotion candidates failed: ${candRes.text}`);

    const reqPromo = await req('/school/education/promotions/request', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        levelCode: 'PRIMARY',
        requests: [{ student_id: davidId, to_class_id: class2A.id, decision: 'PROMOTED', notes: 'Ready for Class 2' }],
      }),
    });
    assert.strictEqual(reqPromo.status, 201, `Promotion request failed: ${reqPromo.text}`);
    assert.strictEqual(Number(reqPromo.json.createdCount), 1, 'Expected 1 promotion request created');
    const promoId = Number((reqPromo.json.ids as number[])[0]);

    // Must NOT auto-promote yet!
    const davidBefore = (await db.prepare(`SELECT class_id FROM students WHERE id = ?`).get(davidId)) as { class_id: number };
    assert.strictEqual(Number(davidBefore.class_id), class1A.id, 'Promotion must stay PENDING and not auto-promote');

    // Approve promotion
    const approvePromo = await req('/school/education/promotions/approve', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({ promotion_ids: [promoId], action: 'APPROVE' }),
    });
    assert.strictEqual(approvePromo.status, 200, `Promotion approval failed: ${approvePromo.text}`);

    const davidAfter = (await db.prepare(`SELECT class_id FROM students WHERE id = ?`).get(davidId)) as { class_id: number };
    assert.strictEqual(Number(davidAfter.class_id), class2A.id, 'Approved promotion must atomically update student class_id');

    const histRows = await db.prepare(`SELECT * FROM academic_history WHERE student_id = ?`).all(davidId);
    assert(histRows.length >= 1, 'Approved promotion must write an academic_history audit row');

    // Test Level-Specific Fee Structure
    console.log('9) Testing Level-Specific Fees...');
    const feeRes = await req('/school/education/fees', {
      method: 'POST',
      headers: authHeaders(principalA.token),
      body: JSON.stringify({
        levelCode: 'NURSERY',
        class_id: nClasses[0].id,
        category: 'MEALS',
        title: 'Term 1 Nursery Lunch Plan',
        amount: 35000,
        frequency: 'TERM',
      }),
    });
    assert.strictEqual(feeRes.status, 201, `Fee creation failed: ${feeRes.text}`);

    // Test Universal Parent Portal multi-child overview + access isolation
    console.log('10) Testing Universal Parent Portal & cross-parent isolation...');
    const overviewRes = await req('/portal/children/overview', { headers: authHeaders(familyParent.token) });
    assert.strictEqual(overviewRes.status, 200, `Parent overview failed: ${overviewRes.text}`);
    const myKids = overviewRes.json.children as Array<{ id: number; level_code: string }>;
    assert.strictEqual(myKids.length, 2, 'Family parent should see both Nursery and Primary children');
    assert(myKids.some((k) => k.id === chloeId && k.level_code === 'NURSERY'));
    assert(myKids.some((k) => k.id === davidId && k.level_code === 'PRIMARY'));

    // Family parent sees Chloe's Nursery details & report cards
    const chloeDet = await req(`/portal/children/${chloeId}/details`, { headers: authHeaders(familyParent.token) });
    assert.strictEqual(chloeDet.status, 200, `Parent child details failed: ${chloeDet.text}`);
    assert.strictEqual(((chloeDet.json.reportCards as unknown[]) || []).length, 1);

    // Other parent MUST get 403
    const otherDenied = await req(`/portal/children/${chloeId}/details`, { headers: authHeaders(otherParent.token) });
    assert.strictEqual(otherDenied.status, 403, `Other parent must be blocked with 403, got ${otherDenied.status}`);

    // Multi-tenant isolation: School B CANNOT read School A students or Nursery classes
    console.log('11) Testing Multi-Tenant Isolation...');
    const bReadA = await req('/school/education/students', { headers: authHeaders(principalB.token) });
    assert.strictEqual(bReadA.status, 200);
    const bStudents = bReadA.json.students as Array<{ id: number }>;
    assert(!bStudents.some((s) => s.id === chloeId || s.id === davidId), 'School B MUST NOT see School A students');

    const bPdfDenied = await req(`/school/education/nursery/report-cards/${rcId}/pdf`, {
      headers: { Authorization: `Bearer ${principalB.token}` },
    });
    assert(bPdfDenied.status === 403 || bPdfDenied.status === 404, `School B must not access School A PDF, got ${bPdfDenied.status}`);

    // Restore defaults check
    console.log('12) Testing Super Admin Restore Defaults...');
    const restoreRes = await req('/super-admin/education-levels/restore-defaults', {
      method: 'POST',
      headers: authHeaders(superToken),
    });
    assert.strictEqual(restoreRes.status, 200, `Restore defaults failed: ${restoreRes.text}`);

    // Confirm Chloe & David still exist untouched
    const chloeStillThere = await db.prepare(`SELECT id FROM students WHERE id = ?`).get(chloeId);
    const davidStillThere = await db.prepare(`SELECT id FROM students WHERE id = ?`).get(davidId);
    assert(chloeStillThere && davidStillThere, 'Restore defaults must preserve all historical student records');

    console.log('ALL 12 EDUCATION LEVELS E2E CHECKS PASSED!');
  } finally {
    server.close();
    process.chdir(origCwd);
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  }
}

runEducationLevelsE2E().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
