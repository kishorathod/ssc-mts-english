/**
 * Shared spaced-repetition schedule for Mistake Book and Vocabulary Cards.
 * Gaps: 1, 3, 7, 15 days -> mastered (stage 4).
 *
 * Rules:
 * - Answering correctly ON OR AFTER nextDueAt advances to the next stage.
 * - Answering correctly BEFORE nextDueAt does NOT advance the stage.
 * - Answering wrongly ALWAYS resets the item back to stage 0 (due in 1 day).
 */

export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 15] as const;
export const MASTERED_STAGE = 4;
export const MS_PER_DAY = 86_400_000;

export type ReviewStage = 0 | 1 | 2 | 3 | 4;

export interface ReviewScheduleState {
  stage: ReviewStage;
  nextDueAt: number | null;
  lastReviewedAt: number | null;
  mastered: boolean;
}

export function addDaysMs(nowMs: number, days: number): number {
  return nowMs + days * MS_PER_DAY;
}

export function createInitialReviewState(nowMs: number): ReviewScheduleState {
  return {
    stage: 0,
    nextDueAt: addDaysMs(nowMs, REVIEW_INTERVAL_DAYS[0]),
    lastReviewedAt: null,
    mastered: false,
  };
}

export function isReviewDue(state: ReviewScheduleState, nowMs: number): boolean {
  if (state.mastered || state.stage === MASTERED_STAGE || state.nextDueAt === null) {
    return false;
  }
  return nowMs >= state.nextDueAt;
}

export function applyReviewOutcome(
  state: ReviewScheduleState,
  isCorrect: boolean,
  nowMs: number,
): ReviewScheduleState {
  // Wrong answer ALWAYS resets to day 1, even if early or previously mastered.
  if (!isCorrect) {
    return {
      stage: 0,
      nextDueAt: addDaysMs(nowMs, REVIEW_INTERVAL_DAYS[0]),
      lastReviewedAt: nowMs,
      mastered: false,
    };
  }

  // Already mastered items remain mastered on a correct answer.
  if (state.mastered || state.stage === MASTERED_STAGE || state.nextDueAt === null) {
    return {
      ...state,
      stage: MASTERED_STAGE,
      nextDueAt: null,
      lastReviewedAt: nowMs,
      mastered: true,
    };
  }

  // Correct answer BEFORE due date must NOT advance stage or push nextDueAt.
  if (nowMs < state.nextDueAt) {
    return {
      ...state,
      lastReviewedAt: nowMs,
    };
  }

  // Correct answer ON OR AFTER due date advances to the next gap or mastery.
  const nextStage = (state.stage + 1) as ReviewStage;
  if (nextStage === MASTERED_STAGE) {
    return {
      stage: MASTERED_STAGE,
      nextDueAt: null,
      lastReviewedAt: nowMs,
      mastered: true,
    };
  }

  return {
    stage: nextStage,
    nextDueAt: addDaysMs(nowMs, REVIEW_INTERVAL_DAYS[nextStage]),
    lastReviewedAt: nowMs,
    mastered: false,
  };
}
