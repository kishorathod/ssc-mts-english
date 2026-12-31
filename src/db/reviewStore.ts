import { db, type ReviewItemRecord, type SscMtsDatabase } from './database';
import {
  computePracticeReviewUpdates,
  makeReviewItemId,
  transitionReviewItem,
  type ReviewTransitionResult,
} from '../lib/review';
import type { AnswerIndex, Question } from '../schemas/question';

/**
 * Persists a practice/passage attempt and atomically updates Mistake Book and
 * Vocabulary Cards according to the shared 1/3/7/15-day schedule.
 */
export async function recordPracticeAttemptWithReview(params: {
  question: Question;
  originalSelected: AnswerIndex | null;
  isCorrect: boolean;
  timeMs: number;
  mode: 'practice' | 'passage';
  nowMs?: number;
  database?: SscMtsDatabase;
}): Promise<ReviewItemRecord[]> {
  const {
    question,
    originalSelected,
    isCorrect,
    timeMs,
    mode,
    nowMs = Date.now(),
    database = db,
  } = params;

  return database.transaction('rw', [database.attempts, database.reviewItems], async () => {
    await database.attempts.add({
      questionId: question.id,
      type: question.type,
      selected: originalSelected,
      isCorrect,
      timeMs,
      mode,
      answeredAt: nowMs,
    });

    if (originalSelected === null) {
      return [];
    }

    const mistakeId = makeReviewItemId('mistake', question.id);
    const vocabId = makeReviewItemId('vocab', question.id);
    const [existingMistake, existingVocab] = await Promise.all([
      database.reviewItems.get(mistakeId),
      database.reviewItems.get(vocabId),
    ]);

    const updates = computePracticeReviewUpdates({
      question,
      selected: originalSelected,
      isCorrect,
      existingMistake,
      existingVocab,
      nowMs,
    });

    if (updates.length > 0) {
      await database.reviewItems.bulkPut(updates);
    }

    return updates;
  });
}

/**
 * Records a review answer from Mistake Book or Vocabulary Cards and applies
 * the shared spaced-repetition transition atomically.
 */
export async function recordReviewAttempt(params: {
  item: ReviewItemRecord;
  question: Question;
  originalSelected: AnswerIndex;
  isCorrect: boolean;
  timeMs: number;
  nowMs?: number;
  database?: SscMtsDatabase;
}): Promise<ReviewTransitionResult> {
  const {
    item,
    question,
    originalSelected,
    isCorrect,
    timeMs,
    nowMs = Date.now(),
    database = db,
  } = params;

  return database.transaction('rw', [database.attempts, database.reviewItems], async () => {
    const latest = (await database.reviewItems.get(item.id)) ?? item;
    const transition = transitionReviewItem(latest, isCorrect, nowMs);

    await database.reviewItems.put(transition.nextItem);
    await database.attempts.add({
      questionId: question.id,
      type: question.type,
      selected: originalSelected,
      isCorrect,
      timeMs,
      mode: item.kind,
      answeredAt: nowMs,
    });

    return transition;
  });
}
