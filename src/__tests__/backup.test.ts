import { describe, expect, it } from 'vitest';
import { BACKUP_VERSION, getBackupCounts, parseBackupJson } from '../lib/backup';
import { PHASE_1_SAMPLE_QUESTIONS } from '../data/phase1Questions';

describe('backup payload validation', () => {
  it('accepts a valid single-file backup payload and reports counts', () => {
    const valid = {
      version: BACKUP_VERSION,
      exportedAt: '2026-12-31T10:00:00.000Z',
      questions: [PHASE_1_SAMPLE_QUESTIONS[0]],
      passages: [{ id: 'p-1', title: 'Sample', text: 'A short text.' }],
      attempts: [
        {
          id: 1,
          questionId: PHASE_1_SAMPLE_QUESTIONS[0].id,
          type: 'spot_error' as const,
          selected: 0 as const,
          isCorrect: true,
          timeMs: 1200,
          mode: 'practice' as const,
          answeredAt: 1700000000000,
        },
      ],
      reviewItems: [],
      mockTests: [],
      reports: [
        {
          id: 'rep-1',
          questionId: PHASE_1_SAMPLE_QUESTIONS[0].id,
          note: 'Check wording',
          status: 'open' as const,
          createdAt: 1700000000000,
          resolvedAt: null,
        },
      ],
      settings: [{ key: 'theme', value: 'dark' }],
    };

    const parsed = parseBackupJson(JSON.stringify(valid));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(getBackupCounts(parsed.data)).toEqual({
        questions: 1,
        passages: 1,
        attempts: 1,
        reviewItems: 0,
        mockTests: 0,
        papers: 0,
        reports: 1,
        settings: 1,
      });
    }
  });

  it('rejects malformed JSON, unsupported version, or invalid nested question', () => {
    expect(parseBackupJson('not json').ok).toBe(false);
    expect(
      parseBackupJson(
        JSON.stringify({
          version: 99,
          exportedAt: '2026-12-31T10:00:00.000Z',
          questions: [],
          passages: [],
          attempts: [],
          reviewItems: [],
          mockTests: [],
          reports: [],
          settings: [],
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseBackupJson(
        JSON.stringify({
          version: BACKUP_VERSION,
          exportedAt: '2026-12-31T10:00:00.000Z',
          questions: [{ id: 'broken' }],
          passages: [],
          attempts: [],
          reviewItems: [],
          mockTests: [],
          reports: [],
          settings: [],
        }),
      ).ok,
    ).toBe(false);
  });

  it('rejects a backup where a passage question references a missing passage', () => {
    const res = parseBackupJson(
      JSON.stringify({
        version: BACKUP_VERSION,
        exportedAt: '2026-12-31T10:00:00.000Z',
        questions: [
          {
            id: 'orphan-q',
            type: 'cloze',
            prompt: 'Blank (1)',
            options: ['a', 'an', 'the', 'none'],
            answer: 0,
            explanation: 'Explanation',
            rule: 'articles',
            passageId: 'missing-p',
            difficulty: 1,
            source: 'original-sample',
            checked: false,
          },
        ],
        passages: [],
        attempts: [],
        reviewItems: [],
        mockTests: [],
        reports: [],
        settings: [],
      }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('missing-p');
    }
  });
});
