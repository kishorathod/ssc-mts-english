import {
  PASSAGE_TYPES,
  type Passage,
  type Question,
  type QuestionType,
} from '../schemas/question';
import { shuffleQuestionOptions, type ShuffledOptionsResult } from './shuffle';

export const PRACTICE_COUNT_OPTIONS = [10, 20, 30] as const;
export type PracticeCount = (typeof PRACTICE_COUNT_OPTIONS)[number];

export interface PracticeSessionItem {
  question: Question;
  shuffled: ShuffledOptionsResult;
  passage: Passage | null;
}

export interface PracticeSession {
  type: QuestionType;
  passageIdFilter: string | null;
  requestedCount: number;
  availableCount: number;
  shortageNotice: string | null;
  items: PracticeSessionItem[];
}

export function isPassageType(type: QuestionType): boolean {
  return (PASSAGE_TYPES as readonly string[]).includes(type);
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
 * - Filters to the requested `type` (and optional `passageIdFilter`), excluding
 *   questions with open reports.
 * - For passage-based types (`cloze`, `comprehension`), keeps questions from the
 *   same passage grouped together in their original order so blanks/questions read
 *   naturally with the passage; passage group order itself is shuffled.
 * - For single types, shuffles question order.
 * - Shuffles answer options respecting `spot_error` and pinned option rules.
 * - When fewer than `requestedCount` are available, starts with what exists and
 *   returns a clear user-facing `shortageNotice`.
 */
export function buildPracticeSession(params: {
  questions: readonly Question[];
  passages?: readonly Passage[];
  openReportedIds: ReadonlySet<string>;
  type: QuestionType;
  requestedCount: number;
  passageIdFilter?: string | null;
  rng?: () => number;
}): PracticeSession {
  const {
    questions,
    passages = [],
    openReportedIds,
    type,
    requestedCount,
    passageIdFilter = null,
    rng = Math.random,
  } = params;

  const passageById = new Map(passages.map((p) => [p.id, p]));
  const eligible = questions.filter((q) => {
    if (q.type !== type || openReportedIds.has(q.id)) return false;
    if (passageIdFilter !== null && q.passageId !== passageIdFilter) return false;
    return true;
  });

  const availableCount = eligible.length;
  const maxItems = Math.max(0, requestedCount);

  let ordered: Question[];
  if (isPassageType(type)) {
    const groups = new Map<string, Question[]>();
    for (const q of eligible) {
      const key = q.passageId ?? '__unlinked__';
      const list = groups.get(key) ?? [];
      list.push(q);
      groups.set(key, list);
    }

    const shuffledGroupEntries = shuffleArray(Array.from(groups.values()), rng);
    ordered = [];
    for (const group of shuffledGroupEntries) {
      if (ordered.length >= maxItems) break;
      const sortedGroup = [...group].sort((a, b) => a.id.localeCompare(b.id));
      ordered.push(...sortedGroup);
    }
    ordered = ordered.slice(0, maxItems);
  } else {
    ordered = shuffleArray(eligible, rng).slice(0, maxItems);
  }

  const shortageNotice =
    availableCount === 0
      ? 'No unflagged questions are currently available for this topic.'
      : passageIdFilter === null && availableCount < requestedCount
        ? `Only ${availableCount} question${availableCount === 1 ? '' : 's'} available (you requested ${requestedCount}). Starting with ${availableCount}.`
        : null;

  const items: PracticeSessionItem[] = ordered.map((question) => ({
    question,
    shuffled: shuffleQuestionOptions(question, rng),
    passage: question.passageId ? (passageById.get(question.passageId) ?? null) : null,
  }));

  return {
    type,
    passageIdFilter,
    requestedCount,
    availableCount,
    shortageNotice,
    items,
  };
}
