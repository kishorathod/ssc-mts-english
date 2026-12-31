import { db, type SscMtsDatabase } from './database';
import { PHASE_1_SAMPLE_QUESTIONS } from '../data/phase1Questions';

/**
 * Inserts Phase 1 sample questions atomically inside a Dexie rw transaction
 * without overwriting any existing records (so future user edits or
 * `checked: true` approvals are preserved, and concurrent StrictMode mounts
 * never race).
 */
export async function seedPhase1Questions(database: SscMtsDatabase = db): Promise<number> {
  return database.transaction('rw', database.questions, async () => {
    const existingKeys = new Set(await database.questions.toCollection().primaryKeys());
    const missing = PHASE_1_SAMPLE_QUESTIONS.filter((q) => !existingKeys.has(q.id));
    if (missing.length > 0) {
      await database.questions.bulkAdd(missing);
    }
    return missing.length;
  });
}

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
