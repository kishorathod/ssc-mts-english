import type { Question, QuestionType } from '../schemas/question';
import { shuffleQuestionOptions, type ShuffledOptionsResult } from './shuffle';

export const PRACTICE_COUNT_OPTIONS = [10, 20, 30] as const;
export type PracticeCount = (typeof PRACTICE_COUNT_OPTIONS)[number];

export interface PracticeSessionItem {
  question: Question;
  shuffled: ShuffledOptionsResult;
}

export interface PracticeSession {
  type: QuestionType;
  requestedCount: number;
  availableCount: number;
  shortageNotice: string | null;
  items: PracticeSessionItem[];
}

export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Builds a topic practice session:
 * - Filters to the requested `type` and excludes questions with open reports.
 * - Shuffles question order and option order (respecting spot_error / pinned rules).
 * - When fewer than `requestedCount` are available, starts with what exists and
 *   returns a clear user-facing `shortageNotice`.
 */
export function buildPracticeSession(params: {
  questions: readonly Question[];
  openReportedIds: ReadonlySet<string>;
  type: QuestionType;
  requestedCount: number;
  rng?: () => number;
}): PracticeSession {
  const { questions, openReportedIds, type, requestedCount, rng = Math.random } = params;

  const eligible = questions.filter(
    (q) => q.type === type && !openReportedIds.has(q.id),
  );
  const availableCount = eligible.length;
  const selected = shuffleArray(eligible, rng).slice(0, Math.max(0, requestedCount));

  const shortageNotice =
    availableCount === 0
      ? 'No unflagged questions are currently available for this topic.'
      : availableCount < requestedCount
        ? `Only ${availableCount} question${availableCount === 1 ? '' : 's'} available (you requested ${requestedCount}). Starting with ${availableCount}.`
        : null;

  const items: PracticeSessionItem[] = selected.map((question) => ({
    question,
    shuffled: shuffleQuestionOptions(question, rng),
  }));

  return {
    type,
    requestedCount,
    availableCount,
    shortageNotice,
    items,
  };
}
