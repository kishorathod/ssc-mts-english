import { expect, test } from '@playwright/test';

function buildSyntheticPaper(name: string, date: string, shift: string, prefix: string) {
  return {
    name,
    year: 2024,
    date,
    shift,
    questions: Array.from({ length: 25 }, (_, i) => ({
      id: `${prefix}-q${i + 1}`,
      type: i === 2 ? 'mystery_type_test' : 'fill_blank',
      prompt: `Dummy item ${i + 1} (${prefix}) ___`,
      options: ['optA', 'optB', 'optC', 'optD'],
      answer: 0,
      explanation: `Dummy explanation ${i + 1}.`,
      rule: i === 4 ? 'missing-lesson-xyz' : 'tenses',
      passageId: null,
      difficulty: 1,
      source: 'e2e-synthetic',
      checked: false,
    })),
  };
}

test.describe('Previous Year Papers mode (390x844, synthetic inline data)', () => {
  test('imports paper with unknown-type reporting & missing-lesson warning, verifies key, rejects duplicate, attempts in original order, logs mistakes, shows best score', async ({
    page,
  }) => {
    await page.goto('/#/papers');
    await expect(page.getByRole('heading', { name: 'Previous Year Papers' })).toBeVisible();
    await expect(page.getByText(/No paper content is bundled/i)).toBeVisible();

    const paper1 = buildSyntheticPaper('Dummy Paper One', '2024-09-01', 'Shift 1', 'dp1');

    // Open import, validate -> must report Q3 unknown type & Q5 missing lesson (never drop)
    await page.getByRole('button', { name: 'Import Paper' }).click();
    await page.getByLabel('Paste paper JSON').fill(JSON.stringify(paper1));
    await page.getByRole('button', { name: 'Validate Paper' }).click();

    await expect(page.getByText(/Q3: Unknown question type "mystery_type_test"/i)).toBeVisible();
    await expect(page.getByText(/Q5: No lesson exists for rule tag "missing-lesson-xyz"/i)).toBeVisible();

    // Fix Q3 type inline & save paper
    await page.getByLabel(/Assign Q3 type:/i).selectOption('synonym');
    await expect(page.getByText(/25 questions in original order/i)).toBeVisible();
    await page.getByRole('button', { name: 'Save Paper' }).click();
    await expect(page.getByRole('heading', { name: 'Dummy Paper One' })).toBeVisible();
    await expect(page.getByText('Unverified')).toBeVisible();

    // Try importing the SAME paper again -> must be rejected
    await page.getByRole('button', { name: 'Import Paper' }).click();
    await page.getByLabel('Paste paper JSON').fill(JSON.stringify(paper1));
    await page.getByRole('button', { name: 'Validate Paper' }).click();
    await expect(page.getByText(/already imported/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Paper' })).toBeDisabled();
    await page.getByRole('button', { name: 'Close' }).click();

    // Verify whole paper against answer key
    await page.getByRole('link', { name: 'Verify Key' }).click();
    await expect(page.getByRole('heading', { name: 'Verify Answer Key' })).toBeVisible();
    await expect(page.getByText(/missing-lesson-xyz/i).first()).toBeVisible();
    await page.getByLabel(/I have verified all 25 questions/i).check();
    await page.getByRole('button', { name: 'Mark Paper Checked' }).click();
    await expect(page.getByText(/all 25 questions are now marked checked/i)).toBeVisible();

    // Check dark mode & no overflow on verify page
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // Attempt paper as timed mock in original order & original option order
    await page.getByRole('link', { name: 'Back' }).click();
    await expect(page.getByText('Checked', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Attempt Paper' }).click();
    await page.getByRole('button', { name: /Start Paper \(25 Qs · 20 min\)/i }).click();

    await expect(page.getByText('Dummy item 1 (dp1) ___')).toBeVisible();
    // Options MUST stay in original order: A=optA, B=optB, C=optC, D=optD
    await expect(page.locator('button:has(> span:text-is("A"))')).toContainText('optA');
    await expect(page.locator('button:has(> span:text-is("B"))')).toContainText('optB');
    // Answer Q1 wrongly (optB -> -1)
    await page.locator('button:has(> span:text-is("B"))').click();

    // Submit
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm Submit' }).click();
    await expect(page.getByText('-1 / 75')).toBeVisible();

    // Return to Papers list -> must show Best score -1 / 75 and 1 Attempt
    await page.getByRole('link', { name: 'All Papers' }).click();
    await expect(page.getByText('-1 / 75')).toBeVisible();
    await expect(page.getByText('Attempt', { exact: true })).toBeVisible();

    // Wrong answer must be in Mistake Book
    await page.goto('/#/review');
    await expect(page.getByRole('button', { name: /Mistake Book \(1\)/i })).toBeVisible();

    // Backup page shows 1 Paper
    await page.goto('/#/more/backup');
    await expect(page.getByText('1', { exact: true }).first()).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export Backup JSON/i }).click();
    await downloadPromise;
    await expect(page.getByText(/1 papers/i)).toBeVisible();
  });
});
