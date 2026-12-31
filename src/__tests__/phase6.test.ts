import { describe, expect, it } from 'vitest';
import {
  GRAMMAR_LESSONS,
  findMissingLessonRules,
  getLessonByRule,
} from '../data/lessons';
import {
  PHASE_6_QUESTION_TYPES,
  PHASE_6_SAMPLE_QUESTIONS,
} from '../data/phase6Questions';
import { ALL_SAMPLE_QUESTIONS } from '../db/seed';
import { buildQuestionContentKey } from '../lib/importQuestions';
import { QUESTION_TYPES, QuestionSchema } from '../schemas/question';

describe('Phase 6 questions & grammar lessons', () => {
  it('contains exactly 10 active_passive and 10 direct_indirect unchecked original sample questions', () => {
    expect(PHASE_6_SAMPLE_QUESTIONS).toHaveLength(20);
    for (const type of PHASE_6_QUESTION_TYPES) {
      expect(PHASE_6_SAMPLE_QUESTIONS.filter((q) => q.type === type)).toHaveLength(10);
    }

    for (const q of PHASE_6_SAMPLE_QUESTIONS) {
      const parsed = QuestionSchema.safeParse(q);
      expect(parsed.success, `${q.id}: ${parsed.error?.message}`).toBe(true);
      expect(q.checked, q.id).toBe(false);
      expect(q.source, q.id).toBe('original-sample');
      expect(q.passageId, q.id).toBeNull();
      expect(new Set(q.options.map((o) => o.trim().toLowerCase())).size, q.id).toBe(4);
    }
  });

  it('covers all 13 canonical SSC MTS question types with 130 unique questions', () => {
    expect(ALL_SAMPLE_QUESTIONS).toHaveLength(130);
    for (const type of QUESTION_TYPES) {
      expect(ALL_SAMPLE_QUESTIONS.filter((q) => q.type === type), type).toHaveLength(10);
    }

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

  it('provides a Markdown grammar lesson for EVERY rule tag used across all 130 sample questions', () => {
    const allRules = ALL_SAMPLE_QUESTIONS.map((q) => q.rule);
    expect(findMissingLessonRules(allRules)).toEqual([]);

    const lessonRules = new Set<string>();
    for (const lesson of GRAMMAR_LESSONS) {
      expect(lessonRules.has(lesson.rule), `Duplicate lesson rule: ${lesson.rule}`).toBe(false);
      lessonRules.add(lesson.rule);
      expect(lesson.markdown.trim().length, lesson.rule).toBeGreaterThan(40);
      expect(getLessonByRule(lesson.rule)?.title).toBe(lesson.title);
    }
  });

  it('detects missing rule tags cleanly when custom rules have no lesson', () => {
    expect(findMissingLessonRules(['tenses', 'unknown-rule-b', 'unknown-rule-a'])).toEqual([
      'unknown-rule-a',
      'unknown-rule-b',
    ]);
  });
});
