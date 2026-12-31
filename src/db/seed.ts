import { db, type SscMtsDatabase } from './database';
import { PHASE_1_SAMPLE_QUESTIONS } from '../data/phase1Questions';
import { PHASE_2_SAMPLE_QUESTIONS } from '../data/phase2Questions';
import {
  PHASE_3_SAMPLE_PASSAGES,
  PHASE_3_SAMPLE_QUESTIONS,
} from '../data/phase3Questions';
import { PHASE_6_SAMPLE_QUESTIONS } from '../data/phase6Questions';
import type { Passage, Question } from '../schemas/question';

export const ALL_SAMPLE_PASSAGES: Passage[] = [...PHASE_3_SAMPLE_PASSAGES];

export const ALL_SAMPLE_QUESTIONS: Question[] = [
  ...PHASE_1_SAMPLE_QUESTIONS,
  ...PHASE_2_SAMPLE_QUESTIONS,
  ...PHASE_3_SAMPLE_QUESTIONS,
  ...PHASE_6_SAMPLE_QUESTIONS,
];

/**
 * Inserts missing sample passages and questions atomically inside a single
 * Dexie rw transaction without overwriting any existing records (preserving
 * all progress, user edits, and `checked: true` approvals, and remaining safe
 * under concurrent React StrictMode mounts).
 */
export async function seedSampleQuestions(database: SscMtsDatabase = db): Promise<number> {
  return database.transaction('rw', [database.passages, database.questions], async () => {
    const existingPassageKeys = new Set(await database.passages.toCollection().primaryKeys());
    const missingPassages = ALL_SAMPLE_PASSAGES.filter((p) => !existingPassageKeys.has(p.id));
    if (missingPassages.length > 0) {
      await database.passages.bulkAdd(missingPassages);
    }

    const existingQuestionKeys = new Set(await database.questions.toCollection().primaryKeys());
    const missingQuestions = ALL_SAMPLE_QUESTIONS.filter((q) => !existingQuestionKeys.has(q.id));
    if (missingQuestions.length > 0) {
      await database.questions.bulkAdd(missingQuestions);
    }

    return missingPassages.length + missingQuestions.length;
  });
}

/** Backwards-compatible alias kept for callers expecting the Phase 1 name. */
export const seedPhase1Questions = seedSampleQuestions;

export async function getOpenReportedQuestionIds(
  database: SscMtsDatabase = db,
): Promise<Set<string>> {
  const openReports = await database.reports.where('status').equals('open').toArray();
  return new Set(openReports.map((r) => r.questionId));
}

export async function createQuestionReport(
  questionId: string,
  note: string,
  database: SscMtsDatabase = db,
  nowMs: number = Date.now(),
): Promise<void> {
  const trimmedNote = note.trim() || 'Flagged during practice';
  const id = `rep-${questionId}-${nowMs}-${Math.random().toString(36).slice(2, 7)}`;
  await database.reports.add({
    id,
    questionId,
    note: trimmedNote,
    status: 'open',
    createdAt: nowMs,
    resolvedAt: null,
  });
}
