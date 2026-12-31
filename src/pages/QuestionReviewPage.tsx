import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, type ReportRecord } from '../db/database';
import { seedSampleQuestions } from '../db/seed';
import {
  QUESTION_TYPE_LABELS,
  PassageSchema,
  QuestionSchema,
  type AnswerIndex,
  type Difficulty,
  type Passage,
  type Question,
  type QuestionType,
} from '../schemas/question';

type ReviewTab = 'reported' | 'unchecked' | 'checked';

interface EditDraft {
  questionId: string;
  prompt: string;
  options: [string, string, string, string];
  answer: AnswerIndex;
  explanation: string;
  rule: string;
  difficulty: Difficulty;
  checked: boolean;
}

interface PassageEditDraft {
  id: string;
  title: string;
  text: string;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function QuestionReviewPage() {
  const [tab, setTab] = useState<ReviewTab>('reported');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [passages, setPassages] = useState<Passage[]>([]);
  const [openReports, setOpenReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const [editing, setEditing] = useState<EditDraft | null>(null);
  const [editingPassage, setEditingPassage] = useState<PassageEditDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    await seedSampleQuestions();
    const [allQuestions, allPassages, reports] = await Promise.all([
      db.questions.toArray(),
      db.passages.toArray(),
      db.reports.where('status').equals('open').toArray(),
    ]);
    setQuestions(allQuestions);
    setPassages(allPassages);
    setOpenReports(reports);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const questionById = new Map(questions.map((q) => [q.id, q]));
  const passageById = new Map(passages.map((p) => [p.id, p]));
  const reportsByQuestionId = new Map<string, ReportRecord[]>();
  for (const r of openReports) {
    const list = reportsByQuestionId.get(r.questionId) ?? [];
    list.push(r);
    reportsByQuestionId.set(r.questionId, list);
  }

  const reportedQuestions = Array.from(reportsByQuestionId.keys())
    .map((id) => questionById.get(id))
    .filter((q): q is Question => q !== undefined);

  const uncheckedQuestions = questions.filter((q) => !q.checked);
  const checkedQuestions = questions.filter((q) => q.checked);

  const filteredList = (
    tab === 'reported'
      ? reportedQuestions
      : tab === 'unchecked'
        ? uncheckedQuestions
        : checkedQuestions
  ).filter((q) => typeFilter === 'all' || q.type === typeFilter);

  const availableTypes = Array.from(new Set(questions.map((q) => q.type)));

  const startEdit = (q: Question) => {
    setEditError(null);
    setEditing({
      questionId: q.id,
      prompt: q.prompt,
      options: [...q.options] as [string, string, string, string],
      answer: q.answer,
      explanation: q.explanation,
      rule: q.rule,
      difficulty: q.difficulty,
      checked: q.checked,
    });
  };

  const handleApprove = async (q: Question) => {
    setMessage(null);
    await db.questions.update(q.id, { checked: true });
    setMessage(`Approved "${q.id}".`);
    await loadData();
  };

  const handleResolveReport = async (questionId: string) => {
    setMessage(null);
    const matching = reportsByQuestionId.get(questionId) ?? [];
    const now = Date.now();
    await db.transaction('rw', db.reports, async () => {
      for (const r of matching) {
        await db.reports.update(r.id, { status: 'resolved', resolvedAt: now });
      }
    });
    setMessage(`Resolved report for "${questionId}". It is now visible in practice again.`);
    await loadData();
  };

  const handleSavePassage = async () => {
    if (!editingPassage || saving) return;
    const parsed = PassageSchema.safeParse(editingPassage);
    if (!parsed.success) {
      setEditError(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await db.passages.put(parsed.data);
      setMessage(`Updated passage "${parsed.data.title}".`);
      setEditingPassage(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (resolveReports: boolean, markChecked: boolean) => {
    if (!editing || saving) return;
    const original = questionById.get(editing.questionId);
    if (!original) return;

    const candidate = {
      ...original,
      prompt: editing.prompt,
      options: editing.options,
      answer: editing.answer,
      explanation: editing.explanation,
      rule: editing.rule,
      difficulty: editing.difficulty,
      checked: markChecked ? true : editing.checked,
    };

    const parsed = QuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      setEditError(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
      return;
    }

    setSaving(true);
    setEditError(null);
    try {
      await db.transaction('rw', [db.questions, db.reports], async () => {
        await db.questions.put(parsed.data);
        if (resolveReports) {
          const matching = reportsByQuestionId.get(editing.questionId) ?? [];
          const now = Date.now();
          for (const r of matching) {
            await db.reports.update(r.id, { status: 'resolved', resolvedAt: now });
          }
        }
      });
      setMessage(
        resolveReports
          ? `Updated "${editing.questionId}" and resolved report(s).`
          : markChecked
            ? `Saved and approved "${editing.questionId}".`
            : `Saved edits to "${editing.questionId}".`,
      );
      setEditing(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Review &amp; Fix Questions
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Approve unchecked items and resolve reported flags.
          </p>
        </div>
        <Link
          to="/more"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { key: 'reported', label: `Reported (${reportedQuestions.length})` },
            { key: 'unchecked', label: `Unchecked (${uncheckedQuestions.length})` },
            { key: 'checked', label: `Checked (${checkedQuestions.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setTab(item.key);
                setEditing(null);
              }}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl border px-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <label htmlFor="review-type-filter" className="shrink-0 text-xs font-medium text-slate-600 dark:text-slate-400">
          Filter type:
        </label>
        <select
          id="review-type-filter"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionType)}
          className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="all">All types</option>
          {availableTypes.map((type) => (
            <option key={type} value={type}>
              {QUESTION_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </div>

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {message}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading review queue...</p>
      ) : filteredList.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {tab === 'reported'
              ? 'No open reported questions.'
              : tab === 'unchecked'
                ? 'All matching questions are approved.'
                : 'No checked questions match this filter yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredList.map((q) => {
            const qReports = reportsByQuestionId.get(q.id) ?? [];
            const isEditing = editing?.questionId === q.id;
            const linkedPassage = q.passageId ? passageById.get(q.passageId) : undefined;
            const isEditingThisPassage =
              linkedPassage !== undefined && editingPassage?.id === linkedPassage.id;

            return (
              <article
                key={q.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {q.id}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {QUESTION_TYPE_LABELS[q.type]}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      q.checked
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {q.checked ? 'checked' : 'unchecked'}
                  </span>
                </div>

                {linkedPassage && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                    {isEditingThisPassage && editingPassage ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editingPassage.title}
                          onChange={(e) =>
                            setEditingPassage({ ...editingPassage, title: e.target.value })
                          }
                          aria-label="Passage title"
                          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        <textarea
                          rows={4}
                          value={editingPassage.text}
                          onChange={(e) =>
                            setEditingPassage({ ...editingPassage, text: e.target.value })
                          }
                          aria-label="Passage text"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPassage(null)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleSavePassage()}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
                          >
                            Save Passage
                          </button>
                        </div>
                      </div>
                    ) : (
                      <details>
                        <summary className="cursor-pointer text-xs font-semibold text-teal-800 dark:text-teal-300">
                          Passage: {linkedPassage.title} ({linkedPassage.id})
                        </summary>
                        <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {linkedPassage.text}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setEditError(null);
                            setEditingPassage({ ...linkedPassage });
                          }}
                          className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Edit Passage
                        </button>
                      </details>
                    )}
                  </div>
                )}

                {qReports.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
                    <p className="font-semibold">
                      Open report{qReports.length === 1 ? '' : 's'} ({qReports.length})
                    </p>
                    {qReports.map((r) => (
                      <p key={r.id}>• {r.note}</p>
                    ))}
                  </div>
                )}

                {isEditing && editing ? (
                  <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Prompt
                      </label>
                      <textarea
                        rows={2}
                        value={editing.prompt}
                        onChange={(e) => setEditing({ ...editing, prompt: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Options (select correct answer)
                      </p>
                      {editing.options.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`ans-${q.id}`}
                            checked={editing.answer === idx}
                            onChange={() =>
                              setEditing({ ...editing, answer: idx as AnswerIndex })
                            }
                            aria-label={`Mark option ${OPTION_LETTERS[idx]} correct`}
                            className="h-5 w-5 shrink-0 accent-teal-600"
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const next = [...editing.options] as [
                                string,
                                string,
                                string,
                                string,
                              ];
                              next[idx] = e.target.value;
                              setEditing({ ...editing, options: next });
                            }}
                            className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Explanation
                      </label>
                      <textarea
                        rows={2}
                        value={editing.explanation}
                        onChange={(e) =>
                          setEditing({ ...editing, explanation: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Rule tag
                        </label>
                        <input
                          type="text"
                          value={editing.rule}
                          onChange={(e) => setEditing({ ...editing, rule: e.target.value })}
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Difficulty
                        </label>
                        <select
                          value={editing.difficulty}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              difficulty: Number(e.target.value) as Difficulty,
                            })
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        >
                          <option value={1}>1 (Easy)</option>
                          <option value={2}>2 (Medium)</option>
                          <option value={3}>3 (Hard)</option>
                        </select>
                      </div>
                    </div>

                    {editError && (
                      <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
                        {editError}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        Cancel
                      </button>
                      {qReports.length > 0 ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveEdit(true, true)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
                        >
                          Save, Approve &amp; Resolve
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleSaveEdit(false, false)}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-teal-600 bg-teal-50 px-3 text-xs font-semibold text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
                          >
                            Save
                          </button>
                          {!q.checked && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleSaveEdit(false, true)}
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
                            >
                              Save &amp; Approve
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="whitespace-pre-line text-sm font-medium text-slate-900 dark:text-slate-50">
                      {q.prompt}
                    </p>
                    <ul className="space-y-1 text-xs">
                      {q.options.map((opt, idx) => (
                        <li
                          key={idx}
                          className={`rounded-lg px-2.5 py-1.5 ${
                            idx === q.answer
                              ? 'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                              : 'bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                          }`}
                        >
                          {OPTION_LETTERS[idx]}. {opt}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Explanation:
                      </span>{' '}
                      {q.explanation}{' '}
                      <span className="text-slate-500">({q.rule})</span>
                    </p>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startEdit(q)}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      >
                        Edit
                      </button>
                      {qReports.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleResolveReport(q.id)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-amber-400 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
                        >
                          Resolve Report
                        </button>
                      )}
                      {!q.checked && (
                        <button
                          type="button"
                          onClick={() => void handleApprove(q)}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
                        >
                          Approve
                        </button>
                      )}
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
