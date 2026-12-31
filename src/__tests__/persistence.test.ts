import { describe, expect, it, vi } from 'vitest';
import { ALL_SAMPLE_PASSAGES, ALL_SAMPLE_QUESTIONS } from '../db/seed';
import { BACKUP_VERSION, parseBackupJson } from '../lib/backup';
import { selectMockQuestions } from '../lib/mock';
import {
  checkStoragePersistence,
  requestPersistentStorage,
} from '../lib/storagePersistence';
import type { Question } from '../schemas/question';

function make170CheckedQuestions(): Question[] {
  const samples = ALL_SAMPLE_QUESTIONS.map((q) => ({ ...q, checked: true }));
  const extras: Question[] = Array.from({ length: 40 }, (_, i) => ({
    id: `extra-q-${i + 1}`,
    type: 'fill_blank',
    prompt: `Custom item ${i + 1} ___`,
    options: ['a', 'b', 'c', 'd'],
    answer: (i % 4) as 0 | 1 | 2 | 3,
    explanation: 'Custom explanation.',
    rule: 'tenses',
    passageId: null,
    difficulty: 1,
    source: 'user-import',
    checked: true,
  }));
  return [...samples, ...extras];
}

describe('storage persistence & 170 checked questions retention', () => {
  it('requests navigator.storage.persist() when not yet persisted', async () => {
    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(true);

    expect(await requestPersistentStorage({ persisted, persist })).toBe('persisted');
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('skips persist prompt if already persisted, and handles denied / unsupported / errors safely', async () => {
    const alreadyPersisted = vi.fn().mockResolvedValue(true);
    const persistSkip = vi.fn().mockResolvedValue(true);
    expect(
      await requestPersistentStorage({ persisted: alreadyPersisted, persist: persistSkip }),
    ).toBe('persisted');
    expect(persistSkip).not.toHaveBeenCalled();

    expect(
      await requestPersistentStorage({
        persisted: vi.fn().mockResolvedValue(false),
        persist: vi.fn().mockResolvedValue(false),
      }),
    ).toBe('not-persisted');

    expect(await requestPersistentStorage(null)).toBe('unsupported');
    expect(await checkStoragePersistence(null)).toBe('unsupported');
    expect(
      await requestPersistentStorage({
        persisted: vi.fn().mockRejectedValue(new Error('SecurityError')),
        persist: vi.fn().mockRejectedValue(new Error('SecurityError')),
      }),
    ).toBe('unsupported');
  });

  it('counts all 170 approved questions in Mock selection and preserves checked: true through backup restore parsing', () => {
    const all170 = make170CheckedQuestions();
    expect(all170).toHaveLength(170);

    const selected = selectMockQuestions({
      questions: all170,
      openReportedIds: new Set(),
      targetCount: 25,
    });
    expect(selected.totalEligible).toBe(170);
    expect(selected.questions).toHaveLength(25);
    expect(selected.shortageNotice).toBeNull();

    const parsed = parseBackupJson(
      JSON.stringify({
        version: BACKUP_VERSION,
        exportedAt: '2026-12-31T12:00:00.000Z',
        questions: all170,
        passages: ALL_SAMPLE_PASSAGES,
        attempts: [],
        reviewItems: [],
        mockTests: [],
        papers: [],
        reports: [],
        settings: [],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.questions.filter((q) => q.checked)).toHaveLength(170);
    }
  });
});
