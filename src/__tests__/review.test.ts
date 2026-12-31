import { describe, expect, it } from 'vitest';
import { PHASE_1_SAMPLE_QUESTIONS } from '../data/phase1Questions';
import { PHASE_2_SAMPLE_QUESTIONS } from '../data/phase2Questions';
import {
  PHASE_3_SAMPLE_PASSAGES,
  PHASE_3_SAMPLE_QUESTIONS,
} from '../data/phase3Questions';
import { parseBackupJson, BACKUP_VERSION } from '../lib/backup';
import {
  bucketReviewItems,
  computePracticeReviewUpdates,
  formatDueLabel,
  getStageLabel,
  isVocabType,
  transitionReviewItem,
} from '../lib/review';
import { MS_PER_DAY } from '../lib/schedule';

const T0 = Date.UTC(2026, 5, 1, 9, 0, 0);

describe('Phase 4 review queue helpers (controllable clock)', () => {
  const synonymQ = PHASE_1_SAMPLE_QUESTIONS.find((q) => q.type === 'synonym')!;
  const spotErrorQ = PHASE_1_SAMPLE_QUESTIONS.find((q) => q.type === 'spot_error')!;
  const idiomQ = PHASE_2_SAMPLE_QUESTIONS.find((q) => q.type === 'idiom')!;
  const oneWordQ = PHASE_2_SAMPLE_QUESTIONS.find((q) => q.type === 'one_word')!;
  const clozeQ = PHASE_3_SAMPLE_QUESTIONS.find((q) => q.type === 'cloze')!;

  it('recognizes exact vocab card types', () => {
    expect(isVocabType('synonym')).toBe(true);
    expect(isVocabType('antonym')).toBe(true);
    expect(isVocabType('idiom')).toBe(true);
    expect(isVocabType('one_word')).toBe(true);
    expect(isVocabType('spot_error')).toBe(false);
    expect(isVocabType('cloze')).toBe(false);
    expect(isVocabType('comprehension')).toBe(false);
    expect(isVocabType('para_jumble')).toBe(false);
  });

  it('NEVER adds skipped questions as mistakes or vocab cards', () => {
    const skippedVocab = computePracticeReviewUpdates({
      question: synonymQ,
      selected: null,
      isCorrect: false,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    expect(skippedVocab).toEqual([]);

    const skippedCloze = computePracticeReviewUpdates({
      question: clozeQ,
      selected: null,
      isCorrect: false,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    expect(skippedCloze).toEqual([]);
  });

  it('adds wrong answers (including passage questions) to Mistake Book and answered vocab items to Vocab Cards', () => {
    // Wrong cloze answer -> adds mistake only (not vocab)
    const clozeUpdates = computePracticeReviewUpdates({
      question: clozeQ,
      selected: 1,
      isCorrect: false,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    expect(clozeUpdates).toHaveLength(1);
    expect(clozeUpdates[0].kind).toBe('mistake');
    expect(clozeUpdates[0].questionId).toBe(clozeQ.id);
    expect(clozeUpdates[0].stage).toBe(0);
    expect(clozeUpdates[0].nextDueAt).toBe(T0 + 1 * MS_PER_DAY);

    // Correct synonym answer -> adds vocab card only (not mistake)
    const synUpdates = computePracticeReviewUpdates({
      question: synonymQ,
      selected: synonymQ.answer,
      isCorrect: true,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    expect(synUpdates).toHaveLength(1);
    expect(synUpdates[0].kind).toBe('vocab');
    expect(synUpdates[0].stage).toBe(0);
    expect(synUpdates[0].nextDueAt).toBe(T0 + 1 * MS_PER_DAY);

    // Wrong idiom answer -> adds BOTH mistake and vocab card
    const idiomUpdates = computePracticeReviewUpdates({
      question: idiomQ,
      selected: 2,
      isCorrect: false,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    expect(idiomUpdates.map((u) => u.kind).sort()).toEqual(['mistake', 'vocab']);

    // Correct non-vocab spot_error -> adds nothing
    const spotUpdates = computePracticeReviewUpdates({
      question: spotErrorQ,
      selected: spotErrorQ.answer,
      isCorrect: true,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    expect(spotUpdates).toEqual([]);
  });

  it('walks controllable clock through early guard, 1->3->7->15->mastered, and wrong reset', () => {
    let clock = T0;
    const [initial] = computePracticeReviewUpdates({
      question: oneWordQ,
      selected: oneWordQ.answer,
      isCorrect: true,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: clock,
    });
    let item = initial;
    expect(formatDueLabel(item, clock)).toBe('Due in 1d');
    expect(getStageLabel(item.stage, item.mastered)).toBe('Day 1');

    // Early correct (12 hours later, still before 24h due): MUST NOT advance
    clock = T0 + 12 * 3_600_000;
    const earlyRes = transitionReviewItem(item, true, clock);
    expect(earlyRes.outcome).toBe('held_early');
    expect(earlyRes.nextItem.stage).toBe(0);
    expect(earlyRes.nextItem.nextDueAt).toBe(initial.nextDueAt);
    item = earlyRes.nextItem;

    // Advance to exactly Day 1 due -> advances to stage 1 (Day 3)
    clock = T0 + 1 * MS_PER_DAY;
    expect(formatDueLabel(item, clock)).toBe('Due now');
    const step1 = transitionReviewItem(item, true, clock);
    expect(step1.outcome).toBe('advanced');
    expect(step1.nextItem.stage).toBe(1);
    expect(step1.nextItem.nextDueAt).toBe(clock + 3 * MS_PER_DAY);
    item = step1.nextItem;

    // Advance +3 days -> stage 2 (Day 7)
    clock += 3 * MS_PER_DAY;
    const step2 = transitionReviewItem(item, true, clock);
    expect(step2.nextItem.stage).toBe(2);
    expect(step2.nextItem.nextDueAt).toBe(clock + 7 * MS_PER_DAY);
    item = step2.nextItem;

    // Wrong answer early at +2 days -> ALWAYS resets to Day 1
    clock += 2 * MS_PER_DAY;
    const resetRes = transitionReviewItem(item, false, clock);
    expect(resetRes.outcome).toBe('reset');
    expect(resetRes.nextItem.stage).toBe(0);
    expect(resetRes.nextItem.nextDueAt).toBe(clock + 1 * MS_PER_DAY);
    expect(resetRes.nextItem.mastered).toBe(false);
    item = resetRes.nextItem;

    // Walk all the way from reset to mastered (1 -> 3 -> 7 -> 15)
    clock += 1 * MS_PER_DAY;
    item = transitionReviewItem(item, true, clock).nextItem;
    clock += 3 * MS_PER_DAY;
    item = transitionReviewItem(item, true, clock).nextItem;
    clock += 7 * MS_PER_DAY;
    item = transitionReviewItem(item, true, clock).nextItem;
    expect(item.stage).toBe(3);

    clock += 15 * MS_PER_DAY;
    const masteredRes = transitionReviewItem(item, true, clock);
    expect(masteredRes.outcome).toBe('mastered');
    expect(masteredRes.nextItem.mastered).toBe(true);
    expect(masteredRes.nextItem.nextDueAt).toBeNull();
    expect(formatDueLabel(masteredRes.nextItem, clock)).toBe('Mastered');
  });

  it('buckets review items, attaches passage data, and hides reported questions', () => {
    const [clozeMistake] = computePracticeReviewUpdates({
      question: clozeQ,
      selected: 2,
      isCorrect: false,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    const questionsById = new Map([[clozeQ.id, clozeQ]]);
    const passagesById = new Map(PHASE_3_SAMPLE_PASSAGES.map((p) => [p.id, p]));

    // Before due -> in upcoming with linked passage
    const beforeDue = bucketReviewItems({
      items: [clozeMistake],
      kind: 'mistake',
      questionsById,
      passagesById,
      openReportedIds: new Set(),
      nowMs: T0 + 1000,
    });
    expect(beforeDue.due).toHaveLength(0);
    expect(beforeDue.upcoming).toHaveLength(1);
    expect(beforeDue.upcoming[0].passage?.id).toBe(clozeQ.passageId);

    // At due date -> moves to due
    const atDue = bucketReviewItems({
      items: [clozeMistake],
      kind: 'mistake',
      questionsById,
      passagesById,
      openReportedIds: new Set(),
      nowMs: T0 + 1 * MS_PER_DAY,
    });
    expect(atDue.due).toHaveLength(1);
    expect(atDue.upcoming).toHaveLength(0);

    // When reported -> hidden completely from all buckets
    const reported = bucketReviewItems({
      items: [clozeMistake],
      kind: 'mistake',
      questionsById,
      passagesById,
      openReportedIds: new Set([clozeQ.id]),
      nowMs: T0 + 1 * MS_PER_DAY,
    });
    expect(reported.due).toHaveLength(0);
    expect(reported.upcoming).toHaveLength(0);
    expect(reported.mastered).toHaveLength(0);
    expect(reported.allActive).toHaveLength(0);
  });

  it('preserves full review schedule through backup JSON validation', () => {
    const [mistake] = computePracticeReviewUpdates({
      question: clozeQ,
      selected: 1,
      isCorrect: false,
      existingMistake: undefined,
      existingVocab: undefined,
      nowMs: T0,
    });
    const advanced = transitionReviewItem(mistake, true, T0 + MS_PER_DAY).nextItem;

    const payload = {
      version: BACKUP_VERSION,
      exportedAt: '2026-06-02T09:00:00.000Z',
      questions: [clozeQ],
      passages: PHASE_3_SAMPLE_PASSAGES.filter((p) => p.id === clozeQ.passageId),
      attempts: [],
      reviewItems: [advanced],
      mockTests: [],
      reports: [],
      settings: [],
    };

    const parsed = parseBackupJson(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.reviewItems[0]).toEqual(advanced);
    }
  });
});
