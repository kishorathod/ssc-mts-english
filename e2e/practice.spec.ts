import { expect, test } from '@playwright/test';

test.describe('Phase 1 Topic Practice (390x844)', () => {
  test('shows shortage notice, unchecked label, instant explanation, and hides reported questions', async ({
    page,
  }) => {
    await page.goto('/#/practice');

    await expect(page.getByRole('heading', { name: 'Topic Practice' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Synonym/i })).toContainText('10 available');

    // Select Synonym and request 20 -> shortage notice must appear
    await page.getByRole('button', { name: /Synonym/i }).click();
    await page.getByRole('button', { name: '20', exact: true }).click();
    await expect(page.getByText(/Only 10 questions available/i)).toBeVisible();

    // Start practice
    await page.getByRole('button', { name: /Start Practice \(10\)/i }).click();
    await expect(page.getByText('Q 1 / 10')).toBeVisible();
    await expect(page.getByText('unchecked')).toBeVisible();
    await expect(page.getByText(/Only 10 questions available/i)).toBeVisible();

    // Ensure no horizontal overflow on quiz screen
    const overflowLight = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflowLight).toBe(false);

    // Report question 1 and hide it from future sessions
    await page.getByRole('button', { name: 'Report', exact: true }).click();
    await page.getByLabel('Report wrong question').fill('Checking report hide flow');
    await page.getByRole('button', { name: /Report & hide/i }).click();
    await expect(page.getByText(/Question reported and hidden/i)).toBeVisible();

    // Toggle dark mode and verify no horizontal overflow
    await page.getByRole('button', { name: /switch to dark mode/i }).click();
    expect(
      await page.evaluate(() => document.documentElement.classList.contains('dark')),
    ).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    ).toBe(false);

    // Answer question 1 (click first option button inside question card)
    const firstOption = page.locator('button:has(> span:text-is("A"))');
    await firstOption.click();
    await expect(page.getByText(/\+3 Correct|-1 Wrong/)).toBeVisible();
    await expect(page.getByText(/Rule: vocab-synonym/)).toBeVisible();

    // Skip remaining 9 questions to reach summary
    await page.getByRole('button', { name: 'Next Question' }).click();
    for (let i = 2; i <= 10; i += 1) {
      await page.getByRole('button', { name: 'Skip (0)' }).click();
      const nextLabel = i === 10 ? 'Finish Session' : 'Next Question';
      await page.getByRole('button', { name: nextLabel }).click();
    }

    await expect(page.getByRole('heading', { name: 'Session Complete' })).toBeVisible();
    await expect(page.getByText(/1 reported question hidden/i)).toBeVisible();

    // Return to setup and confirm Synonym dropped from 10 -> 9 available
    await page.getByRole('button', { name: 'Choose Another Topic' }).click();
    await expect(page.getByRole('button', { name: /Synonym/i })).toContainText('9 available');
  });
});
