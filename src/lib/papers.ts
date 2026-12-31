import { getLessonByRule } from '../data/lessons';
import type { MockTestRecord, PaperRecord } from '../db/database';
import {
  PASSAGE_TYPES,
  PassageSchema,
  QUESTION_TYPES,
  QuestionSchema,
  type Passage,
  type Question,
  type QuestionType,
} from '../schemas/question';
import { buildQuestionContentKey } from './importQuestions';
import type { ActiveMockItem, ActiveMockSession } from './mock';

export const PAPER_QUESTION_COUNT = 25;
export const ACTIVE_PAPER_SETTINGS_KEY = 'active-paper-session';

const ORIGINAL_OPTION_ORDER: [number, number, number, number] = [0, 1, 2, 3];

export interface PaperMetadataInput {
  id?: string;
  name: string;
  year: number;
  date: string;
  shift: string;
}

export interface PaperValidationIssue {
  /** 1-based question number, or 0 for paper-level errors */
  questionNumber: number;
  kind: 'paper' | 'duplicate_paper' | 'unknown_type' | 'invalid_question' | 'invalid_passage';
  rawType?: string;
  message: string;
}

export interface PaperValidationWarning {
  questionNumber: number;
  kind: 'missing_lesson' | 'repeated_question' | 'id_renamed';
  message: string;
}

export interface PaperImportValidationResult {
  ok: boolean;
  paper: PaperRecord | null;
  newPassages: Passage[];
  newQuestions: Question[];
  reusedPassageIds: string[];
  reusedQuestionIds: string[];
  issues: PaperValidationIssue[];
  warnings: PaperValidationWarning[];
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function slugifyPaperPart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Canonical fingerprint for duplicate paper detection:
 * normalized `(name, year, date, shift)`.
 */
export function buildPaperIdentityKey(meta: Pick<PaperRecord, 'name' | 'year' | 'date' | 'shift'>): string {
  return JSON.stringify([
    normalize(meta.name),
    meta.year,
    normalize(meta.date),
    normalize(meta.shift),
  ]);
}

export function generatePaperId(meta: Pick<PaperRecord, 'name' | 'year' | 'date' | 'shift'>): string {
  const parts = [
    'paper',
    String(meta.year),
    slugifyPaperPart(meta.date),
    slugifyPaperPart(meta.shift),
    slugifyPaperPart(meta.name).slice(0, 24),
  ].filter(Boolean);
  return parts.join('-');
}

function isKnownQuestionType(value: unknown): value is QuestionType {
  return typeof value === 'string' && (QUESTION_TYPES as readonly string[]).includes(value);
}

/**
 * Exact content + answer key used to decide whether a repeated question from
 * another paper can safely link to the existing canonical question record
 * without overwriting anything.
 */
function buildExactQuestionKey(q: Pick<Question, 'prompt' | 'options' | 'passageId' | 'answer'>): string {
  return `${buildQuestionContentKey(q)}::${q.answer}`;
}

/**
 * Validates importing ONE Previous Year Paper (with exactly 25 questions in
 * original order, original option order).
 *
 * Guarantees:
 * - Rejects duplicate papers (same `id` OR same normalized `name + year + date + shift`).
 * - Questions repeated across papers are NEVER dropped: they link to the existing
 *   question ID when identical, or receive a unique paper-scoped ID if an `id` collides
 *   with different content/answer.
 * - Unknown question types and missing lesson tags are explicitly reported — never
 *   silently dropped.
 */
export function validatePaperImport(params: {
  jsonText: string;
  metaOverride?: Partial<PaperMetadataInput>;
  typeOverrides?: Readonly<Record<number, QuestionType>>;
  existingPapers: readonly PaperRecord[];
  existingQuestions: readonly Question[];
  existingPassageIds: ReadonlySet<string>;
  nowMs?: number;
}): PaperImportValidationResult {
  const {
    jsonText,
    metaOverride,
    typeOverrides = {},
    existingPapers,
    existingQuestions,
    existingPassageIds,
    nowMs = Date.now(),
  } = params;

  const issues: PaperValidationIssue[] = [];
  const warnings: PaperValidationWarning[] = [];

  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      paper: null,
      newPassages: [],
      newQuestions: [],
      reusedPassageIds: [],
      reusedQuestionIds: [],
      issues: [
        {
          questionNumber: 0,
          kind: 'paper',
          message: `Invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`,
        },
      ],
      warnings: [],
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      paper: null,
      newPassages: [],
      newQuestions: [],
      reusedPassageIds: [],
      reusedQuestionIds: [],
      issues: [
        {
          questionNumber: 0,
          kind: 'paper',
          message:
            'Expected a JSON object with paper metadata (name, year, date, shift) and a "questions" array of 25 items.',
        },
      ],
      warnings: [],
    };
  }

  const obj = raw as Record<string, unknown>;
  const name = String(metaOverride?.name ?? obj.name ?? '').trim();
  const rawYear = metaOverride?.year ?? obj.year;
  const year = typeof rawYear === 'number' ? rawYear : Number.parseInt(String(rawYear ?? ''), 10);
  const date = String(metaOverride?.date ?? obj.date ?? '').trim();
  const shift = String(metaOverride?.shift ?? obj.shift ?? '').trim();

  if (!name) issues.push({ questionNumber: 0, kind: 'paper', message: 'Paper name is required.' });
  if (!Number.isInteger(year) || year < 1990 || year > 2100) {
    issues.push({
      questionNumber: 0,
      kind: 'paper',
      message: 'Valid exam year (1990–2100) is required.',
    });
  }
  if (!date) issues.push({ questionNumber: 0, kind: 'paper', message: 'Exam date is required.' });
  if (!shift) issues.push({ questionNumber: 0, kind: 'paper', message: 'Exam shift is required.' });

  const paperIdRaw = String(metaOverride?.id ?? obj.id ?? '').trim();
  const paperId =
    paperIdRaw ||
    (name && Number.isInteger(year) && date && shift
      ? generatePaperId({ name, year, date, shift })
      : '');

  // Check duplicate paper by id OR normalized (name, year, date, shift)
  if (paperId) {
    const dupById = existingPapers.find((p) => p.id === paperId);
    if (dupById) {
      issues.push({
        questionNumber: 0,
        kind: 'duplicate_paper',
        message: `This paper is already imported (matching id "${dupById.id}").`,
      });
    } else if (name && Number.isInteger(year) && date && shift) {
      const targetKey = buildPaperIdentityKey({ name, year, date, shift });
      const dupByMeta = existingPapers.find((p) => buildPaperIdentityKey(p) === targetKey);
      if (dupByMeta) {
        issues.push({
          questionNumber: 0,
          kind: 'duplicate_paper',
          message: `This paper is already imported ("${dupByMeta.name}", ${dupByMeta.year}, ${dupByMeta.date}, ${dupByMeta.shift}).`,
        });
      }
    }
  }

  // Validate passages
  const rawPassages = Array.isArray(obj.passages) ? obj.passages : [];
  const knownPassageIds = new Set(existingPassageIds);
  const newPassages: Passage[] = [];
  const reusedPassageIds: string[] = [];

  for (let i = 0; i < rawPassages.length; i += 1) {
    const parsed = PassageSchema.safeParse(rawPassages[i]);
    if (!parsed.success) {
      issues.push({
        questionNumber: 0,
        kind: 'invalid_passage',
        message: `Passage ${i + 1}: ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`,
      });
      continue;
    }
    if (knownPassageIds.has(parsed.data.id)) {
      reusedPassageIds.push(parsed.data.id);
    } else {
      knownPassageIds.add(parsed.data.id);
      newPassages.push(parsed.data);
    }
  }

  const rawQuestions = Array.isArray(obj.questions) ? obj.questions : null;
  if (!rawQuestions) {
    issues.push({
      questionNumber: 0,
      kind: 'paper',
      message: 'A "questions" array of exactly 25 questions is required.',
    });
    return {
      ok: false,
      paper: null,
      newPassages,
      newQuestions: [],
      reusedPassageIds,
      reusedQuestionIds: [],
      issues,
      warnings,
    };
  }

  if (rawQuestions.length !== PAPER_QUESTION_COUNT) {
    issues.push({
      questionNumber: 0,
      kind: 'paper',
      message: `A paper must contain exactly ${PAPER_QUESTION_COUNT} questions (found ${rawQuestions.length}).`,
    });
  }

  // Index existing questions for safe cross-paper reuse & collision avoidance
  const existingById = new Map(existingQuestions.map((q) => [q.id, q]));
  const existingIdByExactKey = new Map<string, string>();
  for (const q of existingQuestions) {
    existingIdByExactKey.set(buildExactQuestionKey(q), q.id);
  }

  const usedIds = new Set(existingById.keys());
  const sessionExactKeyToId = new Map<string, string>(existingIdByExactKey);

  const orderedQuestionIds: string[] = [];
  const newQuestions: Question[] = [];
  const reusedQuestionIds: string[] = [];
  const defaultSource =
    name && Number.isInteger(year) && date && shift
      ? `${name} (${year} · ${date} · ${shift})`
      : 'user-paper-import';

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const qNum = i + 1;
    const rawItem = rawQuestions[i];

    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      issues.push({
        questionNumber: qNum,
        kind: 'invalid_question',
        message: `Q${qNum}: Must be a question object.`,
      });
      continue;
    }

    const itemObj = rawItem as Record<string, unknown>;
    const rawType = itemObj.type;
    const overrideType = typeOverrides[qNum];
    const effectiveType = overrideType ?? rawType;

    if (!isKnownQuestionType(effectiveType)) {
      issues.push({
        questionNumber: qNum,
        kind: 'unknown_type',
        rawType: typeof rawType === 'string' ? rawType : String(rawType ?? '(missing)'),
        message: `Q${qNum}: Unknown question type "${String(rawType ?? '')}". Select a valid type below or update your file — question will not be dropped.`,
      });
      continue;
    }

    const rawId = typeof itemObj.id === 'string' && itemObj.id.trim()
      ? itemObj.id.trim()
      : `${paperId || 'paper'}-q${String(qNum).padStart(2, '0')}`;
    const rawRule = typeof itemObj.rule === 'string' && itemObj.rule.trim()
      ? itemObj.rule.trim()
      : 'untagged';
    const rawPassageId =
      itemObj.passageId === null || itemObj.passageId === undefined || itemObj.passageId === ''
        ? null
        : String(itemObj.passageId).trim();

    const candidate = {
      id: rawId,
      type: effectiveType,
      prompt: itemObj.prompt,
      options: itemObj.options,
      answer: itemObj.answer,
      explanation: itemObj.explanation,
      rule: rawRule,
      passageId: rawPassageId,
      difficulty: itemObj.difficulty ?? 2,
      source:
        typeof itemObj.source === 'string' && itemObj.source.trim()
          ? itemObj.source.trim()
          : defaultSource,
      // Always start unverified until user checks the whole paper against its answer key.
      checked: false,
    };

    const parsed = QuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      const msg = parsed.error.issues
        .map((x) => `${x.path.join('.') || 'question'}: ${x.message}`)
        .join('; ');
      issues.push({
        questionNumber: qNum,
        kind: 'invalid_question',
        message: `Q${qNum}: ${msg}`,
      });
      continue;
    }

    const q = parsed.data;
    const isPassage = (PASSAGE_TYPES as readonly string[]).includes(q.type);
    if (isPassage && q.passageId !== null && !knownPassageIds.has(q.passageId)) {
      issues.push({
        questionNumber: qNum,
        kind: 'invalid_question',
        message: `Q${qNum}: passageId "${q.passageId}" not found in existing passages or this paper.`,
      });
      continue;
    }

    if (!getLessonByRule(q.rule)) {
      warnings.push({
        questionNumber: qNum,
        kind: 'missing_lesson',
        message: `Q${qNum}: No lesson exists for rule tag "${q.rule}". Question is kept and marked clearly.`,
      });
    }

    // Check if an identical question already exists (cross-paper repeat).
    const exactKey = buildExactQuestionKey(q);
    const matchingExistingId = sessionExactKeyToId.get(exactKey);
    if (matchingExistingId) {
      orderedQuestionIds.push(matchingExistingId);
      reusedQuestionIds.push(matchingExistingId);
      warnings.push({
        questionNumber: qNum,
        kind: 'repeated_question',
        message: `Q${qNum}: Repeated question already in bank (linked to "${matchingExistingId}" so it appears in this paper too).`,
      });
      continue;
    }

    // Avoid overwriting an existing question if ID collides with different content/answer.
    let finalId = q.id;
    if (usedIds.has(finalId)) {
      const base = `${paperId || 'paper'}__${q.id}`;
      finalId = base;
      let counter = 2;
      while (usedIds.has(finalId)) {
        finalId = `${base}-${counter}`;
        counter += 1;
      }
      warnings.push({
        questionNumber: qNum,
        kind: 'id_renamed',
        message: `Q${qNum}: ID "${q.id}" collided with a different existing question — stored as "${finalId}".`,
      });
    }

    const finalQuestion: Question = { ...q, id: finalId };
    usedIds.add(finalId);
    sessionExactKeyToId.set(exactKey, finalId);
    newQuestions.push(finalQuestion);
    orderedQuestionIds.push(finalId);
  }

  const ok = issues.length === 0 && orderedQuestionIds.length === PAPER_QUESTION_COUNT;
  const paper: PaperRecord | null = ok
    ? {
        id: paperId,
        name,
        year,
        date,
        shift,
        questionIds: orderedQuestionIds,
        verified: false,
        verifiedAt: null,
        createdAt: nowMs,
      }
    : null;

  return {
    ok,
    paper,
    newPassages,
    newQuestions,
    reusedPassageIds,
    reusedQuestionIds,
    issues,
    warnings,
  };
}

/**
 * Creates a timed mock session for a Previous Year Paper preserving:
 * - Exact original question order (0..24)
 * - Exact original option order ([0, 1, 2, 3] — NO shuffling)
 */
export function createActivePaperSession(params: {
  paper: PaperRecord;
  durationMinutes: number;
  nowMs: number;
  id?: string;
}): ActiveMockSession {
  const {
    paper,
    durationMinutes,
    nowMs,
    id = `pmock-${paper.id}-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
  } = params;

  const items: ActiveMockItem[] = paper.questionIds.map((questionId) => ({
    questionId,
    selected: null,
    markedForReview: false,
    timeMs: 0,
    optionOrder: [...ORIGINAL_OPTION_ORDER] as [number, number, number, number],
  }));

  return {
    id,
    startedAt: nowMs,
    endsAt: nowMs + durationMinutes * 60_000,
    durationMinutes,
    currentIndex: 0,
    items,
  };
}

export interface PaperStats {
  attempts: number;
  bestScore: number | null;
  maxScore: number;
  latestAttempt: MockTestRecord | null;
}

export function computePaperStats(
  paperId: string,
  mockTests: readonly MockTestRecord[],
): PaperStats {
  const matching = mockTests
    .filter((m) => m.paperId === paperId)
    .sort((a, b) => b.finishedAt - a.finishedAt);

  if (matching.length === 0) {
    return {
      attempts: 0,
      bestScore: null,
      maxScore: PAPER_QUESTION_COUNT * 3,
      latestAttempt: null,
    };
  }

  const best = matching.reduce((max, cur) => (cur.score > max ? cur.score : max), matching[0].score);
  return {
    attempts: matching.length,
    bestScore: best,
    maxScore: matching[0].maxScore,
    latestAttempt: matching[0],
  };
}
