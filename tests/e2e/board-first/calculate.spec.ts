import { expect, test, type Page } from "@playwright/test";
import { openRook } from "./rook-companion";
import { Chess } from "chess.js";

// "Calculate it" (owner decision, 29 November 2026): a short forcing line
// the player missed in their own game comes back as a Calculate puzzle. The
// player gives the whole line, by typing, speaking or playing both sides,
// and Stockfish checks every move. Offline with no language model, so code
// alone reads the words.
//
// The game falls for Légal's mate in reverse: after 5...Bxd1 White has
// 6.Bxf7+ Ke7 7.Nd5#, but takes the queen back with 6.Kxd1.

test.use({ viewport: { width: 320, height: 760 } });

const ANALYSIS_TIMEOUT = 180_000;
const LEGAL = [
  "e4",
  "e5",
  "Nf3",
  "d6",
  "Bc4",
  "Bg4",
  "Nc3",
  "g6",
  "Nxe5",
  "Bxd1",
  "Kxd1",
  "dxe5",
];
// The ply of 6.Kxd1, the move the moment is about.
const MISSED_PLY = 11;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "LanguageModel", {
      configurable: true,
      value: undefined,
    });
    // Headless Chromium has no speech recognition. This one hears the
    // phrases a test puts in window.heard, then stays silent.
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      processLocally = true;
      onstart: (() => void) | null = null;
      onaudiostart: (() => void) | null = null;
      onresult: ((event: { results: unknown }) => void) | null = null;
      onerror: ((event: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      static available() {
        return Promise.resolve("available");
      }
      start() {
        setTimeout(() => {
          this.onstart?.();
          this.onaudiostart?.();
          const heard = (window as { heard?: string[] }).heard ?? [];
          const text = heard.shift();
          if (text === undefined) return;
          const result = Object.assign([{ transcript: text }], {
            isFinal: true,
          });
          this.onresult?.({ results: [result] });
          this.onend?.();
        }, 50);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.assign(window, {
      SpeechRecognition: FakeRecognition,
      webkitSpeechRecognition: FakeRecognition,
    });
  });
});

function legalGame(id: string) {
  const chess = new Chess();
  const moves = LEGAL.map((san, index) => {
    const move = chess.move(san);
    return {
      ply: index + 1,
      san: move.san,
      uci: move.lan,
      fenAfter: move.after,
      playedAt: new Date(Date.UTC(2026, 10, 28, 10, index)).toISOString(),
    };
  });
  return {
    schemaVersion: 1,
    id,
    origin: { type: "tutor", mode: "rated", opponentElo: 1450 },
    initialFen: new Chess().fen(),
    moves,
    pgn: chess.pgn(),
    playerColor: "white",
    result: "black-win",
    createdAt: moves[0]?.playedAt,
    completedAt: moves.at(-1)?.playedAt,
    curriculumVersion: "1.0.0",
    configurationVersion: "1.0.0",
    fingerprint: null,
  };
}

// Stores the game, then waits until the device has analysed it.
async function injectAnalysedGame(page: Page, id: string) {
  await page.goto("/?ui=board-first");
  await expect(page.locator(".today")).toBeVisible({ timeout: 20_000 });
  await page.evaluate(async (record) => {
    const request = indexedDB.open("adaptive-chess-tutor");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => {
        resolve(request.result);
      };
      request.onerror = () => {
        reject(new Error("IndexedDB did not open"));
      };
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("games", "readwrite");
      tx.objectStore("games").put(record);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(new Error("The game was not stored"));
      };
    });
    db.close();
  }, legalGame(id));
  await page.goto(`/?ui=board-first#result/${id}`);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Look at (them|it)$/ }),
  ).toBeVisible({ timeout: 90_000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

const square = (page: Page, name: string) =>
  page.getByRole("gridcell", { name: new RegExp(`^${name}`) });
const bubble = (page: Page) => page.locator(".rook-bubble__text");

async function typeLine(page: Page, words: string) {
  await openRook(page);
  const ask = page.getByRole("textbox", { name: "Ask Rook" });
  await expect(ask).toHaveAttribute("placeholder", "Say or type your line…");
  await ask.fill(words);
  await ask.press("Enter");
}

// Screenshots wait for slides and fades; Rook's idle breathing loops forever.
async function shot(page: Page, name: string) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(({ effect }) => effect?.getTiming().iterations !== Infinity)
        .map(({ finished }) => finished),
    ),
  );
  await page.screenshot({ path: test.info().outputPath(name) });
}

test("Today serves a missed short line as Calculate it, and a first line that holds is Calculated", async ({
  page,
  context,
}) => {
  test.setTimeout(ANALYSIS_TIMEOUT);
  await injectAnalysedGame(page, "11111111-2222-4333-8444-0000000000d1");
  await page.goto("/?ui=board-first");
  await expect(page.getByRole("heading", { name: "Calculate it" })).toBeVisible(
    { timeout: 30_000 },
  );
  await expect(
    page.getByText(
      "There's a line here. Give me your moves and his replies before you play.",
    ),
  ).toBeVisible();
  const calculate = page.getByRole("button", { name: "Calculate it" });
  const [button, column] = await Promise.all([
    calculate.boundingBox(),
    page.locator(".today .board-split__aside").boundingBox(),
  ]);
  if (!button || !column)
    throw new Error("Today's calculation action must be laid out");
  expect(button.width).toBeCloseTo(column.width);
  await shot(page, "calculate-today.png");
  await context.setOffline(true);
  await calculate.click();

  await expect(
    page.getByRole("heading", { name: /White to move/ }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText("Find the line: your moves and his replies."),
  ).toBeVisible();
  await expect(bubble(page)).toHaveText(
    "Say it, type it, or play it out for both sides. Each move with its square.",
  );
  // The microphone stays off until the player asks for it.
  await expect(
    page.getByRole("button", { name: "Stop listening" }),
  ).toHaveCount(0);
  await shot(page, "calculate-start.png");

  await typeLine(page, "bishop takes f7 check, king e7, knight d5 mate");
  await expect(bubble(page)).toHaveText(
    "Is this your line? Bxf7+, Ke7, Nd5#.",
    { timeout: 20_000 },
  );
  await expect(square(page, "Black pawn on f7")).toHaveAccessibleDescription(
    "Move 1 of your line: Bxf7+",
  );
  await shot(page, "calculate-confirm.png");
  await page.getByRole("button", { name: "Check my line" }).click();

  const sheet = page.getByRole("dialog", { name: "Calculated ✨" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // Spotted's 25, plus 2 for exploring the line.
  await expect(sheet.locator(".moment__xp")).toContainText("+27 XP", {
    timeout: 10_000,
  });
  await shot(page, "calculate-sheet.png");
});

test("a line played out on the board can break; the next line is a retry", async ({
  page,
  context,
}) => {
  test.setTimeout(ANALYSIS_TIMEOUT);
  const id = "11111111-2222-4333-8444-0000000000d2";
  await injectAnalysedGame(page, id);
  await page.goto(`/?ui=board-first#moment/${id}%3A${String(MISSED_PLY)}`);
  await expect(
    page.getByRole("heading", { name: /White to move/ }),
  ).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);

  // Words that fit no move are asked about, never guessed.
  await typeLine(page, "bishop flies to the moon");
  await expect(bubble(page)).toContainText(
    "I couldn’t read “bishop flies to the moon”",
    { timeout: 20_000 },
  );

  // Both sides played out on the board.
  await square(page, "White bishop on c4").click();
  await square(page, "Black pawn on f7").click();
  await expect(bubble(page)).toHaveText("Bxf7+. Keep going, or check it.");
  await square(page, "Black king on e8").click();
  await square(page, "Empty e7").click();
  await square(page, "White bishop on f7").click();
  await square(page, "Black knight on g8").click();
  await expect(bubble(page)).toHaveText(
    "Bxf7+, Ke7, Bxg8. Keep going, or check it.",
  );
  await page.getByRole("button", { name: "↶ Undo" }).click();
  await expect(bubble(page)).toHaveText("Bxf7+, Ke7. Keep going, or check it.");
  await square(page, "White bishop on f7").click();
  await square(page, "Black knight on g8").click();
  await shot(page, "calculate-played-out.png");
  await page.getByRole("button", { name: "Check my line" }).click();
  const replay = page.getByRole("group", { name: "Step through the line" });
  await expect(replay).toContainText("1 / 4", { timeout: 30_000 });
  await expect(square(page, "White bishop on f7")).toBeVisible();
  await expect(square(page, "Black king on e7")).toBeVisible();
  await expect(square(page, "White bishop on g8")).toBeVisible();
  await expect(bubble(page)).toHaveText("Your line breaks at Bxg8.");
  const retry = page.getByRole("button", { name: "↺ Try another line" });
  await expect(retry).toHaveCount(0);
  await shot(page, "calculate-paused.png");

  await replay.getByRole("button", { name: "Show Rook’s reply" }).click();
  await expect(replay).toContainText("4 / 4");
  await expect(page.getByText("Rook’s reply", { exact: true })).toBeVisible();
  await expect(bubble(page)).toContainText("the forced mate is gone");
  await expect(retry).toBeVisible();
  // Rook never names the answer.
  await expect(page.getByText(/Nd5/)).toHaveCount(0);
  await shot(page, "calculate-breaks.png");

  // The next line, spoken.
  await retry.click();
  await expect(square(page, "White bishop on c4")).toBeVisible();
  await page.evaluate(() => {
    Object.assign(window, {
      heard: ["bishop takes f7 check then king e7 then knight d5 mate"],
    });
  });
  await openRook(page);
  await page.getByRole("button", { name: "Speak to Rook" }).click();
  await expect(bubble(page)).toHaveText(
    "Is this your line? Bxf7+, Ke7, Nd5#.",
    { timeout: 20_000 },
  );
  await page.getByRole("button", { name: "Check my line" }).click();
  const sheet = page.getByRole("dialog", { name: "Found the line on a retry" });
  await expect(sheet).toBeVisible({ timeout: 30_000 });
  // A retry's 15, plus 2 for each line explored.
  await expect(sheet.locator(".moment__xp")).toContainText("+19 XP", {
    timeout: 10_000,
  });
});

test("a Spot puzzle takes no line", async ({ page }) => {
  await page.goto("/?ui=board-first#moment/puzzle%3A0HfcA");
  await expect(
    page.getByRole("heading", { name: /White to move/ }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", {
      name: /Say your line|Try another line|Check my line/,
    }),
  ).toHaveCount(0);
  await openRook(page);
  await expect(
    page.getByRole("textbox", { name: "Ask Rook" }),
  ).not.toHaveAttribute("placeholder", "Say or type your line…");
});

test("a practice request opens Today's position or a matching calculation directly", async ({
  page,
  context,
}) => {
  test.setTimeout(ANALYSIS_TIMEOUT);
  const gameId = "11111111-2222-4333-8444-0000000000d3";
  await injectAnalysedGame(page, gameId);
  await page.goto("/?ui=board-first");
  await context.setOffline(true);
  const dialog = page.getByRole("dialog", { name: "Talk to Rook" });
  const launcher = page.getByRole("button", { name: "Talk to Rook" });
  const leave = page.getByRole("button", { name: "Leave this position" });

  await launcher.click();
  const ask = dialog.getByRole("textbox", { name: "Ask Rook" });
  await ask.fill("I don't know what to practise");
  await ask.press("Enter");
  await expect(leave).toBeVisible();
  await expect(ask).toBeVisible();
  await leave.click();

  await launcher.click();
  await page.evaluate(() => {
    Object.assign(window, { heard: ["I'm so bad at calculating the moves"] });
  });
  await dialog.getByRole("button", { name: "Speak to Rook" }).click();
  await expect(page).toHaveURL(new RegExp(`#moment/${gameId}%3A11$`));
  await expect(
    page.getByText("Find the line: your moves and his replies."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(ask).toBeVisible();
  await shot(page, "today-talk-calculate.png");
});
