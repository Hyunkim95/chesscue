import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Chess } from "chess.js";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { observedGameMoves } from "../../domain/curriculum/game-drill";
import { buildPlayingSnapshot } from "../../domain/curriculum/playing-snapshot";
import {
  forkObservation,
  mateDefenceObservation,
} from "../../domain/progress/test-fixtures";
import { guestHistory } from "../../infrastructure/persistence/player-history";
import { ok } from "../../shared/result/result";
import { BoardFirstScreens } from "./BoardFirstScreens";
import type { BoardFirstView } from "./flag";

afterEach(cleanup);

const pendingScreens: readonly (readonly [BoardFirstView, string])[] = [
  ["today", "Finding a moment from your games…"],
  ["moment", "Opening your position…"],
  ["sky", "Opening your sky…"],
  ["profile", "Opening your profile…"],
  ["recap", "Preparing your recap…"],
];

it.each(pendingScreens)(
  "names the pending destination on %s",
  (view, label) => {
    const html = renderToStaticMarkup(
      <BoardFirstScreens
        view={view}
        navigate={vi.fn()}
        history={guestHistory}
        snapshot={{ status: "checking" }}
        ratings={[]}
        playerName="You"
        signedIn={false}
        onOpenAccount={vi.fn()}
        onPlay={vi.fn()}
        onGames={vi.fn()}
        onImport={vi.fn()}
        onImportFrom={vi.fn()}
      />,
    );
    expect(html).toContain(label);
  },
);

it("renders a linked installed puzzle without waiting for game history or a search", () => {
  const originalUrl = window.location.href;
  window.history.replaceState(null, "", "#moment/puzzle%3A0HfcA");
  try {
    render(
      <BoardFirstScreens
        view="moment"
        navigate={vi.fn()}
        history={guestHistory}
        snapshot={{ status: "checking" }}
        ratings={[]}
        playerName="You"
        signedIn={false}
        onOpenAccount={vi.fn()}
        onPlay={vi.fn()}
        onGames={vi.fn()}
        onImport={vi.fn()}
        onImportFrom={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { name: /White to move/ }),
    ).toBeVisible();
    expect(screen.getByRole("grid")).toBeVisible();
    expect(screen.queryByText("Opening your position…")).toBeNull();
  } finally {
    window.history.replaceState(null, "", originalUrl);
  }
});

it("shows checked games in Sky and launches a saved miss as a moment", async () => {
  const moves = [forkObservation("retry"), mateDefenceObservation()];
  const navigate = vi.fn();
  const listAttempts = vi
    .spyOn(guestHistory.moments, "listAll")
    .mockResolvedValue(ok([]));
  try {
    render(
      <BoardFirstScreens
        view="sky"
        navigate={navigate}
        history={guestHistory}
        snapshot={{
          status: "ready",
          games: moves.map(({ game }) => game),
          moves,
          checked: 2,
          failed: 0,
          total: 2,
          plan: buildPlayingSnapshot(moves),
        }}
        ratings={[]}
        playerName="You"
        signedIn={false}
        onOpenAccount={vi.fn()}
        onPlay={vi.fn()}
        onGames={vi.fn()}
        onImport={vi.fn()}
        onImportFrom={vi.fn()}
      />,
    );
    const review = within(
      await screen.findByRole("region", { name: "From your games" }),
    );
    expect(
      review.getByRole("button", { name: /What went well.*Played in 1 game/ }),
    ).toBeVisible();
    fireEvent.click(
      review.getByRole("button", {
        name: /Next to practise.*Missed in 1 game/,
      }),
    );
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Try a missed position",
      }),
    );
    expect(navigate).toHaveBeenCalledWith("moment", "#moment/fork-game%3A1");
  } finally {
    listAttempts.mockRestore();
  }
});

function playedSetupForFork() {
  const template = forkObservation("matched");
  const initialFen = "r1bqk2r/ppp3pp/8/4N3/8/8/PPP2PPP/3Q2K1 w - - 0 1";
  const board = new Chess(initialFen);
  const first = board.move("Qxd8+");
  const game = {
    ...template.game,
    initialFen,
    pgn: board.pgn(),
    moves: [
      {
        ply: 1,
        uci: first.lan,
        san: first.san,
        fenAfter: first.after,
        playedAt: "2026-11-25T10:01:00Z",
      },
    ],
  };
  const [observed] = observedGameMoves(game, {
    moments: [],
    facts: [
      {
        schemaVersion: 1,
        gameId: game.id,
        ply: 1,
        fenBefore: initialFen,
        playedMoveUci: first.lan,
        playedMoveSan: first.san,
        evaluationBeforeCp: 500,
        evaluationAfterCp: 500,
        impactCp: 0,
        phase: "endgame",
        theme: "calculation",
        recurrence: 0,
        curricularRelevance: 80,
        analysisVersion: "stockfish-19-lite@1",
        candidates: [
          {
            uci: first.lan,
            evaluationCp: 500,
            principalVariation: [first.lan, "e8d8", "e5f7", "d8e7", "f7h8"],
          },
        ],
      },
    ],
  });
  if (!observed)
    throw new Error("Expected a checked calculation leading to a fork");
  return observed;
}

it.each([
  ["the first move was a fork", () => forkObservation("matched")],
  ["a setup move led to a fork", playedSetupForFork],
] as const)(
  "opens a checked game position when %s",
  async (_description, position) => {
    const played = position();
    const moves = [mateDefenceObservation(), played];
    const navigate = vi.fn();
    const listAttempts = vi
      .spyOn(guestHistory.moments, "listAll")
      .mockResolvedValue(ok([]));
    try {
      render(
        <BoardFirstScreens
          view="today"
          navigate={navigate}
          history={guestHistory}
          snapshot={{
            status: "ready",
            games: moves.map(({ game }) => game),
            moves,
            checked: 2,
            failed: 0,
            total: 2,
            plan: buildPlayingSnapshot(moves),
          }}
          ratings={[]}
          playerName="You"
          signedIn={false}
          onOpenAccount={vi.fn()}
          onPlay={vi.fn()}
          onGames={vi.fn()}
          onImport={vi.fn()}
          onImportFrom={vi.fn()}
        />,
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "Talk to Rook" }),
      );
      const dialog = within(
        screen.getByRole("dialog", { name: "Talk to Rook" }),
      );
      const input = dialog.getByRole("textbox", { name: "Ask Rook" });
      fireEvent.change(input, {
        target: { value: "I want to practice forks" },
      });
      const form = input.closest("form");
      if (!form) throw new Error("Rook's input must submit a request");
      fireEvent.submit(form);
      await vi.waitFor(() => {
        expect(navigate).toHaveBeenCalledWith(
          "moment",
          "#moment/fork-game%3A1",
        );
      });
    } finally {
      listAttempts.mockRestore();
    }
  },
);
