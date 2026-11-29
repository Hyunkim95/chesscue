import { readFileSync } from "node:fs";

import { expect, test, type Page, type Route } from "@playwright/test";
import { openRook } from "./rook-companion";

test.use({ reducedMotion: "reduce" });

const pgn = readFileSync(
  new URL("../../../demo/rook-hybrid/review.pgn", import.meta.url),
  "utf8",
);

async function openReview(
  page: Page,
  record = pgn,
  ply = 5,
  side: "White" | "Black" = "Black",
) {
  const start = new Date();
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  await page.goto("/?ui=board-first#import");
  await page.getByLabel("Paste completed PGN games").fill(record);
  await page.getByRole("radio", { name: `I played ${side}` }).check();
  await page.getByRole("button", { name: "Import games", exact: true }).click();
  const board = page.getByRole("grid", { name: /after 0 moves/ });
  await expect(board).toBeVisible({ timeout: 20_000 });
  const target = page.getByRole("grid", {
    name: new RegExp(`after ${String(ply)} moves`),
  });
  const pause = page.getByRole("button", { name: "Pause", exact: true });
  const keepWatching = page.getByRole("button", { name: "Keep watching" });
  // Advance in small steps so a timer that is rescheduled by a marker update
  // can still fire and the replay stops at the exact ply for the question.
  await expect
    .poll(
      async () => {
        if (await keepWatching.isVisible()) await keepWatching.click();
        if ((await target.isVisible()) && (await pause.isVisible()))
          return true;
        await page.clock.runFor(500);
        return false;
      },
      { intervals: [10], timeout: 15_000 },
    )
    .toBe(true);
  await pause.click();
  await page.clock.resume();
}

async function ask(page: Page, words: string) {
  await openRook(page);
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

  await openRook(page);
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
    await openRook(page);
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

  await openRook(page);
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

async function modelReply(
  route: Route,
  action: Record<string, string | number>,
) {
  await route.fulfill({
    json: {
      candidates: [
        {
          content: { role: "model", parts: [{ text: JSON.stringify(action) }] },
          finishReason: "STOP",
        },
      ],
    },
  });
}

test("online interpretation checks an objection against the prior pin on the displayed board", async ({
  page,
}) => {
  const received: string[] = [];
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (!body.includes("referencedPinSubject")) {
      await route.abort();
      return;
    }
    received.push(body);
    await modelReply(route, {
      action: "inspect-pin",
      target: received.length === 3 ? "a3" : "c6",
      ...(received.length === 2 ? { piece: "n" } : { blocker: "d7" }),
      ...(received.length === 4 ? { piece: "r" } : {}),
    });
  });
  await openReview(page);
  const bubble = page.locator(".rook-bubble__text");
  await ask(page, "Is the knight on c6 pinned?");
  const previous = await bubble.innerText();
  expect(previous).toContain("Nce7 is legal.");

  const objection =
    "But the pawn on d7 blocks the bishop's line to the king, right?";
  await ask(page, objection);
  await expect(bubble).toContainText(/d7.*block.*e8.*Nce7/i);
  expect(received).toHaveLength(1);
  expect(received[0]).toContain(objection);
  expect(received[0]).toContain("Is the knight on c6 pinned?");
  expect(received[0]).toContain("r1bqkbnr/pppp1ppp/2n5/1B2p3/");
  await expect(page.locator(".rook-bubble__understood")).toHaveText(
    "Gemini Flash understood",
  );
  await expect(page.locator(".chess-board__square--outline-coral")).toHaveCount(
    4,
  );
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*Black to move/ }),
  ).toBeVisible();

  await ask(
    page,
    "Does that pawn interrupt the bishop's attack down the diagonal?",
  );
  await expect.poll(() => received.length).toBe(2);
  await expect(bubble).toContainText(/d7.*block.*e8.*Nce7/i);
  expect(received[1]).toContain(objection);

  await ask(page, "What is in the bishop's way?");
  await expect(bubble).toContainText("Ask about a pin");
  expect(received).toHaveLength(3);
  await expect(page.locator(".rook-bubble__understood")).toHaveCount(0);
  await expect(page.locator(".chess-board__square--outline-coral")).toHaveCount(
    0,
  );

  await ask(page, "Can the bishop's diagonal get through to the king?");
  await expect(bubble).toContainText("Ask about a pin");
  expect(received).toHaveLength(4);
  await expect(page.locator(".rook-bubble__understood")).toHaveCount(0);

  await ask(page, "What if that pawn moves to d6?");
  await expect(bubble).toContainText("d7 is empty");
  await ask(page, "Go back to before the pawn move");
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on d7/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*Black to move/ }),
  ).toBeVisible();
});

test("an online interpretation expires when replay advances", async ({
  page,
}) => {
  let requestStarted = false;
  let replyFinished = false;
  const nextBoard = page.getByRole("grid", { name: /after 6 moves/ });
  await page.route("**/*:generateContent*", async (route) => {
    if (!(route.request().postData() ?? "").includes("referencedPinSubject")) {
      await route.abort();
      return;
    }
    requestStarted = true;
    await nextBoard.waitFor();
    await modelReply(route, {
      action: "inspect-pin",
      target: "c6",
      blocker: "d7",
    }).catch(() => undefined);
    replyFinished = true;
  });
  await openReview(page);
  await ask(page, "Is the knight on c6 pinned?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    "Nce7 is legal.",
  );
  await ask(page, "But the pawn on d7 is in the way, right?");
  await expect.poll(() => requestStarted).toBe(true);
  await expect(page.locator(".rook-bubble__text")).toHaveText(
    "Checking your question…",
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.clock.runFor(1_000);
  await expect(nextBoard).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => replyFinished).toBe(true);
  await expect(page.locator(".rook-bubble__text")).toContainText("a6");
  await expect(page.locator(".rook-bubble__understood")).toHaveCount(0);
});

for (const entry of [
  {
    fen: "5rk1/pp3ppp/8/8/8/8/PP3PPP/R5K1 w - - 0 1",
    moves: "1. Rd1 Re8",
    side: "White",
    expected: /Rd1.*open d-file.*Neither side has a pawn.*clear line to d8/,
    arrow: "d1:d8",
  },
  {
    fen: "r5k1/pp3ppp/8/8/8/8/PP1P1PPP/5RK1 b - - 0 1",
    moves: "1... Rd8 2. Re1",
    side: "Black",
    expected: /Rd8.*half-open d-file.*White still has a pawn on d2.*attacks d2/,
    arrow: "d8:d2",
  },
] as const) {
  test(`Rook teaches the verified rook move from ${entry.side}'s replay`, async ({
    page,
  }) => {
    let request = "";
    await page.route("**/*:generateContent*", async (route) => {
      const body = route.request().postData() ?? "";
      if (!body.includes("replayPly")) {
        await route.abort();
        return;
      }
      request = body;
      await modelReply(route, { action: "explain-move" });
    });
    await openReview(
      page,
      `[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "${entry.fen}"]\n[Result "1/2-1/2"]\n\n${entry.moves} 1/2-1/2`,
      1,
      entry.side,
    );
    const question = "Show me why this rook move is good";
    await ask(page, question);
    await expect(page.locator(".rook-bubble__text")).toContainText(
      entry.expected,
    );
    expect(request).toContain(question);
    expect(request).toContain(entry.moves.includes("Rd8") ? "Rd8" : "Rd1");
    await expect(
      page.locator(".chess-board__square--outline-coral"),
    ).toHaveCount(8);
    await expect(
      page.getByRole("grid", { name: /after 1 moves/ }),
    ).toBeVisible();
    await expect(page.getByText("Preview · not played")).toHaveCount(0);
    await expect(
      page.locator(`[data-move-cue-arrow='${entry.arrow}']`),
    ).toHaveCount(1);
  });
}

test("Rook compares a named alternative and replays its decisive outcome", async ({
  page,
}) => {
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (!body.includes("replayPly")) {
      await route.abort();
      return;
    }
    expect(body).toContain("g6g7");
    expect(body).toContain("g6b1");
    await modelReply(route, { action: "compare-move", alternativeUci: "g6g7" });
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "7k/5K2/6Q1/8/8/8/8/8 w - - 0 1"]\n[Result "1/2-1/2"]\n\n1. Qb1 1/2-1/2',
    1,
    "White",
  );
  await ask(
    page,
    "What difference would Qg7 have made instead of the move I played?",
  );
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /Qb1.*stalemate.*Qg7#.*checkmate/i,
    { timeout: 20_000 },
  );
  await expect(
    page.getByRole("gridcell", { name: /^White queen on b1/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "See Qg7#" }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White queen on g7/ }),
  ).toBeVisible();
  await expect(page.locator(".rook-bubble__text")).toContainText("checkmate");
  await page.getByRole("button", { name: /Reset/ }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White queen on b1/ }),
  ).toBeVisible();
});

test("Rook compares two moves the player is considering on the displayed board", async ({
  page,
}) => {
  let request = "";
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (!body.includes("Which should I play here")) {
      await route.abort();
      return;
    }
    request = body;
    await modelReply(route, {
      action: "compare-position",
      firstUci: "g6b1",
      secondUci: "g6g7",
    });
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "6k1/5K2/6Q1/8/8/8/8/8 b - - 0 1"]\n[Result "1/2-1/2"]\n\n1... Kh8 2. Qb1 1/2-1/2',
    1,
    "White",
  );
  await ask(page, "Which should I play here, Qb1 or Qg7?");
  await expect(page.locator(".rook-bubble__text")).toHaveText(
    "Qb1 ends in stalemate. Qg7# ends in checkmate.",
    { timeout: 20_000 },
  );
  expect(request).toContain("shownMoves");
  expect(request).toContain("g6b1");
  expect(request).toContain("g6g7");
  await expect(
    page.getByRole("gridcell", { name: /^White queen on g6/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "See Qg7#" }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White queen on g7/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Reset/ }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White queen on g6/ }),
  ).toBeVisible();
});

for (const example of [
  {
    label: "legal capture with a recapture",
    fen: "4k3/8/8/3q4/4r3/8/4Q3/4K3 w - - 0 1",
    moves: "1. Qxe4+ Qxe4+ 2. Kf2",
    question: "Can my queen take that rook, or can Black take it right back?",
    tool: { action: "inspect-capture", from: "e2", target: "e4" },
    expected: /Qxe4\+.*legal.*Black can take back with the queen on d5/,
    piece: /^White queen on e2/,
  },
  {
    label: "geometric attack blocked by a pin",
    fen: "4r1k1/8/8/8/3p4/8/4N3/4K3 w - - 0 1",
    moves: "1. Kd2 Kg7",
    question: "My knight attacks that pawn on d4, so can I take it?",
    tool: { action: "inspect-capture", from: "e2", target: "d4" },
    expected: /knight on e2 attacks d4.*can’t capture.*king on e1.*rook on e8/i,
    piece: /^White knight on e2/,
  },
] as const) {
  test(`Rook verifies a ${example.label} on the board, without playing a move`, async ({
    page,
  }) => {
    await page.route("**/*:generateContent*", async (route) => {
      if (!(route.request().postData() ?? "").includes("replayPly")) {
        await route.abort();
        return;
      }
      await modelReply(route, example.tool);
    });
    await openReview(
      page,
      `[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "${example.fen}"]\n[Result "1/2-1/2"]\n\n${example.moves} 1/2-1/2`,
      0,
      "White",
    );
    await ask(page, example.question);
    await expect(page.locator(".rook-bubble__text")).toContainText(
      example.expected,
      { timeout: 10_000 },
    );
    await expect(
      page.getByRole("gridcell", { name: example.piece }),
    ).toBeVisible();
    await expect(
      page.getByRole("grid", { name: /after 0 moves.*White to move/ }),
    ).toBeVisible();
    await expect(page.getByText("Preview · not played")).toHaveCount(0);
    await expect(
      page.locator(
        `[data-move-cue-arrow='${example.tool.from}:${example.tool.target}']`,
      ),
    ).toHaveCount(1);
  });
}

test("Rook checks why a proposed move is weaker before the player tries it", async ({
  page,
}) => {
  await page.route("**/*:generateContent*", async (route) => {
    if (!(route.request().postData() ?? "").includes("Why not Qb1")) {
      await route.abort();
      return;
    }
    await modelReply(route, { action: "compare-position", firstUci: "g6b1" });
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "6k1/5K2/6Q1/8/8/8/8/8 b - - 0 1"]\n[Result "1/2-1/2"]\n\n1... Kh8 2. Qb1 1/2-1/2',
    1,
    "White",
  );
  await ask(page, "Why not Qb1?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /Qb1 ends in stalemate.*ends in checkmate/,
    { timeout: 20_000 },
  );
  await expect(
    page.getByRole("gridcell", { name: /^White queen on g6/ }),
  ).toBeVisible();
  await expect(page.getByText("Preview · not played")).toHaveCount(0);
});

test("Rook explains and shows the later payoff of a checked fork", async ({
  page,
}) => {
  let followUp = "";
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("teachingOptions")) {
      await modelReply(route, {
        focus: "unverified",
        explanation: "The king can move like a rook.",
      });
    } else if (body.includes("what did the fork win")) {
      followUp = body;
      await modelReply(route, {
        action: "show-comparison-step",
        branch: "alternative",
        step: 3,
      });
    } else if (body.includes("Show the payoff at the last step")) {
      await modelReply(route, {
        action: "show-comparison-step",
        branch: "alternative",
        step: 99,
      });
    } else if (body.includes("Nc7")) {
      await modelReply(route, {
        action: "compare-move",
        alternativeUci: "b5c7",
      });
    } else {
      await route.abort();
    }
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "r3k3/7p/8/1N6/8/8/4P3/4K3 w - - 0 1"]\n[Result "1/2-1/2"]\n\n1. Na7 Rxa7 1/2-1/2',
    1,
    "White",
  );
  await ask(page, "What does Nc7+ achieve compared with the move I played?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /Nc7\+.*(?:king|rook).*Nxa8/s,
    { timeout: 20_000 },
  );
  await expect(page.locator(".rook-bubble__text")).not.toContainText(
    "points of material",
  );
  await expect(page.locator(".rook-bubble__text")).not.toContainText(
    "The king can move like a rook.",
  );
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a7/ }),
  ).toBeVisible();

  await ask(page, "Show the payoff at the last step");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    "Choose either checked line",
  );
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a7/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "See Nc7+" })).toBeVisible();

  await ask(page, "Show me what did the fork win?");
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a8/ }),
  ).toBeVisible();
  await expect(page.locator(".rook-bubble__text")).toContainText(/Nxa8.*rook/i);
  expect(followUp).toContain("comparisonSteps");
  expect(followUp).toContain("Nxa8");
  await page.getByRole("button", { name: /Reset/ }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a7/ }),
  ).toBeVisible();
});

test("Rook checks repetition across the saved game and a temporary move", async ({
  page,
}) => {
  await page.route("**/*:generateContent*", async (route) => {
    if (!(route.request().postData() ?? "").includes("repetition")) {
      await route.abort();
      return;
    }
    await modelReply(route, { action: "inspect-repetition" });
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[Result "1/2-1/2"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2',
    7,
    "White",
  );
  await ask(page, "What if Ng8?");
  await expect(
    page.getByRole("gridcell", { name: /^Black knight on g8/ }),
  ).toBeVisible();
  await ask(page, "Is this threefold repetition?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /3 times.*threefold repetition/i,
  );

  await page.getByRole("button", { name: /Reset/ }).click();
  await expect(
    page.getByRole("gridcell", { name: /^Black knight on f6/ }),
  ).toBeVisible();
  await ask(page, "How many occurrences count toward repetition here?");
  await expect(page.locator(".rook-bubble__text")).toContainText(/2 times/i);
  await expect(
    page.getByRole("grid", { name: /after 7 moves.*Black to move/ }),
  ).toBeVisible();
});

test("Rook teaches a general chess concept and its near-miss without moving the replay", async ({
  page,
}) => {
  let followUp = "";
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("How can I tell those two apart")) {
      followUp = body;
      await modelReply(route, {
        action: "describe-concept",
        concept: "half-open-file",
        view: "contrast",
      });
    } else if (body.includes("heard someone say a file is half open")) {
      await modelReply(route, {
        action: "describe-concept",
        concept: "half-open-file",
        view: "definition",
      });
    } else {
      await route.abort();
    }
  });
  await openReview(page);
  await ask(
    page,
    "I heard someone say a file is half open. What does that mean?",
  );
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /half-open.*none of your pawns.*opponent.*pawn/i,
    { timeout: 10_000 },
  );
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*Black to move/ }),
  ).toBeVisible();

  await ask(page, "How can I tell those two apart?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /open file.*no pawns from either side.*half-open.*opposing pawns.*none of yours/i,
  );
  expect(followUp).toContain("referencedConcept");
  expect(followUp).toContain("half-open-file");
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*Black to move/ }),
  ).toBeVisible();
  await expect(page.getByText("Preview · not played")).toHaveCount(0);
});

test("Rook explains why a pinned rook can slide along the pin or take the pinning piece", async ({
  page,
}) => {
  let captureFollowUp = "";
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("And could it go sideways")) {
      await modelReply(route, {
        action: "inspect-pin",
        target: "e2",
        destination: "d2",
      });
    } else if (body.includes("Could it take the rook pinning it")) {
      captureFollowUp = body;
      await modelReply(route, {
        action: "inspect-pin",
        target: "e2",
        destination: "e8",
      });
    } else {
      await route.abort();
    }
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1"]\n[Result "1/2-1/2"]\n\n1. Re3 Ka7 1/2-1/2',
    0,
    "White",
  );
  const rook = page.getByRole("gridcell", { name: /^White rook on e2/ });
  await rook.click();
  await ask(page, "Is this pinned?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /rook on e2 shields the king on e1.*rook on e8.*Re3 is legal.*stays on the line/i,
  );

  await ask(page, "Could it take the rook pinning it?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /Rxe8\+ is legal.*captures the pinning rook/i,
  );
  expect(captureFollowUp).toContain("referencedPinSubject");
  expect(captureFollowUp).toContain("e2");
  await expect(page.locator("[data-move-cue-arrow='e2:e8']")).toHaveCount(1);
  await expect(rook).toBeVisible();

  await ask(page, "And could it go sideways to d2?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /d2.*would expose the king on e1/i,
  );
  await expect(rook).toBeVisible();
  await expect(page.getByText("Preview · not played")).toHaveCount(0);
});

test("Rook marks the defender that stops the king from taking the mating queen", async ({
  page,
}) => {
  await page.route("**/*:generateContent*", async (route) => {
    if (!(route.request().postData() ?? "").includes("king take the queen")) {
      await route.abort();
      return;
    }
    await modelReply(route, {
      action: "inspect-capture",
      target: "g7",
      from: "h8",
    });
  });
  await openReview(
    page,
    '[White "Player One"]\n[Black "Player Two"]\n[SetUp "1"]\n[FEN "7k/5K2/6Q1/8/8/8/8/8 w - - 0 1"]\n[Result "1-0"]\n\n1. Qg7# 1-0',
    1,
    "White",
  );
  await ask(page, "Why can't the king take the queen?");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /White’s king on f7 guards g7/,
  );
  await expect(page.locator("[data-move-cue-arrow='f7:g7']")).toHaveCount(1);
  await expect(
    page.getByRole("gridcell", { name: /^Black king on h8/ }),
  ).toBeVisible();
  await expect(page.getByText("Preview · not played")).toHaveCount(0);
});

test("Rook brings the player back to the exact preview after a comparison follow-up", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("What did White just achieve")) {
      await modelReply(route, { action: "explain-move" });
    } else if (body.includes("castle or retreat")) {
      await modelReply(route, {
        action: "compare-position",
        firstUci: "e1g1",
        secondUci: "b5a4",
      });
    } else {
      await route.abort();
    }
  });
  await openReview(page);
  await ask(page, "What if d6?");
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on d6/ }),
  ).toBeVisible();

  await ask(page, "Should White castle or retreat the bishop to a4 here?");
  await expect(page.getByRole("button", { name: "See O-O" })).toBeVisible({
    timeout: 20_000,
  });
  const bubble = page.locator(".rook-bubble__text");
  const summary = await bubble.innerText();
  await page.getByRole("button", { name: "See O-O" }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White king on g1/ }),
  ).toBeVisible();

  await ask(page, "What did White just achieve?");
  await expect(bubble).toContainText(
    "O-O moves the king to g1 and brings the rook from h1 to f1.",
  );
  await expect(page.locator("[data-move-cue-arrow='h1:f1']")).toHaveCount(1);
  await page.getByRole("button", { name: "Back to comparison" }).click();

  await expect(
    page.getByRole("gridcell", { name: /^White king on e1/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on d6/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*White to move/ }),
  ).toBeVisible();
  await expect(bubble).toHaveText(summary);
  await expect(page.getByRole("button", { name: "See O-O" })).toBeVisible();

  await page.getByRole("button", { name: "See O-O" }).click();
  await ask(page, "Back to comparison");
  await expect(
    page.getByRole("gridcell", { name: /^White king on e1/ }),
  ).toBeVisible();
  await expect(bubble).toHaveText(summary);
  await page.getByRole("button", { name: "Reset to replay" }).click();
  await expect(
    page.getByRole("gridcell", { name: /^Black pawn on d7/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("grid", { name: /after 5 moves.*Black to move/ }),
  ).toBeVisible();
});

const forkComparisonPgn = readFileSync(
  new URL("../../../demo/rook-hybrid/compare-knight.pgn", import.meta.url),
  "utf8",
);

test("Rook explains the named comparison line with one Flash request", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    requests.push(body);
    if (body.includes("what goes wrong after Na7") && requests.length === 1) {
      await modelReply(route, {
        action: "compare-move",
        alternativeUci: "b5c7",
        preferredLine: "played",
      });
    } else {
      await route.abort();
    }
  });
  await openReview(page, forkComparisonPgn, 1, "White");
  await ask(page, "Please show what goes wrong after Na7, compared with Nc7+.");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /After Na7.*Rxa7.*knight/i,
    { timeout: 20_000 },
  );
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a7/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "See Nc7+" })).toBeVisible();
  await page.getByRole("button", { name: "See Na7" }).click();
  await page.getByRole("button", { name: "Next comparison move" }).click();
  await expect(
    page.getByRole("gridcell", { name: /^Black rook on a7/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to comparison" }).click();
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a7/ }),
  ).toBeVisible();
  expect(requests).toHaveLength(1);
});

test("Rook focuses on the checked reply that answers the player's comparison question", async ({
  page,
}) => {
  let teachingRequest = "";
  await page.route("**/*:generateContent*", async (route) => {
    const body = route.request().postData() ?? "";
    if (body.includes("teachingOptions")) {
      teachingRequest = body;
      // A live turn reached the previous four-second timeout before Flash replied.
      await new Promise<void>((resolve) => setTimeout(resolve, 4_500));
      await modelReply(route, { focus: "weaker-line" }).catch(() => undefined);
    } else if (body.includes("what goes wrong after Na7")) {
      await modelReply(route, {
        action: "compare-move",
        alternativeUci: "b5c7",
      });
    } else {
      await route.abort();
    }
  });
  await openReview(page, forkComparisonPgn, 1, "White");
  await ask(page, "Please show what goes wrong after Na7, compared with Nc7+.");
  await expect(page.locator(".rook-bubble__text")).toContainText(
    /After Na7.*Rxa7.*knight/i,
    { timeout: 20_000 },
  );
  await expect(page.locator(".rook-bubble__text")).not.toContainText(
    "points of material",
  );
  expect(teachingRequest).toContain("weaker-line");
  expect(teachingRequest).toContain("stronger-line");
  expect(teachingRequest).toContain("Nxa8");
  await expect(
    page.getByRole("gridcell", { name: /^White knight on a7/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "See Nc7+" })).toBeVisible();
  await expect(page.getByRole("button", { name: "See Na7" })).toBeVisible();
});
