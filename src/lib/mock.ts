import { z } from 'zod';
import {
  PASSAGE_TYPES,
  type AnswerIndex,
  type Passage,
  type Question,
} from '../schemas/question';
import {
  MOCK_QUESTION_COUNT,
  summarizeScore,
  type ScoreSummary,
} from './scoring';
import { shuffleQuestionOptions } from './shuffle';
import { shuffleArray } from './practice';

export const DEFAULT_MOCK_DURATION_MINUTES = 20;
export const MOCK_DURATION_OPTIONS = [10, 15, 20, 25, 30] as const;
export const ACTIVE_MOCK_SETTINGS_KEY = 'active-mock-session';

export interface ActiveMockItem {
  questionId: string;
  selected: AnswerIndex | null; // original option index (0-3) or null if skipped
  markedForReview: boolean;
  timeMs: number;
  optionOrder: [number, number, number, number];
}

export interface ActiveMockSession {
  id: string;
  startedAt: number;
  endsAt: number;
  durationMinutes: number;
  currentIndex: number;
  items: ActiveMockItem[];
}

export const ActiveMockItemSchema = z.object({
  questionId: z.string().min(1),
  selected: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).nullable(),
  markedForReview: z.boolean(),
  timeMs: z.number().finite().min(0),
  optionOrder: z.tuple([
    z.number().int().min(0).max(3),
    z.number().int().min(0).max(3),
    z.number().int().min(0).max(3),
    z.number().int().min(0).max(3),
  ]),
});

export const ActiveMockSessionSchema = z.object({
  id: z.string().min(1),
  startedAt: z.number().finite(),
  endsAt: z.number().finite(),
  durationMinutes: z.number().positive(),
  currentIndex: z.number().int().min(0),
  items: z.array(ActiveMockItemSchema),
});

export interface MockSelectionResult {
  questions: Question[];
  totalEligible: number;
  shortageNotice: string | null;
}

function isPassageQuestion(q: Question): boolean {
  return (PASSAGE_TYPES as readonly string[]).includes(q.type);
}

/**
 * Selects up to `targetCount` (default 25) `checked: true`, non-reported
 * questions with a mix of available types while ALWAYS keeping passage
 * questions grouped consecutively and intact (never splitting a passage).
 * Does not claim to match the official SSC MTS distribution.
 */
export function selectMockQuestions(params: {
  questions: readonly Question[];
  openReportedIds: ReadonlySet<string>;
  targetCount?: number;
  rng?: () => number;
}): MockSelectionResult {
  const {
    questions,
    openReportedIds,
    targetCount = MOCK_QUESTION_COUNT,
    rng = Math.random,
  } = params;

  const eligible = questions.filter((q) => q.checked && !openReportedIds.has(q.id));
  const totalEligible = eligible.length;

  if (totalEligible === 0) {
    return {
      questions: [],
      totalEligible: 0,
      shortageNotice:
        'No approved (checked) questions are available yet. Approve questions in More → Review & Fix before starting a mock test.',
    };
  }

  // Group passage questions atomically by passageId
  const passageGroupsMap = new Map<string, Question[]>();
  const singlesByType = new Map<string, Question[]>();

  for (const q of eligible) {
    if (isPassageQuestion(q) && q.passageId !== null) {
      const list = passageGroupsMap.get(q.passageId) ?? [];
      list.push(q);
      passageGroupsMap.set(q.passageId, list);
    } else {
      const list = singlesByType.get(q.type) ?? [];
      list.push(q);
      singlesByType.set(q.type, list);
    }
  }

  // Sort inside each passage group so blanks/questions stay in natural order
  const passageGroups = Array.from(passageGroupsMap.values()).map((g) =>
    [...g].sort((a, b) => a.id.localeCompare(b.id)),
  );

  // Organize passage groups by type (cloze / comprehension) and shuffle within each
  const passageByType = new Map<string, Question[][]>();
  for (const group of passageGroups) {
    const t = group[0].type;
    const list = passageByType.get(t) ?? [];
    list.push(group);
    passageByType.set(t, list);
  }
  const passageTypeQueues = shuffleArray(
    Array.from(passageByType.values()).map((groups) => shuffleArray(groups, rng)),
    rng,
  );

  // Flatten shuffled single queues by type for round-robin mixing
  const singleTypeQueues = shuffleArray(
    Array.from(singlesByType.values()).map((list) => shuffleArray(list, rng)),
    rng,
  );
  const totalSingles = singleTypeQueues.reduce((sum, list) => sum + list.length, 0);

  const chosenPassageGroups: Question[][] = [];
  let passageCount = 0;

  // Step 1: Pick up to 1 passage group per passage type first (if it fits),
  // reserving room so we aim for a mixed set while keeping groups whole.
  const leftoverPassageGroups: Question[][] = [];
  for (const queue of passageTypeQueues) {
    if (queue.length > 0) {
      const candidate = queue.shift()!;
      if (passageCount + candidate.length <= targetCount) {
        chosenPassageGroups.push(candidate);
        passageCount += candidate.length;
      } else {
        leftoverPassageGroups.push(candidate);
      }
    }
    leftoverPassageGroups.push(...queue);
  }

  // Step 2: Fill remaining slots round-robin across single question types.
  const chosenSingles: Question[] = [];
  let remaining = targetCount - passageCount;
  if (remaining > 0 && totalSingles > 0) {
    let addedInRound = true;
    while (chosenSingles.length < remaining && addedInRound) {
      addedInRound = false;
      for (const queue of singleTypeQueues) {
        if (chosenSingles.length >= remaining) break;
        const next = queue.shift();
        if (next) {
          chosenSingles.push(next);
          addedInRound = true;
        }
      }
    }
  }

  // Step 3: If singles weren't enough to hit targetCount, pack extra whole
  // passage groups that fit completely without splitting any passage.
  remaining = targetCount - passageCount - chosenSingles.length;
  if (remaining > 0 && leftoverPassageGroups.length > 0) {
    const shuffledLeftovers = shuffleArray(leftoverPassageGroups, rng);
    for (const group of shuffledLeftovers) {
      if (group.length <= remaining) {
        chosenPassageGroups.push(group);
        passageCount += group.length;
        remaining -= group.length;
      }
    }
  }

  // Step 4: If adding a passage group earlier left an unfillable gap because
  // of tight packing and swapping is unnecessary, we still ensure every passage
  // group is 100% intact and consecutive.
  const units: Question[][] = [
    ...chosenSingles.map((q) => [q]),
    ...chosenPassageGroups,
  ];
  const orderedQuestions = shuffleArray(units, rng).flat();

  const shortageNotice =
    orderedQuestions.length < targetCount
      ? `Only ${orderedQuestions.length} checked question${orderedQuestions.length === 1 ? '' : 's'} available (standard mock is ${targetCount}). You can start with ${orderedQuestions.length} or approve more in Review & Fix.`
      : null;

  return {
    questions: orderedQuestions,
    totalEligible,
    shortageNotice,
  };
}

export function createActiveMockSession(params: {
  questions: readonly Question[];
  durationMinutes: number;
  nowMs: number;
  id?: string;
  rng?: () => number;
}): ActiveMockSession {
  const {
    questions,
    durationMinutes,
    nowMs,
    id = `mock-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    rng = Math.random,
  } = params;

  const items: ActiveMockItem[] = questions.map((q) => {
    const shuffled = shuffleQuestionOptions(q, rng);
    return {
      questionId: q.id,
      selected: null,
      markedForReview: false,
      timeMs: 0,
      optionOrder: shuffled.optionOrder,
    };
  });

  return {
    id,
    startedAt: nowMs,
    endsAt: nowMs + durationMinutes * 60_000,
    durationMinutes,
    currentIndex: 0,
    items,
  };
}

export function getRemainingTimeMs(
  session: Pick<ActiveMockSession, 'endsAt'>,
  nowMs: number,
): number {
  return Math.max(0, session.endsAt - nowMs);
}

export function isMockExpired(
  session: Pick<ActiveMockSession, 'endsAt'>,
  nowMs: number,
): boolean {
  return nowMs >= session.endsAt;
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function scoreMockItems(
  items: readonly ActiveMockItem[],
  questionsById: ReadonlyMap<string, Question>,
): ScoreSummary {
  const outcomes = items.map((item) => {
    const q = questionsById.get(item.questionId);
    return {
      selected: item.selected,
      correctAnswer: q ? q.answer : -1,
    };
  });
  return summarizeScore(outcomes);
}

export function getShuffledOptionsForDisplay(
  question: Question,
  optionOrder: readonly [number, number, number, number],
): [string, string, string, string] {
  return optionOrder.map((origIdx) => question.options[origIdx]) as [
    string,
    string,
    string,
    string,
  ];
}

export function getPassageForQuestion(
  question: Question | undefined,
  passagesById: ReadonlyMap<string, Passage>,
): Passage | null {
  if (!question || !question.passageId) return null;
  return passagesById.get(question.passageId) ?? null;
}

export function parseActiveMockSession(raw: string | undefined): ActiveMockSession | null {
  if (!raw) return null;
  try {
    const json: unknown = JSON.parse(raw);
    const parsed = ActiveMockSessionSchema.safeParse(json);
    if (!parsed.success) return null;
    if (parsed.data.items.length === 0) return null;
    return parsed.data as ActiveMockSession;
  } catch {
    return null;
  }
}
