import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getLessonByRule } from '../data/lessons';
import { db, type PaperRecord } from '../db/database';
import { verifyWholePaper } from '../db/paperStore';
import { createQuestionReport, getOpenReportedQuestionIds } from '../db/seed';
import {
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  QuestionSchema,
  type AnswerIndex,
  type Passage,
  type Question,
  type QuestionType,
} from '../schemas/question';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

interface EditDraft {
  id: string;
  type: QuestionType;
  prompt: string;
  options: [string, string, string, string];
  answer: AnswerIndex;
  explanation: string;
  rule: string;
}

export function PaperVerifyPage() {
  const { paperId } = useParams<{ paperId: string }>();
  const [loading, setLoading] = useState(true);
  const [paper, setPaper] = useState<PaperRecord | null>(null);
  const [questions, setQuestions] = useState<(Question | undefined)[]>([]);
  const [passagesById, setPassagesById] = useState<Map<string, Passage>>(new Map());
  const [openReportedIds, setOpenReportedIds] = useState<Set<string>>(new Set());

  const [confirmed, setConfirmed] = useState(false);
  const [editing, setEditing] = useState<EditDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!paperId) {
      setLoading(false);
      return;
    }
    const found = await db.papers.get(paperId);
    if (!found) {
      setPaper(null);
      setLoading(false);
      return;
    }
    const [loadedQs, allPassages, reported] = await Promise.all([
      db.questions.bulkGet(found.questionIds),
      db.passages.toArray(),
      getOpenReportedQuestionIds(),
    ]);
    setPaper(found);
    setQuestions(loadedQs);
    setPassagesById(new Map(allPassages.map((p) => [p.id, p])));
    setOpenReportedIds(reported);
    setConfirmed(found.verified);
    setLoading(false);
  }, [paperId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveEdit = async () => {
    if (!editing || busy) return;
    const original = questions.find((q) => q?.id === editing.id);
    if (!original) return;
    const candidate = {
      ...original,
      type: editing.type,
      prompt: editing.prompt,
      options: editing.options,
      answer: editing.answer,
      explanation: editing.explanation,
      rule: editing.rule,
    };
    const parsed = QuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      setEditError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      return;
    }
    setBusy(true);
    setEditError(null);
    try {
      await db.questions.put(parsed.data);
      setMessage(`Saved changes to "${parsed.data.id}".`);
      setEditing(null);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleReport = async (qId: string) => {
    await createQuestionReport(qId, `Flagged during answer-key verification (${paper?.name ?? ''})`);
    setMessage(`Reported "${qId}". Resolve it in More → Review & Fix.`);
    await loadData();
  };

  const handleVerifyWholePaper = async () => {
    if (!paper || !confirmed || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await verifyWholePaper(paper.id);
      setMessage(`Verified "${paper.name}" — all 25 questions are now marked checked.`);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600 dark:text-slate-400">Loading answer key...</p>;
  }

  if (!paper) {
    return (
      <section className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/40">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Paper not found.</p>
        <Link
          to="/papers"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-600 px-4 text-xs font-semibold text-white"
        >
          Back to Papers
        </Link>
      </section>
    );
  }

  const openReportCount = paper.questionIds.filter((id) => openReportedIds.has(id)).length;
  const missingLessonCount = questions.filter(
    (q) => q && getLessonByRule(q.rule) === undefined,
  ).length;

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Verify Answer Key
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {paper.name} · {paper.year} · {paper.date} · {paper.shift}
          </p>
        </div>
        <Link
          to="/papers"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {message}
        </div>
      )}

      {(openReportCount > 0 || missingLessonCount > 0) && (
        <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {openReportCount > 0 && (
            <p>• {openReportCount} question(s) in this paper have an open report.</p>
          )}
          {missingLessonCount > 0 && (
            <p>• {missingLessonCount} question(s) have a rule tag with no lesson yet.</p>
          )}
        </div>
      )}

      {/* Quick 25-answer key grid */}
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Answer Key Summary (Q1–Q25)
        </p>
        <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
          {questions.map((q, idx) => {
            const isRep = q ? openReportedIds.has(q.id) : false;
            return (
              <div
                key={`${idx}-${paper.questionIds[idx]}`}
                className={`rounded-lg border px-1.5 py-1.5 font-mono font-semibold ${
                  isRep
                    ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                {idx + 1}: {q ? OPTION_LETTERS[q.answer] : '?'}
              </div>
            );
          })}
        </div>
      </div>

      {/* Confirmation & Whole-Paper Approve */}
      <div className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-900 dark:text-slate-100">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-teal-600"
          />
          <span>I have verified all 25 questions and answers against the answer key.</span>
        </label>
        <button
          type="button"
          disabled={!confirmed || busy || paper.verified}
          onClick={() => void handleVerifyWholePaper()}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {paper.verified ? 'Paper Already Checked' : 'Mark Paper Checked'}
        </button>
      </div>

      <div className="space-y-3">
        {questions.map((q, idx) => {
          if (!q) return null;
          const passage = q.passageId ? passagesById.get(q.passageId) : undefined;
          const hasLesson = getLessonByRule(q.rule) !== undefined;
          const isEditing = editing?.id === q.id;
          const isRep = openReportedIds.has(q.id);

          return (
            <article
              key={`${idx}-${q.id}`}
              className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Q{idx + 1}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {QUESTION_TYPE_LABELS[q.type]}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    q.checked
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {q.checked ? 'checked' : 'unchecked'}
                </span>
                {isRep && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                    reported
                  </span>
                )}
              </div>

              {!hasLesson && (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  No lesson yet for rule tag: <code>{q.rule}</code>
                </p>
              )}

              {passage && (
                <details className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/60">
                  <summary className="cursor-pointer font-semibold text-teal-800 dark:text-teal-300">
                    Passage: {passage.title}
                  </summary>
                  <p className="mt-1.5 whitespace-pre-line text-slate-700 dark:text-slate-300">
                    {passage.text}
                  </p>
                </details>
              )}

              {isEditing && editing ? (
                <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                  <select
                    value={editing.type}
                    onChange={(e) =>
                      setEditing({ ...editing, type: e.target.value as QuestionType })
                    }
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {QUESTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {QUESTION_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={editing.prompt}
                    onChange={(e) => setEditing({ ...editing, prompt: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {editing.options.map((opt, oIdx) => (
                    <div key={oIdx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        checked={editing.answer === oIdx}
                        onChange={() =>
                          setEditing({ ...editing, answer: oIdx as AnswerIndex })
                        }
                        className="h-5 w-5 accent-teal-600"
                      />
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const next = [...editing.options] as [string, string, string, string];
                          next[oIdx] = e.target.value;
                          setEditing({ ...editing, options: next });
                        }}
                        className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  ))}
                  <input
                    type="text"
                    value={editing.rule}
                    onChange={(e) => setEditing({ ...editing, rule: e.target.value })}
                    placeholder="Rule tag"
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <textarea
                    rows={2}
                    value={editing.explanation}
                    onChange={(e) => setEditing({ ...editing, explanation: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {editError && (
                    <p className="text-xs text-rose-700 dark:text-rose-300">{editError}</p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveEdit()}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white"
                    >
                      Save Question
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="whitespace-pre-line text-sm font-medium text-slate-900 dark:text-slate-50">
                    {q.prompt}
                  </p>
                  <ul className="space-y-1 text-xs">
                    {q.options.map((opt, oIdx) => (
                      <li
                        key={oIdx}
                        className={`rounded-lg px-2.5 py-1.5 ${
                          oIdx === q.answer
                            ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                            : 'bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                        }`}
                      >
                        {OPTION_LETTERS[oIdx]}. {opt}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditError(null);
                        setEditing({
                          id: q.id,
                          type: q.type,
                          prompt: q.prompt,
                          options: [...q.options] as [string, string, string, string],
                          answer: q.answer,
                          explanation: q.explanation,
                          rule: q.rule,
                        });
                      }}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReport(q.id)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
                    >
                      Report
                    </button>
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
