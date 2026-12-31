import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db, type AttemptRecord, type MockTestRecord } from '../db/database';
import { computeStatsByType } from '../lib/scoring';
import { QUESTION_TYPE_LABELS } from '../schemas/question';

export function ProgressPage() {
  const [loading, setLoading] = useState(true);
  const [attempts, setAttempts] = useState<AttemptRecord[]>([]);
  const [mocks, setMocks] = useState<MockTestRecord[]>([]);

  const loadData = useCallback(async () => {
    const [allAttempts, allMocks] = await Promise.all([
      db.attempts.toArray(),
      db.mockTests.orderBy('startedAt').reverse().toArray(),
    ]);
    setAttempts(allAttempts);
    setMocks(allMocks);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Exclude skipped attempts so accuracy reflects answered questions only.
  const answered = attempts.filter((a) => a.selected !== null);
  const totalCorrect = answered.filter((a) => a.isCorrect).length;
  const overallAccuracy =
    answered.length === 0
      ? 0
      : Math.round((totalCorrect / answered.length) * 1000) / 10;
  const avgTimeSec =
    answered.length === 0
      ? 0
      : Math.round(
          answered.reduce((sum, a) => sum + Math.max(0, a.timeMs), 0) /
            answered.length /
            100,
        ) / 10;

  const statsByType = computeStatsByType(answered);
  const bestMock =
    mocks.length === 0
      ? null
      : mocks.reduce((best, cur) => (cur.score > best.score ? cur : best), mocks[0]);

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Progress
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Accuracy and average time by type (weakest first).
          </p>
        </div>
        <Link
          to="/more"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {overallAccuracy}%
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Overall accuracy ({answered.length} answered)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-2xl font-bold text-teal-700 dark:text-teal-400">
            {avgTimeSec}s
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Avg time / question</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {mocks.length}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Mocks completed</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {bestMock ? `${bestMock.score}/${bestMock.maxScore}` : '—'}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Best mock score</p>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">Loading progress...</p>
      ) : statsByType.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No answered attempts yet.
          </p>
          <Link
            to="/practice"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Start Practicing
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            By Question Type (Weakest First)
          </h2>
          {statsByType.map((stat) => {
            const avgSec = Math.round(stat.avgTimeMs / 100) / 10;
            const barColor =
              stat.accuracyPercent < 50
                ? 'bg-rose-500'
                : stat.accuracyPercent < 75
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
            return (
              <div
                key={stat.type}
                className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {QUESTION_TYPE_LABELS[stat.type]}
                  </span>
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    {stat.accuracyPercent}%
                  </span>
                </div>
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(100, stat.accuracyPercent)}%` }}
                  />
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {stat.correct} right · {stat.wrong} wrong · {stat.attempted} answered · avg{' '}
                  {avgSec}s
                </p>
              </div>
            );
          })}
        </div>
      )}

      {mocks.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Mock Test History
          </h2>
          {mocks.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {m.score} / {m.maxScore} marks
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {m.correct} right · {m.wrong} wrong · {m.skipped} skipped
                </p>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {new Date(m.finishedAt).toLocaleDateString()}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
