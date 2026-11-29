import { expect, test } from "@playwright/test";
import { openRook } from "./rook-companion";

test("Rook previews an explicit typed move offline without Nano", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.addInitScript(() => {
    Object.defineProperty(window, "LanguageModel", {
      configurable: true,
      value: undefined,
    });
  });
  await page.goto("/?ui=board-first#moment/puzzle%3A0HfcA");
  await expect(
    page.getByRole("heading", { name: /White to move/ }),
  ).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);

  const rook = page.getByRole("gridcell", { name: /^White rook on f1/ });
  await expect(rook).toBeVisible();
  await openRook(page);
  const ask = page.getByRole("textbox", { name: "Ask Rook" });
  await ask.fill("Why not Rf2?");
  await ask.press("Enter");
  await expect(page.getByText("Rook understood · what-if · Rf2")).toBeVisible();
  await expect(ask).toBeEnabled({ timeout: 12_000 });
  await expect(page.getByText("Preview · not played")).toBeVisible();
  await expect(rook).toHaveCount(0);
  await expect(page.getByLabel("Your tries")).toHaveCount(0);

  await page.getByRole("button", { name: /Reset/ }).click();
  await expect(rook).toBeVisible();
});
