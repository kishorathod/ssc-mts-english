import { expect, test } from '@playwright/test';

test.describe('Phase 3 Passage Mode, para_jumble & non-destructive seeding (390x844)', () => {
  test('preserves existing approved edits while adding Phase 3 passages & questions, and runs Passage Mode', async ({
    page,
  }) => {
    // Pre-populate an existing user's approved & edited question + attempt before app seeds Phase 3
    await page.goto('/#/');
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('ssc-mts-english-db', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('questions')) {
            db.createObjectStore('questions', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('passages')) {
            db.createObjectStore('passages', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('attempts')) {
            db.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true });
          }
          if (!db.objectStoreNames.contains('reviewItems')) {
            db.createObjectStore('reviewItems', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('mockTests')) {
            db.createObjectStore('mockTests', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('reports')) {
            db.createObjectStore('reports', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' });
          }
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['questions', 'attempts'], 'readwrite');
          tx.objectStore('questions').put({
            id: 'syn-01',
            type: 'synonym',
            prompt: 'User-edited prompt for Brief',
            options: ['Short', 'Long', 'Heavy', 'Quiet'],
            answer: 0,
            explanation: 'User kept this explanation.',
            rule: 'vocab-synonym',
            passageId: null,
            difficulty: 1,
            source: 'original-sample',
            checked: true,
          });
          tx.objectStore('attempts').add({
            questionId: 'syn-01',
            type: 'synonym',
            selected: 0,
            isCorrect: true,
            timeMs: 1200,
            mode: 'practice',
            answeredAt: Date.now(),
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    });

    // Reload /#/more and verify non-destructive seeding: 130 questions, 4 passages, 129 unchecked
    await page.goto('/#/more');
    await expect(page.getByText('130', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('4', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('129', { exact: true }).first()).toBeVisible();

    // Verify user-edited approved question survived untouched
    await page.goto('/#/more/review');
    await page.getByRole('button', { name: /Checked \(1\)/i }).click();
    await expect(page.getByText('User-edited prompt for Brief')).toBeVisible();

    // Verify passage preview works in Review screen
    await page.getByRole('button', { name: /Unchecked \(129\)/i }).click();
    await page.getByLabel('Filter type:').selectOption('cloze');
    await expect(page.getByText(/Passage: The Morning Train/i).first()).toBeVisible();

    // Practice Cloze in Passage Mode (single passage)
    await page.goto('/#/practice');
    await expect(page.getByRole('button', { name: /Cloze Passage/i })).toContainText('10 available');
    await expect(page.getByRole('button', { name: /Reading Comprehension/i })).toContainText(
      '10 available',
    );
    await expect(page.getByRole('button', { name: /Para Jumble/i })).toContainText('10 available');

    await page.getByRole('button', { name: /Cloze Passage/i }).click();
    await page.getByRole('button', { name: /The Morning Train/i }).click();
    await page.getByRole('button', { name: /Start Passage \(5\)/i }).click();

    await expect(page.getByText('Passage Mode')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Morning Train' })).toBeVisible();
    await expect(page.getByText('Q 1 / 5')).toBeVisible();
    await expect(page.getByText('unchecked')).toBeVisible();

    // Toggle Hide / Show passage
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Show', exact: true }).click();

    // Check dark mode & no overflow
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
  });

  test('imports a JSON passage bundle cleanly', async ({ page }) => {
    await page.goto('/#/more/import');
    const bundle = JSON.stringify({
      passages: [
        {
          id: 'e2e-p1',
          title: 'Evening Walk',
          text: 'Amit walks (1) _____ the lake every evening.',
        },
      ],
      questions: [
        {
          id: 'e2e-clz-1',
          type: 'cloze',
          prompt: 'Choose the best word for blank (1):',
          options: ['beside', 'under', 'inside', 'above'],
          answer: 0,
          explanation: 'You walk "beside" a lake.',
          rule: 'prepositions',
          passageId: 'e2e-p1',
          difficulty: 1,
          source: 'user-import',
          checked: false,
        },
      ],
    });

    await page.getByLabel(/Or paste JSON content/i).fill(bundle);
    await page.getByRole('button', { name: /Validate & Preview/i }).click();
    await expect(page.getByText(/Passages: 1 new/i)).toBeVisible();
    await page.getByRole('button', { name: /Import 1 Valid Question/i }).click();
    await expect(page.getByText(/Imported 1 question and 1 passage/i)).toBeVisible();
    await expect(page.getByText('Current bank: 131 questions · 5 passages')).toBeVisible();
  });
});
