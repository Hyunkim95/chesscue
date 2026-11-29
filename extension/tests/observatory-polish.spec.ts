import { chromium, expect, test } from "@playwright/test";
import { resolve } from "node:path";

async function openPanel(
  width: number,
  reducedMotion: "reduce" | "no-preference",
) {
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
    await context.setOffline(true);
    return {
      context,
      page: await context.newPage(),
      url: `chrome-extension://${id}/index.html?panel=1`,
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}

test("Observatory sound effects are opt-in, persistent, and local", async () => {
  const { context, page, url } = await openPanel(320, "reduce");
  try {
    const sounds: string[] = [];
    page.on("console", (message) => {
      const text = message.text();
      if (text.startsWith("test-audio:")) sounds.push(text);
    });
    await page.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- The wrapper passes the current media element to call().
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        const src = this.src;
        const started = play.call(this);
        void started.then(
          () => {
            console.debug(`test-audio:${src}`);
          },
          () => undefined,
        );
        return started;
      };
    });
    await page.goto(url);
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    const sky = nav.getByRole("button", { name: "Sky" });
    const profile = page.getByRole("button", { name: "Profile" });
    await sky.click();
    await expect(page.getByRole("heading", { name: "Your sky" })).toBeVisible();
    await profile.click();
    const soundEffects = page.getByRole("switch", { name: "Sound effects" });
    await expect(soundEffects).not.toBeChecked();
    expect(sounds).toEqual([]);

    await soundEffects.click();
    await expect.poll(() => sounds.at(-1)).toMatch(/\/move-[^/]+\.ogg$/);
    await page.reload();
    await expect(soundEffects).toBeChecked();
    await sky.click();
    await expect.poll(() => sounds.at(-1)).toMatch(/\/sky-arrival-[^/]+\.ogg$/);

    await nav.getByRole("button", { name: /^Today/ }).click();
    await page.getByRole("button", { name: "Try the warm-up" }).click();
    const board = page.getByRole("grid").first();
    await board.getByRole("gridcell", { name: /^White queen on g4/ }).click();
    await board.getByRole("gridcell", { name: /^Black pawn on g5/ }).click();
    await expect.poll(() => sounds.at(-1)).toMatch(/\/capture-[^/]+\.ogg$/);
    await page.getByRole("button", { name: "Done ✓" }).click();
    await expect
      .poll(() => sounds.at(-1))
      .toMatch(/\/moment-complete-[^/]+\.ogg$/);

    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Continue" })
      .click();
    await page.getByRole("button", { name: /See your sky/ }).click();
    await expect.poll(() => sounds.at(-1)).toMatch(/\/sky-arrival-[^/]+\.ogg$/);
    await profile.click();
    await soundEffects.click();
    await expect(soundEffects).not.toBeChecked();
    const count = sounds.length;
    await sky.click();
    await expect(page.getByRole("heading", { name: "Your sky" })).toBeVisible();
    expect(sounds).toHaveLength(count);
  } finally {
    await context.close();
  }
});

test("the board skeleton shows just the floating Rook while local history opens", async () => {
  const { context, page, url } = await openPanel(320, "reduce");
  try {
    await page.addInitScript(() => {
      // Hold an older database connection so the app's schema upgrade waits.
      const request = indexedDB.open("adaptive-chess-tutor", 1);
      request.onsuccess = () => {
        const database = request.result;
        document.addEventListener(
          "release-test-db",
          () => {
            database.close();
          },
          { once: true },
        );
      };
    });
    await page.goto(url);
    const skeleton = page.locator(".skeleton-screen");
    await expect(skeleton).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Talk to Rook" }),
    ).toBeVisible();
    await expect(skeleton.locator(".rook-character")).toHaveCount(0);
    await expect(
      page.locator("[data-rook-companion] .rook-character"),
    ).toHaveCount(1);
    await page.evaluate(() => {
      document.dispatchEvent(new Event("release-test-db"));
    });
    await expect(
      page.getByRole("heading", { name: "Warm-up position" }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test("Today’s Play it button fills its row and stays clear of Rook", async () => {
  const { context, page, url } = await openPanel(320, "reduce");
  try {
    await page.goto(url);
    await page.getByRole("button", { name: "Try the warm-up" }).click();
    await page.getByRole("button", { name: "Show me" }).click();
    await page.getByRole("button", { name: "Done ✓" }).click();
    await page
      .getByRole("dialog", { name: "Not this time" })
      .getByRole("button", { name: "Continue" })
      .click();
    await page.goto(url + "#today");
    const play = page.getByRole("button", { name: "Play it", exact: true });

    for (const width of [320, 420]) {
      await page.setViewportSize({ width, height: 760 });
      await expect(play).toBeInViewport({ ratio: 1 });
      await expect
        .poll(() =>
          play.evaluate((button) => {
            const bounds = button.getBoundingClientRect();
            return (
              button.parentElement?.getBoundingClientRect().width ===
                bounds.width &&
              document
                .elementFromPoint(
                  bounds.right - 8,
                  bounds.top + bounds.height / 2,
                )
                ?.closest("button") === button
            );
          }),
        )
        .toBe(true);
    }
    await play.click();
    await expect(page.getByRole("grid").first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("one Rook travels with the player and opens chat on entry only in Moments", async () => {
  const { context, page, url } = await openPanel(420, "no-preference");
  try {
    await page.goto(url);
    const rook = page.getByRole("button", { name: "Talk to Rook" });
    const character = rook.locator(".rook-character");
    const ask = page.getByRole("textbox", { name: "Ask Rook" });
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    await rook.evaluate((node) => {
      node.setAttribute("data-test-same-rook", "yes");
    });
    await expect(character).toHaveCSS("width", "36px");
    await expect(rook).toHaveCSS("height", "60px");
    for (const tab of ["Sky", "Games", "Today"]) {
      await nav.getByRole("button", { name: tab, exact: true }).click();
      await expect(rook).toHaveAttribute("data-test-same-rook", "yes");
      await expect(character).toHaveCSS("width", "36px");
      await expect(rook).toHaveCSS("height", "60px");
      await expect(ask).toHaveCount(0);
    }

    await page.getByRole("button", { name: "Try the warm-up" }).click();
    const board = page.getByRole("grid").first();
    await expect(rook).toHaveAttribute("data-test-same-rook", "yes");
    await expect(ask).toBeInViewport({ ratio: 1 });
    await expect(character).toHaveCSS("width", "36px");
    await expect(rook).toHaveCSS("height", "60px");
    await expect(ask).not.toBeFocused();
    const caption = page.locator(".moment .rook-bubble--caption");
    await expect(caption).toBeVisible();
    await expect
      .poll(async () => {
        const [captionBounds, rookBounds] = await Promise.all([
          caption.boundingBox(),
          rook.boundingBox(),
        ]);
        return captionBounds && rookBounds
          ? rookBounds.y - captionBounds.y - captionBounds.height
          : -1;
      })
      .toBeGreaterThanOrEqual(0);
    expect(
      await caption.evaluate((el) => getComputedStyle(el, "::before").content),
    ).toBe("none");
    await page.getByRole("button", { name: "Close Rook" }).click();
    await expect(ask).toHaveCount(0);
    await expect(character).toHaveCSS("width", "36px");
    await expect(rook).toHaveCSS("height", "60px");
    await board.getByRole("gridcell", { name: /^White queen on g4/ }).click();
    await board.getByRole("gridcell", { name: /^Black pawn on g5/ }).click();
    await expect(page.locator(".rook-float__speech")).toContainText(
      /Want to see why/,
    );
    await expect(page.locator(".rook-float__speech")).toBeVisible();
    await expect(ask).toHaveCount(0);
    await rook.click();
    await expect(ask).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Speak to Rook" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Speak to Rook" })
      .click({ trial: true });
    await ask.press("Escape");
    await expect(ask).toHaveCount(0);
    await expect(rook).toBeFocused();
    const momentFrame = await page
      .locator(".moment .chess-board")
      .boundingBox();
    if (!momentFrame) throw new Error("Missing Moment board frame");

    await page.getByRole("button", { name: "Leave this position" }).click();
    await nav.getByRole("button", { name: "Play", exact: true }).click();
    await page.getByRole("button", { name: "Coached", exact: true }).click();
    await expect(rook).toHaveAttribute("data-test-same-rook", "yes");
    const coachedTitle = page.getByRole("heading", {
      name: "Play with Rook · Unrated",
    });
    await expect(coachedTitle.getByRole("status")).toHaveText("Your move");
    const playFrame = page.locator(".play-board");
    await expect
      .poll(async () => (await playFrame.boundingBox())?.width)
      .toBe(momentFrame.width);
    await expect(
      page
        .getByRole("group", { name: "Rook hints" })
        .getByRole("button", { name: "Hint", exact: true }),
    ).toBeVisible();
    await expect(ask).toHaveCount(0);
    await rook.click();
    await expect(page.getByRole("region", { name: "Rook chat" })).toBeVisible();
    const coachComposer = page.getByRole("textbox", { name: "Message Rook" });
    await expect(coachComposer).toBeVisible();
    await page.getByRole("button", { name: "Close Rook" }).click();
    await expect(coachComposer).toHaveCount(0);

    await page.getByRole("button", { name: "Back to game mode" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "Rated", exact: true }).click();
    const ratedTitle = page.getByRole("heading", { name: "Rated game" });
    await expect(ratedTitle.getByRole("status")).toHaveText("Your move");
    await expect
      .poll(async () => (await playFrame.boundingBox())?.width)
      .toBe(momentFrame.width);
    await expect(page.getByRole("grid").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Hint", exact: true }),
    ).toHaveCount(0);
    await expect(rook).toHaveCount(0);
    await expect(ask).toHaveCount(0);
    await expect(page.locator("[data-test-same-rook]")).toBeAttached();
  } finally {
    await context.close();
  }
});
