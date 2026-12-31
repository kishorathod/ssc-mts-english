import type { QuestionType } from '../schemas/question';

export const SCORE_CORRECT = 3;
export const SCORE_WRONG = -1;
export const SCORE_SKIPPED = 0;
export const MOCK_QUESTION_COUNT = 25;
export const MOCK_TOTAL_MARKS = 75;

export function scoreSingleAnswer(
  selected: number | null | undefined,
  correctAnswer: number,
): number {
  if (selected === null || selected === undefined) {
    return SCORE_SKIPPED;
  }
  return selected === correctAnswer ? SCORE_CORRECT : SCORE_WRONG;
}

export interface AnswerOutcomeInput {
  selected: number | null | undefined;
  correctAnswer: number;
}

export interface ScoreSummary {
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  score: number;
  maxPossible: number;
  accuracyPercent: number;
}

export function summarizeScore(items: AnswerOutcomeInput[]): ScoreSummary {
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let score = 0;

  for (const item of items) {
    const delta = scoreSingleAnswer(item.selected, item.correctAnswer);
    score += delta;
    if (delta === SCORE_CORRECT) correct += 1;
    else if (delta === SCORE_WRONG) wrong += 1;
    else skipped += 1;
  }

  const answered = correct + wrong;
  const accuracyPercent =
    answered === 0 ? 0 : Math.round((correct / answered) * 1000) / 10;

  return {
    total: items.length,
    correct,
    wrong,
    skipped,
    score,
    maxPossible: items.length * SCORE_CORRECT,
    accuracyPercent,
  };
}

export interface AttemptStatInput {
  type: QuestionType;
  isCorrect: boolean;
  timeMs: number;
}

export interface TypeProgressStat {
  type: QuestionType;
  attempted: number;
  correct: number;
  wrong: number;
  accuracyPercent: number;
  avgTimeMs: number;
}

/**
 * Aggregates accuracy and average response time per question type,
 * sorted weakest first (lowest accuracy, then slowest average time).
 */
export function computeStatsByType(attempts: AttemptStatInput[]): TypeProgressStat[] {
  const map = new Map<
    QuestionType,
    { attempted: number; correct: number; wrong: number; totalTimeMs: number }
  >();

  for (const a of attempts) {
    const entry = map.get(a.type) ?? {
      attempted: 0,
      correct: 0,
      wrong: 0,
      totalTimeMs: 0,
    };
    entry.attempted += 1;
    if (a.isCorrect) entry.correct += 1;
    else entry.wrong += 1;
    entry.totalTimeMs += Math.max(0, a.timeMs);
    map.set(a.type, entry);
  }

  const stats: TypeProgressStat[] = [];
  for (const [type, entry] of map.entries()) {
    const accuracyPercent =
      entry.attempted === 0
        ? 0
        : Math.round((entry.correct / entry.attempted) * 1000) / 10;
    const avgTimeMs =
      entry.attempted === 0 ? 0 : Math.round(entry.totalTimeMs / entry.attempted);
    stats.push({
      type,
      attempted: entry.attempted,
      correct: entry.correct,
      wrong: entry.wrong,
      accuracyPercent,
      avgTimeMs,
    });
  }

  return stats.sort((a, b) => {
    if (a.accuracyPercent !== b.accuracyPercent) {
      return a.accuracyPercent - b.accuracyPercent;
    }
    if (a.avgTimeMs !== b.avgTimeMs) {
      return b.avgTimeMs - a.avgTimeMs;
    }
    return a.type.localeCompare(b.type);
  });
}
