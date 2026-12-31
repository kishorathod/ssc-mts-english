import { describe, expect, it } from 'vitest';
import {
  PHASE_2_QUESTION_TYPES,
  PHASE_2_SAMPLE_QUESTIONS,
} from '../data/phase2Questions';
import { ALL_SAMPLE_QUESTIONS } from '../db/seed';
import { buildQuestionContentKey } from '../lib/importQuestions';
import { QuestionSchema } from '../schemas/question';

describe('Phase 2 sample question bank', () => {
  it('contains exactly 10 questions for each of the 3 Phase 2 types (30 total)', () => {
    expect(PHASE_2_SAMPLE_QUESTIONS).toHaveLength(30);

    for (const type of PHASE_2_QUESTION_TYPES) {
      const count = PHASE_2_SAMPLE_QUESTIONS.filter((q) => q.type === type).length;
      expect(count, `Expected 10 questions for ${type}`).toBe(10);
    }
  });

  it('passes QuestionSchema validation and marks every item unchecked original-sample', () => {
    for (const q of PHASE_2_SAMPLE_QUESTIONS) {
      const parsed = QuestionSchema.safeParse(q);
      expect(parsed.success, `${q.id}: ${parsed.error?.message}`).toBe(true);
      expect(q.checked, q.id).toBe(false);
      expect(q.source, q.id).toBe('original-sample');
      expect(q.passageId, q.id).toBeNull();
    }
  });

  it('has unique IDs and content across the full sample bank', () => {
    expect(ALL_SAMPLE_QUESTIONS.length).toBeGreaterThanOrEqual(80);

    const ids = new Set<string>();
    const contentKeys = new Set<string>();

    for (const q of ALL_SAMPLE_QUESTIONS) {
      expect(ids.has(q.id), `Duplicate id: ${q.id}`).toBe(false);
      ids.add(q.id);

      const key = buildQuestionContentKey(q);
      expect(contentKeys.has(key), `Duplicate content: ${q.id}`).toBe(false);
      contentKeys.add(key);
    }
  });
});
