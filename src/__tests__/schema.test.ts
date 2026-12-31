import { describe, expect, it } from 'vitest';
import { PassageSchema, QuestionSchema } from '../schemas/question';

describe('QuestionSchema & PassageSchema', () => {
  const validSingle = {
    id: 'q-1',
    type: 'synonym',
    prompt: 'Select the synonym of "Rapid".',
    options: ['Quick', 'Slow', 'Dull', 'Calm'],
    answer: 0,
    explanation: '"Rapid" means happening quickly.',
    rule: 'vocab-synonym',
    passageId: null,
    difficulty: 1,
    source: 'original-sample',
    checked: false,
  };

  it('accepts a valid single question', () => {
    expect(QuestionSchema.safeParse(validSingle).success).toBe(true);
  });

  it('rejects a cloze question missing passageId', () => {
    const res = QuestionSchema.safeParse({
      ...validSingle,
      type: 'cloze',
      passageId: null,
    });
    expect(res.success).toBe(false);
  });

  it('accepts a cloze question with a passageId', () => {
    const res = QuestionSchema.safeParse({
      ...validSingle,
      type: 'cloze',
      passageId: 'cloze-1',
    });
    expect(res.success).toBe(true);
  });

  it('rejects a non-passage question with a non-null passageId', () => {
    const res = QuestionSchema.safeParse({
      ...validSingle,
      passageId: 'cloze-1',
    });
    expect(res.success).toBe(false);
  });

  it('rejects invalid answer index or wrong option count', () => {
    expect(QuestionSchema.safeParse({ ...validSingle, answer: 4 }).success).toBe(false);
    expect(
      QuestionSchema.safeParse({ ...validSingle, options: ['A', 'B', 'C'] }).success,
    ).toBe(false);
  });

  it('validates PassageSchema', () => {
    expect(
      PassageSchema.safeParse({ id: 'p-1', title: 'Morning Walk', text: 'Sample text.' })
        .success,
    ).toBe(true);
    expect(PassageSchema.safeParse({ id: '', title: 'T', text: 'X' }).success).toBe(false);
  });
});
