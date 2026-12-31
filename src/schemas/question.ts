import { z } from 'zod';

export const QUESTION_TYPES = [
  'spot_error',
  'fill_blank',
  'sentence_improvement',
  'synonym',
  'antonym',
  'one_word',
  'idiom',
  'spelling',
  'active_passive',
  'direct_indirect',
  'cloze',
  'comprehension',
  'para_jumble',
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export const PASSAGE_TYPES = ['cloze', 'comprehension'] as const;
export const VOCAB_TYPES = ['synonym', 'antonym', 'idiom', 'one_word'] as const;

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  spot_error: 'Spot the Error',
  fill_blank: 'Fill in the Blank',
  sentence_improvement: 'Sentence Improvement',
  synonym: 'Synonym',
  antonym: 'Antonym',
  one_word: 'One-Word Substitution',
  idiom: 'Idioms & Phrases',
  spelling: 'Spelling',
  active_passive: 'Active / Passive',
  direct_indirect: 'Direct / Indirect',
  cloze: 'Cloze Passage',
  comprehension: 'Reading Comprehension',
  para_jumble: 'Para Jumble',
};

export const QuestionTypeSchema = z.enum(QUESTION_TYPES);

export const AnswerIndexSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type AnswerIndex = z.infer<typeof AnswerIndexSchema>;

export const DifficultySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const QuestionSchema = z
  .object({
    id: z.string().trim().min(1, 'id is required'),
    type: QuestionTypeSchema,
    prompt: z.string().trim().min(1, 'prompt is required'),
    options: z.tuple([
      z.string().trim().min(1, 'option 1 is required'),
      z.string().trim().min(1, 'option 2 is required'),
      z.string().trim().min(1, 'option 3 is required'),
      z.string().trim().min(1, 'option 4 is required'),
    ]),
    answer: AnswerIndexSchema,
    explanation: z.string().trim().min(1, 'explanation is required'),
    rule: z.string().trim().min(1, 'rule is required'),
    passageId: z.string().trim().min(1).nullable(),
    difficulty: DifficultySchema,
    source: z.string().trim().min(1, 'source is required'),
    checked: z.boolean(),
  })
  .superRefine((q, ctx) => {
    const isPassage = (PASSAGE_TYPES as readonly string[]).includes(q.type);
    if (isPassage && q.passageId === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['passageId'],
        message: `${q.type} questions must link to a passageId`,
      });
    }
    if (!isPassage && q.passageId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['passageId'],
        message: `${q.type} questions must have passageId set to null`,
      });
    }
  });

export type Question = z.infer<typeof QuestionSchema>;

export const PassageSchema = z.object({
  id: z.string().trim().min(1, 'id is required'),
  title: z.string().trim().min(1, 'title is required'),
  text: z.string().trim().min(1, 'text is required'),
});

export type Passage = z.infer<typeof PassageSchema>;
