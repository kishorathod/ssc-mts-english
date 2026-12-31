import { Link } from 'react-router-dom';

interface PhasePlaceholderPageProps {
  title: string;
  phase: number;
  description: string;
}

export function PhasePlaceholderPage({
  title,
  phase,
  description,
}: PhasePlaceholderPageProps) {
  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <span className="inline-block rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
          Scheduled for Phase {phase}
        </span>
        <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-50">
          {title}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {description}
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
        >
          Back to Home
        </Link>
      </div>
    </section>
  );
}
