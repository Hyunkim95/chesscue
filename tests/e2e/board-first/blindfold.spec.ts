import { expect, test, type Page } from "@playwright/test";

// Blindfold play (owner decision, 28 November 2026): the board stays hidden,
// the player says or types each move, code reads plain moves and Firebase AI
// Logic's hybrid reader reads the rest. Gemini is answered here.

async function openBlindfold(page: Page) {
  await page.goto("/?ui=board-first#play-mode");
  await page.getByRole("button", { name: /Blindfold/ }).click();
  await expect(page.getByRole("img", { name: "Board hidden" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("grid")).toHaveCount(0);
}

async function say(page: Page, words: string) {
  await page.getByRole("textbox", { name: "Your move" }).fill(words);
  await page.getByRole("button", { name: "Play move", exact: true }).click();
}

for (const width of [320, 420])
  test(`plays a blindfold game by words, peeks and reveals the board at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const asked: string[] = [];
    await page.route("**/*:generateContent*", async (route) => {
      asked.push(route.request().postData() ?? "");
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ choice: "move-e2e4" }) }],
              },
            },
          ],
        }),
      });
    });
    await openBlindfold(page);
    const bubble = page.locator(".rook-bubble__text");

    // Words code cannot read go to the hybrid reader, which may only pick a
    // legal move. With no Nano in this browser, the cloud answers.
    await say(page, "the king's pawn, two squares up");
    await expect(
      page.getByText("Read by Gemini Flash in the cloud"),
    ).toBeVisible();
    await expect(bubble).toHaveText("I heard e4. Play it?");
    await expect(
      page.getByRole("img", { name: "Board hidden" }),
    ).not.toContainText("Last move");
    await page.getByRole("button", { name: "Play e4", exact: true }).click();
    await expect(bubble).toContainText("You played e4");
    expect(asked).toHaveLength(1);
    await expect(bubble).toContainText(/I play [^.]+\./, { timeout: 30_000 });
    await expect(page.getByRole("img", { name: "Board hidden" })).toContainText(
      /Last move\s*Rook ·/,
    );

    // A plain move is read by code, never sent to a model.
    await say(page, "knight to f3");
    await expect(page.getByText("Read by ChessCue")).toBeVisible();
    await expect(bubble).toContainText(/You played Nf3\./, {
      timeout: 30_000,
    });
    expect(asked).toHaveLength(1);

    // Peek shows the board for a moment and counts.
    await page.getByRole("button", { name: "Peek 3 s" }).click();
    await expect(
      page.getByRole("grid", { name: "Peek at the board" }),
    ).toBeVisible();
    await expect(page.getByText("1 peek", { exact: true })).toBeVisible();
    await expect(page.getByRole("grid")).toHaveCount(0, { timeout: 5_000 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: test.info().outputPath(`blindfold-${String(width)}.png`),
    });

    // Resigning reveals the board with what read each move.
    await page.getByRole("button", { name: "Resign game" }).click();
    await expect(
      page.getByRole("grid", { name: "The board, revealed" }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Blindfold game over · 1 peek/)).toContainText(
      "Moves read 1 by ChessCue, 1 by Gemini Flash in the cloud",
    );
    await page.screenshot({
      path: test.info().outputPath(`blindfold-end-${String(width)}.png`),
    });
    // Then the replay of the finished game, as after any game.
    await page.getByRole("button", { name: "See the game" }).click();
    await expect(page.getByRole("img", { name: "Board hidden" })).toHaveCount(
      0,
    );
  });

test("says plainly when it cannot read a move, and offers choices for a few", async ({
  page,
}) => {
  await page.route("**/*:generateContent*", (route) => route.abort());
  await openBlindfold(page);
  await page
    .getByRole("textbox", { name: "Your move" })
    .fill("something completely different");
  await page.getByRole("button", { name: "Play move", exact: true }).click();
  await expect(page.locator(".rook-bubble__text")).toContainText(
    "I couldn't read “something completely different” as a move.",
  );
  await expect(
    page.getByRole("img", { name: "Board hidden" }),
  ).not.toContainText("Last move");
});

test("a new typed move replaces an incorrect model reading before it is played", async ({
  page,
}) => {
  await page.route("**/*:generateContent*", async (route) => {
    await route.fulfill({
      json: {
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ choice: "move-f2f4" }) }],
            },
          },
        ],
      },
    });
  });
  await openBlindfold(page);
  await say(page, "the king's pawn, two squares up");
  await expect(page.locator(".rook-bubble__text")).toHaveText(
    "I heard f4. Play it?",
  );
  await expect(
    page.getByRole("img", { name: "Board hidden" }),
  ).not.toContainText("Last move");
  await say(page, "e4");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    "You played e4.",
  );
  await expect(page.getByText("Read by ChessCue")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Play f4", exact: true }),
  ).toHaveCount(0);
});
