import { GoogleGenAI } from '@google/genai';
import { db } from '../db.ts';
import { getResolvedGeminiConfig } from './storageService.ts';

export type AiPortalScope = 'STUDENT' | 'TEACHER';

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';

function createGeminiClient(): GoogleGenAI {
  const cfg = getResolvedGeminiConfig();
  if (!cfg.configured || !cfg.apiKey) {
    const err = new Error(
      'The AI assistant is not connected yet because the Gemini API key is not configured on the server.'
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  return new GoogleGenAI({
    apiKey: cfg.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildStudentSystemInstruction(params: {
  studentName: string;
  className: string;
  levelCode: string;
  subjectName: string;
  modeKey: string;
  language: 'en' | 'fr';
  subjectsList: string[];
}): string {
  const langLine =
    params.language === 'fr'
      ? 'Always respond primarily in clear, encouraging French (using English terms where helpful for bilingual Cameroon GCE/BEPC/BAC exams).'
      : 'Always respond primarily in clear, encouraging English (using French terms where helpful for bilingual Cameroon GCE/BEPC/BAC exams).';

  const modeGuides: Record<string, string> = {
    explain: 'Explain the concept simply with everyday examples, short paragraphs, and a quick recap check at the end.',
    quiz: 'Generate a realistic practice quiz (5 questions with marks indicated) and provide a clearly separated Answer Key & Marking Guide at the bottom.',
    solve: 'Walk through the problem step by step so the student learns the method, not just the final answer. State formulas clearly and check units.',
    revision_plan: 'Build a realistic, balanced study and revision timetable covering key exam topics, short breaks, and past-paper practice.',
    summarize: 'Turn the topic or pasted notes into concise revision bullet points, key definitions, and 3-5 flashcards for quick memory review.',
    past_paper: 'Act as a supportive exam coach for GCE O-Level, GCE A-Level, BEPC, Probatoire, Baccalauréat, or CAP papers. Show how examiners award marks and common mistakes to avoid.',
    general: 'Help the student understand their coursework honestly, clearly, and step by step. Encourage real learning instead of merely handing over homework answers.',
  };

  const subjectContext = params.subjectsList.length > 0
    ? `Enrolled school subjects: ${params.subjectsList.join(', ')}.`
    : '';

  return [
    `You are a patient, knowledgeable school study tutor helping ${params.studentName || 'a student'}.`,
    params.className ? `Class: ${params.className} (${params.levelCode || 'SECONDARY'}).` : '',
    params.subjectName ? `Current focus subject: ${params.subjectName}.` : '',
    subjectContext,
    langLine,
    modeGuides[params.modeKey] || modeGuides.general,
    'Use clean Markdown headings, bullet lists, and numbered steps. Keep tone warm, respectful, and age-appropriate. Never invent fake official exam dates or school grades.',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildTeacherSystemInstruction(params: {
  teacherName: string;
  className: string;
  subjectName: string;
  modeKey: string;
  language: 'en' | 'fr';
  assignmentsSummary: string[];
}): string {
  const langLine =
    params.language === 'fr'
      ? 'Respond in crisp, practical French ready for classroom delivery (bilingual English/French terms where appropriate).'
      : 'Respond in crisp, practical English ready for classroom delivery (bilingual English/French terms where appropriate).';

  const modeGuides: Record<string, string> = {
    lesson_plan:
      'Produce a ready-to-teach lesson plan with: Topic & Duration, Learning Objectives (Competency-Based / APC), Prerequisite Knowledge, Teacher & Learner Activities timed step by step, Board Summary, Assessment Check, and Homework.',
    exam_questions:
      'Create exam-ready assessment questions with clear mark allocations, section instructions, and a complete Marking Scheme / Correction Grid at the end.',
    worksheet:
      'Prepare a clean student worksheet with warm-up recall questions, core practice exercises, one applied problem, and an answer key for the teacher.',
    scheme_of_work:
      'Draft a practical week-by-week term Scheme of Work showing Week, Topic/Module, Key Competencies, Teaching Resources, and Assessment Method.',
    bilingual_notes:
      'Write concise, clear student lesson notes side by side in English and French suitable for printing or putting on the classroom whiteboard.',
    differentiate:
      'Suggest practical ways to teach the same topic to mixed-ability learners: a scaffolded support track for struggling students, standard practice, and an extension challenge.',
    general:
      'Assist the teacher with lesson planning, pedagogy, marking schemes, classroom activities, and clear explanations aligned with Cameroon/West African Nursery, Primary, Secondary, and Technical curricula.',
  };

  return [
    `You are an experienced educational coach and lesson-prep assistant helping teacher ${params.teacherName || ''}.`,
    params.className ? `Target class: ${params.className}.` : '',
    params.subjectName ? `Target subject: ${params.subjectName}.` : '',
    params.assignmentsSummary.length > 0
      ? `Teacher assignments: ${params.assignmentsSummary.slice(0, 12).join('; ')}.`
      : '',
    langLine,
    modeGuides[params.modeKey] || modeGuides.general,
    'Use clean Markdown structure ready to copy, print, or share directly with students. Focus on practical classroom usefulness.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function generateAiAssistantReply(params: {
  schoolId: number;
  userId: number;
  userName: string;
  portalScope: AiPortalScope;
  conversationId: number | null;
  pendingPrompt?: string;
  subjectName: string;
  className: string;
  modeKey: string;
  language: 'en' | 'fr';
}): Promise<{ text: string; model: string }> {
  const ai = createGeminiClient();

  let systemInstruction = '';
  if (params.portalScope === 'STUDENT') {
    const stuRow = (await db
      .prepare(
        `SELECT s.id, s.full_name, c.name AS class_name, COALESCE(el.code, 'SECONDARY') AS level_code
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN education_levels el ON el.id = COALESCE(s.education_level_id, c.education_level_id)
         WHERE s.school_id = ? AND s.user_id = ?
         LIMIT 1`
      )
      .get(params.schoolId, params.userId)) as
      | { id: number; full_name: string; class_name?: string; level_code?: string }
      | undefined;

    let subjectsList: string[] = [];
    if (stuRow?.id) {
      const subRows = (await db
        .prepare(
          `SELECT DISTINCT sub.name
           FROM subjects sub
           LEFT JOIN student_subject_enrolments sse ON sse.subject_id = sub.id AND sse.student_id = ?
           LEFT JOIN academic_results ar ON ar.subject_id = sub.id AND ar.student_id = ?
           WHERE sub.school_id = ? AND (sse.id IS NOT NULL OR ar.id IS NOT NULL)
           LIMIT 20`
        )
        .all(stuRow.id, stuRow.id, params.schoolId)) as Array<{ name: string }>;
      subjectsList = subRows.map((r) => r.name).filter(Boolean);
    }

    systemInstruction = buildStudentSystemInstruction({
      studentName: stuRow?.full_name || params.userName,
      className: params.className || stuRow?.class_name || '',
      levelCode: stuRow?.level_code || 'SECONDARY',
      subjectName: params.subjectName,
      modeKey: params.modeKey,
      language: params.language,
      subjectsList,
    });
  } else {
    const assignRows = (await db
      .prepare(
        `SELECT DISTINCT c.name AS class_name, sub.name AS subject_name
         FROM teacher_assignments ta
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects sub ON sub.id = ta.subject_id
         WHERE ta.school_id = ? AND ta.teacher_user_id = ?
         LIMIT 15`
      )
      .all(params.schoolId, params.userId)) as Array<{ class_name: string; subject_name: string }>;

    systemInstruction = buildTeacherSystemInstruction({
      teacherName: params.userName,
      className: params.className,
      subjectName: params.subjectName,
      modeKey: params.modeKey,
      language: params.language,
      assignmentsSummary: assignRows.map((r) => `${r.subject_name} (${r.class_name})`),
    });
  }

  // Load recent conversation history from DB (stateless replay with store: false)
  const historyRows = params.conversationId
    ? ((await db
        .prepare(
          `SELECT role, content
           FROM ai_assistant_messages
           WHERE conversation_id = ? AND school_id = ? AND user_id = ?
           ORDER BY id ASC
           LIMIT 24`
        )
        .all(params.conversationId, params.schoolId, params.userId)) as Array<{ role: string; content: string }>)
    : [];

  if (params.pendingPrompt) {
    historyRows.push({ role: 'user', content: params.pendingPrompt });
  }

  const inputSteps = historyRows.map((m) => ({
    type: m.role === 'assistant' ? ('model_output' as const) : ('user_input' as const),
    content: [{ type: 'text' as const, text: m.content }],
  }));

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        system_instruction: systemInstruction,
        input: inputSteps.length === 1
          ? historyRows[0].content
          : inputSteps,
        store: false,
      });

      const text = (interaction.output_text ?? '').trim();
      if (!text) {
        throw new Error('The AI service returned an empty response. Please try phrasing your question differently.');
      }
      return { text, model: DEFAULT_GEMINI_MODEL };
    } catch (err) {
      lastError = err;
      const msg = String((err as Error)?.message || '');
      // Retry once only on transient 503/network glitches
      if (attempt === 0 && /503|overloaded|temporarily|ECONNRESET|fetch failed/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      break;
    }
  }

  const rawMsg = String((lastError as Error)?.message || 'AI request failed.');
  const status = (lastError as { status?: number })?.status;
  const wrapped = new Error(
    /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)
      ? 'Gemini API credentials need attention. Please check the API key in Settings > Secrets.'
      : /RESOURCE_EXHAUSTED|429/i.test(rawMsg)
        ? 'The AI tutor is currently busy (rate limit reached). Please wait a moment and try again.'
        : rawMsg
  ) as Error & { status?: number };
  wrapped.status = status && status >= 400 && status < 600 ? status : 502;
  throw wrapped;
}
