import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

const pgn =
  '[White "Maya"]\n[Black "Me"]\n[Result "1/2-1/2"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 1/2-1/2';

async function openReview(page: Page) {
  await page.clock.install();
  await page.goto("/?ui=board-first#import");
  await page.getByLabel("Paste completed PGN games").fill(pgn);
  await page.getByRole("radio", { name: "I played Black" }).check();
  await page.getByRole("button", { name: "Import games", exact: true }).click();
  const board = page.getByRole("grid", { name: /after 0 moves/ });
  await expect(board).toBeVisible({ timeout: 20_000 });
  await page.clock.runFor(5_000);
  await expect(page.getByRole("grid", { name: /after 5 moves/ })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
}

async function ask(page: Page, words: string) {
  const input = page.getByRole("textbox", { name: "Ask Rook" });
  await input.fill(words);
  await input.press("Enter");
}

test("Rook verifies the pin from the paused replay and returns to the same ply", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await openReview(page);
  const bubble = page.locator(".rook-bubble__text");
  const knight = page.getByRole("gridcell", { name: /^Black knight on c6/ });

  await expect(page.getByRole("textbox", { name: "Ask Rook" })).toBeVisible();
  await ask(page, "Is the knight pinned?");
  await expect(bubble).toContainText(/Which knight.*c6.*g8/);
  await ask(page, "c6");
  await expect(bubble).toContainText("Nce7 is legal.");
  await knight.click();
  await ask(page, "Is this pinned?");
  await expect(bubble).toContainText(/b5.*c6.*d7.*e8.*Nce7/);
  await expect(page.locator(".chess-board__square--outline-coral")).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Show why" }).click();
  await expect(page.locator(".chess-board__square--outline-coral")).toHaveCount(
    4,
  );

  await ask(page, "What if that pawn moves to d6?");
  await expect(bubble).toContainText(/d7 is empty.*c6.*e8/);
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on d6/ }),
  ).toBeVisible();
  await expect(page.getByRole("grid", { name: /White to move/ })).toBeVisible();

  await ask(page, "Can the knight jump away now?");
  await expect(bubble).toContainText(
    /White to move.*O-O.*no legal move from c6/,
  );
  await expect(
    page.getByRole("gridcell", { name: /^White king on g1/ }),
  ).toBeVisible();
  await expect(page.getByRole("grid", { name: /Black to move/ })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath("rook-pin-320.png"),
    fullPage: true,
    animations: "disabled",
  });

  await ask(page, "Go back to before the pawn move");
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*Black to move/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on d7/ }),
  ).toBeVisible();
  await ask(page, "Is the c6 knight pinned?");
  await expect(bubble).toContainText("Nce7");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
});

test("spoken questions use the displayed board, and pending speech expires when leaving it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 760 });
  await page.addInitScript(() => {
    class FakeRecognition {
      processLocally = true;
      onstart: (() => void) | undefined;
      onresult: ((event: { results: unknown[] }) => void) | undefined;
      onend: (() => void) | undefined;
      static available() {
        return Promise.resolve("available");
      }
      start() {
        const send = this.onresult;
        window.addEventListener(
          "rook-test-speech",
          (event) => {
            if (
              event instanceof CustomEvent &&
              typeof event.detail === "string"
            ) {
              const text = event.detail;
              send?.({
                results: [
                  Object.assign([{ transcript: text }], { isFinal: true }),
                ],
              });
            }
          },
          { once: true },
        );
        this.onstart?.();
      }
      stop() {
        this.onend?.();
      }
      stopSilently = () => undefined;
      abort = this.stopSilently;
    }
    Object.assign(window, {
      SpeechRecognition: FakeRecognition,
      webkitSpeechRecognition: FakeRecognition,
    });
  });
  await openReview(page);
  const bubble = page.locator(".rook-bubble__text");
  const speak = async (text: string) => {
    await page.getByRole("button", { name: "Speak to Rook" }).click();
    await expect(
      page.getByRole("button", { name: "Stop listening" }),
    ).toBeVisible();
    await page.evaluate(
      (text) =>
        window.dispatchEvent(
          new CustomEvent("rook-test-speech", { detail: text }),
        ),
      text,
    );
  };
  await speak("Is the knight on c six pinned?");
  await expect(bubble).toContainText("Nce7 is legal.");
  await speak("What if that pawn moves to d six?");
  await expect(bubble).toContainText("d7 is empty");
  await speak("Can the knight jump away now?");
  await expect(bubble).toContainText("Black has no legal move from c6");
  await page.screenshot({
    path: test.info().outputPath("rook-pin-420.png"),
    fullPage: true,
    animations: "disabled",
  });
  await speak("Go back to before the pawn move");
  await expect(bubble).toHaveText("Back before the pawn move.");

  await page.getByRole("button", { name: "Speak to Rook" }).click();
  await expect(
    page.getByRole("button", { name: "Stop listening" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.clock.runFor(1_000);
  await expect(page.getByRole("grid", { name: /after 6 moves/ })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("rook-test-speech", { detail: "Is c six pinned?" }),
    ),
  );
  await expect(bubble).not.toContainText("Nce7");
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on a6/ }),
  ).toBeVisible();
});

test("a board move and a concept question stay outside the saved game", async ({
  page,
}) => {
  await openReview(page);
  const bubble = page.locator(".rook-bubble__text");
  await page.getByRole("gridcell", { name: /^Black knight on c6/ }).click();
  await page.getByRole("gridcell", { name: /^Empty e7/ }).click();
  await expect(bubble).toContainText("Nce7");
  await expect(page.getByText("Preview · not played")).toBeVisible();
  await ask(page, "What’s an outpost?");
  await expect(bubble).toContainText("without an enemy pawn driving it away");
  await expect(
    page.getByRole("gridcell", { name: /^Black knight on e7/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Reset/ }).click();
  await expect(
    page.getByRole("gridcell", { name: /^Black knight on c6/ }),
  ).toBeVisible();
  await expect(page.getByRole("grid", { name: /after 5 moves/ })).toBeVisible();
});
