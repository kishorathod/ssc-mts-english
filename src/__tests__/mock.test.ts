import { describe, expect, it } from 'vitest';
import { ALL_SAMPLE_QUESTIONS } from '../db/seed';
import {
  createActiveMockSession,
  formatCountdown,
  getRemainingTimeMs,
  isMockExpired,
  parseActiveMockSession,
  scoreMockItems,
  selectMockQuestions,
} from '../lib/mock';
import type { Question } from '../schemas/question';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCheckedBank(): Question[] {
  return ALL_SAMPLE_QUESTIONS.map((q) => ({ ...q, checked: true }));
}

describe('mock test selection, timer & scoring', () => {
  it('excludes unchecked and open-reported questions and shows shortage notice when < 25', () => {
    const uncheckedRes = selectMockQuestions({
      questions: ALL_SAMPLE_QUESTIONS, // all checked: false
      openReportedIds: new Set(),
    });
    expect(uncheckedRes.questions).toHaveLength(0);
    expect(uncheckedRes.totalEligible).toBe(0);
    expect(uncheckedRes.shortageNotice).toContain('No approved (checked) questions');

    const small = ALL_SAMPLE_QUESTIONS.slice(0, 8).map((q) => ({ ...q, checked: true }));
    const reported = new Set([small[0].id, small[1].id]);
    const res = selectMockQuestions({
      questions: small,
      openReportedIds: reported,
    });
    expect(res.questions).toHaveLength(6);
    expect(res.totalEligible).toBe(6);
    expect(res.shortageNotice).toContain('Only 6 checked questions available');
    expect(res.questions.some((q) => reported.has(q.id))).toBe(false);
  });

  it('fills exactly 25 questions across multiple seeds while keeping every passage group intact and consecutive', () => {
    const bank = makeCheckedBank();

    for (let seed = 1; seed <= 20; seed += 1) {
      const res = selectMockQuestions({
        questions: bank,
        openReportedIds: new Set(),
        targetCount: 25,
        rng: makeRng(seed),
      });

      expect(res.questions).toHaveLength(25);
      expect(res.shortageNotice).toBeNull();

      // Verify every passageId present appears with ALL 5 of its questions consecutively
      const indicesByPassage = new Map<string, number[]>();
      res.questions.forEach((q, idx) => {
        if (q.passageId) {
          const list = indicesByPassage.get(q.passageId) ?? [];
          list.push(idx);
          indicesByPassage.set(q.passageId, list);
        }
      });

      for (const [passageId, idxs] of indicesByPassage.entries()) {
        expect(idxs, `Passage ${passageId} split in seed ${seed}`).toHaveLength(5);
        for (let i = 1; i < idxs.length; i += 1) {
          expect(
            idxs[i] - idxs[i - 1],
            `Passage ${passageId} not consecutive in seed ${seed}`,
          ).toBe(1);
        }
      }
    }
  });

  it('never splits a passage group even when remaining capacity is smaller than group size', () => {
    const bank = makeCheckedBank();
    // 1 single + 1 full cloze passage (5) = 6 checked, target 4 -> must pick only the single (not split passage)
    const oneSingle = bank.find((q) => q.type === 'synonym')!;
    const onePassage = bank.filter((q) => q.passageId === 'cloze-p1');
    const res = selectMockQuestions({
      questions: [oneSingle, ...onePassage],
      openReportedIds: new Set(),
      targetCount: 4,
      rng: makeRng(42),
    });
    expect(res.questions.map((q) => q.id)).toEqual([oneSingle.id]);
  });

  it('computes wall-clock countdown accurately across pauses/reloads', () => {
    const start = Date.UTC(2026, 5, 1, 10, 0, 0);
    const sample = makeCheckedBank().slice(0, 3);
    const session = createActiveMockSession({
      questions: sample,
      durationMinutes: 20,
      nowMs: start,
      rng: makeRng(7),
    });

    expect(getRemainingTimeMs(session, start)).toBe(20 * 60_000);
    expect(formatCountdown(getRemainingTimeMs(session, start))).toBe('20:00');
    expect(isMockExpired(session, start)).toBe(false);

    // Phone locked for 5m 30s
    const after5m30s = start + (5 * 60 + 30) * 1000;
    expect(formatCountdown(getRemainingTimeMs(session, after5m30s))).toBe('14:30');
    expect(isMockExpired(session, after5m30s)).toBe(false);

    // Expired after 20m + 10s
    const afterExpiry = start + 20 * 60_000 + 10_000;
    expect(getRemainingTimeMs(session, afterExpiry)).toBe(0);
    expect(formatCountdown(getRemainingTimeMs(session, afterExpiry))).toBe('00:00');
    expect(isMockExpired(session, afterExpiry)).toBe(true);

    // Round-trip validation
    expect(parseActiveMockSession(JSON.stringify(session))).toEqual(session);
    expect(parseActiveMockSession('{broken')).toBeNull();
    expect(parseActiveMockSession(undefined)).toBeNull();
  });

  it('scores mock items using original option index (+3 / -1 / 0)', () => {
    const sample = makeCheckedBank().slice(0, 3);
    const byId = new Map(sample.map((q) => [q.id, q]));
    const session = createActiveMockSession({
      questions: sample,
      durationMinutes: 20,
      nowMs: 1000,
      rng: makeRng(9),
    });

    session.items[0].selected = sample[0].answer; // +3
    session.items[1].selected = ((sample[1].answer + 1) % 4) as 0 | 1 | 2 | 3; // -1
    session.items[2].selected = null; // 0

    const summary = scoreMockItems(session.items, byId);
    expect(summary).toMatchObject({
      total: 3,
      correct: 1,
      wrong: 1,
      skipped: 1,
      score: 2,
      maxPossible: 9,
      accuracyPercent: 50,
    });
  });
});
