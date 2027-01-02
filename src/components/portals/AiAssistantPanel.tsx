import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  MessageSquarePlus,
  Printer,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiJson } from '../../api';
import type { Lang } from '../../i18n';

interface AiConversation {
  id: number;
  title: string;
  subject_name: string;
  class_name: string;
  mode_key: string;
  language: 'en' | 'fr';
  updated_at: string;
}

interface AiMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  model_name?: string;
  created_at?: string;
}

interface AiModeOption {
  key: string;
  en: string;
  fr: string;
  placeholderEn: string;
  placeholderFr: string;
}

const STUDENT_MODES: AiModeOption[] = [
  {
    key: 'explain',
    en: 'Explain a Topic',
    fr: 'Expliquer un cours',
    placeholderEn: 'e.g., Explain quadratic equations with simple examples…',
    placeholderFr: 'Ex. Explique les équations du second degré simplement…',
  },
  {
    key: 'solve',
    en: 'Step-by-Step Help',
    fr: 'Aide étape par étape',
    placeholderEn: 'Paste a math or science problem you want explained step by step…',
    placeholderFr: 'Collez un exercice pour voir la méthode étape par étape…',
  },
  {
    key: 'quiz',
    en: 'Practice Quiz',
    fr: 'Quiz d’entraînement',
    placeholderEn: 'e.g., Give me 5 GCE O/L Biology questions on photosynthesis…',
    placeholderFr: 'Ex. Donne-moi 5 questions de révision sur la photosynthèse…',
  },
  {
    key: 'past_paper',
    en: 'Exam Coach',
    fr: 'Coach d’examen',
    placeholderEn: 'e.g., How do examiners mark essays in Literature / History?',
    placeholderFr: 'Ex. Comment éviter les erreurs fréquentes au BEPC ou BAC ?',
  },
  {
    key: 'summarize',
    en: 'Summarize Notes',
    fr: 'Résumer mes notes',
    placeholderEn: 'Paste your lesson notes to turn them into key revision points…',
    placeholderFr: 'Collez vos notes pour obtenir un résumé clair et des fiches…',
  },
  {
    key: 'revision_plan',
    en: 'Study Plan',
    fr: 'Plan de révision',
    placeholderEn: 'e.g., Build a 2-week revision plan for 4 subjects…',
    placeholderFr: 'Ex. Prépare un planning de révision sur 2 semaines…',
  },
];

const TEACHER_MODES: AiModeOption[] = [
  {
    key: 'lesson_plan',
    en: 'Lesson Plan',
    fr: 'Fiche de leçon',
    placeholderEn: 'e.g., 55-minute Form 3 Chemistry lesson on acids and bases…',
    placeholderFr: 'Ex. Fiche de cours APC de 55 min sur les acides et bases…',
  },
  {
    key: 'exam_questions',
    en: 'Exam & Marking Grid',
    fr: 'Sujet & Barème',
    placeholderEn: 'e.g., Draft a 20-mark Term 2 Physics test with marking scheme…',
    placeholderFr: 'Ex. Rédige une évaluation sur 20 avec barème détaillé…',
  },
  {
    key: 'worksheet',
    en: 'Class Worksheet',
    fr: 'Fiche d’exercices',
    placeholderEn: 'e.g., Practice worksheet on fractions for Class 5…',
    placeholderFr: 'Ex. Fiche d’exercices progressifs sur les fractions…',
  },
  {
    key: 'scheme_of_work',
    en: 'Scheme of Work',
    fr: 'Progression annuelle',
    placeholderEn: 'e.g., 10-week Term 1 scheme of work for Computer Science…',
    placeholderFr: 'Ex. Progression sur 10 semaines pour l’informatique…',
  },
  {
    key: 'bilingual_notes',
    en: 'Bilingual Notes',
    fr: 'Notes bilingues',
    placeholderEn: 'e.g., Short EN/FR board summary on ecosystems…',
    placeholderFr: 'Ex. Résumé tableau bilingue EN/FR sur les écosystèmes…',
  },
  {
    key: 'differentiate',
    en: 'Mixed-Ability Help',
    fr: 'Pédagogie différenciée',
    placeholderEn: 'e.g., Ways to support slow readers during English comprehension…',
    placeholderFr: 'Ex. Comment adapter une leçon pour des niveaux variés ?',
  },
];

function renderInlineFormatted(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={idx++} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={idx++}
          className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function SafeMarkdownView({ content }: { content: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={key++}
          className="rounded-xl bg-slate-900 text-slate-100 p-3.5 text-xs font-mono overflow-x-auto my-2"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    if (/^#{1,3}\s+/.test(line.trim())) {
      const heading = line.trim().replace(/^#{1,3}\s+/, '');
      blocks.push(
        <h4 key={key++} className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white pt-2">
          {renderInlineFormatted(heading)}
        </h4>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(line.trim())) {
      const listItems: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatted(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line.trim())) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="list-decimal pl-5 space-y-1 text-sm leading-relaxed">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineFormatted(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    blocks.push(
      <p key={key++} className="text-sm leading-relaxed">
        {renderInlineFormatted(line)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2">{blocks}</div>;
}

export function AiAssistantPanel({
  portalScope,
  lang,
  defaultClassName = '',
  subjectSuggestions = [],
  prefill,
  onPrefillConsumed,
}: {
  portalScope: 'STUDENT' | 'TEACHER';
  lang: Lang;
  defaultClassName?: string;
  subjectSuggestions?: string[];
  prefill?: { subjectName?: string; prompt: string } | null;
  onPrefillConsumed?: () => void;
}) {
  const isFr = lang === 'fr';
  const isTeacher = portalScope === 'TEACHER';
  const modes = isTeacher ? TEACHER_MODES : STUDENT_MODES;

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [usageQuota, setUsageQuota] = useState<{ usedToday: number; dailyLimit: number; remainingToday: number } | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string>('');
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [modeKey, setModeKey] = useState(modes[0].key);
  const [subjectName, setSubjectName] = useState('');
  const [className, setClassName] = useState(defaultClassName);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (defaultClassName && !className) {
      setClassName(defaultClassName);
    }
  }, [className, defaultClassName]);

  useEffect(() => {
    if (prefill && prefill.prompt) {
      setActiveConvId(null);
      setMessages([]);
      setInput(prefill.prompt);
      if (prefill.subjectName) setSubjectName(prefill.subjectName);
      setModeKey(isTeacher ? 'lesson_plan' : 'past_paper');
      onPrefillConsumed?.();
    }
  }, [isTeacher, onPrefillConsumed, prefill]);

  const loadConversations = useCallback(async () => {
    try {
      const [statusRes, listRes] = await Promise.all([
        apiJson<{ configured: boolean; usedToday?: number; dailyLimit?: number; remainingToday?: number }>('/api/ai-assistant/status'),
        apiJson<{ conversations: AiConversation[] }>(
          `/api/ai-assistant/conversations?portalScope=${portalScope}`
        ),
      ]);
      setConfigured(Boolean(statusRes.configured));
      if (typeof statusRes.dailyLimit === 'number') {
        setUsageQuota({
          usedToday: Number(statusRes.usedToday ?? 0),
          dailyLimit: statusRes.dailyLimit,
          remainingToday: Number(statusRes.remainingToday ?? statusRes.dailyLimit),
        });
      }
      setConversations(listRes.conversations || []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [portalScope]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  async function openConversation(convId: number) {
    setLoadingConv(true);
    setError('');
    try {
      const res = await apiJson<{ conversation: AiConversation; messages: AiMessage[] }>(
        `/api/ai-assistant/conversations/${convId}/messages`
      );
      setActiveConvId(convId);
      setMessages(res.messages || []);
      if (res.conversation?.subject_name) setSubjectName(res.conversation.subject_name);
      if (res.conversation?.class_name) setClassName(res.conversation.class_name);
      if (res.conversation?.mode_key) setModeKey(res.conversation.mode_key);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingConv(false);
    }
  }

  async function deleteConversation(convId: number) {
    setError('');
    try {
      await apiJson(`/api/ai-assistant/conversations/${convId}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function startNewChat() {
    setActiveConvId(null);
    setMessages([]);
    setError('');
  }

  async function handleSend(e?: React.FormEvent, retryPrompt?: string) {
    if (e) e.preventDefault();
    const prompt = (retryPrompt ?? input).trim();
    if (!prompt || sending) return;
    setSending(true);
    setError('');
    setLastFailedPrompt('');
    try {
      const res = await apiJson<{
        conversationId: number;
        userMessage: AiMessage;
        assistantMessage: AiMessage;
      }>('/api/ai-assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          portalScope,
          conversationId: activeConvId || undefined,
          message: prompt,
          subjectName: subjectName.trim(),
          className: className.trim(),
          modeKey,
          language: lang,
        }),
      });
      setActiveConvId(res.conversationId);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setInput('');
      await loadConversations();
    } catch (err) {
      setLastFailedPrompt(prompt);
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function handleCopy(msg: AiMessage) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === msg.id ? null : cur)), 2000);
    } catch {
      // clipboard blocked
    }
  }

  const activeMode = modes.find((m) => m.key === modeKey) || modes[0];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            {isTeacher
              ? (isFr ? 'Atelier IA de Préparation de Cours' : 'AI Lesson Prep Studio')
              : (isFr ? 'Tuteur d’Étude IA' : 'AI Study Tutor')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            {isTeacher
              ? (isFr
                  ? 'Préparez vos fiches de leçon, sujets d’examen avec barème, progressions et notes bilingues.'
                  : 'Create ready-to-teach lesson plans, exam questions with marking schemes, worksheets, and bilingual board notes.')
              : (isFr
                  ? 'Posez vos questions, demandez des explications étape par étape, des quiz et des résumés pour réviser.'
                  : 'Ask questions in plain language, get step-by-step explanations, practice quizzes, and revision plans.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {usageQuota && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700">
              {usageQuota.remainingToday}/{usageQuota.dailyLimit} {isFr ? 'restants aujourd’hui' : 'left today'}
            </span>
          )}
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <MessageSquarePlus className="w-4 h-4" />
            {isFr ? 'Nouvelle discussion' : 'New Chat'}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Printer className="w-4 h-4" />
              {isFr ? 'Imprimer' : 'Print'}
            </button>
          )}
        </div>
      </div>

      {configured === false && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-4 py-3 text-sm text-amber-900 dark:text-amber-100 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            {isFr
              ? 'L’assistant IA n’est pas encore connecté sur ce serveur. Votre administrateur doit activer la clé Gemini dans les paramètres serveur.'
              : 'The AI assistant is not connected on this server yet. A platform administrator needs to configure the server Gemini API key before live replies can run.'}
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          {lastFailedPrompt && (
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSend(undefined, lastFailedPrompt)}
              className="px-3 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              {isFr ? 'Réessayer' : 'Retry'}
            </button>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* History sidebar */}
        <aside className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2 max-h-[560px] overflow-y-auto">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 px-2 pt-1">
            {isFr ? 'Historique sauvegardé' : 'Saved Sessions'}
          </p>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-400 px-2 py-4">
              {isFr ? 'Vos discussions apparaîtront ici.' : 'Your saved study chats will appear here.'}
            </p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-start justify-between gap-1 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                  activeConvId === conv.id
                    ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void openConversation(conv.id)}
                  className="text-left flex-1 min-w-0"
                >
                  <p className="font-semibold truncate">{conv.title}</p>
                  <p
                    className={`text-[10px] truncate mt-0.5 ${
                      activeConvId === conv.id ? 'text-slate-200' : 'text-slate-400'
                    }`}
                  >
                    {conv.subject_name || (isFr ? 'Général' : 'General')}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void deleteConversation(conv.id)}
                  className={`p-1 rounded opacity-70 hover:opacity-100 ${
                    activeConvId === conv.id ? 'text-white' : 'text-slate-400 hover:text-rose-600'
                  }`}
                  title={isFr ? 'Supprimer' : 'Delete'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </aside>

        {/* Main chat studio */}
        <section className="lg:col-span-9 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden min-h-[520px]">
          {/* Mode & optional context bar */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-950/50">
            <div className="flex flex-wrap gap-1.5">
              {modes.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setModeKey(m.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    modeKey === m.key
                      ? 'bg-[#0F2942] text-white border-[#0F2942] dark:bg-amber-600 dark:border-amber-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {isFr ? m.fr : m.en}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                list="ai-subject-suggestions"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder={isFr ? 'Matière (ex. Mathématiques)' : 'Subject (optional, e.g., Mathematics)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
              <datalist id="ai-subject-suggestions">
                {subjectSuggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              <input
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder={isFr ? 'Classe (ex. Form 5 / 3ème)' : 'Class (optional, e.g., Form 5 / Terminale)'}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[440px]">
            {loadingConv ? (
              <div className="py-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isFr ? 'Chargement…' : 'Loading conversation…'}</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-10 text-center space-y-3 max-w-md mx-auto">
                <Sparkles className="w-8 h-8 text-amber-500 mx-auto" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {isTeacher
                    ? (isFr ? 'Prêt à préparer votre prochain cours' : 'Ready to prepare your next lesson')
                    : (isFr ? 'Comment puis-je vous aider à réviser ?' : 'What would you like to study today?')}
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isTeacher
                    ? (isFr
                        ? 'Indiquez la matière, le niveau et le thème : l’IA vous propose une fiche structurée à adapter librement.'
                        : 'Mention your subject, class level, and topic to generate a structured draft you can adapt for your students.')
                    : (isFr
                        ? 'Expliquez simplement où vous bloquez. Plus votre question est précise, plus l’explication sera claire.'
                        : 'Type a topic or question in your own words. You can ask follow-up questions anytime inside the same chat.')}
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 ${
                      msg.role === 'user'
                        ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <>
                        <SafeMarkdownView content={msg.content} />
                        <div className="mt-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>{isFr ? 'Copié' : 'Copied'}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>{isFr ? 'Copier' : 'Copy'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    )}
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2 border border-slate-200 dark:border-slate-700">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                  <span>{isFr ? 'Rédaction en cours…' : 'Thinking…'}</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={isFr ? activeMode.placeholderFr : activeMode.placeholderEn}
              className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-[#0F2942] hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span className="hidden sm:inline">{isFr ? 'Envoyer' : 'Send'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
