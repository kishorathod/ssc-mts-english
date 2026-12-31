import { expect, test } from '@playwright/test';

test.describe('Phase 2 Import, Review, Backup & new question types (390x844)', () => {
  test('shows 130 seeded questions, imports with duplicate detection, approves & resolves, and validates backup restore', async ({
    page,
  }) => {
    await page.goto('/#/more');
    await expect(page.getByRole('heading', { name: 'Manage & Learn' })).toBeVisible();
    await expect(page.getByText('130', { exact: true }).first()).toBeVisible();

    // Check no horizontal overflow on /more
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // 1. Verify new Phase 2 question types appear in Practice
    await page.goto('/#/practice');
    await expect(page.getByRole('button', { name: /One-Word Substitution/i })).toContainText(
      '10 available',
    );
    await expect(page.getByRole('button', { name: /Idioms & Phrases/i })).toContainText(
      '10 available',
    );
    await expect(page.getByRole('button', { name: /Spelling/i })).toContainText('10 available');

    // 2. Import JSON with 1 valid + 1 dup-by-id + 1 dup-by-content + 1 invalid
    await page.goto('/#/more/import');
    const jsonPayload = JSON.stringify([
      {
        id: 'e2e-new-1',
        type: 'synonym',
        prompt: 'Select the synonym of "Calm".',
        options: ['Peaceful', 'Loud', 'Wild', 'Angry'],
        answer: 0,
        explanation: '"Calm" means peaceful.',
        rule: 'vocab-synonym',
        passageId: null,
        difficulty: 1,
        source: 'user-import',
        checked: false,
      },
      {
        id: 'syn-01',
        type: 'synonym',
        prompt: 'Different prompt same id',
        options: ['A', 'B', 'C', 'D'],
        answer: 0,
        explanation: 'Should skip by id.',
        rule: 'vocab-synonym',
        passageId: null,
        difficulty: 1,
        source: 'user-import',
        checked: false,
      },
      {
        id: 'dup-content-id',
        type: 'synonym',
        prompt: '  select the synonym of "brief". ',
        options: ['short', 'long', 'heavy', 'quiet'],
        answer: 0,
        explanation: 'Should skip by content.',
        rule: 'vocab-synonym',
        passageId: null,
        difficulty: 1,
        source: 'user-import',
        checked: false,
      },
      {
        id: 'invalid-cloze',
        type: 'cloze',
        prompt: 'Missing passageId',
        options: ['A', 'B', 'C', 'D'],
        answer: 0,
        explanation: 'Invalid cloze.',
        rule: 'cloze',
        passageId: null,
        difficulty: 1,
        source: 'user-import',
        checked: false,
      },
    ]);

    await page.getByLabel(/Or paste JSON content/i).fill(jsonPayload);
    await page.getByRole('button', { name: /Validate & Preview/i }).click();
    await expect(page.getByText('Validation Summary')).toBeVisible();
    await expect(page.getByText(/duplicate by id/i)).toBeVisible();
    await expect(page.getByText(/duplicate by prompt \+ options \+ passageId/i)).toBeVisible();
    await expect(page.getByText(/cloze questions must link to a passageId/i)).toBeVisible();
    await page.getByRole('button', { name: /Import 1 Valid Question/i }).click();
    await expect(page.getByText(/Imported 1 question\. Skipped 2 duplicates\./i)).toBeVisible();
    await expect(page.getByText('Current bank: 131 questions')).toBeVisible();

    // 3. Review & Fix: approve an unchecked question
    await page.goto('/#/more/review');
    await page.getByRole('button', { name: /Unchecked \(131\)/i }).click();
    await page.getByRole('button', { name: 'Approve', exact: true }).first().click();
    await expect(page.getByRole('button', { name: /Unchecked \(130\)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Checked \(1\)/i })).toBeVisible();

    // Toggle dark mode and verify no overflow
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // 4. Backup & Restore: invalid JSON rejected safely
    await page.goto('/#/more/backup');
    await expect(page.getByRole('heading', { name: 'Backup & Restore' })).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export Backup JSON/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^ssc-mts-backup-\d{4}-\d{2}-\d{2}\.json$/);
    await expect(page.getByText(/Exported backup with 131 questions/i)).toBeVisible();

    await page.getByLabel('Choose backup JSON file').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version": 999}'),
    });
    await expect(page.getByRole('alert')).toContainText('Backup validation failed');
    // Confirm DB unchanged (still 131 questions)
    await expect(page.getByText('131', { exact: true }).first()).toBeVisible();
  });
});
