import { describe, expect, it } from 'vitest';
import {
  buildQuestionContentKey,
  validateCsvImport,
  validateJsonImport,
} from '../lib/importQuestions';
import type { Question } from '../schemas/question';

const EXISTING: Question[] = [
  {
    id: 'ex-1',
    type: 'synonym',
    prompt: 'Select the synonym of "Rapid".',
    options: ['Quick', 'Slow', 'Calm', 'Dull'],
    answer: 0,
    explanation: '"Rapid" means quick.',
    rule: 'vocab-synonym',
    passageId: null,
    difficulty: 1,
    source: 'original-sample',
    checked: false,
  },
  {
    id: 'ex-cloze-1',
    type: 'cloze',
    prompt: 'Choose the best word for blank (1).',
    options: ['the', 'a', 'an', 'no article'],
    answer: 0,
    explanation: 'Definite article required.',
    rule: 'articles',
    passageId: 'passage-1',
    difficulty: 1,
    source: 'original-sample',
    checked: false,
  },
];

describe('import validation & duplicate detection', () => {
  it('detects duplicates by id OR normalized (prompt + options + passageId)', () => {
    const payload = JSON.stringify([
      // Duplicate by ID (different prompt/options)
      {
        ...EXISTING[0],
        prompt: 'Completely different prompt',
        options: ['A', 'B', 'C', 'D'],
      },
      // Duplicate by normalized content (different ID, extra spaces + case)
      {
        ...EXISTING[0],
        id: 'new-id-dup-content',
        prompt: '  select   the synonym of "rapid". ',
        options: ['quick', ' SLOW ', 'calm', 'dull'],
      },
      // Valid new question
      {
        id: 'brand-new-1',
        type: 'antonym',
        prompt: 'Select the antonym of "Bright".',
        options: ['Dark', 'Shiny', 'Clear', 'Light'],
        answer: 0,
        explanation: '"Dark" is opposite of "Bright".',
        rule: 'vocab-antonym',
        passageId: null,
        difficulty: 1,
        source: 'user-import',
        checked: false,
      },
    ]);

    const res = validateJsonImport(payload, EXISTING);
    expect(res.errors).toHaveLength(0);
    expect(res.validQuestions.map((q) => q.id)).toEqual(['brand-new-1']);
    expect(res.duplicates).toEqual([
      { row: 1, id: 'ex-1', reason: 'id' },
      { row: 2, id: 'new-id-dup-content', reason: 'content' },
    ]);
  });

  it('does NOT treat same prompt with different options or different passageId as duplicate', () => {
    const payload = JSON.stringify([
      // Same prompt as EXISTING[0], DIFFERENT options -> MUST be accepted
      {
        ...EXISTING[0],
        id: 'same-prompt-diff-opts',
        options: ['Fast', 'Lazy', 'Quiet', 'Old'],
      },
      // Same prompt & options as EXISTING[1], DIFFERENT passageId -> MUST be accepted
      {
        ...EXISTING[1],
        id: 'same-prompt-diff-passage',
        passageId: 'passage-2',
      },
    ]);

    const res = validateJsonImport(payload, EXISTING, new Set(['passage-1', 'passage-2']));
    expect(res.errors).toHaveLength(0);
    expect(res.duplicates).toHaveLength(0);
    expect(res.validQuestions).toHaveLength(2);
    expect(buildQuestionContentKey(EXISTING[0])).not.toBe(
      buildQuestionContentKey(res.validQuestions[0]),
    );
    expect(buildQuestionContentKey(EXISTING[1])).not.toBe(
      buildQuestionContentKey(res.validQuestions[1]),
    );
  });

  it('catches duplicates inside the same import batch and reports invalid rows', () => {
    const payload = JSON.stringify([
      {
        id: 'batch-1',
        type: 'spelling',
        prompt: 'Choose the correct spelling:',
        options: ['Receive', 'Recieve', 'Receve', 'Receiv'],
        answer: 0,
        explanation: 'i before e except after c.',
        rule: 'spelling-rules',
        passageId: null,
        difficulty: 1,
        source: 'import',
        checked: false,
      },
      {
        id: 'batch-2',
        type: 'spelling',
        prompt: 'Choose the correct spelling:',
        options: ['receive', 'recieve', 'receve', 'receiv'],
        answer: 0,
        explanation: 'Duplicate in same batch.',
        rule: 'spelling-rules',
        passageId: null,
        difficulty: 1,
        source: 'import',
        checked: false,
      },
      {
        id: 'bad-row',
        type: 'cloze',
        prompt: 'Missing passageId',
        options: ['A', 'B', 'C', 'D'],
        answer: 0,
        explanation: 'Should fail validation.',
        rule: 'cloze',
        passageId: null,
        difficulty: 1,
        source: 'import',
        checked: false,
      },
    ]);

    const res = validateJsonImport(payload, []);
    expect(res.validQuestions).toHaveLength(1);
    expect(res.duplicates).toHaveLength(1);
    expect(res.duplicates[0].reason).toBe('content');
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].row).toBe(3);
  });

  it('parses valid CSV rows and flags duplicates and bad JSON', () => {
    const csv = [
      'id,type,prompt,option0,option1,option2,option3,answer,explanation,rule,passageId,difficulty,source,checked',
      'csv-1,one_word,"One who walks on foot:",Pedestrian,Driver,Pilot,Sailor,0,"Pedestrian walks on foot.",one-word-substitution,,1,csv-test,false',
      'ex-1,synonym,"Dup id",A,B,C,D,0,"Dup",vocab-synonym,,1,csv-test,true',
    ].join('\n');

    const res = validateCsvImport(csv, EXISTING);
    expect(res.errors).toHaveLength(0);
    expect(res.validQuestions).toHaveLength(1);
    expect(res.validQuestions[0].passageId).toBeNull();
    expect(res.validQuestions[0].answer).toBe(0);
    expect(res.validQuestions[0].checked).toBe(false);
    expect(res.duplicates).toEqual([{ row: 2, id: 'ex-1', reason: 'id' }]);

    const badJson = validateJsonImport('{not valid json', EXISTING);
    expect(badJson.validQuestions).toHaveLength(0);
    expect(badJson.errors).toHaveLength(1);
  });

  it('validates passage bundles, reuses existing passageIds, and rejects missing passageId references', () => {
    const bundle = JSON.stringify({
      passages: [
        { id: 'passage-1', title: 'Duplicate passage', text: 'Already exists.' },
        { id: 'passage-new', title: 'New Story', text: 'Once upon a time (1) _____.' },
      ],
      questions: [
        {
          id: 'clz-new-1',
          type: 'cloze',
          prompt: 'Choose the best word for blank (1):',
          options: ['there', 'their', 'they', 'them'],
          answer: 0,
          explanation: 'Introductory "there".',
          rule: 'determiners',
          passageId: 'passage-new',
          difficulty: 1,
          source: 'user-import',
          checked: false,
        },
        {
          id: 'clz-orphan',
          type: 'cloze',
          prompt: 'Orphan blank',
          options: ['a', 'an', 'the', 'none'],
          answer: 0,
          explanation: 'References unknown passage.',
          rule: 'articles',
          passageId: 'does-not-exist',
          difficulty: 1,
          source: 'user-import',
          checked: false,
        },
      ],
    });

    const res = validateJsonImport(bundle, EXISTING, new Set(['passage-1']));
    expect(res.validPassages.map((p) => p.id)).toEqual(['passage-new']);
    expect(res.duplicatePassageIds).toEqual(['passage-1']);
    expect(res.validQuestions.map((q) => q.id)).toEqual(['clz-new-1']);
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].reason).toContain('does-not-exist');
  });
});
