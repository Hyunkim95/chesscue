import { z } from "zod";

import {
  predictBoardUnits,
  type BoardUnitPrediction,
} from "../../domain/curriculum/board-unit-model";
import { loadBoardUnitModel } from "./board-unit-model-asset";

export interface BoardUnitAnswer {
  readonly model: string;
  readonly top: BoardUnitPrediction;
}

const reply = z.object({
  id: z.number().int(),
  model: z.string().min(1).optional(),
  top: z
    .object({
      unitId: z.string().min(1),
      probability: z.number().min(0).max(1),
    })
    .optional(),
});

let worker: Worker | undefined;
let next = 0;
const waiting = new Map<
  number,
  (answer: BoardUnitAnswer | undefined) => void
>();

function boardWorker(): Worker | undefined {
  if (worker) return worker;
  if (typeof Worker === "undefined") return undefined;
  try {
    worker = new Worker(new URL("./board-unit.worker.ts", import.meta.url), {
      type: "module",
      name: "board-units",
    });
  } catch {
    return undefined;
  }
  worker.onmessage = (event: MessageEvent<unknown>) => {
    const parsed = reply.safeParse(event.data);
    if (!parsed.success) return;
    const { id, model, top } = parsed.data;
    waiting.get(id)?.(model && top ? { model, top } : undefined);
    waiting.delete(id);
  };
  worker.onerror = () => {
    // A broken worker answers nothing; callers keep their fallback.
    for (const resolve of waiting.values()) resolve(undefined);
    waiting.clear();
    worker?.terminate();
    worker = undefined;
  };
  return worker;
}

// The board model's most likely unit for a line's boards, computed in a
// worker so the page stays responsive. Without workers (tests), it runs here.
export async function predictBoardUnit(
  fens: readonly string[],
): Promise<BoardUnitAnswer | undefined> {
  const target = boardWorker();
  if (!target) {
    const model = await loadBoardUnitModel();
    const top = model ? predictBoardUnits(model, fens)[0] : undefined;
    return model && top ? { model: model.name, top } : undefined;
  }
  const id = (next += 1);
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    target.postMessage({ id, fens });
  });
}
