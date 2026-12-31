import { describe, expect, it } from 'vitest';
import {
  MS_PER_DAY,
  addDaysMs,
  applyReviewOutcome,
  createInitialReviewState,
  isReviewDue,
} from '../lib/schedule';

const T0 = Date.UTC(2026, 0, 1, 9, 0, 0);

describe('review schedule (1, 3, 7, 15 days -> mastered)', () => {
  it('starts at stage 0 due in 1 day', () => {
    const state = createInitialReviewState(T0);
    expect(state.stage).toBe(0);
    expect(state.nextDueAt).toBe(T0 + 1 * MS_PER_DAY);
    expect(state.mastered).toBe(false);
    expect(isReviewDue(state, T0)).toBe(false);
    expect(isReviewDue(state, T0 + 1 * MS_PER_DAY)).toBe(true);
  });

  it('advances 1 -> 3 -> 7 -> 15 -> mastered when answered correctly on/after due date', () => {
    let state = createInitialReviewState(T0);

    const d1 = addDaysMs(T0, 1);
    state = applyReviewOutcome(state, true, d1);
    expect(state.stage).toBe(1);
    expect(state.nextDueAt).toBe(addDaysMs(d1, 3));
    expect(state.mastered).toBe(false);

    const d3 = addDaysMs(d1, 3);
    state = applyReviewOutcome(state, true, d3);
    expect(state.stage).toBe(2);
    expect(state.nextDueAt).toBe(addDaysMs(d3, 7));

    const d7 = addDaysMs(d3, 7);
    state = applyReviewOutcome(state, true, d7);
    expect(state.stage).toBe(3);
    expect(state.nextDueAt).toBe(addDaysMs(d7, 15));

    const d15 = addDaysMs(d7, 15);
    state = applyReviewOutcome(state, true, d15);
    expect(state.stage).toBe(4);
    expect(state.nextDueAt).toBeNull();
    expect(state.mastered).toBe(true);
    expect(isReviewDue(state, addDaysMs(d15, 30))).toBe(false);
  });

  it('does NOT advance stage when answered correctly before due date', () => {
    const initial = createInitialReviewState(T0);
    const earlyTime = T0 + MS_PER_DAY - 60_000; // 1 minute before due
    const afterEarlyCorrect = applyReviewOutcome(initial, true, earlyTime);

    expect(afterEarlyCorrect.stage).toBe(0);
    expect(afterEarlyCorrect.nextDueAt).toBe(initial.nextDueAt);
    expect(afterEarlyCorrect.lastReviewedAt).toBe(earlyTime);
    expect(afterEarlyCorrect.mastered).toBe(false);
  });

  it('ALWAYS resets to stage 0 (due in 1 day) on a wrong answer, even if early or mastered', () => {
    const d1 = addDaysMs(T0, 1);
    const stage1 = applyReviewOutcome(createInitialReviewState(T0), true, d1);
    const earlyWrongTime = d1 + MS_PER_DAY; // 2 days before stage 1 is due
    const resetFromEarly = applyReviewOutcome(stage1, false, earlyWrongTime);

    expect(resetFromEarly.stage).toBe(0);
    expect(resetFromEarly.nextDueAt).toBe(addDaysMs(earlyWrongTime, 1));
    expect(resetFromEarly.mastered).toBe(false);

    const mastered = {
      stage: 4 as const,
      nextDueAt: null,
      lastReviewedAt: T0,
      mastered: true,
    };
    const resetFromMastered = applyReviewOutcome(mastered, false, d1);
    expect(resetFromMastered.stage).toBe(0);
    expect(resetFromMastered.nextDueAt).toBe(addDaysMs(d1, 1));
    expect(resetFromMastered.mastered).toBe(false);
  });
});
