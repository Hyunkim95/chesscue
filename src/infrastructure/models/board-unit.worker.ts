import { z } from "zod";

import { predictBoardUnits } from "../../domain/curriculum/board-unit-model";
import { loadBoardUnitModel } from "./board-unit-model-asset";

// The board model off the main thread: one prediction takes long enough on a
// slow device to hold up taps and screen changes (SLO-014).
const request = z.object({
  id: z.number().int(),
  fens: z.array(z.string()).max(16),
});

self.onmessage = async (event: MessageEvent<unknown>) => {
  const parsed = request.safeParse(event.data);
  if (!parsed.success) return;
  const { id, fens } = parsed.data;
  const model = await loadBoardUnitModel();
  const top = model ? predictBoardUnits(model, fens)[0] : undefined;
  self.postMessage({ id, model: model?.name, top });
};
