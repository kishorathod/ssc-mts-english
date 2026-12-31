import { z } from 'zod';
import {
  db,
  type MockTestRecord,
  type PaperRecord,
  type SscMtsDatabase,
} from './database';
import { ActiveMockSessionSchema, scoreMockItems, type ActiveMockSession } from '../lib/mock';
import { ACTIVE_PAPER_SETTINGS_KEY } from '../lib/papers';
import { computePracticeReviewUpdates, makeReviewItemId } from '../lib/review';
import type { Passage, Question } from '../schemas/question';

const ActivePaperEnvelopeSchema = z.object({
  paperId: z.string().min(1),
  session: ActiveMockSessionSchema,
});

export interface ActivePaperEnvelope {
  paperId: string;
  session: ActiveMockSession;
}

export async function loadActivePaperSession(
  database: SscMtsDatabase = db,
): Promise<ActivePaperEnvelope | null> {
  const rec = await database.settings.get(ACTIVE_PAPER_SETTINGS_KEY);
  if (!rec?.value) return null;
  try {
    const parsed = ActivePaperEnvelopeSchema.safeParse(JSON.parse(rec.value));
    if (!parsed.success || parsed.data.session.items.length === 0) return null;
    return parsed.data as ActivePaperEnvelope;
  } catch {
    return null;
  }
}

export async function saveActivePaperSession(
  envelope: ActivePaperEnvelope,
  database: SscMtsDatabase = db,
): Promise<void> {
  await database.settings.put({
    key: ACTIVE_PAPER_SETTINGS_KEY,
    value: JSON.stringify(envelope),
  });
}

export async function clearActivePaperSession(
  database: SscMtsDatabase = db,
): Promise<void> {
  await database.settings.delete(ACTIVE_PAPER_SETTINGS_KEY);
}

/**
 * Atomically saves a validated paper along with any new passages and questions.
 */
export async function importPaperToDb(params: {
  paper: PaperRecord;
  newPassages: readonly Passage[];
  newQuestions: readonly Question[];
  database?: SscMtsDatabase;
}): Promise<void> {
  const { paper, newPassages, newQuestions, database = db } = params;
  await database.transaction(
    'rw',
    [database.papers, database.passages, database.questions],
    async () => {
      const existing = await database.papers.get(paper.id);
      if (existing) {
        throw new Error(`Paper "${paper.id}" is already imported.`);
      }
      if (newPassages.length > 0) {
        await database.passages.bulkAdd([...newPassages]);
      }
      if (newQuestions.length > 0) {
        await database.questions.bulkAdd([...newQuestions]);
      }
      await database.papers.add(paper);
    },
  );
}

/**
 * Marks a whole paper verified against its official answer key and marks all
 * 25 linked questions `checked: true` atomically.
 */
export async function verifyWholePaper(
  paperId: string,
  database: SscMtsDatabase = db,
  nowMs: number = Date.now(),
): Promise<PaperRecord> {
  return database.transaction('rw', [database.papers, database.questions], async () => {
    const paper = await database.papers.get(paperId);
    if (!paper) throw new Error(`Paper "${paperId}" not found.`);

    const updatedPaper: PaperRecord = {
      ...paper,
      verified: true,
      verifiedAt: nowMs,
    };
    await database.papers.put(updatedPaper);

    const uniqueIds = Array.from(new Set(paper.questionIds));
    for (const qId of uniqueIds) {
      await database.questions.update(qId, { checked: true });
    }
    return updatedPaper;
  });
}

/**
 * Atomically and idempotently finalizes a timed Previous Year Paper attempt.
 * Wrong answers go to Mistake Book, skipped questions are ignored, and
 * answered vocabulary questions create Vocab Cards.
 */
export async function finalizePaperMock(params: {
  paperId: string;
  session: ActiveMockSession;
  nowMs?: number;
  database?: SscMtsDatabase;
}): Promise<{ record: MockTestRecord; alreadySubmitted: boolean }> {
  const { paperId, session, nowMs = Date.now(), database = db } = params;

  return database.transaction(
    'rw',
    [database.mockTests, database.questions, database.attempts, database.reviewItems, database.settings],
    async () => {
      const existing = await database.mockTests.get(session.id);
      if (existing) {
        await database.settings.delete(ACTIVE_PAPER_SETTINGS_KEY);
        return { record: existing, alreadySubmitted: true };
      }

      const questionIds = session.items.map((i) => i.questionId);
      const loaded = await database.questions.bulkGet(questionIds);
      const questionsById = new Map(
        loaded.filter((q): q is Question => q !== undefined).map((q) => [q.id, q]),
      );

      const summary = scoreMockItems(session.items, questionsById);
      const finishedAt = Math.min(nowMs, session.endsAt);
      const record: MockTestRecord = {
        id: session.id,
        paperId,
        startedAt: session.startedAt,
        finishedAt,
        durationMinutes: session.durationMinutes,
        score: summary.score,
        maxScore: summary.maxPossible,
        correct: summary.correct,
        wrong: summary.wrong,
        skipped: summary.skipped,
        items: session.items.map((item) => ({ ...item })),
      };

      await database.mockTests.add(record);

      for (const item of session.items) {
        const question = questionsById.get(item.questionId);
        if (!question) continue;
        const isCorrect = item.selected !== null && item.selected === question.answer;

        await database.attempts.add({
          questionId: question.id,
          type: question.type,
          selected: item.selected,
          isCorrect,
          timeMs: Math.max(0, item.timeMs),
          mode: 'mock',
          mockId: session.id,
          answeredAt: finishedAt,
        });

        if (item.selected === null) continue;

        const mistakeId = makeReviewItemId('mistake', question.id);
        const vocabId = makeReviewItemId('vocab', question.id);
        const [existingMistake, existingVocab] = await Promise.all([
          database.reviewItems.get(mistakeId),
          database.reviewItems.get(vocabId),
        ]);

        const updates = computePracticeReviewUpdates({
          question,
          selected: item.selected,
          isCorrect,
          existingMistake,
          existingVocab,
          nowMs: finishedAt,
        });

        if (updates.length > 0) {
          await database.reviewItems.bulkPut(updates);
        }
      }

      await database.settings.delete(ACTIVE_PAPER_SETTINGS_KEY);
      return { record, alreadySubmitted: false };
    },
  );
}
