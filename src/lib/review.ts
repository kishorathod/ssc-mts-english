import {
  MASTERED_STAGE,
  REVIEW_INTERVAL_DAYS,
  applyReviewOutcome,
  createInitialReviewState,
  isReviewDue,
  type ReviewStage,
} from './schedule';
import type { ReviewItemRecord, ReviewKind } from '../db/database';
import {
  VOCAB_TYPES,
  type Passage,
  type Question,
  type QuestionType,
} from '../schemas/question';
import { shuffleQuestionOptions, type ShuffledOptionsResult } from './shuffle';

export function isVocabType(type: QuestionType): boolean {
  return (VOCAB_TYPES as readonly string[]).includes(type);
}

export function makeReviewItemId(kind: ReviewKind, questionId: string): string {
  return `${kind}:${questionId}`;
}

export function getStageLabel(stage: ReviewStage, mastered: boolean): string {
  if (mastered || stage === MASTERED_STAGE) return 'Mastered';
  return `Day ${REVIEW_INTERVAL_DAYS[stage]}`;
}

export function formatDueLabel(item: ReviewItemRecord, nowMs: number): string {
  if (item.mastered || item.stage === MASTERED_STAGE || item.nextDueAt === null) {
    return 'Mastered';
  }
  const diffMs = item.nextDueAt - nowMs;
  if (diffMs <= 0) return 'Due now';

  const hours = Math.ceil(diffMs / 3_600_000);
  if (hours < 24) {
    return `Due in ${hours}h`;
  }
  const days = Math.ceil(diffMs / 86_400_000);
  return `Due in ${days}d`;
}

export type ReviewOutcomeKind = 'advanced' | 'held_early' | 'reset' | 'mastered';

export interface ReviewTransitionResult {
  nextItem: ReviewItemRecord;
  outcome: ReviewOutcomeKind;
  message: string;
}

/**
 * Pure computation for updating a review item after a review answer,
 * using an explicit controllable `nowMs`.
 */
export function transitionReviewItem(
  item: ReviewItemRecord,
  isCorrect: boolean,
  nowMs: number,
): ReviewTransitionResult {
  const prevState = {
    stage: item.stage,
    nextDueAt: item.nextDueAt,
    lastReviewedAt: item.lastReviewedAt,
    mastered: item.mastered,
  };
  const wasDue = isReviewDue(prevState, nowMs);
  const nextState = applyReviewOutcome(prevState, isCorrect, nowMs);
  const nextItem: ReviewItemRecord = {
    ...item,
    ...nextState,
  };

  if (!isCorrect) {
    return {
      nextItem,
      outcome: 'reset',
      message: 'Reset to Day 1 (due again in 1 day).',
    };
  }

  if (prevState.mastered || prevState.stage === MASTERED_STAGE) {
    return {
      nextItem,
      outcome: 'mastered',
      message: 'Still mastered.',
    };
  }

  if (!wasDue) {
    return {
      nextItem,
      outcome: 'held_early',
      message: `Correct early — stays at ${getStageLabel(nextItem.stage, nextItem.mastered)} (due date unchanged).`,
    };
  }

  if (nextItem.mastered || nextItem.stage === MASTERED_STAGE) {
    return {
      nextItem,
      outcome: 'mastered',
      message: 'Congratulations! Item is now mastered.',
    };
  }

  return {
    nextItem,
    outcome: 'advanced',
    message: `Advanced to ${getStageLabel(nextItem.stage, nextItem.mastered)} (next due in ${REVIEW_INTERVAL_DAYS[nextItem.stage]} days).`,
  };
}

/**
 * Determines the review-item mutations triggered by an answered attempt in
 * practice/passage mode. Skipped attempts (`selected === null`) NEVER create
 * mistake or vocab records.
 */
export function computePracticeReviewUpdates(params: {
  question: Pick<Question, 'id' | 'type'>;
  selected: number | null;
  isCorrect: boolean;
  existingMistake: ReviewItemRecord | undefined;
  existingVocab: ReviewItemRecord | undefined;
  nowMs: number;
}): ReviewItemRecord[] {
  const { question, selected, isCorrect, existingMistake, existingVocab, nowMs } = params;

  // Skipped questions are never added as mistakes or vocab cards.
  if (selected === null) {
    return [];
  }

  const updates: ReviewItemRecord[] = [];

  // Mistake book: add on wrong answer, or reset existing mistake to Day 1 on wrong.
  if (!isCorrect) {
    if (!existingMistake) {
      updates.push({
        id: makeReviewItemId('mistake', question.id),
        questionId: question.id,
        kind: 'mistake',
        ...createInitialReviewState(nowMs),
        createdAt: nowMs,
      });
    } else {
      updates.push(transitionReviewItem(existingMistake, false, nowMs).nextItem);
    }
  } else if (existingMistake) {
    // If already in Mistake Book and answered right, obey early-correct guard.
    updates.push(transitionReviewItem(existingMistake, true, nowMs).nextItem);
  }

  // Vocabulary cards: add ONLY after answered once; update existing with schedule rules.
  if (isVocabType(question.type)) {
    if (!existingVocab) {
      updates.push({
        id: makeReviewItemId('vocab', question.id),
        questionId: question.id,
        kind: 'vocab',
        ...createInitialReviewState(nowMs),
        createdAt: nowMs,
      });
    } else {
      updates.push(transitionReviewItem(existingVocab, isCorrect, nowMs).nextItem);
    }
  }

  return updates;
}

export interface ReviewBucketedEntry {
  item: ReviewItemRecord;
  question: Question;
  passage: Passage | null;
  isDue: boolean;
}

export interface ReviewBuckets {
  due: ReviewBucketedEntry[];
  upcoming: ReviewBucketedEntry[];
  mastered: ReviewBucketedEntry[];
  allActive: ReviewBucketedEntry[];
}

/**
 * Splits review items into Due / Upcoming / Mastered while excluding any
 * question that currently has an open report.
 */
export function bucketReviewItems(params: {
  items: readonly ReviewItemRecord[];
  kind: ReviewKind;
  questionsById: ReadonlyMap<string, Question>;
  passagesById: ReadonlyMap<string, Passage>;
  openReportedIds: ReadonlySet<string>;
  nowMs: number;
}): ReviewBuckets {
  const { items, kind, questionsById, passagesById, openReportedIds, nowMs } = params;

  const due: ReviewBucketedEntry[] = [];
  const upcoming: ReviewBucketedEntry[] = [];
  const mastered: ReviewBucketedEntry[] = [];

  for (const item of items) {
    if (item.kind !== kind) continue;
    if (openReportedIds.has(item.questionId)) continue;
    const question = questionsById.get(item.questionId);
    if (!question) continue;
    const passage = question.passageId ? (passagesById.get(question.passageId) ?? null) : null;

    if (item.mastered || item.stage === MASTERED_STAGE) {
      mastered.push({ item, question, passage, isDue: false });
      continue;
    }

    const itemIsDue = isReviewDue(item, nowMs);
    const entry: ReviewBucketedEntry = { item, question, passage, isDue: itemIsDue };
    if (itemIsDue) due.push(entry);
    else upcoming.push(entry);
  }

  // Earliest due items first.
  const byDueAsc = (a: ReviewBucketedEntry, b: ReviewBucketedEntry) =>
    (a.item.nextDueAt ?? 0) - (b.item.nextDueAt ?? 0);
  due.sort(byDueAsc);
  upcoming.sort(byDueAsc);
  mastered.sort((a, b) => (b.item.lastReviewedAt ?? 0) - (a.item.lastReviewedAt ?? 0));

  return {
    due,
    upcoming,
    mastered,
    allActive: [...due, ...upcoming],
  };
}

export interface ReviewSessionItem {
  item: ReviewItemRecord;
  question: Question;
  passage: Passage | null;
  shuffled: ShuffledOptionsResult;
}

export function buildReviewSessionItems(
  entries: readonly ReviewBucketedEntry[],
  rng: () => number = Math.random,
): ReviewSessionItem[] {
  return entries.map((entry) => ({
    item: entry.item,
    question: entry.question,
    passage: entry.passage,
    shuffled: shuffleQuestionOptions(entry.question, rng),
  }));
}
