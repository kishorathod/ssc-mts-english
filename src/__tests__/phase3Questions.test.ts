import { describe, expect, it } from 'vitest';
import {
  PHASE_3_SAMPLE_PASSAGES,
  PHASE_3_SAMPLE_QUESTIONS,
} from '../data/phase3Questions';
import { ALL_SAMPLE_PASSAGES, ALL_SAMPLE_QUESTIONS } from '../db/seed';
import { buildQuestionContentKey } from '../lib/importQuestions';
import { PassageSchema, QuestionSchema } from '../schemas/question';

describe('Phase 3 sample passages and questions', () => {
  it('includes 2 cloze passages and 2 comprehension passages (4 total)', () => {
    expect(PHASE_3_SAMPLE_PASSAGES).toHaveLength(4);
    for (const p of PHASE_3_SAMPLE_PASSAGES) {
      expect(PassageSchema.safeParse(p).success, p.id).toBe(true);
    }

    const clozeIds = new Set(
      PHASE_3_SAMPLE_QUESTIONS.filter((q) => q.type === 'cloze').map((q) => q.passageId),
    );
    const compIds = new Set(
      PHASE_3_SAMPLE_QUESTIONS.filter((q) => q.type === 'comprehension').map(
        (q) => q.passageId,
      ),
    );
    expect(clozeIds.size).toBe(2);
    expect(compIds.size).toBe(2);
  });

  it('contains exactly 10 cloze, 10 comprehension, and 10 para_jumble questions', () => {
    expect(PHASE_3_SAMPLE_QUESTIONS).toHaveLength(30);
    expect(PHASE_3_SAMPLE_QUESTIONS.filter((q) => q.type === 'cloze')).toHaveLength(10);
    expect(PHASE_3_SAMPLE_QUESTIONS.filter((q) => q.type === 'comprehension')).toHaveLength(10);
    expect(PHASE_3_SAMPLE_QUESTIONS.filter((q) => q.type === 'para_jumble')).toHaveLength(10);
  });

  it('validates every question has exactly one valid answer (0-3), distinct options, valid passage link, and unchecked metadata', () => {
    const passageById = new Map(ALL_SAMPLE_PASSAGES.map((p) => [p.id, p]));

    for (const q of PHASE_3_SAMPLE_QUESTIONS) {
      const parsed = QuestionSchema.safeParse(q);
      expect(parsed.success, `${q.id}: ${parsed.error?.message}`).toBe(true);
      expect(q.checked, q.id).toBe(false);
      expect(q.source, q.id).toBe('original-sample');
      expect([0, 1, 2, 3]).toContain(q.answer);
      expect(new Set(q.options.map((o) => o.trim().toLowerCase())).size, q.id).toBe(4);

      if (q.type === 'cloze' || q.type === 'comprehension') {
        expect(q.passageId, q.id).not.toBeNull();
        expect(passageById.has(q.passageId!), `${q.id} -> ${q.passageId}`).toBe(true);
      } else {
        expect(q.passageId, q.id).toBeNull();
      }
    }
  });

  it('matches every cloze blank marker (1)..(5) inside its linked passage text', () => {
    const passageById = new Map(PHASE_3_SAMPLE_PASSAGES.map((p) => [p.id, p]));

    for (const p of PHASE_3_SAMPLE_PASSAGES.filter((x) => x.id.startsWith('cloze-'))) {
      const linked = PHASE_3_SAMPLE_QUESTIONS.filter((q) => q.passageId === p.id);
      expect(linked).toHaveLength(5);
      for (let blank = 1; blank <= 5; blank += 1) {
        expect(p.text, `${p.id} missing blank (${blank})`).toContain(`(${blank}) _____`);
      }
      expect(passageById.has(p.id)).toBe(true);
    }
  });

  it('keeps unique IDs and content across the full sample bank', () => {
    expect(ALL_SAMPLE_QUESTIONS.length).toBeGreaterThanOrEqual(110);
    const ids = new Set<string>();
    const keys = new Set<string>();

    for (const q of ALL_SAMPLE_QUESTIONS) {
      expect(ids.has(q.id), `Duplicate id: ${q.id}`).toBe(false);
      ids.add(q.id);
      const key = buildQuestionContentKey(q);
      expect(keys.has(key), `Duplicate content: ${q.id}`).toBe(false);
      keys.add(key);
    }
  });
});
