import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { db, type MockTestRecord, type PaperRecord } from '../db/database';
import { importPaperToDb, loadActivePaperSession } from '../db/paperStore';
import {
  computePaperStats,
  validatePaperImport,
  type PaperImportValidationResult,
} from '../lib/papers';
import {
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  type QuestionType,
} from '../schemas/question';

export function PapersPage() {
  const [loading, setLoading] = useState(true);
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [mockTests, setMockTests] = useState<MockTestRecord[]>([]);
  const [activePaperId, setActivePaperId] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [metaName, setMetaName] = useState('');
  const [metaYear, setMetaYear] = useState('');
  const [metaDate, setMetaDate] = useState('');
  const [metaShift, setMetaShift] = useState('');
  const [typeOverrides, setTypeOverrides] = useState<Record<number, QuestionType>>({});
  const [preview, setPreview] = useState<PaperImportValidationResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [allPapers, allMocks, activeEnv] = await Promise.all([
      db.papers.toArray(),
      db.mockTests.toArray(),
      loadActivePaperSession(),
    ]);
    allPapers.sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.createdAt - a.createdAt;
    });
    setPapers(allPapers);
    setMockTests(allMocks);
    setActivePaperId(activeEnv?.paperId ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const runValidation = async (
    textToValidate: string,
    overrides: Record<number, QuestionType>,
  ) => {
    setMessage(null);
    const [existingPapers, existingQuestions, passageKeys] = await Promise.all([
      db.papers.toArray(),
      db.questions.toArray(),
      db.passages.toCollection().primaryKeys(),
    ]);

    const metaOverride = {
      ...(metaName.trim() ? { name: metaName.trim() } : {}),
      ...(metaYear.trim() ? { year: Number.parseInt(metaYear.trim(), 10) } : {}),
      ...(metaDate.trim() ? { date: metaDate.trim() } : {}),
      ...(metaShift.trim() ? { shift: metaShift.trim() } : {}),
    };

    const result = validatePaperImport({
      jsonText: textToValidate,
      metaOverride,
      typeOverrides: overrides,
      existingPapers,
      existingQuestions,
      existingPassageIds: new Set(passageKeys.map(String)),
    });
    setPreview(result);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setJsonText(text);
    setTypeOverrides({});
    setPreview(null);
    setMessage(null);
    event.target.value = '';
  };

  const handleOverrideType = async (questionNumber: number, nextType: QuestionType) => {
    const updated = { ...typeOverrides, [questionNumber]: nextType };
    setTypeOverrides(updated);
    if (jsonText.trim()) {
      await runValidation(jsonText, updated);
    }
  };

  const handleCommitImport = async () => {
    if (!preview?.ok || !preview.paper || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      await importPaperToDb({
        paper: preview.paper,
        newPassages: preview.newPassages,
        newQuestions: preview.newQuestions,
      });
      const reusedMsg =
        preview.reusedQuestionIds.length > 0
          ? ` (${preview.reusedQuestionIds.length} repeated question${preview.reusedQuestionIds.length === 1 ? '' : 's'} linked across papers)`
          : '';
      const warningMsg =
        preview.warnings.filter((w) => w.kind === 'missing_lesson').length > 0
          ? ` · ${preview.warnings.filter((w) => w.kind === 'missing_lesson').length} question(s) have no lesson yet.`
          : '.';
      setMessage(
        `Imported "${preview.paper.name}" (${preview.paper.year} · ${preview.paper.date} · ${preview.paper.shift})${reusedMsg}${warningMsg}`,
      );
      setJsonText('');
      setMetaName('');
      setMetaYear('');
      setMetaDate('');
      setMetaShift('');
      setTypeOverrides({});
      setPreview(null);
      setImportOpen(false);
      await loadData();
    } catch (err) {
      setMessage(
        `Import failed: ${err instanceof Error ? err.message : 'unexpected error'}`,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Previous Year Papers
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Stored only on your device. Exact 25-question order &amp; option order.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setImportOpen((p) => !p);
            setMessage(null);
          }}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
        >
          {importOpen ? 'Close' : 'Import Paper'}
        </button>
      </div>

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {message}
        </div>
      )}

      {importOpen && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Import One Paper (JSON)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Supply metadata inside JSON or override below. Must contain exactly 25 questions.
            Paper content stays strictly in local IndexedDB (and your backups).
          </p>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={metaName}
              onChange={(e) => {
                setMetaName(e.target.value);
                setPreview(null);
              }}
              placeholder="Paper name (optional override)"
              aria-label="Paper name"
              className="col-span-2 min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="number"
              value={metaYear}
              onChange={(e) => {
                setMetaYear(e.target.value);
                setPreview(null);
              }}
              placeholder="Year (e.g. 2024)"
              aria-label="Exam year"
              className="min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={metaDate}
              onChange={(e) => {
                setMetaDate(e.target.value);
                setPreview(null);
              }}
              placeholder="Date (YYYY-MM-DD)"
              aria-label="Exam date"
              className="min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <input
              type="text"
              value={metaShift}
              onChange={(e) => {
                setMetaShift(e.target.value);
                setPreview(null);
              }}
              placeholder="Shift (e.g. Shift 1)"
              aria-label="Exam shift"
              className="col-span-2 min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <input
            type="file"
            accept=".json,application/json"
            aria-label="Upload paper JSON file"
            onChange={(e) => void handleFileChange(e)}
            className="block w-full text-xs text-slate-700 file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:text-xs file:font-semibold file:text-slate-800 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-100"
          />

          <textarea
            rows={6}
            value={jsonText}
            onChange={(e) => {
              setJsonText(e.target.value);
              setTypeOverrides({});
              setPreview(null);
            }}
            placeholder='Paste paper JSON: { "name", "year", "date", "shift", "passages": [], "questions": [25 items] }'
            aria-label="Paste paper JSON"
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <button
            type="button"
            onClick={() => void runValidation(jsonText, typeOverrides)}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-teal-600 bg-teal-50 px-4 text-sm font-semibold text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
          >
            Validate Paper
          </button>

          {preview && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950/60">
              {preview.issues.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                    Issues to fix ({preview.issues.length})
                  </p>
                  <ul className="space-y-2 text-xs text-rose-800 dark:text-rose-200">
                    {preview.issues.map((issue, idx) => (
                      <li key={`${issue.questionNumber}-${idx}`} className="space-y-1">
                        <p>{issue.message}</p>
                        {issue.kind === 'unknown_type' && issue.questionNumber > 0 && (
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor={`fix-type-${issue.questionNumber}`}
                              className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
                            >
                              Assign Q{issue.questionNumber} type:
                            </label>
                            <select
                              id={`fix-type-${issue.questionNumber}`}
                              value={typeOverrides[issue.questionNumber] ?? ''}
                              onChange={(e) => {
                                if (e.target.value) {
                                  void handleOverrideType(
                                    issue.questionNumber,
                                    e.target.value as QuestionType,
                                  );
                                }
                              }}
                              className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <option value="">Choose valid type...</option>
                              {QUESTION_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {QUESTION_TYPE_LABELS[t]}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {preview.warnings.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    Warnings ({preview.warnings.length} — no questions dropped)
                  </p>
                  <ul className="space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                    {preview.warnings.map((w, idx) => (
                      <li key={`${w.questionNumber}-${idx}`}>• {w.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {preview.ok && preview.paper && (
                <div className="space-y-2 rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <p className="font-semibold">
                    Ready: {preview.paper.name} ({preview.paper.year} · {preview.paper.date} ·{' '}
                    {preview.paper.shift})
                  </p>
                  <p>
                    25 questions in original order · {preview.newQuestions.length} new ·{' '}
                    {preview.reusedQuestionIds.length} repeated &amp; linked ·{' '}
                    {preview.newPassages.length} new passage(s).
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={!preview.ok || saving}
                onClick={() => void handleCommitImport()}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Importing...' : 'Save Paper'}
              </button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading papers...</p>
      ) : papers.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No previous year papers imported yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tap <strong>Import Paper</strong> to add your own 25-question JSON file. No paper
            content is bundled in this app.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {papers.map((paper) => {
            const stats = computePaperStats(paper.id, mockTests);
            const hasResume = activePaperId === paper.id;

            return (
              <article
                key={paper.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                      {paper.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {paper.year} · {paper.date} · {paper.shift} · {paper.questionIds.length} Qs
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      paper.verified
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {paper.verified ? 'Checked' : 'Unverified'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                    <p className="text-base font-bold text-teal-700 dark:text-teal-400">
                      {stats.bestScore !== null
                        ? `${stats.bestScore} / ${stats.maxScore}`
                        : '—'}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">Best score</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                    <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                      {stats.attempts}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Attempt{stats.attempts === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to={`/papers/${encodeURIComponent(paper.id)}/verify`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {paper.verified ? 'View Key' : 'Verify Key'}
                  </Link>
                  <Link
                    to={`/papers/${encodeURIComponent(paper.id)}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    {hasResume ? 'Resume Paper' : 'Attempt Paper'}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
