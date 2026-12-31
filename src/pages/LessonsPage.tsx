import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Link, useParams } from 'react-router-dom';
import {
  GRAMMAR_LESSONS,
  findMissingLessonRules,
  getLessonByRule,
  type GrammarLesson,
} from '../data/lessons';
import { db } from '../db/database';
import { seedSampleQuestions } from '../db/seed';

const CATEGORIES: GrammarLesson['category'][] = [
  'Grammar',
  'Vocabulary',
  'Comprehension',
];

export function LessonsPage() {
  const { rule } = useParams<{ rule?: string }>();
  const [search, setSearch] = useState('');
  const [missingRules, setMissingRules] = useState<string[]>([]);
  const [questionCountsByRule, setQuestionCountsByRule] = useState<Map<string, number>>(
    new Map(),
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      await seedSampleQuestions();
      const questions = await db.questions.toArray();
      if (cancelled) return;
      const counts = new Map<string, number>();
      const allRules: string[] = [];
      for (const q of questions) {
        allRules.push(q.rule);
        counts.set(q.rule, (counts.get(q.rule) ?? 0) + 1);
      }
      setQuestionCountsByRule(counts);
      setMissingRules(findMissingLessonRules(allRules));
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  // --- Single Lesson View ---
  if (rule) {
    const lesson = getLessonByRule(rule);
    if (!lesson) {
      return (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              Lesson Missing
            </h1>
            <Link
              to="/more/lessons"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              All Lessons
            </Link>
          </div>
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            No grammar lesson has been added yet for rule tag{' '}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs dark:bg-amber-900/60">
              {rule}
            </code>
            .
          </div>
        </section>
      );
    }

    const count = questionCountsByRule.get(lesson.rule) ?? 0;

    return (
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="inline-flex rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
              {lesson.category}
            </span>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {lesson.title}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Rule tag:{' '}
              <code className="font-mono text-slate-700 dark:text-slate-300">
                {lesson.rule}
              </code>{' '}
              · {count} linked question{count === 1 ? '' : 's'}
            </p>
          </div>
          <Link
            to="/more/lessons"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            All Lessons
          </Link>
        </div>

        <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-800 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          <ReactMarkdown
            components={{
              h3: ({ children }) => (
                <h2 className="mt-3 border-b border-slate-100 pb-1 text-base font-bold text-slate-900 first:mt-0 dark:border-slate-800 dark:text-slate-50">
                  {children}
                </h2>
              ),
              p: ({ children }) => <p className="leading-relaxed">{children}</p>,
              ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
              strong: ({ children }) => (
                <strong className="font-semibold text-slate-900 dark:text-slate-50">
                  {children}
                </strong>
              ),
              code: ({ children }) => (
                <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-teal-800 dark:bg-slate-800 dark:text-teal-300">
                  {children}
                </code>
              ),
              table: ({ children }) => (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    {children}
                  </table>
                </div>
              ),
              th: ({ children }) => (
                <th className="border-b border-slate-300 bg-slate-50 px-2 py-1.5 font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="border-b border-slate-200 px-2 py-1.5 dark:border-slate-800">
                  {children}
                </td>
              ),
            }}
          >
            {lesson.markdown}
          </ReactMarkdown>
        </article>

        <Link
          to="/practice"
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700"
        >
          Practise Questions
        </Link>
      </section>
    );
  }

  // --- Lesson Index View ---
  const normalizedQuery = search.trim().toLowerCase();
  const visibleLessons = GRAMMAR_LESSONS.filter((lesson) => {
    if (!normalizedQuery) return true;
    return (
      lesson.title.toLowerCase().includes(normalizedQuery) ||
      lesson.rule.toLowerCase().includes(normalizedQuery) ||
      lesson.summary.toLowerCase().includes(normalizedQuery)
    );
  });

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Grammar Lessons
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {GRAMMAR_LESSONS.length} Markdown lessons linked by rule tag.
          </p>
        </div>
        <Link
          to="/more"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          Back
        </Link>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search lessons or rule tag..."
        aria-label="Search lessons"
        className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />

      {missingRules.length > 0 && (
        <div
          role="status"
          className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        >
          <p className="font-semibold">Rule tags missing a lesson:</p>
          <p className="font-mono">{missingRules.join(', ')}</p>
        </div>
      )}

      {visibleLessons.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          No lessons match &ldquo;{search}&rdquo;.
        </p>
      ) : (
        CATEGORIES.map((category) => {
          const group = visibleLessons.filter((l) => l.category === category);
          if (group.length === 0) return null;
          return (
            <div key={category} className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {category}
              </h2>
              <div className="grid gap-2.5">
                {group.map((lesson) => {
                  const count = questionCountsByRule.get(lesson.rule) ?? 0;
                  return (
                    <Link
                      key={lesson.rule}
                      to={`/more/lessons/${lesson.rule}`}
                      className="flex min-h-[68px] items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-teal-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-600"
                    >
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {lesson.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          {lesson.summary}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {count} Qs
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
