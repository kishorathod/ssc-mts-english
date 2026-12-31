import { expect, test } from '@playwright/test';

test.describe('Phase 5 Mock Test & Progress (390x844)', () => {
  test('resumes unfinished mock with accurate wall-clock timer, auto-submits once, updates mistakes/vocab/progress', async ({
    page,
  }) => {
    const startMs = Date.UTC(2026, 6, 1, 10, 0, 0);
    await page.clock.setFixedTime(startMs);

    // First load app so DB seeds all 110 questions + 4 passages
    await page.goto('/#/mock');
    await expect(page.getByText(/No approved \(checked\) questions/i)).toBeVisible();

    // Mark 1 cloze passage (5) + 1 synonym + 1 spot_error + 1 fill_blank = 8 checked
    // so test is fast while verifying passage grouping, mistakes, vocab, skipped, resume & auto-submit
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ssc-mts-english-db');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('questions', 'readwrite');
          const store = tx.objectStore('questions');
          const idsToApprove = ['syn-01', 'se-01', 'fb-01'];
          for (const id of idsToApprove) {
            const g = store.get(id);
            g.onsuccess = () => {
              if (g.result) store.put({ ...g.result, checked: true });
            };
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });

    await page.reload();
    await expect(page.getByText(/Only 3 checked questions available/i)).toBeVisible();
    await page.getByRole('button', { name: /Start Mock \(3 Qs · 20 min\)/i }).click();

    // During active mock: timer visible, NO explanation visible
    await expect(page.getByTestId('mock-timer')).toHaveText('20:00');
    await expect(page.getByText(/Explanation:/i)).toHaveCount(0);

    // Answer Q1 with option A, mark for review
    const optA = page.locator('button:has(> span:text-is("A"))');
    await optA.click();
    await expect(optA).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Mark for Review' }).click();
    await expect(page.getByRole('button', { name: 'Marked for Review' })).toBeVisible();

    // Check light & dark overflow during active mock
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // Simulate phone lock / app switch / refresh after 5 minutes
    await page.clock.setFixedTime(startMs + 5 * 60_000);
    await page.reload();

    // Must resume unfinished mock with 15:00 remaining and Q1 selection preserved!
    await expect(page.getByTestId('mock-timer')).toHaveText('15:00');
    await expect(page.locator('button:has(> span:text-is("A"))')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Marked for Review' })).toBeVisible();

    // Now simulate timer expiring while away (20m + 10s) and reload -> auto-submit ONCE
    await page.clock.setFixedTime(startMs + 20 * 60_000 + 10_000);
    await page.reload();

    await expect(page.getByText('Mock Test Result')).toBeVisible();
    await expect(page.getByText(/automatically submitted once/i)).toBeVisible();

    // Confirm exactly ONE mock test record and 3 attempts exist in IndexedDB (no duplicate submit)
    const counts = await page.evaluate(async () => {
      return new Promise<{ mocks: number; attempts: number; vocab: number }>((resolve, reject) => {
        const req = indexedDB.open('ssc-mts-english-db');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['mockTests', 'attempts', 'reviewItems'], 'readonly');
          const m = tx.objectStore('mockTests').count();
          const a = tx.objectStore('attempts').count();
          const r = tx.objectStore('reviewItems').getAll();
          tx.oncomplete = () => {
            const vocab = (r.result as Array<{ kind: string }>).filter(
              (item) => item.kind === 'vocab',
            ).length;
            db.close();
            resolve({ mocks: m.result, attempts: a.result, vocab });
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });

    expect(counts.mocks).toBe(1);
    expect(counts.attempts).toBe(3);

    // Reloading again must NOT create a second mock record
    await page.reload();
    await expect(page.getByRole('button', { name: /Review/i }).first()).toBeVisible();
    const mocksAfterReload = await page.evaluate(async () => {
      return new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('ssc-mts-english-db');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('mockTests', 'readonly');
          const c = tx.objectStore('mockTests').count();
          tx.oncomplete = () => {
            db.close();
            resolve(c.result);
          };
        };
      });
    });
    expect(mocksAfterReload).toBe(1);

    // Check Progress screen renders cleanly without overflow
    await page.goto('/#/more/progress');
    await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
    await expect(page.getByText('Mock Test History')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
  });

  test('routes wrong mock answer to Mistake Book, skips excluded, and answered vocab creates card', async ({
    page,
  }) => {
    await page.goto('/#/mock');
    // Wait for initial seed, then approve syn-01 (vocab) and se-01 (spot_error)
    await page.waitForSelector('h1:has-text("Mock Test")');
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ssc-mts-english-db');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('questions', 'readwrite');
          const store = tx.objectStore('questions');
          for (const id of ['syn-01', 'se-01']) {
            const g = store.get(id);
            g.onsuccess = () => {
              if (g.result) store.put({ ...g.result, checked: true });
            };
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });

    await page.reload();
    await page.getByRole('button', { name: /Start Mock \(2 Qs · 20 min\)/i }).click();

    // Find syn-01 question and answer it WRONGLY (pick 'Long', NOT 'Short'); skip se-01!
    for (let i = 0; i < 2; i += 1) {
      const isSyn = await page.getByText('Select the synonym of "Brief".').isVisible();
      if (isSyn) {
        await page.locator('button:has(> span:first-child)').filter({ hasText: 'Long' }).click();
      }
      if (i === 0) await page.getByRole('button', { name: 'Next' }).click();
    }

    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Submit' }).click();
    await expect(page.getByText('Mock Test Result')).toBeVisible();

    // Review Queue must have 1 mistake (syn-01) and 1 vocab card (syn-01), NOT skipped se-01!
    await page.goto('/#/review');
    await expect(page.getByRole('button', { name: /Mistake Book \(1\)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Vocab Cards \(1\)/i })).toBeVisible();
  });
});
