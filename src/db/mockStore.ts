import {
  db,
  type MockTestRecord,
  type SscMtsDatabase,
} from './database';
import {
  ACTIVE_MOCK_SETTINGS_KEY,
  parseActiveMockSession,
  scoreMockItems,
  type ActiveMockSession,
} from '../lib/mock';
import {
  computePracticeReviewUpdates,
  makeReviewItemId,
} from '../lib/review';

export async function loadActiveMockSession(
  database: SscMtsDatabase = db,
): Promise<ActiveMockSession | null> {
  const record = await database.settings.get(ACTIVE_MOCK_SETTINGS_KEY);
  return parseActiveMockSession(record?.value);
}

export async function saveActiveMockSession(
  session: ActiveMockSession,
  database: SscMtsDatabase = db,
): Promise<void> {
  await database.settings.put({
    key: ACTIVE_MOCK_SETTINGS_KEY,
    value: JSON.stringify(session),
  });
}

export async function clearActiveMockSession(
  database: SscMtsDatabase = db,
): Promise<void> {
  await database.settings.delete(ACTIVE_MOCK_SETTINGS_KEY);
}

/**
 * Atomically and idempotently finalizes a mock test.
 * Calling this more than once for the same `session.id` (e.g. timer auto-submit
 * racing a manual click or refresh) returns the existing `MockTestRecord`
 * without duplicating attempts, review items, or mock history entries.
 *
 * Rules:
 * - Wrong mock answers are added/reset in Mistake Book.
 * - Skipped mock questions are NOT added as mistakes or vocab cards.
 * - Answered vocabulary questions (synonym, antonym, idiom, one_word) create
 *   vocab cards (or update existing cards following the schedule rules).
 */
export async function finalizeMockTest(params: {
  session: ActiveMockSession;
  nowMs?: number;
  database?: SscMtsDatabase;
}): Promise<{ record: MockTestRecord; alreadySubmitted: boolean }> {
  const { session, nowMs = Date.now(), database = db } = params;

  return database.transaction(
    'rw',
    [database.mockTests, database.questions, database.attempts, database.reviewItems, database.settings],
    async () => {
      const existing = await database.mockTests.get(session.id);
      if (existing) {
        await database.settings.delete(ACTIVE_MOCK_SETTINGS_KEY);
        return { record: existing, alreadySubmitted: true };
      }

      const questionIds = session.items.map((i) => i.questionId);
      const loadedQuestions = await database.questions.bulkGet(questionIds);
      const questionsById = new Map(
        loadedQuestions.filter((q): q is NonNullable<typeof q> => q !== undefined).map((q) => [q.id, q]),
      );

      const summary = scoreMockItems(session.items, questionsById);
      const finishedAt = Math.min(nowMs, session.endsAt);
      const record: MockTestRecord = {
        id: session.id,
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

      await database.settings.delete(ACTIVE_MOCK_SETTINGS_KEY);
      return { record, alreadySubmitted: false };
    },
  );
}
