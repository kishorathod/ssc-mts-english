import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PHASE_1_QUESTION_TYPES,
  type Phase1QuestionType,
} from '../data/phase1Questions';
import {
  PHASE_2_QUESTION_TYPES,
  type Phase2QuestionType,
} from '../data/phase2Questions';
import {
  PHASE_3_PASSAGE_TYPES,
  PHASE_3_SINGLE_TYPES,
} from '../data/phase3Questions';
import {
  PHASE_6_QUESTION_TYPES,
  type Phase6QuestionType,
} from '../data/phase6Questions';
import { db } from '../db/database';
import { recordPracticeAttemptWithReview } from '../db/reviewStore';
import {
  createQuestionReport,
  getOpenReportedQuestionIds,
  seedSampleQuestions,
} from '../db/seed';
import {
  PRACTICE_COUNT_OPTIONS,
  buildPracticeSession,
  isPassageType,
  type PracticeCount,
  type PracticeSession,
} from '../lib/practice';
import { scoreSingleAnswer, summarizeScore } from '../lib/scoring';
import {
  QUESTION_TYPE_LABELS,
  type AnswerIndex,
  type Passage,
  type Question,
} from '../schemas/question';

interface SessionAnswerRecord {
  questionId: string;
  selectedShuffled: AnswerIndex | null;
  correctShuffled: AnswerIndex;
  delta: number;
}

const AVAILABLE_PRACTICE_TYPES = [
  ...PHASE_1_QUESTION_TYPES,
  ...PHASE_2_QUESTION_TYPES,
  ...PHASE_6_QUESTION_TYPES,
  ...PHASE_3_SINGLE_TYPES,
  ...PHASE_3_PASSAGE_TYPES,
] as const;

type PracticeType =
  | Phase1QuestionType
  | Phase2QuestionType
  | Phase6QuestionType
  | (typeof PHASE_3_SINGLE_TYPES)[number]
  | (typeof PHASE_3_PASSAGE_TYPES)[number];

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function PracticePage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [allPassages, setAllPassages] = useState<Passage[]>([]);
  const [openReportedIds, setOpenReportedIds] = useState<Set<string>>(new Set());

  const [selectedType, setSelectedType] = useState<PracticeType>('spot_error');
  const [selectedCount, setSelectedCount] = useState<PracticeCount>(10);
  const [selectedPassageId, setSelectedPassageId] = useState<string>('all');
  const [passageExpanded, setPassageExpanded] = useState(true);

  const [session, setSession] = useState<PracticeSession | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedShuffled, setSelectedShuffled] = useState<AnswerIndex | null>(null);
  const [isSkipped, setIsSkipped] = useState(false);
  const [answers, setAnswers] = useState<SessionAnswerRecord[]>([]);
  const [finished, setFinished] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportedInSession, setReportedInSession] = useState<Set<string>>(new Set());

  const questionStartRef = useRef<number>(Date.now());

  const loadData = useCallback(async () => {
    try {
      setLoadError(null);
      await seedSampleQuestions();
      const [questions, passages, reported] = await Promise.all([
        db.questions.toArray(),
        db.passages.toArray(),
        getOpenReportedQuestionIds(),
      ]);
      setAllQuestions(questions);
      setAllPassages(passages);
      setOpenReportedIds(reported);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load questions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const countByType = (type: PracticeType): number =>
    allQuestions.filter((q) => q.type === type && !openReportedIds.has(q.id)).length;

  const passagesForSelectedType = isPassageType(selectedType)
    ? allPassages.filter((p) =>
        allQuestions.some(
          (q) =>
            q.type === selectedType &&
            q.passageId === p.id &&
            !openReportedIds.has(q.id),
        ),
      )
    : [];

  const selectedTypeAvailable =
    isPassageType(selectedType) && selectedPassageId !== 'all'
      ? allQuestions.filter(
          (q) =>
            q.type === selectedType &&
            q.passageId === selectedPassageId &&
            !openReportedIds.has(q.id),
        ).length
      : countByType(selectedType);

  const startSession = (
    type: PracticeType = selectedType,
    count: PracticeCount = selectedCount,
    passageIdFilter: string | null =
      isPassageType(type) && selectedPassageId !== 'all' ? selectedPassageId : null,
  ) => {
    const effectiveCount = passageIdFilter !== null ? Math.max(count, 50) : count;
    const built = buildPracticeSession({
      questions: allQuestions,
      passages: allPassages,
      openReportedIds,
      type,
      requestedCount: effectiveCount,
      passageIdFilter,
    });
    if (built.items.length === 0) return;

    setSession(built);
    setCurrentIndex(0);
    setSelectedShuffled(null);
    setIsSkipped(false);
    setAnswers([]);
    setFinished(false);
    setReportOpen(false);
    setReportNote('');
    setReportedInSession(new Set());
    setPassageExpanded(true);
    questionStartRef.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const resetToSetup = () => {
    setSession(null);
    setFinished(false);
    setReportOpen(false);
    setReportNote('');
    void loadData();
  };

  const currentItem = session && !finished ? session.items[currentIndex] : null;
  const hasResponded = selectedShuffled !== null || isSkipped;

  const handleSelectOption = async (shuffledIdx: AnswerIndex) => {
    if (!currentItem || hasResponded) return;

    const elapsedMs = Math.max(0, Date.now() - questionStartRef.current);
    const delta = scoreSingleAnswer(shuffledIdx, currentItem.shuffled.answer);
    const isCorrect = shuffledIdx === currentItem.shuffled.answer;
    const originalSelected = currentItem.shuffled.optionOrder[shuffledIdx] as AnswerIndex;

    setSelectedShuffled(shuffledIdx);
    setAnswers((prev) => [
      ...prev,
      {
        questionId: currentItem.question.id,
        selectedShuffled: shuffledIdx,
        correctShuffled: currentItem.shuffled.answer,
        delta,
      },
    ]);

    try {
      await recordPracticeAttemptWithReview({
        question: currentItem.question,
        originalSelected,
        isCorrect,
        timeMs: elapsedMs,
        mode: currentItem.passage ? 'passage' : 'practice',
      });
    } catch {
      // Keep UI responsive even if local attempt logging fails.
    }
  };

  const handleSkip = async () => {
    if (!currentItem || hasResponded) return;

    const elapsedMs = Math.max(0, Date.now() - questionStartRef.current);
    setIsSkipped(true);
    setAnswers((prev) => [
      ...prev,
      {
        questionId: currentItem.question.id,
        selectedShuffled: null,
        correctShuffled: currentItem.shuffled.answer,
        delta: 0,
      },
    ]);

    try {
      await recordPracticeAttemptWithReview({
        question: currentItem.question,
        originalSelected: null,
        isCorrect: false,
        timeMs: elapsedMs,
        mode: currentItem.passage ? 'passage' : 'practice',
      });
    } catch {
      // Keep UI responsive even if local attempt logging fails.
    }
  };

  const handleNext = () => {
    if (!session) return;
    setReportOpen(false);
    setReportNote('');

    if (currentIndex + 1 >= session.items.length) {
      setFinished(true);
      return;
    }

    setCurrentIndex((prev) => prev + 1);
    setSelectedShuffled(null);
    setIsSkipped(false);
    questionStartRef.current = Date.now();
  };

  const handleSubmitReport = async () => {
    if (!currentItem || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      await createQuestionReport(currentItem.question.id, reportNote);
      setOpenReportedIds((prev) => {
        const next = new Set(prev);
        next.add(currentItem.question.id);
        return next;
      });
      setReportedInSession((prev) => {
        const next = new Set(prev);
        next.add(currentItem.question.id);
        return next;
      });
      setReportOpen(false);
      setReportNote('');
    } finally {
      setReportSubmitting(false);
    }
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading practice bank...</p>
      </section>
    );
  }

  if (loadError) {
    return (
      <section className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/40">
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-50">
          Could not load questions
        </h1>
        <p className="text-sm text-rose-700 dark:text-rose-300">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-teal-600 px-4 text-sm font-medium text-white hover:bg-teal-700"
        >
          Retry
        </button>
      </section>
    );
  }

  // --- Summary View ---
  if (session && finished) {
    const summary = summarizeScore(
      answers.map((a) => ({
        selected: a.selectedShuffled,
        correctAnswer: a.correctShuffled,
      })),
    );

    return (
      <section className="space-y-4">
        <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5 dark:border-teal-900 dark:bg-teal-950/50">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
            {QUESTION_TYPE_LABELS[session.type]}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">
            Session Complete
          </h1>
          <p className="mt-2 text-3xl font-extrabold text-teal-700 dark:text-teal-400">
            {summary.score} / {summary.maxPossible}
            <span className="ml-2 text-base font-medium text-slate-600 dark:text-slate-300">
              marks
            </span>
          </p>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
            Accuracy: {summary.accuracyPercent}% (answered only)
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-white p-3 text-center dark:border-emerald-900 dark:bg-slate-900">
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {summary.correct}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Correct (+3)</p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-white p-3 text-center dark:border-rose-900 dark:bg-slate-900">
            <p className="text-2xl font-bold text-rose-700 dark:text-rose-400">
              {summary.wrong}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Wrong (-1)</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-2xl font-bold text-slate-700 dark:text-slate-300">
              {summary.skipped}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Skipped (0)</p>
          </div>
        </div>

        {reportedInSession.size > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {reportedInSession.size} reported question
            {reportedInSession.size === 1 ? '' : 's'} hidden from future sessions until fixed.
          </p>
        )}

        <div className="grid gap-3 pt-1">
          <button
            type="button"
            disabled={countByType(session.type as PracticeType) === 0}
            onClick={() =>
              startSession(
                session.type as PracticeType,
                selectedCount,
                session.passageIdFilter,
              )
            }
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Practice Again
          </button>
          <button
            type="button"
            onClick={resetToSetup}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Choose Another Topic
          </button>
        </div>
      </section>
    );
  }

  // --- Active Quiz View ---
  if (session && currentItem) {
    const { question, shuffled } = currentItem;
    const isReported = reportedInSession.has(question.id);
    const currentDelta = isSkipped
      ? 0
      : selectedShuffled !== null
        ? scoreSingleAnswer(selectedShuffled, shuffled.answer)
        : null;
    const progressPercent = Math.round(((currentIndex + 1) / session.items.length) * 100);

    return (
      <section className="space-y-4">
        {session.shortageNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            {session.shortageNotice}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Q {currentIndex + 1} / {session.items.length}
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {QUESTION_TYPE_LABELS[question.type]}
              </span>
              {!question.checked && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  unchecked
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setReportOpen((prev) => !prev)}
              disabled={isReported}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isReported ? 'Reported' : 'Report'}
            </button>
          </div>

          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-teal-600 transition-all dark:bg-teal-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {isReported && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            Question reported and hidden from future practice until fixed.
          </div>
        )}

        {reportOpen && !isReported && (
          <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900 dark:bg-rose-950/30">
            <label
              htmlFor="report-note"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Report wrong question
            </label>
            <textarea
              id="report-note"
              rows={2}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Optional note (e.g., typo or incorrect answer key)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reportSubmitting}
                onClick={() => void handleSubmitReport()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Report &amp; hide
              </button>
            </div>
          </div>
        )}

        {currentItem.passage && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  Passage Mode
                </p>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {currentItem.passage.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPassageExpanded((prev) => !prev)}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-teal-300 bg-white/90 px-3 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200"
              >
                {passageExpanded ? 'Hide' : 'Show'}
              </button>
            </div>
            {passageExpanded && (
              <p className="mt-2.5 max-h-56 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {currentItem.passage.text}
              </p>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="whitespace-pre-line text-base font-medium leading-relaxed text-slate-900 dark:text-slate-50">
            {question.prompt}
          </p>

          <div className="mt-4 space-y-2.5">
            {shuffled.options.map((optText, idx) => {
              const optionIdx = idx as AnswerIndex;
              const isSelected = selectedShuffled === optionIdx;
              const isCorrectOption = optionIdx === shuffled.answer;

              let optionClass =
                'border-slate-200 bg-slate-50 text-slate-900 hover:border-teal-400 hover:bg-teal-50/40 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:hover:border-teal-500';
              let letterClass =
                'bg-white text-slate-700 border border-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-600';

              if (hasResponded) {
                if (isCorrectOption) {
                  optionClass =
                    'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100';
                  letterClass = 'bg-emerald-600 text-white border border-emerald-600';
                } else if (isSelected) {
                  optionClass =
                    'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-100';
                  letterClass = 'bg-rose-600 text-white border border-rose-600';
                } else {
                  optionClass =
                    'border-slate-200 bg-slate-50/60 text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500';
                }
              }

              return (
                <button
                  key={`${question.id}-opt-${idx}`}
                  type="button"
                  disabled={hasResponded}
                  onClick={() => void handleSelectOption(optionIdx)}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition disabled:cursor-default ${optionClass}`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${letterClass}`}
                  >
                    {OPTION_LETTERS[idx]}
                  </span>
                  <span className="leading-snug">{optText}</span>
                </button>
              );
            })}
          </div>
        </div>

        {hasResponded && (
          <div
            role="status"
            className={`space-y-2 rounded-2xl border p-4 ${
              currentDelta === 3
                ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
                : currentDelta === -1
                  ? 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40'
                  : 'border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-sm font-bold ${
                  currentDelta === 3
                    ? 'text-emerald-800 dark:text-emerald-300'
                    : currentDelta === -1
                      ? 'text-rose-800 dark:text-rose-300'
                      : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {currentDelta === 3
                  ? '+3 Correct'
                  : currentDelta === -1
                    ? '-1 Wrong'
                    : '0 Skipped'}
              </span>
              <Link
                to={`/more/lessons/${encodeURIComponent(question.rule)}`}
                className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-teal-700 underline-offset-2 hover:underline dark:bg-slate-900/70 dark:text-teal-300"
              >
                Rule: {question.rule}
              </Link>
            </div>
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {question.explanation}
            </p>
          </div>
        )}

        <div className="flex items-center gap-3">
          {!hasResponded ? (
            <>
              <button
                type="button"
                onClick={resetToSetup}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Quit
              </button>
              <button
                type="button"
                onClick={() => void handleSkip()}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                Skip (0)
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700"
            >
              {currentIndex + 1 >= session.items.length ? 'Finish Session' : 'Next Question'}
            </button>
          )}
        </div>
      </section>
    );
  }

  // --- Setup View ---
  const isSelectedPassageMode = isPassageType(selectedType);
  const showShortagePreview =
    (!isSelectedPassageMode || selectedPassageId === 'all') &&
    selectedTypeAvailable < selectedCount;

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Topic Practice
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Scoring: +3 correct, -1 wrong, 0 skipped. Sample items show an{' '}
          <span className="font-semibold text-amber-700 dark:text-amber-300">unchecked</span>{' '}
          label until reviewed.
        </p>
      </div>

      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Question Type
        </h2>
        <div className="grid gap-2.5">
          {AVAILABLE_PRACTICE_TYPES.map((type) => {
            const available = countByType(type);
            const active = selectedType === type;
            return (
              <button
                key={type}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedType(type);
                  setSelectedPassageId('all');
                }}
                className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-50'
                    : 'border-slate-200 bg-white text-slate-900 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-teal-600'
                }`}
              >
                <span className="text-sm font-semibold">{QUESTION_TYPE_LABELS[type]}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    available === 0
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {available} available
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {isSelectedPassageMode && passagesForSelectedType.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Passage Selection (grouped together)
          </h2>
          <div className="grid gap-2">
            <button
              type="button"
              aria-pressed={selectedPassageId === 'all'}
              onClick={() => setSelectedPassageId('all')}
              className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-4 py-2 text-left text-sm font-medium transition ${
                selectedPassageId === 'all'
                  ? 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-50'
                  : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
              }`}
            >
              <span>All passages</span>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {countByType(selectedType)} Qs
              </span>
            </button>
            {passagesForSelectedType.map((p) => {
              const pCount = allQuestions.filter(
                (q) =>
                  q.type === selectedType &&
                  q.passageId === p.id &&
                  !openReportedIds.has(q.id),
              ).length;
              const active = selectedPassageId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedPassageId(p.id)}
                  className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-4 py-2 text-left text-sm font-medium transition ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-50'
                      : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  <span>{p.title}</span>
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {pCount} Qs
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(!isSelectedPassageMode || selectedPassageId === 'all') && (
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Number of Questions
          </h2>
          <div className="grid grid-cols-3 gap-2.5">
            {PRACTICE_COUNT_OPTIONS.map((count) => {
              const active = selectedCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCount(count)}
                  className={`inline-flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-semibold transition ${
                    active
                      ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-600'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {showShortagePreview && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        >
          {selectedTypeAvailable === 0
            ? 'No unflagged questions are available for this topic.'
            : `Only ${selectedTypeAvailable} question${selectedTypeAvailable === 1 ? '' : 's'} available (you selected ${selectedCount}). Practice will start with ${selectedTypeAvailable}.`}
        </div>
      )}

      <button
        type="button"
        disabled={selectedTypeAvailable === 0}
        onClick={() => startSession(selectedType, selectedCount)}
        className="inline-flex min-h-[50px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {selectedTypeAvailable === 0
          ? 'No Questions Available'
          : isSelectedPassageMode && selectedPassageId !== 'all'
            ? `Start Passage (${selectedTypeAvailable})`
            : `Start Practice (${Math.min(selectedTypeAvailable, selectedCount)})`}
      </button>
    </section>
  );
}
