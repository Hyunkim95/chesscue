import type { Page } from "@playwright/test";

export async function openRook(page: Page) {
  const rook = page.getByRole("button", { name: /^Talk to Rook/ });
  if ((await rook.getAttribute("aria-expanded")) !== "true") await rook.click();
}
