import { Link } from 'react-router-dom';

const cards = [
  {
    to: '/practice',
    title: 'Topic Practice',
    detail: '10, 20, or 30 questions by type with instant explanations.',
    badge: 'Ready',
  },
  {
    to: '/review',
    title: 'Mistake Book & Vocab',
    detail: 'Spaced review at 1, 3, 7, and 15 days until mastered.',
    badge: 'Ready',
  },
  {
    to: '/mock',
    title: 'Mock Test',
    detail: '25 checked questions, 75 marks (+3 / -1 / 0), 20 min timer.',
    badge: 'Ready',
  },
  {
    to: '/papers',
    title: 'Previous Year Papers',
    detail: 'Import your own 25-question papers (exact order, answer-key verify).',
    badge: 'Ready',
  },
  {
    to: '/more',
    title: 'Import, Review & Backup',
    detail: 'JSON/CSV import, approve/fix questions, single-file backup.',
    badge: 'Ready',
  },
];

export function HomePage() {
  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 dark:border-teal-900 dark:bg-teal-950/50">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          SSC MTS English Prep
        </h1>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
          25 questions · 75 marks · +3 right, -1 wrong, 0 skipped · Class 10 level
        </p>
      </div>

      <div className="grid gap-3">
        {cards.map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="flex min-h-[72px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {card.title}
              </h2>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                {card.detail}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {card.badge}
            </span>
          </Link>
        ))}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        All 13 SSC MTS question types ready (130 original sample questions, 4 passages), 17 linked grammar lessons, and offline PWA support.
      </p>
    </section>
  );
}
