import { chromium, expect, test } from "@playwright/test";
import { resolve } from "node:path";

for (const { width, reducedMotion } of [
  { width: 320, reducedMotion: "no-preference" },
  { width: 420, reducedMotion: "reduce" },
] as const) {
  test(`Rook reacts to a verified solve offline at ${String(width)} px`, async () => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      viewport: { width, height: 760 },
      reducedMotion,
      args: ["--enable-unsafe-extension-debugging"],
      ignoreDefaultArgs: ["--disable-extensions"],
    });
    try {
      const browser = context.browser();
      if (!browser) throw new Error("No extension-capable Chrome connection.");
      const cdp = await browser.newBrowserCDPSession();
      const { id } = await cdp.send("Extensions.loadUnpacked", {
        path: resolve("extension/dist"),
      });
      const page = await context.newPage();
      await page.goto(`chrome-extension://${id}/index.html?panel=1`);
      await context.setOffline(true);
      await page.getByRole("button", { name: "Try the warm-up" }).click();
      const board = page.getByRole("grid").first();
      await expect(board).toBeInViewport({ ratio: 1 });
      await board.getByRole("gridcell", { name: /^White queen on g4/ }).click();
      await board.getByRole("gridcell", { name: /^Black pawn on g5/ }).click();
      const done = page.getByRole("button", { name: "Done ✓" });
      await expect(done).toBeVisible({ timeout: 30_000 });

      const rook = page.locator(".rook-character[data-mood='happy']");
      await expect(rook).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("rook-solved.png"),
        animations: "disabled",
      });
      await expect(rook.locator(".rook-character__pose")).toHaveCSS(
        "background-position-x",
        "66.6667%",
        { timeout: 1_000 },
      );
      await expect(rook.locator(".rook-character__actor")).toHaveCSS(
        "animation-name",
        reducedMotion === "reduce" ? "none" : "rook-hop",
      );
      await expect(board).toBeInViewport({ ratio: 1 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);

      await done.click();
      await expect(
        page.getByRole("dialog", { name: "You spotted it! ✨" }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
