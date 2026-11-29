import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ConstellationLoader } from "./ConstellationLoader";
import { LoadingState } from "./LoadingState";
import { pieceConstellations } from "./piece-constellations";

afterEach(cleanup);

it("traces each piece's stars in turn, decoratively", () => {
  const { container } = render(<ConstellationLoader size={120} />);
  const svg = container.querySelector("svg");
  expect(svg).toHaveAttribute("aria-hidden", "true");
  const pieces = container.querySelectorAll(".constellation-loader__piece");
  expect(pieces).toHaveLength(4);
  expect(
    pieces[0]?.querySelectorAll(".constellation-loader__star"),
  ).toHaveLength(pieceConstellations.knight.stars.length);
  // One brightest star per piece carries the glint.
  for (const { stars } of Object.values(pieceConstellations))
    expect(stars.filter(([, , b]) => b === 2)).toHaveLength(1);
});

it("gives the sky's wait a constellation and names it for screen readers", () => {
  const { container } = render(
    <LoadingState shape="sky">Opening your sky…</LoadingState>,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Opening your sky…");
  expect(container.querySelector(".constellation-loader")).not.toBeNull();
  expect(container.querySelector(".skeleton")).toBeNull();
});
