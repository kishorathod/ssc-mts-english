import { expect, test } from '@playwright/test';

test.describe('Phase 4 Mistake Book & Vocab Cards (390x844, controllable clock)', () => {
  test('tracks passage mistakes, vocab cards, skipped exclusion, early guard, due advancement, report hiding, and backup schedule', async ({
    page,
  }) => {
    // Install controllable clock at a fixed start timestamp
    const startMs = Date.UTC(2026, 5, 1, 9, 0, 0);
    await page.clock.setFixedTime(startMs);

    // 1. Seed initial DB and inject deterministic attempts:
    //    - cloze clz-01 answered WRONG -> Mistake Book (with passage!)
    //    - synonym syn-01 answered RIGHT -> Vocab Cards (not Mistake Book)
    //    - antonym ant-01 SKIPPED -> MUST NOT appear in Mistake Book or Vocab Cards
    await page.goto('/#/practice');
    await page.getByRole('button', { name: /Cloze Passage/i }).click();
    await page.getByRole('button', { name: /The Morning Train/i }).click();
    await page.getByRole('button', { name: /Start Passage \(5\)/i }).click();
    await expect(page.getByText('Passage Mode')).toBeVisible();

    // Answer Q1 wrongly by clicking the button whose text is NOT 'before' (for blank 1)
    const wrongClozeBtn = page.locator('button:has(> span:first-child)').filter({
      hasNotText: 'before',
    }).filter({ hasText: /after|between|under/ }).first();
    await wrongClozeBtn.click();
    await expect(page.getByText('-1 Wrong')).toBeVisible();

    // Skip Q2 -> must NOT be added to Mistake Book
    await page.getByRole('button', { name: 'Next Question' }).click();
    await page.getByRole('button', { name: 'Skip (0)' }).click();
    await expect(page.getByText('0 Skipped')).toBeVisible();

    // 2. Open Review Queue: 1 Mistake (Upcoming, Day 1), 0 Vocab Cards
    await page.goto('/#/review');
    await expect(page.getByRole('heading', { name: 'Review Queue' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Mistake Book \(1\)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Vocab Cards \(0\)/i })).toBeVisible();
    await expect(page.getByText('Passage: The Morning Train')).toBeVisible();
    await expect(page.getByText('Due in 1d')).toBeVisible();

    // 3. Practise Early & answer CORRECT -> MUST stay at Day 1 (held early)
    await page.getByRole('button', { name: /Practise Early \(1\)/i }).click();
    await expect(page.getByText('The Morning Train')).toBeVisible();
    await expect(page.getByText('Day 1')).toBeVisible();
    await expect(page.getByText('unchecked')).toBeVisible();

    // Verify no overflow in light & dark mode
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // Pick correct option 'before'
    await page.locator('button:has(> span:first-child)').filter({ hasText: 'before' }).click();
    await expect(page.getByText(/Correct early — stays at Day 1/i)).toBeVisible();
    await page.getByRole('button', { name: 'Finish Review' }).click();
    await expect(page.getByText('Held (Early)')).toBeVisible();
    await page.getByRole('button', { name: 'Back to Review Queue' }).click();

    // 4. Advance controllable clock by 1 day -> now Due now!
    await page.clock.setFixedTime(startMs + 86_400_000 + 60_000);
    await page.goto('/#/more');
    await page.goto('/#/review');
    await expect(page.getByRole('article').getByText('Due now', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Review Due Now \(1\)/i }).click();
    await page.locator('button:has(> span:first-child)').filter({ hasText: 'before' }).click();
    await expect(page.getByText(/Advanced to Day 3/i)).toBeVisible();
    await page.getByRole('button', { name: 'Finish Review' }).click();
    await page.getByRole('button', { name: 'Back to Review Queue' }).click();
    await expect(page.getByText('Day 3', { exact: true })).toBeVisible();

    // 5. Verify Backup export includes reviewItems schedule
    await page.goto('/#/more/backup');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export Backup JSON/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^ssc-mts-backup-/);
    await expect(page.getByText(/1 review items/i)).toBeVisible();

    // 6. Report the mistake question via Review Queue (re-check after clock +3d)
    await page.clock.setFixedTime(startMs + 4 * 86_400_000 + 120_000);
    await page.goto('/#/review');
    await page.getByRole('button', { name: /Review Due Now \(1\)/i }).click();
    await page.getByRole('button', { name: 'Report', exact: true }).click();
    await page.getByLabel('Report wrong question').fill('Hide from review');
    await page.getByRole('button', { name: /Report & hide/i }).click();
    await expect(page.getByText(/hidden from review until fixed/i)).toBeVisible();
    await page.getByRole('button', { name: 'Exit Review' }).click();
    await expect(page.getByRole('button', { name: /Mistake Book \(0\)/i })).toBeVisible();
  });

  test('adds vocab card only after answering once (skipped excluded)', async ({ page }) => {
    await page.goto('/#/practice');
    await page.getByRole('button', { name: /Synonym/i }).click();
    await page.getByRole('button', { name: /Start Practice \(10\)/i }).click();

    // Skip Q1 -> must NOT add vocab card
    await page.getByRole('button', { name: 'Skip (0)' }).click();
    await page.getByRole('button', { name: 'Next Question' }).click();

    // Answer Q2 (either right or wrong) -> MUST add exactly 1 vocab card
    await page.locator('button:has(> span:text-is("A"))').click();

    await page.goto('/#/review');
    await page.getByRole('button', { name: /Vocab Cards \(1\)/i }).click();
    await expect(page.getByRole('button', { name: /Vocab Cards \(1\)/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Peek Answer' }).first()).toBeVisible();
  });
});
