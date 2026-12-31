import { describe, expect, it } from 'vitest';
import { isPinnedOptionText, shuffleQuestionOptions } from '../lib/shuffle';

function makeDeterministicRng(values: number[]): () => number {
  let i = 0;
  return () => {
    const val = values[i % values.length];
    i += 1;
    return val;
  };
}

describe('shuffleQuestionOptions', () => {
  it('detects pinned "No error" and "No improvement" options case-insensitively', () => {
    expect(isPinnedOptionText('No error')).toBe(true);
    expect(isPinnedOptionText(' no improvement. ')).toBe(true);
    expect(isPinnedOptionText('No error found')).toBe(false);
    expect(isPinnedOptionText('Happy')).toBe(false);
  });

  it('never shuffles spot_error questions', () => {
    const q = {
      type: 'spot_error' as const,
      options: ['He go', 'to school', 'every day', 'No error'] as [string, string, string, string],
      answer: 0 as const,
    };
    const shuffled = shuffleQuestionOptions(q, makeDeterministicRng([0.1, 0.2, 0.3]));
    expect(shuffled.options).toEqual(q.options);
    expect(shuffled.answer).toBe(0);
    expect(shuffled.optionOrder).toEqual([0, 1, 2, 3]);
  });

  it('keeps "No improvement" pinned at its original index while shuffling others', () => {
    const q = {
      type: 'sentence_improvement' as const,
      options: ['has went', 'had go', 'went', 'No improvement'] as [string, string, string, string],
      answer: 2 as const, // 'went'
    };
    const shuffled = shuffleQuestionOptions(q, makeDeterministicRng([0.1, 0.2]));

    // 'No improvement' stays pinned at index 3
    expect(shuffled.options[3]).toBe('No improvement');
    expect(shuffled.optionOrder[3]).toBe(3);

    // Scoring follows the shuffled answer index
    expect(shuffled.options[shuffled.answer]).toBe('went');
    expect(shuffled.options.slice().sort()).toEqual(q.options.slice().sort());
  });

  it('shuffles normal options and preserves the correct answer mapping', () => {
    const q = {
      type: 'synonym' as const,
      options: ['Brief', 'Long', 'Slow', 'Weak'] as [string, string, string, string],
      answer: 0 as const, // 'Brief'
    };
    // Deterministic rng that moves index 0
    const shuffled = shuffleQuestionOptions(q, makeDeterministicRng([0.0, 0.0, 0.0]));

    expect(shuffled.options).not.toEqual(q.options);
    expect(shuffled.options[shuffled.answer]).toBe('Brief');
    expect(new Set(shuffled.optionOrder)).toEqual(new Set([0, 1, 2, 3]));
  });
});
