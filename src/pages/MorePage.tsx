import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/database';
import { seedSampleQuestions } from '../db/seed';

export function MorePage() {
  const [stats, setStats] = useState({
    totalQuestions: 0,
    totalPassages: 0,
    uncheckedCount: 0,
    openReports: 0,
  });

  const loadStats = useCallback(async () => {
    await seedSampleQuestions();
    const [allQuestions, totalPassages, openReports] = await Promise.all([
      db.questions.toArray(),
      db.passages.count(),
      db.reports.where('status').equals('open').count(),
    ]);
    const uncheckedCount = allQuestions.filter((q) => !q.checked).length;
    setStats({
      totalQuestions: allQuestions.length,
      totalPassages,
      uncheckedCount,
      openReports,
    });
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Manage &amp; Learn
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Import questions, review/approve samples, fix reports, and back up all local data.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xl font-bold text-slate-900 dark:text-slate-50">
            {stats.totalQuestions}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Questions</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xl font-bold text-teal-700 dark:text-teal-400">
            {stats.totalPassages}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Passages</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-3 text-center dark:border-amber-900 dark:bg-slate-900">
          <p className="text-xl font-bold text-amber-700 dark:text-amber-300">
            {stats.uncheckedCount}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Unchecked</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-white p-3 text-center dark:border-rose-900 dark:bg-slate-900">
          <p className="text-xl font-bold text-rose-700 dark:text-rose-300">
            {stats.openReports}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">Reported</p>
        </div>
      </div>

      <div className="grid gap-3">
        <Link
          to="/more/review"
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Review &amp; Fix Questions
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Approve unchecked items, edit questions, and resolve reported flags.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            Open
          </span>
        </Link>

        <Link
          to="/more/import"
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Import Questions (JSON / CSV)
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Zod validation with duplicate check by id or prompt + options + passageId.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            Open
          </span>
        </Link>

        <Link
          to="/more/backup"
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Backup &amp; Restore
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Export or restore a single validated JSON backup of all local data.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            Open
          </span>
        </Link>

        <Link
          to="/more/progress"
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Progress &amp; Accuracy
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Accuracy and average time by type (weakest first), plus mock history.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            Open
          </span>
        </Link>

        <Link
          to="/papers"
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Previous Year Papers
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Import 25-question papers, verify answer keys, and attempt in original order.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            Open
          </span>
        </Link>

        <Link
          to="/more/lessons"
          className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Grammar Lessons
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Concise Markdown notes linked directly by question rule tags.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-teal-100 px-2.5 py-1 text-xs font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
            Open
          </span>
        </Link>
      </div>
    </section>
  );
}
