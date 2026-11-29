import { expect, test, type Page } from "@playwright/test";
import { openRook } from "./rook-companion";
import puzzles from "../../../scripts/material/follow-up-puzzles.generated.json" with { type: "json" };
import { tacticFrame } from "../../../src/domain/analysis/line-storyboard";

test.use({ viewport: { width: 320, height: 760 }, reducedMotion: "reduce" });

test("Rook can be moved and opens Today's practice controls", async ({
  page,
}) => {
  await page.goto("/?ui=board-first");
  const launcher = page.getByRole("button", { name: "Talk to Rook" });
  await expect(launcher).toBeVisible();
  await expect(launcher).toHaveAttribute("aria-expanded", "false");
  const original = await launcher.boundingBox();
  if (!original) throw new Error("Rook must have a position on Today");
  const tabs = await page
    .getByRole("navigation", { name: "Primary navigation" })
    .boundingBox();
  if (!tabs) throw new Error("Today must show primary navigation");
  expect(original.x + original.width).toBeCloseTo(tabs.x + tabs.width - 12);
  expect(original.y + original.height).toBeCloseTo(tabs.y - 12);
  await launcher.press("ArrowLeft");
  await expect
    .poll(async () => (await launcher.boundingBox())?.x)
    .toBeLessThan(original.x);
  const moved = await launcher.boundingBox();
  await expect(launcher).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect
    .poll(async () => (await launcher.boundingBox())?.x)
    .toBeCloseTo(moved?.x ?? original.x, 0);

  await launcher.press("Enter");
  const talk = page.getByRole("dialog", { name: "Talk to Rook" });
  await expect(talk).toBeVisible();
  await expect(
    talk.getByRole("button", { name: "Speak to Rook" }),
  ).toBeInViewport();
  const close = talk.getByRole("button", { name: "Close Rook" });
  await expect(close).toHaveText("✕");
  await close.click();
  await expect(talk).toBeHidden();
  await expect(launcher).toBeFocused();

  await launcher.click();
  const input = talk.getByRole("textbox", { name: "Ask Rook" });
  await input.fill("Show my progress");
  await input.press("Enter");
  await expect(page.getByRole("heading", { name: "Your sky" })).toBeVisible();
  await expect(talk).toHaveCount(0);
});

async function pretendToHear(page: Page, transcript: string, isFinal = true) {
  await page.addInitScript(
    ({ transcript, isFinal }) => {
      class Recognition {
        processLocally = true;
        onstart: (() => void) | null = null;
        onsoundstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onresult: ((event: { results: unknown }) => void) | null = null;

        static available() {
          return Promise.resolve("available");
        }

        start() {
          window.setTimeout(() => {
            this.onstart?.();
            this.onsoundstart?.();
            this.onresult?.({
              results: [{ isFinal, 0: { transcript } }],
            });
          }, 50);
        }

        stop() {
          this.onend?.();
        }

        abort() {
          this.onend?.();
        }
      }

      Object.assign(window, { SpeechRecognition: Recognition });
    },
    { transcript, isFinal },
  );
}

test("a spoken tab name opens Games from Today even offline", async ({
  page,
  context,
}) => {
  await pretendToHear(page, "Go to Games");
  await page.goto("/?ui=board-first");
  await page.getByRole("button", { name: "Talk to Rook" }).click();
  await context.setOffline(true);
  await openRook(page);
  await page.getByRole("button", { name: "Speak to Rook" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("button", { name: "Games" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("dialog", { name: "Talk to Rook" })).toHaveCount(
    0,
  );
});

for (const input of ["typed", "spoken"] as const) {
  test(`opens a checked fork position for a ${input} practice request`, async ({
    page,
    context,
  }) => {
    const request = "I want to practice forks";
    if (input === "spoken") await pretendToHear(page, request);
    await page.goto("/?ui=board-first");
    await page.getByRole("button", { name: "Talk to Rook" }).click();
    await context.setOffline(true);
    const dialog = page.getByRole("dialog", { name: "Talk to Rook" });
    if (input === "spoken") {
      await dialog.getByRole("button", { name: "Speak to Rook" }).click();
    } else {
      const ask = dialog.getByRole("textbox", { name: "Ask Rook" });
      await ask.fill(request);
      await ask.press("Enter");
    }
    await expect(page).toHaveURL(/#moment\/puzzle%3A/);
    await expect(
      page.getByRole("button", { name: "Leave this position" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("textbox", { name: "Ask Rook" }),
    ).toBeVisible();
    const id = decodeURIComponent(new URL(page.url()).hash).replace(
      "#moment/puzzle:",
      "",
    );
    const puzzle = puzzles.puzzles.find((entry) => entry.id === id);
    const best = puzzle?.solution[0];
    if (!puzzle || !best)
      throw new Error("Rook must open an installed checked puzzle");
    expect(
      tacticFrame(
        puzzle.fen,
        best,
        puzzle.fen.split(" ")[1] === "b" ? "b" : "w",
      )?.kind,
    ).toBe("fork");
  });
}

test("explains when a recognized practice action is unavailable", async ({
  page,
}) => {
  await page.goto("/?ui=board-first");
  await page.getByRole("button", { name: "Talk to Rook" }).click();
  const dialog = page.getByRole("dialog", { name: "Talk to Rook" });
  const ask = dialog.getByRole("textbox", { name: "Ask Rook" });
  await ask.fill("I want to practise calculating a line");
  await ask.press("Enter");
  await expect(
    dialog.getByText(
      "I haven't found a checked line to calculate in your games yet.",
    ),
  ).toBeVisible();
  await expect(ask).toBeEnabled();
  await expect(
    page.getByRole("heading", { name: "Warm-up position" }),
  ).toBeVisible();
});

test("keeps the microphone meter and words in view during a Moment", async ({
  page,
}) => {
  await pretendToHear(page, "Show the line", false);
  await page.goto("/?ui=board-first");
  await page.getByRole("button", { name: "Try the warm-up" }).click();
  await openRook(page);
  await page.getByRole("button", { name: "Speak to Rook" }).click();
  const meter = page.getByRole("meter", { name: "Microphone input level" });
  await expect(meter).toHaveAttribute("aria-valuetext", "Sound detected");
  await expect(page.getByText("“Show the line”")).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "Stop listening" }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(meter).toHaveCount(0);
});
