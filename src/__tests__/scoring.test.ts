import { describe, expect, it } from 'vitest';
import {
  computeStatsByType,
  scoreSingleAnswer,
  summarizeScore,
} from '../lib/scoring';

describe('scoring', () => {
  it('awards +3 for correct, -1 for wrong, 0 for skipped', () => {
    expect(scoreSingleAnswer(2, 2)).toBe(3);
    expect(scoreSingleAnswer(1, 2)).toBe(-1);
    expect(scoreSingleAnswer(null, 2)).toBe(0);
    expect(scoreSingleAnswer(undefined, 2)).toBe(0);
  });

  it('summarizes a 25-question SSC MTS mock test accurately', () => {
    const items = [
      ...Array.from({ length: 18 }, () => ({ selected: 0, correctAnswer: 0 })), // +54
      ...Array.from({ length: 4 }, () => ({ selected: 1, correctAnswer: 0 })), // -4
      ...Array.from({ length: 3 }, () => ({ selected: null, correctAnswer: 0 })), // 0
    ];
    expect(summarizeScore(items)).toEqual({
      total: 25,
      correct: 18,
      wrong: 4,
      skipped: 3,
      score: 50,
      maxPossible: 75,
      accuracyPercent: 81.8,
    });
  });

  it('returns 0 accuracy when all questions are skipped', () => {
    const result = summarizeScore([{ selected: null, correctAnswer: 1 }]);
    expect(result.score).toBe(0);
    expect(result.accuracyPercent).toBe(0);
  });

  it('sorts stats by type weakest first (lowest accuracy, then slowest)', () => {
    const stats = computeStatsByType([
      { type: 'synonym', isCorrect: true, timeMs: 3000 },
      { type: 'synonym', isCorrect: true, timeMs: 5000 },
      { type: 'spot_error', isCorrect: false, timeMs: 8000 },
      { type: 'spot_error', isCorrect: true, timeMs: 12000 },
      { type: 'fill_blank', isCorrect: false, timeMs: 15000 },
      { type: 'fill_blank', isCorrect: true, timeMs: 15000 },
    ]);

    // fill_blank (50%, 15s) weaker than spot_error (50%, 10s) weaker than synonym (100%, 4s)
    expect(stats.map((s) => s.type)).toEqual([
      'fill_blank',
      'spot_error',
      'synonym',
    ]);
    expect(stats[0].avgTimeMs).toBe(15000);
    expect(stats[1].avgTimeMs).toBe(10000);
    expect(stats[2].accuracyPercent).toBe(100);
  });
});
