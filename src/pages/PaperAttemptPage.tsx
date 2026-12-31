import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getLessonByRule } from '../data/lessons';
import { db, type MockTestRecord, type PaperRecord } from '../db/database';
import {
  clearActivePaperSession,
  finalizePaperMock,
  loadActivePaperSession,
  saveActivePaperSession,
} from '../db/paperStore';
import { createQuestionReport } from '../db/seed';
import {
  DEFAULT_MOCK_DURATION_MINUTES,
  MOCK_DURATION_OPTIONS,
  formatCountdown,
  getPassageForQuestion,
  getRemainingTimeMs,
  isMockExpired,
  type ActiveMockSession,
} from '../lib/mock';
import { computePaperStats, createActivePaperSession } from '../lib/papers';
import {
  QUESTION_TYPE_LABELS,
  type AnswerIndex,
  type Passage,
  type Question,
} from '../schemas/question';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export function PaperAttemptPage() {
  const { paperId } = useParams<{ paperId: string }>();
  const [loading, setLoading] = useState(true);
  const [paper, setPaper] = useState<PaperRecord | null>(null);
  const [questionsById, setQuestionsById] = useState<Map<string, Question>>(new Map());
  const [passagesById, setPassagesById] = useState<Map<string, Passage>>(new Map());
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
  const [reportedNotice, setReportedNotice] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const activeSessionRef = useRef<ActiveMockSession | null>(null);
  const questionEnteredAtRef = useRef<number>(Date.now());
  activeSessionRef.current = activeSession;

  const refreshHistory = useCallback(async (id: string) => {
    const mocks = await db.mockTests.where('paperId').equals(id).toArray();
    mocks.sort((a, b) => b.finishedAt - a.finishedAt);
    setHistory(mocks);
  }, []);

  const performFinalize = useCallback(
    async (sessionToSubmit: ActiveMockSession, targetPaperId: string, isAuto: boolean) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const now = Date.now();
        const elapsed = Math.max(0, now - questionEnteredAtRef.current);
        const updatedSession: ActiveMockSession = {
          ...sessionToSubmit,
          items: sessionToSubmit.items.map((item, idx) =>
            idx === sessionToSubmit.currentIndex
              ? { ...item, timeMs: item.timeMs + elapsed }
              : item,
          ),
        };
        const { record, alreadySubmitted } = await finalizePaperMock({
          paperId: targetPaperId,
          session: updatedSession,
          nowMs: now,
        });
        setActiveSession(null);
        setPaletteOpen(false);
        setConfirmSubmitOpen(false);
        setReviewRecord(record);
        setAutoSubmittedNotice(isAuto && !alreadySubmitted);
        await refreshHistory(targetPaperId);
        window.scrollTo({ top: 0, behavior: 'auto' });
      } finally {
        submittingRef.current = false;
      }
    },
    [refreshHistory],
  );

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
    const [loadedQs, allPassages, savedEnv, pastMocks] = await Promise.all([
      db.questions.bulkGet(found.questionIds),
      db.passages.toArray(),
      loadActivePaperSession(),
      db.mockTests.where('paperId').equals(found.id).toArray(),
    ]);
    pastMocks.sort((a, b) => b.finishedAt - a.finishedAt);

    const qMap = new Map<string, Question>();
    for (const q of loadedQs) {
      if (q) qMap.set(q.id, q);
    }

    setPaper(found);
    setQuestionsById(qMap);
    setPassagesById(new Map(allPassages.map((p) => [p.id, p])));
    setHistory(pastMocks);

    if (savedEnv && savedEnv.paperId === found.id) {
      const now = Date.now();
      if (isMockExpired(savedEnv.session, now)) {
        questionEnteredAtRef.current = now;
        await performFinalize(savedEnv.session, found.id, true);
      } else {
        setActiveSession(savedEnv.session);
        setRemainingMs(getRemainingTimeMs(savedEnv.session, now));
        questionEnteredAtRef.current = now;
      }
    }

    setLoading(false);
  }, [paperId, performFinalize]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!activeSession || !paper) return;
    const syncClock = () => {
      const current = activeSessionRef.current;
      if (!current) return;
      const now = Date.now();
      const left = getRemainingTimeMs(current, now);
      setRemainingMs(left);
      if (left <= 0 && !submittingRef.current) {
        void performFinalize(current, paper.id, true);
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
  }, [activeSession?.id, paper?.id, performFinalize]);

  const withElapsed = (session: ActiveMockSession): ActiveMockSession => {
    const now = Date.now();
    const delta = Math.max(0, now - questionEnteredAtRef.current);
    questionEnteredAtRef.current = now;
    return {
      ...session,
      items: session.items.map((item, idx) =>
        idx === session.currentIndex ? { ...item, timeMs: item.timeMs + delta } : item,
      ),
    };
  };

  const persist = async (next: ActiveMockSession) => {
    if (!paper) return;
    setActiveSession(next);
    await saveActivePaperSession({ paperId: paper.id, session: next });
  };

  const handleStart = async () => {
    if (!paper) return;
    const now = Date.now();
    const session = createActivePaperSession({
      paper,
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
    await persist(session);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSelectOption = async (origIdx: AnswerIndex) => {
    if (!activeSession || submittingRef.current) return;
    const updated = withElapsed(activeSession);
    const cur = updated.items[updated.currentIndex];
    updated.items[updated.currentIndex] = {
      ...cur,
      selected: cur.selected === origIdx ? null : origIdx,
    };
    await persist(updated);
  };

  const handleToggleMark = async () => {
    if (!activeSession || submittingRef.current) return;
    const updated = withElapsed(activeSession);
    const cur = updated.items[updated.currentIndex];
    updated.items[updated.currentIndex] = {
      ...cur,
      markedForReview: !cur.markedForReview,
    };
    await persist(updated);
  };

  const handleJump = async (targetIdx: number) => {
    if (!activeSession || submittingRef.current) return;
    if (targetIdx < 0 || targetIdx >= activeSession.items.length) return;
    const updated = withElapsed(activeSession);
    updated.currentIndex = targetIdx;
    setPaletteOpen(false);
    setPassageExpanded(true);
    await persist(updated);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleReportFromReview = async (qId: string) => {
    await createQuestionReport(qId, `Reported from paper review (${paper?.name ?? ''})`);
    setReportedNotice(`Reported "${qId}" — open it in More → Review & Fix to edit or resolve.`);
  };

  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading paper...</p>
      </section>
    );
  }

  if (!paper) {
    return (
      <section className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/40">
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-50">Paper not found</h1>
        <Link
          to="/papers"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white"
        >
          Back to Papers
        </Link>
      </section>
    );
  }

  // --- Post-Test Result & Review ---
  if (reviewRecord) {
    const answered = reviewRecord.correct + reviewRecord.wrong;
    const accuracy =
      answered === 0 ? 0 : Math.round((reviewRecord.correct / answered) * 1000) / 10;

    return (
      <section className="space-y-5">
        {autoSubmittedNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            Time ran out — this paper was automatically submitted once.
          </div>
        )}

        {reportedNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            {reportedNotice}
          </div>
        )}

        <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5 dark:border-teal-900 dark:bg-teal-950/50">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
            {paper.name} · {paper.year} · {paper.shift}
          </p>
          <p className="mt-1 text-3xl font-extrabold text-teal-700 dark:text-teal-400">
            {reviewRecord.score} / {reviewRecord.maxScore}
            <span className="ml-2 text-base font-medium text-slate-600 dark:text-slate-300">
              marks
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
            Accuracy: {accuracy}% (answered only) · Wrong answers added to Mistake Book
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
            to="/papers"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            All Papers
          </Link>
          <button
            type="button"
            onClick={() => {
              setReviewRecord(null);
              setAutoSubmittedNotice(false);
            }}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Attempt Again
          </button>
        </div>

        <div className="space-y-3 pt-1">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Paper Review (Original Order)
          </h2>
          {reviewRecord.items.map((item, idx) => {
            const q = questionsById.get(item.questionId);
            if (!q) return null;
            const passage = getPassageForQuestion(q, passagesById);
            const hasLesson = getLessonByRule(q.rule) !== undefined;
            const isCorrect = item.selected !== null && item.selected === q.answer;
            const isSkipped = item.selected === null;

            return (
              <article
                key={`${reviewRecord.id}-${idx}-${q.id}`}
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
                  <div className="flex items-center gap-1.5">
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
                    <button
                      type="button"
                      onClick={() => void handleReportFromReview(q.id)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      Report
                    </button>
                  </div>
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
                  {hasLesson ? (
                    <Link
                      to={`/more/lessons/${encodeURIComponent(q.rule)}`}
                      className="font-semibold text-teal-700 hover:underline dark:text-teal-300"
                    >
                      (Rule: {q.rule})
                    </Link>
                  ) : (
                    <span className="font-semibold text-amber-700 dark:text-amber-300">
                      (No lesson yet for rule: {q.rule})
                    </span>
                  )}
                </p>
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  // --- Active Paper Mock (original order & original option order, NO explanations) ---
  if (activeSession) {
    const cur = activeSession.items[activeSession.currentIndex];
    const q = questionsById.get(cur.questionId);
    const passage = getPassageForQuestion(q, passagesById);
    const answeredCount = activeSession.items.filter((i) => i.selected !== null).length;
    const markedCount = activeSession.items.filter((i) => i.markedForReview).length;
    const unansweredCount = activeSession.items.length - answeredCount;
    const isLowTime = remainingMs <= 120_000;

    return (
      <section className="space-y-4">
        <div className="sticky top-14 z-10 -mx-4 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2">
            <span
              data-testid="paper-timer"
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
              Submit paper?
            </h2>
            <p className="text-xs text-amber-900 dark:text-amber-200">
              Answered: {answeredCount} · Unanswered: {unansweredCount} · Marked: {markedCount}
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
                onClick={() => void performFinalize(activeSession, paper.id, false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white hover:bg-teal-700"
              >
                Confirm Submit
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                await clearActivePaperSession();
                setActiveSession(null);
                setConfirmSubmitOpen(false);
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              Discard Attempt Without Saving
            </button>
          </div>
        )}

        {paletteOpen && (
          <div className="grid grid-cols-5 gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            {activeSession.items.map((item, idx) => {
              const isCurrent = idx === activeSession.currentIndex;
              let cls =
                'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
              if (item.markedForReview) {
                cls =
                  'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200';
              } else if (item.selected !== null) {
                cls = 'border-teal-600 bg-teal-600 text-white';
              }
              if (isCurrent) {
                cls += ' ring-2 ring-teal-400 ring-offset-1 dark:ring-offset-slate-900';
              }
              return (
                <button
                  key={`${idx}-${item.questionId}`}
                  type="button"
                  onClick={() => void handleJump(idx)}
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border text-xs font-bold ${cls}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}

        {passage && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {passage.title}
              </h2>
              <button
                type="button"
                onClick={() => setPassageExpanded((p) => !p)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-teal-300 bg-white/90 px-3 text-xs font-semibold text-teal-800 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200"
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

        {q && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {QUESTION_TYPE_LABELS[q.type]} · original order
            </p>
            <p className="whitespace-pre-line text-base font-medium leading-relaxed text-slate-900 dark:text-slate-50">
              {q.prompt}
            </p>
            <div className="mt-4 space-y-2.5">
              {q.options.map((optText, idx) => {
                const optionIdx = idx as AnswerIndex;
                const isSelected = cur.selected === optionIdx;
                return (
                  <button
                    key={`${q.id}-po-${idx}`}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => void handleSelectOption(optionIdx)}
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
                      {OPTION_LETTERS[idx]}
                    </span>
                    <span className="leading-snug">{optText}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                aria-pressed={cur.markedForReview}
                onClick={() => void handleToggleMark()}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 text-xs font-semibold ${
                  cur.markedForReview
                    ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                    : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {cur.markedForReview ? 'Marked' : 'Mark for Review'}
              </button>
              <button
                type="button"
                disabled={cur.selected === null}
                onClick={async () => {
                  const updated = withElapsed(activeSession);
                  updated.items[updated.currentIndex] = {
                    ...updated.items[updated.currentIndex],
                    selected: null,
                  };
                  await persist(updated);
                }}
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
            onClick={() => void handleJump(activeSession.currentIndex - 1)}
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
                void handleJump(activeSession.currentIndex + 1);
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
  const stats = computePaperStats(paper.id, history);

  return (
    <section className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {paper.name}
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {paper.year} · {paper.date} · {paper.shift} · 25 questions · +3 / -1 / 0
          </p>
        </div>
        <Link
          to="/papers"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      {!paper.verified && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <span>This paper has not been verified against its answer key yet.</span>
          <Link
            to={`/papers/${encodeURIComponent(paper.id)}/verify`}
            className="shrink-0 font-semibold underline"
          >
            Verify
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 text-center">
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xl font-bold text-teal-700 dark:text-teal-400">
            {stats.bestScore !== null ? `${stats.bestScore}/${stats.maxScore}` : '—'}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Best score</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xl font-bold text-slate-900 dark:text-slate-50">{stats.attempts}</p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Attempts</p>
        </div>
      </div>

      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Timer (minutes)
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {MOCK_DURATION_OPTIONS.map((mins) => (
            <button
              key={mins}
              type="button"
              aria-pressed={durationMinutes === mins}
              onClick={() => setDurationMinutes(mins)}
              className={`inline-flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-semibold ${
                durationMinutes === mins
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
              }`}
            >
              {mins}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => void handleStart()}
        className="inline-flex min-h-[50px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
      >
        Start Paper (25 Qs · {durationMinutes} min)
      </button>

      {history.length > 0 && (
        <div className="space-y-2 pt-1">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Past Attempts
          </h2>
          {history.map((rec) => (
            <button
              key={rec.id}
              type="button"
              onClick={() => {
                setAutoSubmittedNotice(false);
                setReviewRecord(rec);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className="flex min-h-[56px] w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {rec.score} / {rec.maxScore} marks
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {rec.correct} right · {rec.wrong} wrong · {rec.skipped} skipped
                </p>
              </div>
              <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                Review
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
