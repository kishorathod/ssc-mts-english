import { describe, expect, it } from 'vitest';
import {
  computePaperStats,
  createActivePaperSession,
  validatePaperImport,
} from '../lib/papers';
import { BACKUP_VERSION, getBackupCounts, parseBackupJson } from '../lib/backup';
import type { PaperRecord } from '../db/database';
import type { Question } from '../schemas/question';

function makeSyntheticQuestions(prefix: string, count = 25): Question[] {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `${prefix}-q${n}`,
      type: 'fill_blank' as const,
      prompt: `Synthetic item ${n} for ${prefix} ___`,
      options: ['alpha', 'beta', 'gamma', 'delta'] as [string, string, string, string],
      answer: (idx % 4) as 0 | 1 | 2 | 3,
      explanation: `Synthetic explanation ${n}.`,
      rule: 'tenses',
      passageId: null,
      difficulty: 1 as const,
      source: 'unit-test',
      checked: false,
    };
  });
}

describe('Previous Year Papers mode (synthetic inline data only)', () => {
  it('requires exactly 25 questions and preserves original order & option order', () => {
    const tooFew = JSON.stringify({
      name: 'Synthetic Set A',
      year: 2024,
      date: '2024-01-10',
      shift: 'Shift 1',
      questions: makeSyntheticQuestions('short', 24),
    });

    const badRes = validatePaperImport({
      jsonText: tooFew,
      existingPapers: [],
      existingQuestions: [],
      existingPassageIds: new Set(),
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.issues.some((i) => i.message.includes('exactly 25'))).toBe(true);

    const qs = makeSyntheticQuestions('set-a', 25);
    const validRes = validatePaperImport({
      jsonText: JSON.stringify({
        name: 'Synthetic Set A',
        year: 2024,
        date: '2024-01-10',
        shift: 'Shift 1',
        questions: qs,
      }),
      existingPapers: [],
      existingQuestions: [],
      existingPassageIds: new Set(),
      nowMs: 1000,
    });
    expect(validRes.ok).toBe(true);
    expect(validRes.paper?.questionIds).toEqual(qs.map((q) => q.id));
    expect(validRes.newQuestions.every((q) => q.checked === false)).toBe(true);

    const session = createActivePaperSession({
      paper: validRes.paper!,
      durationMinutes: 20,
      nowMs: 2000,
    });
    expect(session.items.map((i) => i.questionId)).toEqual(qs.map((q) => q.id));
    expect(session.items.every((i) => i.optionOrder.join(',') === '0,1,2,3')).toBe(true);
  });

  it('rejects importing the same paper twice by normalized metadata or id', () => {
    const qs = makeSyntheticQuestions('p1', 25);
    const first = validatePaperImport({
      jsonText: JSON.stringify({
        name: 'Synthetic Paper 1',
        year: 2024,
        date: '2024-05-01',
        shift: 'Shift 1',
        questions: qs,
      }),
      existingPapers: [],
      existingQuestions: [],
      existingPassageIds: new Set(),
    });
    expect(first.ok).toBe(true);

    const duplicateMeta = validatePaperImport({
      jsonText: JSON.stringify({
        id: 'different-id',
        name: '  synthetic  paper 1 ',
        year: 2024,
        date: '2024-05-01',
        shift: 'shift   1',
        questions: qs,
      }),
      existingPapers: [first.paper!],
      existingQuestions: first.newQuestions,
      existingPassageIds: new Set(),
    });
    expect(duplicateMeta.ok).toBe(false);
    expect(duplicateMeta.issues.some((i) => i.kind === 'duplicate_paper')).toBe(true);
  });

  it('keeps repeated questions across papers and avoids ID collisions with different content', () => {
    const qs1 = makeSyntheticQuestions('p1', 25);
    const first = validatePaperImport({
      jsonText: JSON.stringify({
        name: 'Synthetic Paper 1',
        year: 2024,
        date: '2024-05-01',
        shift: 'Shift 1',
        questions: qs1,
      }),
      existingPapers: [],
      existingQuestions: [],
      existingPassageIds: new Set(),
    });
    expect(first.ok).toBe(true);

    const qs2 = makeSyntheticQuestions('p2', 25);
    // Repeat Q1 from Paper 1 verbatim (must link & appear in Paper 2)
    qs2[0] = { ...qs1[0], id: 'other-id-repeat' };
    // Collide on Q2 ID with DIFFERENT content (must rename & keep both!)
    qs2[1] = { ...qs2[1], id: qs1[1].id, prompt: 'Different prompt reusing same ID ___' };

    const second = validatePaperImport({
      jsonText: JSON.stringify({
        name: 'Synthetic Paper 2',
        year: 2024,
        date: '2024-05-02',
        shift: 'Shift 2',
        questions: qs2,
      }),
      existingPapers: [first.paper!],
      existingQuestions: first.newQuestions,
      existingPassageIds: new Set(),
    });
    expect(second.ok).toBe(true);
    expect(second.paper?.questionIds).toHaveLength(25);
    expect(second.paper?.questionIds[0]).toBe(qs1[0].id);
    expect(second.reusedQuestionIds).toContain(qs1[0].id);
    expect(second.paper?.questionIds[1]).not.toBe(qs1[1].id);
    expect(second.warnings.some((w) => w.kind === 'repeated_question')).toBe(true);
    expect(second.warnings.some((w) => w.kind === 'id_renamed')).toBe(true);
  });

  it('reports unknown question types and missing lesson tags instead of silently dropping', () => {
    const qs: Record<string, unknown>[] = makeSyntheticQuestions('warn', 25).map((q) => ({ ...q }));
    qs[2].type = 'mystery_type';
    qs[4].rule = 'no-such-lesson-rule';

    const flagged = validatePaperImport({
      jsonText: JSON.stringify({
        name: 'Synthetic Warn Paper',
        year: 2024,
        date: '2024-06-01',
        shift: 'Shift 3',
        questions: qs,
      }),
      existingPapers: [],
      existingQuestions: [],
      existingPassageIds: new Set(),
    });
    expect(flagged.ok).toBe(false);
    expect(flagged.issues.some((i) => i.kind === 'unknown_type' && i.questionNumber === 3)).toBe(true);
    expect(
      flagged.warnings.some((w) => w.kind === 'missing_lesson' && w.questionNumber === 5),
    ).toBe(true);

    // Once user picks a valid type override for Q3, paper imports WITH Q5 still kept & warned
    const fixed = validatePaperImport({
      jsonText: JSON.stringify({
        name: 'Synthetic Warn Paper',
        year: 2024,
        date: '2024-06-01',
        shift: 'Shift 3',
        questions: qs,
      }),
      typeOverrides: { 3: 'synonym' },
      existingPapers: [],
      existingQuestions: [],
      existingPassageIds: new Set(),
    });
    expect(fixed.ok).toBe(true);
    expect(fixed.paper?.questionIds).toHaveLength(25);
    expect(fixed.newQuestions[2].type).toBe('synonym');
    expect(fixed.newQuestions[4].rule).toBe('no-such-lesson-rule');
  });

  it('computes attempts and best score per paper and round-trips papers through backup v2', () => {
    const stats = computePaperStats('paper-a', [
      {
        id: 'm1',
        paperId: 'paper-a',
        startedAt: 1000,
        finishedAt: 2000,
        durationMinutes: 20,
        score: 42,
        maxScore: 75,
        correct: 15,
        wrong: 3,
        skipped: 7,
        items: [],
      },
      {
        id: 'm2',
        paperId: 'paper-a',
        startedAt: 3000,
        finishedAt: 4000,
        durationMinutes: 20,
        score: 59,
        maxScore: 75,
        correct: 20,
        wrong: 1,
        skipped: 4,
        items: [],
      },
      {
        id: 'm3',
        paperId: 'other-paper',
        startedAt: 5000,
        finishedAt: 6000,
        durationMinutes: 20,
        score: 75,
        maxScore: 75,
        correct: 25,
        wrong: 0,
        skipped: 0,
        items: [],
      },
    ]);
    expect(stats.attempts).toBe(2);
    expect(stats.bestScore).toBe(59);
    expect(stats.maxScore).toBe(75);

    const qs = makeSyntheticQuestions('bk', 25);
    const paper: PaperRecord = {
      id: 'paper-bk',
      name: 'Backup Paper',
      year: 2024,
      date: '2024-07-01',
      shift: 'Shift 1',
      questionIds: qs.map((q) => q.id),
      verified: true,
      verifiedAt: 9999,
      createdAt: 1234,
    };

    const parsed = parseBackupJson(
      JSON.stringify({
        version: BACKUP_VERSION,
        exportedAt: '2026-12-31T00:00:00.000Z',
        questions: qs,
        passages: [],
        attempts: [],
        reviewItems: [],
        mockTests: [],
        papers: [paper],
        reports: [],
        settings: [],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(getBackupCounts(parsed.data).papers).toBe(1);
      expect(parsed.data.papers[0].questionIds).toEqual(paper.questionIds);
    }

    // Backwards compatibility: v1 backup without `papers` still restores cleanly
    const v1 = parseBackupJson(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-12-31T00:00:00.000Z',
        questions: [],
        passages: [],
        attempts: [],
        reviewItems: [],
        mockTests: [],
        reports: [],
        settings: [],
      }),
    );
    expect(v1.ok).toBe(true);
    if (v1.ok) expect(v1.data.papers).toEqual([]);
  });
});
