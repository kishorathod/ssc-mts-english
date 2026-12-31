import { describe, expect, it } from 'vitest';
import { PHASE_1_SAMPLE_QUESTIONS } from '../data/phase1Questions';
import {
  PHASE_3_SAMPLE_PASSAGES,
  PHASE_3_SAMPLE_QUESTIONS,
} from '../data/phase3Questions';
import { buildPracticeSession } from '../lib/practice';
import { scoreSingleAnswer } from '../lib/scoring';

function makeDeterministicRng(values: number[]): () => number {
  let i = 0;
  return () => {
    const val = values[i % values.length];
    i += 1;
    return val;
  };
}

describe('buildPracticeSession', () => {
  it('filters to the chosen type and excludes open-reported IDs', () => {
    const session = buildPracticeSession({
      questions: PHASE_1_SAMPLE_QUESTIONS,
      openReportedIds: new Set(['syn-01', 'syn-02']),
      type: 'synonym',
      requestedCount: 10,
      rng: makeDeterministicRng([0.2, 0.7, 0.4]),
    });

    expect(session.availableCount).toBe(8);
    expect(session.items).toHaveLength(8);
    expect(session.items.every((item) => item.question.type === 'synonym')).toBe(true);
    expect(session.items.some((item) => item.question.id === 'syn-01')).toBe(false);
    expect(session.items.some((item) => item.question.id === 'syn-02')).toBe(false);
    expect(session.shortageNotice).toContain('8 questions available');
    expect(session.shortageNotice).toContain('requested 10');
  });

  it('starts with available count and emits shortage notice when 20 or 30 requested', () => {
    const session = buildPracticeSession({
      questions: PHASE_1_SAMPLE_QUESTIONS,
      openReportedIds: new Set(),
      type: 'antonym',
      requestedCount: 20,
      rng: makeDeterministicRng([0.5]),
    });

    expect(session.availableCount).toBe(10);
    expect(session.items).toHaveLength(10);
    expect(session.shortageNotice).toBe(
      'Only 10 questions available (you requested 20). Starting with 10.',
    );
  });

  it('handles 0 available questions cleanly', () => {
    const allSynIds = PHASE_1_SAMPLE_QUESTIONS.filter((q) => q.type === 'synonym').map(
      (q) => q.id,
    );
    const session = buildPracticeSession({
      questions: PHASE_1_SAMPLE_QUESTIONS,
      openReportedIds: new Set(allSynIds),
      type: 'synonym',
      requestedCount: 10,
    });

    expect(session.availableCount).toBe(0);
    expect(session.items).toHaveLength(0);
    expect(session.shortageNotice).toContain('No unflagged questions');
  });

  it('keeps spot_error options unshuffled and scores shuffled questions correctly', () => {
    const spotSession = buildPracticeSession({
      questions: PHASE_1_SAMPLE_QUESTIONS,
      openReportedIds: new Set(),
      type: 'spot_error',
      requestedCount: 10,
      rng: makeDeterministicRng([0.1, 0.3, 0.8]),
    });

    for (const item of spotSession.items) {
      expect(item.shuffled.options).toEqual(item.question.options);
      expect(item.shuffled.optionOrder).toEqual([0, 1, 2, 3]);
      expect(scoreSingleAnswer(item.shuffled.answer, item.shuffled.answer)).toBe(3);
    }

    const siSession = buildPracticeSession({
      questions: PHASE_1_SAMPLE_QUESTIONS,
      openReportedIds: new Set(),
      type: 'sentence_improvement',
      requestedCount: 10,
      rng: makeDeterministicRng([0.0, 0.9, 0.2]),
    });

    for (const item of siSession.items) {
      expect(item.shuffled.options[3]).toBe('No improvement');
      expect(item.shuffled.options[item.shuffled.answer]).toBe(
        item.question.options[item.question.answer],
      );
      expect(scoreSingleAnswer(item.shuffled.answer, item.shuffled.answer)).toBe(3);
      const wrongIdx = (item.shuffled.answer + 1) % 4;
      expect(scoreSingleAnswer(wrongIdx, item.shuffled.answer)).toBe(-1);
    }
  });

  it('keeps passage questions grouped together in order and supports single-passage filter', () => {
    const session = buildPracticeSession({
      questions: PHASE_3_SAMPLE_QUESTIONS,
      passages: PHASE_3_SAMPLE_PASSAGES,
      openReportedIds: new Set(),
      type: 'cloze',
      requestedCount: 10,
      rng: makeDeterministicRng([0.3, 0.8, 0.1]),
    });

    expect(session.items).toHaveLength(10);
    // First 5 items must belong to one passage, next 5 to the other
    const firstPassageId = session.items[0].question.passageId;
    const secondPassageId = session.items[5].question.passageId;
    expect(firstPassageId).not.toBe(secondPassageId);
    expect(session.items.slice(0, 5).every((i) => i.question.passageId === firstPassageId)).toBe(
      true,
    );
    expect(session.items.slice(5, 10).every((i) => i.question.passageId === secondPassageId)).toBe(
      true,
    );
    expect(session.items[0].passage?.id).toBe(firstPassageId);

    const single = buildPracticeSession({
      questions: PHASE_3_SAMPLE_QUESTIONS,
      passages: PHASE_3_SAMPLE_PASSAGES,
      openReportedIds: new Set(),
      type: 'comprehension',
      requestedCount: 10,
      passageIdFilter: 'comp-p1',
      rng: makeDeterministicRng([0.5]),
    });
    expect(single.items).toHaveLength(5);
    expect(single.shortageNotice).toBeNull();
    expect(single.items.every((i) => i.question.passageId === 'comp-p1')).toBe(true);
  });
});
