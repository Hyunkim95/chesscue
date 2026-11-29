import { expect, test, type Route } from "@playwright/test";
import { openRook } from "./rook-companion";

// An open question while solving (owner decision, 28 November 2026): online,
// Gemini Flash answers through Firebase AI Logic from checked board facts that
// never name the answer. Rook says when he cannot verify a reply. Gemini is
// answered here, so the test checks what the app sends and shows.
const ANSWER =
  "Nothing of yours is in danger yet, so look at every check, capture and threat you have before choosing.";

async function gemini(route: Route) {
  const body = route.request().postData() ?? "";
  const reply = body.includes("asks an open question")
    ? { answer: ANSWER }
    : { intent: "other" };
  await route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }],
    }),
  });
}

for (const width of [320, 420])
  test(`online, an open question while solving is answered through Firebase AI Logic at ${String(width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const sent: string[] = [];
    const hosts = new Set<string>();
    await page.route("**/*:generateContent*", async (route) => {
      sent.push(route.request().postData() ?? "");
      hosts.add(new URL(route.request().url()).host);
      await gemini(route);
    });
    await page.goto("/?ui=board-first#moment/puzzle%3A0HfcA");
    await expect(
      page.getByRole("heading", { name: /White to move/ }),
    ).toBeVisible({ timeout: 30_000 });
    await openRook(page);
    const ask = page.getByRole("textbox", { name: "Ask Rook" });
    await ask.fill("What am I looking for?");
    await ask.press("Enter");
    const bubble = page.locator(".rook-bubble__text");
    await expect(bubble).toHaveText(ANSWER, { timeout: 30_000 });
    await expect(
      page.getByText(/Gemini Flash · checked against the board/),
    ).toBeVisible();
    // The answer's request never carries the solution.
    const open = sent.find((body) => body.includes("asks an open question"));
    expect(open).toBeDefined();
    expect(sent).toHaveLength(1);
    expect(open).not.toContain("Qxg5");
    // Through Firebase AI Logic on the project, never a player's key.
    expect([...hosts]).toEqual(["firebasevertexai.googleapis.com"]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.waitForTimeout(800);
    await page.screenshot({
      path: test.info().outputPath(`open-question-${String(width)}.png`),
    });
  });

test("when Gemini fails, Rook says he cannot check an answer", async ({
  page,
}) => {
  let asked = 0;
  await page.route("**/*:generateContent*", async (route) => {
    asked += 1;
    await route.abort();
  });
  await page.goto("/?ui=board-first#moment/puzzle%3A0HfcA");
  await expect(
    page.getByRole("heading", { name: /White to move/ }),
  ).toBeVisible({ timeout: 30_000 });
  await openRook(page);
  const ask = page.getByRole("textbox", { name: "Ask Rook" });
  await ask.fill("What's going on here?");
  await ask.press("Enter");
  await expect.poll(() => asked).toBeGreaterThan(0);
  await expect(page.locator(".rook-bubble__text")).toHaveText(
    "I couldn’t answer that from the checked board facts.",
  );
  await expect(
    page.getByRole("button", { name: "Mark it for me" }),
  ).toHaveCount(0);
});

test("a follow-up hint points to the defender of the move just discussed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.route("**/*:generateContent*", async (route) => {
    if ((route.request().postData() ?? "").includes("asks an open question")) {
      await route.abort();
      return;
    }
    await route.fulfill({
      json: {
        candidates: [{ content: { parts: [{ text: '{"intent":"hint"}' }] } }],
      },
    });
  });
  await page.goto("/?ui=board-first#moment/puzzle%3A0K5pu");
  await expect(
    page.getByRole("heading", { name: "White to move" }),
  ).toBeVisible({ timeout: 30_000 });
  await openRook(page);
  const input = page.getByRole("textbox", { name: "Ask Rook" });
  const bubble = page.locator(".rook-bubble__text");
  const ask = async (text: string) => {
    await input.fill(text);
    await input.press("Enter");
  };

  await ask("why does knight to g5 not work");
  await expect(bubble).toHaveText("Ng5+ checks my king.");
  await ask("what should i be looking for");
  await expect(bubble).toContainText(/knight on e4.*take your knight.*Ng5\+/);
  await expect(bubble).not.toContainText("Qxe4");
  await expect(
    page.getByRole("gridcell", { name: /^Black knight on e4/ }),
  ).toHaveClass(/chess-board__square--outline-coral/);
  await expect(
    page.getByRole("gridcell", { name: /^White knight on f3/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Mark it for me", exact: true }),
  ).toHaveCount(0);

  await ask("why does knight to g5 not work");
  await expect(bubble).toHaveText("Ng5+ checks my king.");
  await page.getByRole("button", { name: /Reset/ }).click();
  await ask("what should i be looking for");
  await expect(bubble).toHaveText(
    "I couldn’t answer that from the checked board facts.",
  );
});
