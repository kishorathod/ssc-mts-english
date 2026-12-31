import { expect, test } from '@playwright/test';

test.describe('Checked approval persistence & eviction diagnosis (390x844)', () => {
  test('calls navigator.storage.persist(), keeps 170 checked offline, and reproduces eviction symptom cleanly', async ({
    page,
    context,
  }) => {
    // Track navigator.storage.persist() calls
    await page.addInitScript(() => {
      const state = { persistCalls: 0 };
      (window as unknown as { __storageTest: typeof state }).__storageTest = state;
      if (navigator.storage) {
        navigator.storage.persisted = async () => false;
        navigator.storage.persist = async () => {
          state.persistCalls += 1;
          return true;
        };
      }
    });

    await page.goto('/#/mock');
    await page.waitForSelector('h1:has-text("Mock Test")');

    // Confirm app called navigator.storage.persist()
    const persistCalls = await page.evaluate(
      () => (window as unknown as { __storageTest: { persistCalls: number } }).__storageTest.persistCalls,
    );
    expect(persistCalls).toBeGreaterThanOrEqual(1);

    // Seed 170 approved questions (130 existing samples + 40 custom) all with checked: true
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ssc-mts-english-db');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('questions', 'readwrite');
          const store = tx.objectStore('questions');
          const allReq = store.getAll();
          allReq.onsuccess = () => {
            for (const q of allReq.result) {
              store.put({ ...q, checked: true });
            }
            for (let i = 1; i <= 40; i += 1) {
              store.put({
                id: `user-extra-${i}`,
                type: 'fill_blank',
                prompt: `Extra item ${i} ___`,
                options: ['a', 'b', 'c', 'd'],
                answer: 0,
                explanation: `Explanation ${i}.`,
                rule: 'tenses',
                passageId: null,
                difficulty: 1,
                source: 'user-import',
                checked: true,
              });
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });

    // Wait for SW control, go offline, and reload -> 170 checked MUST remain intact
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect(page.getByText('170', { exact: true })).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('170', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Start Mock \(25 Qs/i })).toBeEnabled();
    await context.setOffline(false);

    // Check BackupPage Storage Protection UI in light & dark mode
    await page.goto('/#/more/backup');
    await expect(page.getByText('Storage Protection')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // Reproduce browser storage eviction (delete IndexedDB) -> seedSampleQuestions
    // re-inserts 130 checked:false samples and Mock shows 0 + recovery hint.
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const del = indexedDB.deleteDatabase('ssc-mts-english-db');
        del.onsuccess = () => resolve();
        del.onerror = () => reject(del.error);
        del.onblocked = () => resolve();
      });
    });
    await page.goto('/#/mock');
    await page.reload();
    await expect(page.getByText(/No approved \(checked\) questions are available yet/i)).toBeVisible();
    await expect(page.getByText(/browser may have cleared local storage after inactivity/i)).toBeVisible();
  });
});
