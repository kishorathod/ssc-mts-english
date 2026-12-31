import { expect, test } from '@playwright/test';

test.describe('Phase 0 mobile shell (390x844)', () => {
  test('renders home, toggles dark mode, navigates tabs without horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'SSC MTS English Prep' })).toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasOverflow).toBe(false);

    // Toggle dark mode
    const toggleBtn = page.getByRole('button', { name: /switch to dark mode/i });
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.click();
    const isDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    );
    expect(isDark).toBe(true);

    // Verify large tap target for nav links
    const navLinks = page.locator('nav a');
    await expect(navLinks).toHaveCount(5);
    const box = await navLinks.first().boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    // Navigate to Practice placeholder
    await navLinks.nth(1).click();
    await expect(page.getByRole('heading', { name: 'Topic Practice' })).toBeVisible();
    await expect(page.getByText('Scheduled for Phase 1')).toBeVisible();
  });
});
