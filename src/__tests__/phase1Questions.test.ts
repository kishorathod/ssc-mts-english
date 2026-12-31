import { describe, expect, it } from 'vitest';
import {
  PHASE_1_QUESTION_TYPES,
  PHASE_1_SAMPLE_QUESTIONS,
} from '../data/phase1Questions';
import { QuestionSchema } from '../schemas/question';

function normalizeKey(prompt: string, options: readonly string[], passageId: string | null): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return JSON.stringify([norm(prompt), options.map(norm), passageId]);
}

describe('Phase 1 sample question bank', () => {
  it('contains exactly 10 questions for each of the 5 Phase 1 types (50 total)', () => {
    expect(PHASE_1_SAMPLE_QUESTIONS).toHaveLength(50);

    for (const type of PHASE_1_QUESTION_TYPES) {
      const count = PHASE_1_SAMPLE_QUESTIONS.filter((q) => q.type === type).length;
      expect(count, `Expected 10 questions for ${type}`).toBe(10);
    }
  });

  it('passes canonical QuestionSchema validation for every question', () => {
    for (const q of PHASE_1_SAMPLE_QUESTIONS) {
      const result = QuestionSchema.safeParse(q);
      expect(result.success, `Question ${q.id} failed validation: ${result.error?.message}`).toBe(
        true,
      );
    }
  });

  it('marks every agent-written question unchecked, original-sample, and passageId null', () => {
    for (const q of PHASE_1_SAMPLE_QUESTIONS) {
      expect(q.checked, q.id).toBe(false);
      expect(q.source, q.id).toBe('original-sample');
      expect(q.passageId, q.id).toBeNull();
    }
  });

  it('has unique IDs and no duplicate normalized (prompt + options + passageId)', () => {
    const ids = new Set<string>();
    const contentKeys = new Set<string>();

    for (const q of PHASE_1_SAMPLE_QUESTIONS) {
      expect(ids.has(q.id), `Duplicate id ${q.id}`).toBe(false);
      ids.add(q.id);

      const key = normalizeKey(q.prompt, q.options, q.passageId);
      expect(contentKeys.has(key), `Duplicate content for ${q.id}`).toBe(false);
      contentKeys.add(key);
    }
  });

  it('keeps "No error" on spot_error and includes "No improvement" on sentence_improvement', () => {
    const spotErrors = PHASE_1_SAMPLE_QUESTIONS.filter((q) => q.type === 'spot_error');
    for (const q of spotErrors) {
      expect(q.options[3], q.id).toBe('No error');
    }

    const improvements = PHASE_1_SAMPLE_QUESTIONS.filter(
      (q) => q.type === 'sentence_improvement',
    );
    const hasNoImprovementAnswer = improvements.some(
      (q) => q.options[q.answer] === 'No improvement',
    );
    expect(hasNoImprovementAnswer).toBe(true);
  });
});
