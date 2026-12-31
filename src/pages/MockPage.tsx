import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, type MockTestRecord } from '../db/database';
import {
  clearActiveMockSession,
  finalizeMockTest,
  loadActiveMockSession,
  saveActiveMockSession,
} from '../db/mockStore';
import { getOpenReportedQuestionIds, seedSampleQuestions } from '../db/seed';
import {
  DEFAULT_MOCK_DURATION_MINUTES,
  MOCK_DURATION_OPTIONS,
  createActiveMockSession,
  formatCountdown,
  getPassageForQuestion,
  getRemainingTimeMs,
  getShuffledOptionsForDisplay,
  isMockExpired,
  selectMockQuestions,
  type ActiveMockSession,
} from '../lib/mock';
import {
  QUESTION_TYPE_LABELS,
  type AnswerIndex,
  type Passage,
  type Question,
} from '../schemas/question';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function MockPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [passages, setPassages] = useState<Passage[]>([]);
  const [openReportedIds, setOpenReportedIds] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<MockTestRecord[]>([]);

  const [durationMinutes, setDurationMinutes] = useState<number>(
    DEFAULT_MOCK_DURATION_MINUTES,
  );
  const [activeSession, setActiveSession] = useState<ActiveMockSession | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [passageExpanded, setPassageExpanded] = useState(true);
  const [reviewRecord, setReviewRecord] = useState<MockTestRecord | null>(null);
  const [autoSubmittedNotice, setAutoSubmittedNotice] = useState(false);

  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const activeSessionRef = useRef<ActiveMockSession | null>(null);
  const questionEnteredAtRef = useRef<number>(Date.now());

  activeSessionRef.current = activeSession;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const questionsById = new Map(questions.map((q) => [q.id, q]));
  const passagesById = new Map(passages.map((p) => [p.id, p]));

  const refreshHistory = useCallback(async () => {
    const mocks = await db.mockTests.orderBy('startedAt').reverse().toArray();
    setHistory(mocks);
  }, []);

  const performFinalize = useCallback(
    async (sessionToSubmit: ActiveMockSession, isAuto: boolean) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const now = Date.now();
        const elapsed = Math.max(0, now - questionEnteredAtRef.current);
        const updatedItems = sessionToSubmit.items.map((item, idx) =>
          idx === sessionToSubmit.currentIndex
            ? { ...item, timeMs: item.timeMs + elapsed }
            : item,
        );
        const finalSession: ActiveMockSession = {
          ...sessionToSubmit,
          items: updatedItems,
        };

        const { record, alreadySubmitted } = await finalizeMockTest({
          session: finalSession,
          nowMs: now,
        });
        setActiveSession(null);
        setPaletteOpen(false);
        setConfirmSubmitOpen(false);
        setReviewRecord(record);
        setAutoSubmittedNotice(isAuto && !alreadySubmitted);
        await refreshHistory();
        window.scrollTo({ top: 0, behavior: 'auto' });
      } finally {
        submittingRef.current = false;
      }
    },
    [refreshHistory],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      await seedSampleQuestions();
      const [allQuestions, allPassages, reported, savedSession, pastMocks] =
        await Promise.all([
          db.questions.toArray(),
          db.passages.toArray(),
          getOpenReportedQuestionIds(),
          loadActiveMockSession(),
          db.mockTests.orderBy('startedAt').reverse().toArray(),
        ]);

      if (!mountedRef.current) return;

      setQuestions(allQuestions);
      setPassages(allPassages);
      setOpenReportedIds(reported);
      setHistory(pastMocks);

      if (savedSession) {
        const now = Date.now();
        if (isMockExpired(savedSession, now)) {
          // Time elapsed while away/closed -> auto-submit exactly once.
          questionEnteredAtRef.current = now;
          await performFinalize(savedSession, true);
        } else {
          setActiveSession(savedSession);
          setRemainingMs(getRemainingTimeMs(savedSession, now));
          questionEnteredAtRef.current = now;
        }
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not open local storage. Please tap Retry.',
      );
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [performFinalize]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Accurate wall-clock countdown that survives refresh, screen lock, and app switches.
  useEffect(() => {
    if (!activeSession) return;

    const syncClock = () => {
      const current = activeSessionRef.current;
      if (!current) return;
      const now = Date.now();
      const left = getRemainingTimeMs(current, now);
      setRemainingMs(left);
      if (left <= 0 && !submittingRef.current) {
        void performFinalize(current, true);
      }
    };

    syncClock();
    const intervalId = window.setInterval(syncClock, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncClock);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncClock);
    };
  }, [activeSession?.id, performFinalize]);

  const flushTimeAndPersist = async (
    nextSession: ActiveMockSession,
    resetQuestionClock = false,
  ) => {
    setActiveSession(nextSession);
    if (resetQuestionClock) {
      questionEnteredAtRef.current = Date.now();
    }
    await saveActiveMockSession(nextSession);
  };

  const withElapsedOnCurrent = (session: ActiveMockSession): ActiveMockSession => {
    const now = Date.now();
    const delta = Math.max(0, now - questionEnteredAtRef.current);
    questionEnteredAtRef.current = now;
    return {
      ...session,
      items: session.items.map((item, idx) =>
        idx === session.currentIndex
          ? { ...item, timeMs: item.timeMs + delta }
          : item,
      ),
    };
  };

  const eligiblePreview = selectMockQuestions({
    questions,
    openReportedIds,
  });

  const handleStartMock = async () => {
    if (eligiblePreview.questions.length === 0) return;
    const now = Date.now();
    const session = createActiveMockSession({
      questions: eligiblePreview.questions,
      durationMinutes,
      nowMs: now,
    });
    setReviewRecord(null);
    setAutoSubmittedNotice(false);
    setPaletteOpen(false);
    setConfirmSubmitOpen(false);
    setPassageExpanded(true);
    setRemainingMs(getRemainingTimeMs(session, now));
    questionEnteredAtRef.current = now;
    setActiveSession(session);
    await saveActiveMockSession(session);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSelectOption = async (originalIdx: AnswerIndex) => {
    if (!activeSession || submittingRef.current) return;
    const updated = withElapsedOnCurrent(activeSession);
    const current = updated.items[updated.currentIndex];
    updated.items[updated.currentIndex] = {
      ...current,
      selected: current.selected === originalIdx ? null : originalIdx,
    };
    await flushTimeAndPersist(updated);
  };

  const handleClearSelection = async () => {
    if (!activeSession || submittingRef.current) return;
    const updated = withElapsedOnCurrent(activeSession);
    const current = updated.items[updated.currentIndex];
    updated.items[updated.currentIndex] = { ...current, selected: null };
    await flushTimeAndPersist(updated);
  };

  const handleToggleMarkForReview = async () => {
    if (!activeSession || submittingRef.current) return;
    const updated = withElapsedOnCurrent(activeSession);
    const current = updated.items[updated.currentIndex];
    updated.items[updated.currentIndex] = {
      ...current,
      markedForReview: !current.markedForReview,
    };
    await flushTimeAndPersist(updated);
  };

  const handleJumpTo = async (targetIdx: number) => {
    if (!activeSession || submittingRef.current) return;
    if (targetIdx < 0 || targetIdx >= activeSession.items.length) return;
    const updated = withElapsedOnCurrent(activeSession);
    updated.currentIndex = targetIdx;
    setPaletteOpen(false);
    setPassageExpanded(true);
    await flushTimeAndPersist(updated, true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleDiscardActive = async () => {
    await clearActiveMockSession();
    setActiveSession(null);
    setConfirmSubmitOpen(false);
    setPaletteOpen(false);
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading mock test...</p>
      </section>
    );
  }

  if (loadError) {
    return (
      <section className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/40">
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-50">
          Could not load mock test
        </h1>
        <p className="text-sm text-rose-800 dark:text-rose-200">{loadError}</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Your saved approvals have not been deleted. Try reloading your local database below.
        </p>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
        >
          Retry
        </button>
      </section>
    );
  }

  // --- Post-Test Result & Review View ---
  if (reviewRecord) {
    const answered = reviewRecord.correct + reviewRecord.wrong;
    const accuracy =
      answered === 0 ? 0 : Math.round((reviewRecord.correct / answered) * 1000) / 10;
    const usedSeconds = Math.max(
      0,
      Math.round((reviewRecord.finishedAt - reviewRecord.startedAt) / 1000),
    );
    const usedMin = Math.floor(usedSeconds / 60);
    const usedSec = usedSeconds % 60;

    return (
      <section className="space-y-5">
        {autoSubmittedNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            Time ran out — your mock test was automatically submitted once.
          </div>
        )}

        <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5 dark:border-teal-900 dark:bg-teal-950/50">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
            Mock Test Result
          </p>
          <p className="mt-1 text-3xl font-extrabold text-teal-700 dark:text-teal-400">
            {reviewRecord.score} / {reviewRecord.maxScore}
            <span className="ml-2 text-base font-medium text-slate-600 dark:text-slate-300">
              marks
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
            Accuracy: {accuracy}% (answered only) · Time: {usedMin}m {usedSec}s ·{' '}
            {reviewRecord.items.length} questions
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-emerald-200 bg-white p-3 text-center dark:border-emerald-900 dark:bg-slate-900">
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
              {reviewRecord.correct}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Correct (+3)</p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-white p-3 text-center dark:border-rose-900 dark:bg-slate-900">
            <p className="text-xl font-bold text-rose-700 dark:text-rose-400">
              {reviewRecord.wrong}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Wrong (-1)</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xl font-bold text-slate-700 dark:text-slate-300">
              {reviewRecord.skipped}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Skipped (0)</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Link
            to="/review"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            Review Mistakes
          </Link>
          <Link
            to="/more/progress"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-teal-600 bg-teal-50 px-3 text-xs font-semibold text-teal-800 hover:bg-teal-100 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
          >
            View Progress
          </Link>
        </div>

        <button
          type="button"
          onClick={() => {
            setReviewRecord(null);
            setAutoSubmittedNotice(false);
          }}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
        >
          Back to Mock Setup
        </button>

        <div className="space-y-3 pt-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Post-Test Review
          </h2>
          {reviewRecord.items.map((item, idx) => {
            const q = questionsById.get(item.questionId);
            if (!q) return null;
            const passage = getPassageForQuestion(q, passagesById);
            const isCorrect = item.selected !== null && item.selected === q.answer;
            const isSkipped = item.selected === null;

            return (
              <article
                key={`${reviewRecord.id}-${item.questionId}`}
                className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Q{idx + 1}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {QUESTION_TYPE_LABELS[q.type]}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isSkipped
                        ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        : isCorrect
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    {isSkipped ? '0 Skipped' : isCorrect ? '+3 Correct' : '-1 Wrong'}
                  </span>
                </div>

                {passage && (
                  <details className="rounded-xl border border-teal-200 bg-teal-50/70 p-2.5 text-xs dark:border-teal-900 dark:bg-teal-950/40">
                    <summary className="cursor-pointer font-semibold text-teal-800 dark:text-teal-300">
                      Passage: {passage.title}
                    </summary>
                    <p className="mt-1.5 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">
                      {passage.text}
                    </p>
                  </details>
                )}

                <p className="whitespace-pre-line text-sm font-medium text-slate-900 dark:text-slate-50">
                  {q.prompt}
                </p>

                <ul className="space-y-1 text-xs">
                  {q.options.map((opt, optIdx) => {
                    const isAns = optIdx === q.answer;
                    const isUserPick = optIdx === item.selected;
                    let cls =
                      'bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300';
                    if (isAns) {
                      cls =
                        'bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200';
                    } else if (isUserPick) {
                      cls =
                        'bg-rose-50 font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-200';
                    }
                    return (
                      <li key={optIdx} className={`rounded-lg px-2.5 py-1.5 ${cls}`}>
                        {OPTION_LETTERS[optIdx]}. {opt}
                        {isAns ? ' (Answer)' : isUserPick ? ' (Your pick)' : ''}
                      </li>
                    );
                  })}
                </ul>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Explanation:
                  </span>{' '}
                  {q.explanation}{' '}
                  <Link
                    to={`/more/lessons/${encodeURIComponent(q.rule)}`}
                    className="font-semibold text-teal-700 underline-offset-2 hover:underline dark:text-teal-300"
                  >
                    (Rule: {q.rule})
                  </Link>
                </p>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // --- Active Mock Test View (NO explanations during test) ---
  if (activeSession) {
    const currentItem = activeSession.items[activeSession.currentIndex];
    const currentQuestion = currentItem ? questionsById.get(currentItem.questionId) : undefined;
    const currentPassage = getPassageForQuestion(currentQuestion, passagesById);
    const displayOptions = currentQuestion
      ? getShuffledOptionsForDisplay(currentQuestion, currentItem.optionOrder)
      : null;

    const answeredCount = activeSession.items.filter((i) => i.selected !== null).length;
    const markedCount = activeSession.items.filter((i) => i.markedForReview).length;
    const unansweredCount = activeSession.items.length - answeredCount;
    const isLowTime = remainingMs <= 120_000;

    return (
      <section className="space-y-4">
        <div className="sticky top-14 z-10 -mx-4 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2">
            <span
              data-testid="mock-timer"
              className={`rounded-lg px-2.5 py-1 font-mono text-sm font-bold ${
                isLowTime
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                  : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              {formatCountdown(remainingMs)}
            </span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Q {activeSession.currentIndex + 1} / {activeSession.items.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen((p) => !p)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Palette
            </button>
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Submit
            </button>
          </div>
        </div>

        {confirmSubmitOpen && (
          <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/50">
            <h2 className="text-sm font-bold text-amber-950 dark:text-amber-100">
              Submit mock test?
            </h2>
            <p className="text-xs text-amber-900 dark:text-amber-200">
              Answered: {answeredCount} · Unanswered: {unansweredCount} · Marked for review:{' '}
              {markedCount}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                Keep Going
              </button>
              <button
                type="button"
                onClick={() => void performFinalize(activeSession, false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
              >
                Confirm Submit
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleDiscardActive()}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg text-xs font-medium text-rose-700 hover:underline dark:text-rose-300"
            >
              Discard Mock Without Saving
            </button>
          </div>
        )}

        {paletteOpen && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Answered: {answeredCount}</span>
              <span>Marked: {markedCount}</span>
              <span>Left: {unansweredCount}</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {activeSession.items.map((item, idx) => {
                const isCurrent = idx === activeSession.currentIndex;
                let cls =
                  'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
                if (item.markedForReview) {
                  cls =
                    'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200';
                } else if (item.selected !== null) {
                  cls =
                    'border-teal-600 bg-teal-600 text-white dark:border-teal-500 dark:bg-teal-600';
                }
                if (isCurrent) {
                  cls += ' ring-2 ring-teal-400 ring-offset-1 dark:ring-offset-slate-900';
                }
                return (
                  <button
                    key={item.questionId}
                    type="button"
                    onClick={() => void handleJumpTo(idx)}
                    className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border text-xs font-bold ${cls}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {currentPassage && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  Passage
                </p>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {currentPassage.title}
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
                {currentPassage.text}
              </p>
            )}
          </div>
        )}

        {currentQuestion && displayOptions && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {QUESTION_TYPE_LABELS[currentQuestion.type]}
            </p>
            <p className="whitespace-pre-line text-base font-medium leading-relaxed text-slate-900 dark:text-slate-50">
              {currentQuestion.prompt}
            </p>

            <div className="mt-4 space-y-2.5">
              {displayOptions.map((optText, displayIdx) => {
                const origIdx = currentItem.optionOrder[displayIdx] as AnswerIndex;
                const isSelected = currentItem.selected === origIdx;

                return (
                  <button
                    key={`${currentQuestion.id}-m-${displayIdx}`}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void handleSelectOption(origIdx)}
                    className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50 text-teal-950 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-50'
                        : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        isSelected
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {OPTION_LETTERS[displayIdx]}
                    </span>
                    <span className="leading-snug">{optText}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={currentItem.markedForReview}
                onClick={() => void handleToggleMarkForReview()}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition ${
                  currentItem.markedForReview
                    ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                    : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {currentItem.markedForReview ? 'Marked for Review' : 'Mark for Review'}
              </button>
              <button
                type="button"
                disabled={currentItem.selected === null}
                onClick={() => void handleClearSelection()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={activeSession.currentIndex === 0}
            onClick={() => void handleJumpTo(activeSession.currentIndex - 1)}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            Previous
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSession.currentIndex + 1 >= activeSession.items.length) {
                setConfirmSubmitOpen(true);
              } else {
                void handleJumpTo(activeSession.currentIndex + 1);
              }
            }}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
          >
            {activeSession.currentIndex + 1 >= activeSession.items.length
              ? 'Finish & Submit'
              : 'Next'}
          </button>
        </div>
      </section>
    );
  }

  // --- Setup View ---
  const checkedCount = eligiblePreview.totalEligible;

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Mock Test
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Up to 25 approved (checked) questions · +3 right, -1 wrong, 0 skipped · no
          explanations during the test. Mix of available types with passage questions kept
          together (does not claim to match the official SSC MTS distribution).
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Checked questions available
          </span>
          <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            {checkedCount}
          </span>
        </div>

        {eligiblePreview.shortageNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            {eligiblePreview.shortageNotice}
          </div>
        )}

        {checkedCount === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              If you previously approved questions on this device, the browser may have cleared
              local storage after inactivity or you may be opening a different browser / URL.
              Restore your latest backup under{' '}
              <Link to="/more/backup" className="font-semibold text-teal-700 underline dark:text-teal-400">
                More → Backup &amp; Restore
              </Link>
              .
            </p>
            <Link
              to="/more/review"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-teal-600 bg-teal-50 px-4 text-xs font-semibold text-teal-800 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
            >
              Go to Review &amp; Fix to Approve Questions
            </Link>
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Timer (minutes)
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {MOCK_DURATION_OPTIONS.map((mins) => {
            const active = durationMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                aria-pressed={active}
                onClick={() => setDurationMinutes(mins)}
                className={`inline-flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-semibold transition ${
                  active
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                }`}
              >
                {mins}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        disabled={eligiblePreview.questions.length === 0}
        onClick={() => void handleStartMock()}
        className="inline-flex min-h-[50px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {eligiblePreview.questions.length === 0
          ? 'No Approved Questions Yet'
          : `Start Mock (${eligiblePreview.questions.length} Qs · ${durationMinutes} min)`}
      </button>

      {history.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Recent Mock Tests
            </h2>
            <Link
              to="/more/progress"
              className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
            >
              Progress →
            </Link>
          </div>
          {history.map((rec) => (
            <button
              key={rec.id}
              type="button"
              onClick={() => {
                setAutoSubmittedNotice(false);
                setReviewRecord(rec);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className="flex min-h-[60px] w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {rec.score} / {rec.maxScore} marks
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {rec.correct} right · {rec.wrong} wrong · {rec.skipped} skipped
                </p>
              </div>
              <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                Review
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
