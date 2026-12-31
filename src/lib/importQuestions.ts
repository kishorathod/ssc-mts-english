import Papa from 'papaparse';
import { z } from 'zod';
import {
  PassageSchema,
  QuestionSchema,
  type Passage,
  type Question,
} from '../schemas/question';

export interface ImportRowError {
  row: number;
  reason: string;
}

export interface DuplicateItem {
  row: number;
  id: string;
  reason: 'id' | 'content';
}

export interface ImportValidationResult {
  validQuestions: Question[];
  validPassages: Passage[];
  duplicatePassageIds: string[];
  duplicates: DuplicateItem[];
  errors: ImportRowError[];
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Canonical content fingerprint used for duplicate detection:
 * normalized `(prompt + options + passageId)`. Never uses `prompt` alone.
 */
export function buildQuestionContentKey(
  q: Pick<Question, 'prompt' | 'options' | 'passageId'>,
): string {
  return JSON.stringify([
    normalizeText(q.prompt),
    q.options.map(normalizeText),
    q.passageId === null ? null : normalizeText(q.passageId),
  ]);
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

function partitionQuestions(
  rawQuestions: unknown[],
  existingQuestions: readonly Question[],
  rawPassages: unknown[] = [],
  existingPassageIds: ReadonlySet<string> = new Set(),
): ImportValidationResult {
  const validPassages: Passage[] = [];
  const duplicatePassageIds: string[] = [];
  const errors: ImportRowError[] = [];
  const knownPassageIds = new Set(existingPassageIds);

  for (let i = 0; i < rawPassages.length; i += 1) {
    const parsed = PassageSchema.safeParse(rawPassages[i]);
    if (!parsed.success) {
      errors.push({ row: i + 1, reason: `Passage invalid: ${formatZodIssues(parsed.error)}` });
      continue;
    }
    if (knownPassageIds.has(parsed.data.id)) {
      duplicatePassageIds.push(parsed.data.id);
      continue;
    }
    knownPassageIds.add(parsed.data.id);
    validPassages.push(parsed.data);
  }

  const seenIds = new Set(existingQuestions.map((q) => q.id.trim()));
  const seenContentKeys = new Set(existingQuestions.map((q) => buildQuestionContentKey(q)));

  const validQuestions: Question[] = [];
  const duplicates: DuplicateItem[] = [];

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const rowNumber = i + 1;
    const parsed = QuestionSchema.safeParse(rawQuestions[i]);
    if (!parsed.success) {
      errors.push({ row: rowNumber, reason: formatZodIssues(parsed.error) });
      continue;
    }

    const q = parsed.data;
    if (q.passageId !== null && !knownPassageIds.has(q.passageId)) {
      errors.push({
        row: rowNumber,
        reason: `passageId "${q.passageId}" not found in existing passages or this import.`,
      });
      continue;
    }

    const contentKey = buildQuestionContentKey(q);

    if (seenIds.has(q.id)) {
      duplicates.push({ row: rowNumber, id: q.id, reason: 'id' });
      continue;
    }
    if (seenContentKeys.has(contentKey)) {
      duplicates.push({ row: rowNumber, id: q.id, reason: 'content' });
      continue;
    }

    seenIds.add(q.id);
    seenContentKeys.add(contentKey);
    validQuestions.push(q);
  }

  return { validQuestions, validPassages, duplicatePassageIds, duplicates, errors };
}

export function validateJsonImport(
  jsonText: string,
  existingQuestions: readonly Question[],
  existingPassageIds: ReadonlySet<string> = new Set(),
): ImportValidationResult {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonText);
  } catch (err) {
    return {
      validQuestions: [],
      validPassages: [],
      duplicatePassageIds: [],
      duplicates: [],
      errors: [
        {
          row: 0,
          reason: `Invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`,
        },
      ],
    };
  }

  if (Array.isArray(parsedJson)) {
    return partitionQuestions(parsedJson, existingQuestions, [], existingPassageIds);
  }

  if (
    parsedJson &&
    typeof parsedJson === 'object' &&
    'questions' in parsedJson &&
    Array.isArray((parsedJson as { questions: unknown }).questions)
  ) {
    const bundle = parsedJson as { questions: unknown[]; passages?: unknown };
    const passages = Array.isArray(bundle.passages) ? bundle.passages : [];
    return partitionQuestions(bundle.questions, existingQuestions, passages, existingPassageIds);
  }

  return {
    validQuestions: [],
    validPassages: [],
    duplicatePassageIds: [],
    duplicates: [],
    errors: [
      {
        row: 0,
        reason: 'Expected a JSON array of questions or an object with a "questions" array.',
      },
    ],
  };
}

function parseCsvBoolean(raw: string | undefined): boolean | string {
  if (raw === undefined || raw.trim() === '') return false;
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'true' || lowered === '1' || lowered === 'yes') return true;
  if (lowered === 'false' || lowered === '0' || lowered === 'no') return false;
  return raw;
}

function parseCsvInteger(raw: string | undefined): number | string {
  if (raw === undefined || raw.trim() === '') return raw ?? '';
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return trimmed;
  return Number.parseInt(trimmed, 10);
}

export function validateCsvImport(
  csvText: string,
  existingQuestions: readonly Question[],
  existingPassageIds: ReadonlySet<string> = new Set(),
): ImportValidationResult {
  const result = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
  });

  if (result.errors.length > 0 && result.data.length === 0) {
    return {
      validQuestions: [],
      validPassages: [],
      duplicatePassageIds: [],
      duplicates: [],
      errors: result.errors.map((e) => ({
        row: (e.row ?? 0) + 1,
        reason: `CSV parse error: ${e.message}`,
      })),
    };
  }

  const rawQuestions = result.data.map((row) => {
    const rawPassage = (row.passageId ?? '').trim();
    const rawSource = (row.source ?? '').trim();

    return {
      id: (row.id ?? '').trim(),
      type: (row.type ?? '').trim(),
      prompt: (row.prompt ?? '').trim(),
      options: [
        (row.option0 ?? '').trim(),
        (row.option1 ?? '').trim(),
        (row.option2 ?? '').trim(),
        (row.option3 ?? '').trim(),
      ],
      answer: parseCsvInteger(row.answer),
      explanation: (row.explanation ?? '').trim(),
      rule: (row.rule ?? '').trim(),
      passageId: rawPassage === '' || rawPassage.toLowerCase() === 'null' ? null : rawPassage,
      difficulty: parseCsvInteger(row.difficulty),
      source: rawSource === '' ? 'csv-import' : rawSource,
      checked: parseCsvBoolean(row.checked),
    };
  });

  const partitioned = partitionQuestions(
    rawQuestions,
    existingQuestions,
    [],
    existingPassageIds,
  );

  if (result.errors.length > 0) {
    for (const err of result.errors) {
      partitioned.errors.push({
        row: (err.row ?? 0) + 1,
        reason: `CSV warning: ${err.message}`,
      });
    }
  }

  return partitioned;
}
