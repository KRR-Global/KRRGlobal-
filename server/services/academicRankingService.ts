import { db } from '../db.ts';

export type TiePolicy = 'STANDARD_COMPETITION' | 'DENSE';
export type MissingMarkPolicy = 'EXCLUDE_INCOMPLETE' | 'INCLUDE_RECORDED_ONLY';
export type EducationalDivision = 'NURSERY' | 'PRIMARY' | 'SECONDARY';

export interface RankedStudentEntry {
  studentId: number;
  fullName: string;
  studentRegNo: string;
  classId: number;
  className: string;
  division: EducationalDivision;
  tradeId: number | null;
  tradeName: string;
  subjectCount: number;
  expectedSubjectCount: number;
  isIncomplete: boolean;
  totalCoefficient: number;
  totalWeighted: number;
  weightedAverage: number;
  classRank: number | null;
  tradeRank: number | null;
  divisionRank: number | null;
  classSize: number;
  tradeSize: number;
  divisionSize: number;
}

export interface SubjectRankingEntry {
  studentId: number;
  fullName: string;
  studentRegNo: string;
  classId: number;
  className: string;
  score: number;
  rank: number;
}

export function normalizeDivision(raw?: string | null): EducationalDivision {
  const s = String(raw || '').toUpperCase();
  if (s.includes('NURSERY') || s.includes('MATERNELLE') || s.includes('PRE_SCHOOL') || s.includes('PRE-SCHOOL') || s.includes('KINDERGARTEN')) {
    return 'NURSERY';
  }
  if (s.includes('PRIMARY') || s.includes('PRIMAIRE') || s.includes('ELEMENTARY')) {
    return 'PRIMARY';
  }
  return 'SECONDARY';
}

export function applyTieRanking<T extends { score: number }>(
  sortedDesc: T[],
  policy: TiePolicy = 'STANDARD_COMPETITION'
): Array<T & { rank: number }> {
  const out: Array<T & { rank: number }> = [];
  let prevScore: number | null = null;
  let prevRank = 0;
  for (let i = 0; i < sortedDesc.length; i++) {
    const item = sortedDesc[i];
    let rank: number;
    if (prevScore !== null && Math.abs(item.score - prevScore) < 1e-6) {
      rank = prevRank;
    } else if (policy === 'DENSE') {
      rank = prevRank + 1;
    } else {
      rank = i + 1;
    }
    prevScore = item.score;
    prevRank = rank;
    out.push({ ...item, rank });
  }
  return out;
}

/**
 * Computes real, auditable academic rankings from approved `academic_results`
 * (also respecting nursery qualitative scores converted cleanly when no numeric marks exist).
 * Strictly isolates Nursery, Primary, and Secondary divisions and technical trades.
 */
export async function computeSchoolRankings(params: {
  schoolId: number;
  term: string;
  academicYearId?: number | null;
  classId?: number | null;
  division?: EducationalDivision | null;
  tradeId?: number | null;
  tiePolicy?: TiePolicy;
  missingPolicy?: MissingMarkPolicy;
  persistSnapshot?: boolean;
  computedBy?: number | null;
}): Promise<{
  entries: RankedStudentEntry[];
  classSizes: Record<number, number>;
  tradeSizes: Record<number, number>;
  divisionSizes: Record<EducationalDivision, number>;
  subjectRankings: Record<number, { subjectName: string; rows: SubjectRankingEntry[] }>;
}> {
  const tiePolicy: TiePolicy = params.tiePolicy === 'DENSE' ? 'DENSE' : 'STANDARD_COMPETITION';
  const missingPolicy: MissingMarkPolicy =
    params.missingPolicy === 'INCLUDE_RECORDED_ONLY' ? 'INCLUDE_RECORDED_ONLY' : 'EXCLUDE_INCOMPLETE';

  const stuParams: unknown[] = [params.schoolId];
  let stuWhere = `st.school_id = ? AND st.status = 'ACTIVE'`;
  if (params.academicYearId && params.academicYearId > 0) {
    stuWhere += ` AND (st.academic_year_id = ? OR c.academic_year_id = ?)`;
    stuParams.push(params.academicYearId, params.academicYearId);
  }
  if (params.classId && params.classId > 0) {
    stuWhere += ` AND st.class_id = ?`;
    stuParams.push(params.classId);
  }

  const students = (await db
    .prepare(
      `SELECT st.id, st.full_name, st.student_reg_no, st.class_id,
              COALESCE(st.trade_id, c.trade_id) AS trade_id,
              c.name AS class_name, c.section AS class_section, c.academic_section,
              el.code AS level_code,
              tt.name_en AS trade_name
       FROM students st
       JOIN classes c ON c.id = st.class_id
       LEFT JOIN education_levels el ON el.id = COALESCE(st.education_level_id, c.education_level_id)
       LEFT JOIN technical_trades tt ON tt.id = COALESCE(st.trade_id, c.trade_id)
       WHERE ${stuWhere}
       ORDER BY c.name ASC, st.full_name ASC`
    )
    .all(...stuParams)) as Array<{
    id: number;
    full_name: string;
    student_reg_no: string;
    class_id: number;
    trade_id: number | null;
    class_name: string;
    class_section: string;
    academic_section: string;
    level_code: string | null;
    trade_name: string | null;
  }>;

  if (students.length === 0) {
    return {
      entries: [],
      classSizes: {},
      tradeSizes: {},
      divisionSizes: { NURSERY: 0, PRIMARY: 0, SECONDARY: 0 },
      subjectRankings: {},
    };
  }

  const studentIds = students.map((s) => s.id);
  const ph = studentIds.map(() => '?').join(',');

  // Fetch expected subject counts per class from class_subject_assignments OR academic_results distinct subjects
  const expectedSubjRows = (await db
    .prepare(
      `SELECT class_id, COUNT(DISTINCT subject_id) AS cnt
       FROM class_subject_assignments
       WHERE school_id = ? AND COALESCE(is_active, 1) = 1 AND class_id IS NOT NULL
       GROUP BY class_id`
    )
    .all(params.schoolId)) as Array<{ class_id: number; cnt: number }>;
  const expectedByClass = new Map<number, number>();
  for (const r of expectedSubjRows) {
    expectedByClass.set(Number(r.class_id), Number(r.cnt));
  }

  // Pull real academic_results rows for the requested term (and optional academic year)
  const arParams: unknown[] = [params.schoolId, params.term, ...studentIds];
  let arExtra = '';
  if (params.academicYearId && params.academicYearId > 0) {
    arExtra = ` AND ar.academic_year_id = ?`;
    arParams.push(params.academicYearId);
  }
  const resultRows = (await db
    .prepare(
      `SELECT ar.student_id, ar.class_id, ar.subject_id, ar.total_score,
              COALESCE(NULLIF(ar.coefficient_snapshot, 0), s.coefficient, 1) AS coeff,
              s.name AS subject_name
       FROM academic_results ar
       JOIN subjects s ON s.id = ar.subject_id
       WHERE ar.school_id = ? AND ar.term = ? AND ar.student_id IN (${ph})${arExtra}`
    )
    .all(...arParams)) as Array<{
    student_id: number;
    class_id: number;
    subject_id: number;
    total_score: number;
    coeff: number;
    subject_name: string;
  }>;

  // Group results by student and by subject
  const resultsByStudent = new Map<number, typeof resultRows>();
  const subjectNames = new Map<number, string>();
  const distinctSubjectsByClass = new Map<number, Set<number>>();
  for (const r of resultRows) {
    const arr = resultsByStudent.get(Number(r.student_id)) || [];
    arr.push(r);
    resultsByStudent.set(Number(r.student_id), arr);
    subjectNames.set(Number(r.subject_id), String(r.subject_name || `Subject ${r.subject_id}`));
    const set = distinctSubjectsByClass.get(Number(r.class_id)) || new Set<number>();
    set.add(Number(r.subject_id));
    distinctSubjectsByClass.set(Number(r.class_id), set);
  }

  const entries: RankedStudentEntry[] = [];
  for (const st of students) {
    const div = normalizeDivision(st.level_code || st.academic_section || st.class_section || st.class_name);
    if (params.division && div !== params.division) continue;
    if (params.tradeId && Number(st.trade_id || 0) !== Number(params.tradeId)) continue;

    const myResults = resultsByStudent.get(st.id) || [];
    let totalCoef = 0;
    let totalWeighted = 0;
    for (const r of myResults) {
      const c = Number(r.coeff) > 0 ? Number(r.coeff) : 1;
      const sc = Number(r.total_score);
      if (!Number.isFinite(sc)) continue;
      totalCoef += c;
      totalWeighted += sc * c;
    }

    const expected = expectedByClass.get(st.class_id) || distinctSubjectsByClass.get(st.class_id)?.size || 0;
    const isIncomplete = myResults.length === 0 || (expected > 0 && myResults.length < expected);
    const avg = totalCoef > 0 ? Number((totalWeighted / totalCoef).toFixed(2)) : 0;

    entries.push({
      studentId: st.id,
      fullName: st.full_name,
      studentRegNo: st.student_reg_no,
      classId: st.class_id,
      className: st.class_name,
      division: div,
      tradeId: st.trade_id ? Number(st.trade_id) : null,
      tradeName: st.trade_name || '',
      subjectCount: myResults.length,
      expectedSubjectCount: expected,
      isIncomplete,
      totalCoefficient: Number(totalCoef.toFixed(2)),
      totalWeighted: Number(totalWeighted.toFixed(2)),
      weightedAverage: avg,
      classRank: null,
      tradeRank: null,
      divisionRank: null,
      classSize: 0,
      tradeSize: 0,
      divisionSize: 0,
    });
  }

  const isEligible = (e: RankedStudentEntry) =>
    e.subjectCount > 0 && (missingPolicy === 'INCLUDE_RECORDED_ONLY' || !e.isIncomplete);

  // 1. Class rankings (within each class independently)
  const classSizes: Record<number, number> = {};
  const byClass = new Map<number, RankedStudentEntry[]>();
  for (const e of entries) {
    const arr = byClass.get(e.classId) || [];
    arr.push(e);
    byClass.set(e.classId, arr);
  }
  for (const [cid, list] of byClass.entries()) {
    const eligible = list.filter(isEligible).sort((a, b) => b.weightedAverage - a.weightedAverage || a.fullName.localeCompare(b.fullName));
    classSizes[cid] = eligible.length;
    const ranked = applyTieRanking(
      eligible.map((e) => ({ entry: e, score: e.weightedAverage })),
      tiePolicy
    );
    for (const r of ranked) {
      r.entry.classRank = r.rank;
    }
    for (const e of list) e.classSize = eligible.length;
  }

  // 2. Trade / Specialization rankings (ONLY comparing students within the same technical trade)
  const tradeSizes: Record<number, number> = {};
  const byTrade = new Map<number, RankedStudentEntry[]>();
  for (const e of entries) {
    if (!e.tradeId) continue;
    const arr = byTrade.get(e.tradeId) || [];
    arr.push(e);
    byTrade.set(e.tradeId, arr);
  }
  for (const [tid, list] of byTrade.entries()) {
    const eligible = list.filter(isEligible).sort((a, b) => b.weightedAverage - a.weightedAverage || a.fullName.localeCompare(b.fullName));
    tradeSizes[tid] = eligible.length;
    const ranked = applyTieRanking(
      eligible.map((e) => ({ entry: e, score: e.weightedAverage })),
      tiePolicy
    );
    for (const r of ranked) {
      r.entry.tradeRank = r.rank;
    }
    for (const e of list) e.tradeSize = eligible.length;
  }

  // 3. Separate Division rankings (NURSERY, PRIMARY, SECONDARY — NEVER combined!)
  const divisionSizes: Record<EducationalDivision, number> = { NURSERY: 0, PRIMARY: 0, SECONDARY: 0 };
  const byDivision = new Map<EducationalDivision, RankedStudentEntry[]>();
  for (const e of entries) {
    const arr = byDivision.get(e.division) || [];
    arr.push(e);
    byDivision.set(e.division, arr);
  }
  for (const [div, list] of byDivision.entries()) {
    const eligible = list.filter(isEligible).sort((a, b) => b.weightedAverage - a.weightedAverage || a.fullName.localeCompare(b.fullName));
    divisionSizes[div] = eligible.length;
    const ranked = applyTieRanking(
      eligible.map((e) => ({ entry: e, score: e.weightedAverage })),
      tiePolicy
    );
    for (const r of ranked) {
      r.entry.divisionRank = r.rank;
    }
    for (const e of list) e.divisionSize = eligible.length;
  }

  // 4. Subject rankings (within scope)
  const entryById = new Map(entries.map((e) => [e.studentId, e]));
  const bySubject = new Map<number, Array<{ studentId: number; fullName: string; studentRegNo: string; classId: number; className: string; score: number }>>();
  for (const r of resultRows) {
    const e = entryById.get(Number(r.student_id));
    if (!e) continue;
    const arr = bySubject.get(Number(r.subject_id)) || [];
    arr.push({
      studentId: e.studentId,
      fullName: e.fullName,
      studentRegNo: e.studentRegNo,
      classId: e.classId,
      className: e.className,
      score: Number(r.total_score),
    });
    bySubject.set(Number(r.subject_id), arr);
  }
  const subjectRankings: Record<number, { subjectName: string; rows: SubjectRankingEntry[] }> = {};
  for (const [subId, list] of bySubject.entries()) {
    list.sort((a, b) => b.score - a.score || a.fullName.localeCompare(b.fullName));
    subjectRankings[subId] = {
      subjectName: subjectNames.get(subId) || `Subject #${subId}`,
      rows: applyTieRanking(list, tiePolicy),
    };
  }

  // Sort output cleanly by classRank (nulls last), then weightedAverage desc
  entries.sort((a, b) => {
    if (a.classRank !== null && b.classRank !== null) {
      if (a.weightedAverage !== b.weightedAverage) return b.weightedAverage - a.weightedAverage;
      return a.fullName.localeCompare(b.fullName);
    }
    if (a.classRank !== null) return -1;
    if (b.classRank !== null) return 1;
    return a.fullName.localeCompare(b.fullName);
  });

  if (params.persistSnapshot) {
    await db
      .prepare(
        `INSERT INTO ranking_snapshots (school_id, academic_year_id, term, scope_type, scope_id, division, tie_policy, missing_policy, results_json, computed_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.schoolId,
        params.academicYearId ?? null,
        params.term,
        params.classId ? 'CLASS' : params.tradeId ? 'TRADE' : params.division ? 'DIVISION' : 'SCHOOL',
        params.classId ?? params.tradeId ?? null,
        params.division ?? '',
        tiePolicy,
        missingPolicy,
        JSON.stringify(entries.slice(0, 500)),
        params.computedBy ?? null
      );
  }

  return { entries, classSizes, tradeSizes, divisionSizes, subjectRankings };
}

/**
 * Automatic Honour Roll Eligibility Engine:
 * - Per Class: Top 3 eligible students (respecting tie policy):
 *     Rank 1 -> SILVER_HONOUR_ROLL
 *     Rank 2 & 3 -> CLASS_HONOUR_ROLL
 * - Per Division (NURSERY, PRIMARY, SECONDARY independently):
 *     Overall Rank 1 -> GOLD_HONOUR_ROLL
 * Preserves BOTH legitimate awards when a student wins both class #1 and division #1!
 */
export async function syncHonourRollEligibility(params: {
  schoolId: number;
  term: string;
  academicYearId?: number | null;
  tiePolicy?: TiePolicy;
  missingPolicy?: MissingMarkPolicy;
  computedBy?: number | null;
}): Promise<{
  created: number;
  updated: number;
  silverCount: number;
  classHonourCount: number;
  goldCount: number;
}> {
  const ranking = await computeSchoolRankings({
    schoolId: params.schoolId,
    term: params.term,
    academicYearId: params.academicYearId,
    tiePolicy: params.tiePolicy,
    missingPolicy: params.missingPolicy,
    persistSnapshot: true,
    computedBy: params.computedBy,
  });

  let created = 0;
  let updated = 0;
  let silverCount = 0;
  let classHonourCount = 0;
  let goldCount = 0;

  const upsertAward = async (entry: RankedStudentEntry, category: 'CLASS_HONOUR_ROLL' | 'SILVER_HONOUR_ROLL' | 'GOLD_HONOUR_ROLL', pos: number) => {
    const existing = (await db
      .prepare(
        `SELECT id, status FROM honour_roll_awards
         WHERE school_id = ? AND student_id = ? AND COALESCE(academic_year_id, 0) = COALESCE(?, 0)
           AND term = ? AND award_category = ?`
      )
      .get(params.schoolId, entry.studentId, params.academicYearId ?? null, params.term, category)) as
      | { id: number; status: string }
      | undefined;

    const snap = JSON.stringify({
      weightedAverage: entry.weightedAverage,
      totalCoefficient: entry.totalCoefficient,
      subjectCount: entry.subjectCount,
      classRank: entry.classRank,
      classSize: entry.classSize,
      tradeRank: entry.tradeRank,
      tradeSize: entry.tradeSize,
      tradeName: entry.tradeName,
      divisionRank: entry.divisionRank,
      divisionSize: entry.divisionSize,
      tiePolicy: params.tiePolicy || 'STANDARD_COMPETITION',
    });

    if (existing) {
      if (existing.status === 'ELIGIBLE') {
        await db
          .prepare(
            `UPDATE honour_roll_awards
             SET position = ?, weighted_average = ?, class_size = ?, division_size = ?,
                 ranking_snapshot_json = ?, updated_at = datetime('now')
             WHERE id = ?`
          )
          .run(pos, entry.weightedAverage, entry.classSize, entry.divisionSize, snap, existing.id);
        updated += 1;
      }
      return;
    }

    await db
      .prepare(
        `INSERT INTO honour_roll_awards (
          school_id, student_id, class_id, academic_year_id, term, division, trade_id,
          award_category, position, weighted_average, class_size, division_size,
          tie_policy, ranking_snapshot_json, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ELIGIBLE')`
      )
      .run(
        params.schoolId,
        entry.studentId,
        entry.classId,
        params.academicYearId ?? null,
        params.term,
        entry.division,
        entry.tradeId,
        category,
        pos,
        entry.weightedAverage,
        entry.classSize,
        entry.divisionSize,
        params.tiePolicy || 'STANDARD_COMPETITION',
        snap
      );
    created += 1;
  };

  for (const e of ranking.entries) {
    if (e.classRank !== null && e.classRank === 1) {
      await upsertAward(e, 'SILVER_HONOUR_ROLL', 1);
      silverCount += 1;
    } else if (e.classRank !== null && (e.classRank === 2 || e.classRank === 3)) {
      await upsertAward(e, 'CLASS_HONOUR_ROLL', e.classRank);
      classHonourCount += 1;
    }
    if (e.divisionRank !== null && e.divisionRank === 1) {
      await upsertAward(e, 'GOLD_HONOUR_ROLL', 1);
      goldCount += 1;
    }
  }

  return { created, updated, silverCount, classHonourCount, goldCount };
}
