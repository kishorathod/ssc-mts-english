import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, type ReviewItemRecord, type ReviewKind } from '../db/database';
import { recordReviewAttempt } from '../db/reviewStore';
import {
  createQuestionReport,
  getOpenReportedQuestionIds,
  seedSampleQuestions,
} from '../db/seed';
import {
  bucketReviewItems,
  buildReviewSessionItems,
  formatDueLabel,
  getStageLabel,
  type ReviewOutcomeKind,
  type ReviewSessionItem,
} from '../lib/review';
import {
  QUESTION_TYPE_LABELS,
  type AnswerIndex,
  type Passage,
  type Question,
} from '../schemas/question';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

interface ReviewSummaryEntry {
  questionId: string;
  isCorrect: boolean;
  outcome: ReviewOutcomeKind;
}

export function ReviewPage() {
  const [kind, setKind] = useState<ReviewKind>('mistake');
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [passages, setPassages] = useState<Passage[]>([]);
  const [reviewItems, setReviewItems] = useState<ReviewItemRecord[]>([]);
  const [openReportedIds, setOpenReportedIds] = useState<Set<string>>(new Set());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [sessionItems, setSessionItems] = useState<ReviewSessionItem[] | null>(null);
  const [sessionKind, setSessionKind] = useState<ReviewKind>('mistake');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedShuffled, setSelectedShuffled] = useState<AnswerIndex | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{
    isCorrect: boolean;
    message: string;
    outcome: ReviewOutcomeKind;
  } | null>(null);
  const [sessionResults, setSessionResults] = useState<ReviewSummaryEntry[]>([]);
  const [finished, setFinished] = useState(false);

  const [passageExpanded, setPassageExpanded] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportedInSession, setReportedInSession] = useState<Set<string>>(new Set());
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set());

  const questionStartRef = useRef<number>(Date.now());

  const loadData = useCallback(async () => {
    await seedSampleQuestions();
    const [allQuestions, allPassages, allReviewItems, reported] = await Promise.all([
      db.questions.toArray(),
      db.passages.toArray(),
      db.reviewItems.toArray(),
      getOpenReportedQuestionIds(),
    ]);
    setQuestions(allQuestions);
    setPassages(allPassages);
    setReviewItems(allReviewItems);
    setOpenReportedIds(reported);
    setNowMs(Date.now());
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const questionsById = new Map(questions.map((q) => [q.id, q]));
  const passagesById = new Map(passages.map((p) => [p.id, p]));

  const mistakeBuckets = bucketReviewItems({
    items: reviewItems,
    kind: 'mistake',
    questionsById,
    passagesById,
    openReportedIds,
    nowMs,
  });
  const vocabBuckets = bucketReviewItems({
    items: reviewItems,
    kind: 'vocab',
    questionsById,
    passagesById,
    openReportedIds,
    nowMs,
  });

  const activeBuckets = kind === 'mistake' ? mistakeBuckets : vocabBuckets;
  const currentItem = sessionItems && !finished ? sessionItems[currentIndex] : null;
  const hasAnswered = selectedShuffled !== null;

  const startSession = (mode: 'due' | 'all') => {
    const entries = mode === 'due' ? activeBuckets.due : activeBuckets.allActive;
    if (entries.length === 0) return;
    setSessionItems(buildReviewSessionItems(entries));
    setSessionKind(kind);
    setCurrentIndex(0);
    setSelectedShuffled(null);
    setLastFeedback(null);
    setSessionResults([]);
    setFinished(false);
    setPassageExpanded(true);
    setReportOpen(false);
    setReportNote('');
    setReportedInSession(new Set());
    questionStartRef.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const exitSession = () => {
    setSessionItems(null);
    setFinished(false);
    setSelectedShuffled(null);
    setLastFeedback(null);
    setReportOpen(false);
    setReportNote('');
    void loadData();
  };

  const handleSelectOption = async (shuffledIdx: AnswerIndex) => {
    if (!currentItem || hasAnswered) return;

    const currentNow = Date.now();
    const elapsedMs = Math.max(0, currentNow - questionStartRef.current);
    const isCorrect = shuffledIdx === currentItem.shuffled.answer;
    const originalSelected = currentItem.shuffled.optionOrder[shuffledIdx] as AnswerIndex;

    setSelectedShuffled(shuffledIdx);

    const transition = await recordReviewAttempt({
      item: currentItem.item,
      question: currentItem.question,
      originalSelected,
      isCorrect,
      timeMs: elapsedMs,
      nowMs: currentNow,
    });

    setLastFeedback({
      isCorrect,
      message: transition.message,
      outcome: transition.outcome,
    });
    setSessionResults((prev) => [
      ...prev,
      {
        questionId: currentItem.question.id,
        isCorrect,
        outcome: transition.outcome,
      },
    ]);
  };

  const handleNext = () => {
    if (!sessionItems) return;
    setReportOpen(false);
    setReportNote('');
    if (currentIndex + 1 >= sessionItems.length) {
      setFinished(true);
      return;
    }
    setCurrentIndex((prev) => prev + 1);
    setSelectedShuffled(null);
    setLastFeedback(null);
    setPassageExpanded(true);
    questionStartRef.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'auto' });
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

  const toggleCardPeek = (id: string) => {
    setExpandedCards((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading review queue...</p>
      </section>
    );
  }

  // --- Session Summary ---
  if (sessionItems && finished) {
    const advanced = sessionResults.filter((r) => r.outcome === 'advanced').length;
    const heldEarly = sessionResults.filter((r) => r.outcome === 'held_early').length;
    const resetCount = sessionResults.filter((r) => r.outcome === 'reset').length;
    const masteredCount = sessionResults.filter((r) => r.outcome === 'mastered').length;

    return (
      <section className="space-y-4">
        <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5 dark:border-teal-900 dark:bg-teal-950/50">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
            {sessionKind === 'mistake' ? 'Mistake Book' : 'Vocab Cards'}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-50">
            Review Complete
          </h1>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
            Reviewed {sessionResults.length} item{sessionResults.length === 1 ? '' : 's'}.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-white p-3 text-center dark:border-emerald-900 dark:bg-slate-900">
            <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
              {advanced + masteredCount}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Advanced / Mastered
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-white p-3 text-center dark:border-amber-900 dark:bg-slate-900">
            <p className="text-2xl font-bold text-amber-700 dark:text-amber-300">
              {heldEarly}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Held (Early)</p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-white p-3 text-center dark:border-rose-900 dark:bg-slate-900">
            <p className="text-2xl font-bold text-rose-700 dark:text-rose-400">
              {resetCount}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Reset to Day 1</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-2xl font-bold text-slate-700 dark:text-slate-300">
              {reportedInSession.size}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Reported &amp; Hidden</p>
          </div>
        </div>

        <button
          type="button"
          onClick={exitSession}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700"
        >
          Back to Review Queue
        </button>
      </section>
    );
  }

  // --- Active Review Session ---
  if (sessionItems && currentItem) {
    const { item, question, passage, shuffled } = currentItem;
    const isReported = reportedInSession.has(question.id);
    const stageLabel = getStageLabel(item.stage, item.mastered);
    const dueLabel = formatDueLabel(item, nowMs);
    const progressPercent = Math.round(((currentIndex + 1) / sessionItems.length) * 100);

    return (
      <section className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {currentIndex + 1} / {sessionItems.length}
              </span>
              <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                {stageLabel}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  dueLabel === 'Due now'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {dueLabel}
              </span>
              {!question.checked && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  unchecked
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setReportOpen((prev) => !prev)}
              disabled={isReported}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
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
            Question reported and hidden from review until fixed.
          </div>
        )}

        {reportOpen && !isReported && (
          <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900 dark:bg-rose-950/30">
            <label
              htmlFor="review-report-note"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Report wrong question
            </label>
            <textarea
              id="review-report-note"
              rows={2}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Optional note..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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

        {passage && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  Passage
                </p>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {passage.title}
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
                {passage.text}
              </p>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {QUESTION_TYPE_LABELS[question.type]}
          </p>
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

              if (hasAnswered) {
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
                  key={`${question.id}-rev-opt-${idx}`}
                  type="button"
                  disabled={hasAnswered}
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

        {lastFeedback && (
          <div
            role="status"
            className={`space-y-2 rounded-2xl border p-4 ${
              lastFeedback.outcome === 'reset'
                ? 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40'
                : lastFeedback.outcome === 'held_early'
                  ? 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
                  : 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-sm font-bold ${
                  lastFeedback.outcome === 'reset'
                    ? 'text-rose-800 dark:text-rose-300'
                    : lastFeedback.outcome === 'held_early'
                      ? 'text-amber-800 dark:text-amber-300'
                      : 'text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {lastFeedback.isCorrect ? 'Correct' : 'Wrong'}
              </span>
              <Link
                to={`/more/lessons/${encodeURIComponent(question.rule)}`}
                className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-teal-700 underline-offset-2 hover:underline dark:bg-slate-900/70 dark:text-teal-300"
              >
                Rule: {question.rule}
              </Link>
            </div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {lastFeedback.message}
            </p>
            <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
              {question.explanation}
            </p>
          </div>
        )}

        <div className="flex items-center gap-3">
          {!hasAnswered ? (
            <button
              type="button"
              onClick={exitSession}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Exit Review
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700"
            >
              {currentIndex + 1 >= sessionItems.length ? 'Finish Review' : 'Next Item'}
            </button>
          )}
        </div>
      </section>
    );
  }

  // --- Queue Overview ---
  const listEntries = [
    ...activeBuckets.due,
    ...activeBuckets.upcoming,
    ...activeBuckets.mastered,
  ];

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Review Queue
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Spaced schedule: Day 1 → Day 3 → Day 7 → Day 15 → Mastered. Answering early never
          advances stage; wrong resets to Day 1.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          aria-pressed={kind === 'mistake'}
          onClick={() => setKind('mistake')}
          className={`inline-flex min-h-[48px] items-center justify-center rounded-xl border px-3 text-sm font-semibold transition ${
            kind === 'mistake'
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-slate-200 bg-white text-slate-800 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          Mistake Book ({mistakeBuckets.allActive.length})
        </button>
        <button
          type="button"
          aria-pressed={kind === 'vocab'}
          onClick={() => setKind('vocab')}
          className={`inline-flex min-h-[48px] items-center justify-center rounded-xl border px-3 text-sm font-semibold transition ${
            kind === 'vocab'
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-slate-200 bg-white text-slate-800 hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          Vocab Cards ({vocabBuckets.allActive.length})
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-emerald-200 bg-white p-3 text-center dark:border-emerald-900 dark:bg-slate-900">
          <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
            {activeBuckets.due.length}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Due now</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-3 text-center dark:border-amber-900 dark:bg-slate-900">
          <p className="text-xl font-bold text-amber-700 dark:text-amber-300">
            {activeBuckets.upcoming.length}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Upcoming</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xl font-bold text-teal-700 dark:text-teal-400">
            {activeBuckets.mastered.length}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Mastered</p>
        </div>
      </div>

      <div className="grid gap-2.5">
        <button
          type="button"
          disabled={activeBuckets.due.length === 0}
          onClick={() => startSession('due')}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Review Due Now ({activeBuckets.due.length})
        </button>
        {activeBuckets.upcoming.length > 0 && (
          <button
            type="button"
            onClick={() => startSession('all')}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            Practise Early ({activeBuckets.allActive.length}) — won&apos;t advance stage
          </button>
        )}
      </div>

      {listEntries.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {kind === 'mistake'
              ? 'No mistakes yet. Wrong answers from Practice (including passages) will appear here.'
              : 'No vocabulary cards yet. Answer synonym, antonym, idiom, or one-word questions once to add cards.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Skipped questions are not added. Reported questions stay hidden until fixed.
          </p>
          <Link
            to="/practice"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Go to Practice
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          {listEntries.map(({ item, question, passage }) => {
            const isExpanded = expandedCards.has(item.id);
            const stageLabel = getStageLabel(item.stage, item.mastered);
            const dueLabel = formatDueLabel(item, nowMs);

            return (
              <article
                key={item.id}
                className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {QUESTION_TYPE_LABELS[question.type]}
                    </span>
                    <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                      {stageLabel}
                    </span>
                    {!question.checked && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                        unchecked
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      dueLabel === 'Due now'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {dueLabel}
                  </span>
                </div>

                {passage && (
                  <p className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                    Passage: {passage.title}
                  </p>
                )}

                <p className="whitespace-pre-line text-sm font-medium text-slate-900 dark:text-slate-50">
                  {question.prompt}
                </p>

                {isExpanded && (
                  <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
                    <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                      Answer: {question.options[question.answer]}
                    </p>
                    <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                      {question.explanation}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => toggleCardPeek(item.id)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {isExpanded ? 'Hide Answer' : 'Peek Answer'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
