import { z } from 'zod';
import { db, type SscMtsDatabase } from '../db/database';
import {
  AnswerIndexSchema,
  PassageSchema,
  QuestionSchema,
  QuestionTypeSchema,
} from '../schemas/question';

export const BACKUP_VERSION = 2;

const AttemptRecordSchema = z.object({
  id: z.number().int().positive().optional(),
  questionId: z.string().min(1),
  type: QuestionTypeSchema,
  selected: AnswerIndexSchema.nullable(),
  isCorrect: z.boolean(),
  timeMs: z.number().finite().min(0),
  mode: z.enum(['practice', 'passage', 'mock', 'mistake', 'vocab']),
  mockId: z.string().optional(),
  answeredAt: z.number().finite(),
});

const ReviewStageSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

const ReviewItemRecordSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  kind: z.enum(['mistake', 'vocab']),
  stage: ReviewStageSchema,
  nextDueAt: z.number().finite().nullable(),
  lastReviewedAt: z.number().finite().nullable(),
  mastered: z.boolean(),
  createdAt: z.number().finite(),
});

const MockItemRecordSchema = z.object({
  questionId: z.string().min(1),
  selected: AnswerIndexSchema.nullable(),
  markedForReview: z.boolean(),
  timeMs: z.number().finite().min(0),
  optionOrder: z.tuple([
    z.number().int().min(0).max(3),
    z.number().int().min(0).max(3),
    z.number().int().min(0).max(3),
    z.number().int().min(0).max(3),
  ]),
});

const MockTestRecordSchema = z.object({
  id: z.string().min(1),
  paperId: z.string().min(1).optional(),
  startedAt: z.number().finite(),
  finishedAt: z.number().finite(),
  durationMinutes: z.number().positive(),
  score: z.number().int(),
  maxScore: z.number().int().min(0),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  skipped: z.number().int().min(0),
  items: z.array(MockItemRecordSchema),
});

const PaperRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  year: z.number().int().min(1990).max(2100),
  date: z.string().trim().min(1),
  shift: z.string().trim().min(1),
  questionIds: z.array(z.string().min(1)).length(25),
  verified: z.boolean(),
  verifiedAt: z.number().finite().nullable(),
  createdAt: z.number().finite(),
});

const ReportRecordSchema = z.object({
  id: z.string().min(1),
  questionId: z.string().min(1),
  note: z.string(),
  status: z.enum(['open', 'resolved']),
  createdAt: z.number().finite(),
  resolvedAt: z.number().finite().nullable(),
});

const SettingRecordSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
});

export const BackupPayloadSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.string().min(1),
  questions: z.array(QuestionSchema),
  passages: z.array(PassageSchema),
  attempts: z.array(AttemptRecordSchema),
  reviewItems: z.array(ReviewItemRecordSchema),
  mockTests: z.array(MockTestRecordSchema),
  papers: z.array(PaperRecordSchema).default([]),
  reports: z.array(ReportRecordSchema),
  settings: z.array(SettingRecordSchema),
});

export type BackupPayload = z.infer<typeof BackupPayloadSchema>;

export interface BackupCounts {
  questions: number;
  passages: number;
  attempts: number;
  reviewItems: number;
  mockTests: number;
  papers: number;
  reports: number;
  settings: number;
}

export function getBackupCounts(payload: BackupPayload): BackupCounts {
  return {
    questions: payload.questions.length,
    passages: payload.passages.length,
    attempts: payload.attempts.length,
    reviewItems: payload.reviewItems.length,
    mockTests: payload.mockTests.length,
    papers: payload.papers.length,
    reports: payload.reports.length,
    settings: payload.settings.length,
  };
}

export function parseBackupJson(
  jsonText: string,
): { ok: true; data: BackupPayload } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON file: ${err instanceof Error ? err.message : 'parse error'}`,
    };
  }

  const parsed = BackupPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    return { ok: false, error: `Backup validation failed: ${details}` };
  }

  // Ensure every passage-linked question references an existing passage in the backup.
  const passageIds = new Set(parsed.data.passages.map((p) => p.id));
  const missingRef = parsed.data.questions.find(
    (q) => q.passageId !== null && !passageIds.has(q.passageId),
  );
  if (missingRef) {
    return {
      ok: false,
      error: `Backup validation failed: question "${missingRef.id}" references missing passage "${missingRef.passageId}".`,
    };
  }

  // Ensure every paper questionId references an existing question in the backup.
  const questionIds = new Set(parsed.data.questions.map((q) => q.id));
  for (const paper of parsed.data.papers) {
    const missingQ = paper.questionIds.find((qId) => !questionIds.has(qId));
    if (missingQ) {
      return {
        ok: false,
        error: `Backup validation failed: paper "${paper.name}" references missing question "${missingQ}".`,
      };
    }
  }

  return { ok: true, data: parsed.data };
}

export async function exportDatabaseBackup(
  database: SscMtsDatabase = db,
  nowIso: string = new Date().toISOString(),
): Promise<BackupPayload> {
  const [questions, passages, attempts, reviewItems, mockTests, papers, reports, settings] =
    await Promise.all([
      database.questions.toArray(),
      database.passages.toArray(),
      database.attempts.toArray(),
      database.reviewItems.toArray(),
      database.mockTests.toArray(),
      database.papers.toArray(),
      database.reports.toArray(),
      database.settings.toArray(),
    ]);

  return {
    version: BACKUP_VERSION,
    exportedAt: nowIso,
    questions,
    passages,
    attempts,
    reviewItems,
    mockTests,
    papers,
    reports,
    settings,
  };
}

export async function restoreDatabaseBackup(
  payload: BackupPayload,
  database: SscMtsDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.questions,
      database.passages,
      database.attempts,
      database.reviewItems,
      database.mockTests,
      database.papers,
      database.reports,
      database.settings,
    ],
    async () => {
      await Promise.all([
        database.questions.clear(),
        database.passages.clear(),
        database.attempts.clear(),
        database.reviewItems.clear(),
        database.mockTests.clear(),
        database.papers.clear(),
        database.reports.clear(),
        database.settings.clear(),
      ]);

      if (payload.questions.length > 0) await database.questions.bulkAdd(payload.questions);
      if (payload.passages.length > 0) await database.passages.bulkAdd(payload.passages);
      if (payload.attempts.length > 0) await database.attempts.bulkAdd(payload.attempts);
      if (payload.reviewItems.length > 0) await database.reviewItems.bulkAdd(payload.reviewItems);
      if (payload.mockTests.length > 0) await database.mockTests.bulkAdd(payload.mockTests);
      if (payload.papers.length > 0) await database.papers.bulkAdd(payload.papers);
      if (payload.reports.length > 0) await database.reports.bulkAdd(payload.reports);
      if (payload.settings.length > 0) await database.settings.bulkAdd(payload.settings);
    },
  );
}
