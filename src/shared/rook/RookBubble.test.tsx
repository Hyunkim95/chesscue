import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { RookBubble } from "./RookBubble";

afterEach(cleanup);

it("updates a formatted message in the same live region", () => {
  const { rerender } = render(<RookBubble>Let me see…</RookBubble>);
  const caption = screen.getByText("Let me see…");
  expect(caption).toHaveAttribute("aria-live", "polite");

  rerender(
    <RookBubble>
      I answer <b>Kg8</b>.
    </RookBubble>,
  );
  expect(screen.getByText("Kg8").closest("[aria-live]")).toBe(caption);
  expect(caption).toHaveTextContent("I answer Kg8.");
});
