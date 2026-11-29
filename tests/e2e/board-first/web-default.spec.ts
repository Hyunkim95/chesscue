import { expect, test } from "@playwright/test";

// On the web, a first visit opens the same board-first app as the extension
// side panel (owner decision, 28 November 2026).
test.use({ storageState: { cookies: [], origins: [] } });

for (const width of [1280, 768, 375])
  test(`a first web visit opens board-first Today at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: /tabs|primary/i });
    await expect(tabs.getByRole("button", { name: "Today" })).toBeVisible({
      timeout: 30_000,
    });
    for (const name of ["Play", "Sky", "Games"])
      await expect(tabs.getByRole("button", { name })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.waitForTimeout(800);
    await page.screenshot({
      path: test.info().outputPath(`web-default-${String(width)}.png`),
      fullPage: true,
    });
  });

test("desktop Profile keeps account controls beside progress and clear of Rook", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto("/");
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  const rankPath = page.getByRole("region", { name: "Rank path" });
  const settings = page.getByRole("region", { name: "Settings" });
  const account = settings.getByRole("button", { name: "Account settings" });
  await expect(account).toBeInViewport({ ratio: 1 });
  await account.click({ trial: true });

  const [rank, preferences, rook] = await Promise.all([
    rankPath.boundingBox(),
    settings.boundingBox(),
    page.getByRole("button", { name: "Talk to Rook" }).boundingBox(),
  ]);
  if (!rank || !preferences || !rook) throw new Error("Missing profile layout");
  expect(preferences.x).toBeGreaterThan(rank.x + rank.width);
  expect(preferences.y).toBeCloseTo(rank.y);
  expect(preferences.x + preferences.width).toBeLessThanOrEqual(rook.x);
});
