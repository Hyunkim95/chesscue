import {
  createContext,
  useContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { RookMood } from "./RookCharacter";

export interface RookSurface {
  readonly scene: string;
  readonly id: string;
  readonly mood: RookMood;
  readonly prompt: string | undefined;
  readonly unread: boolean;
  readonly defaultOpen: boolean;
}

export const CompanionContext = createContext<{
  readonly scene: string;
  readonly dialogId: string;
  readonly open: boolean;
  readonly focusOnOpen: boolean;
  readonly setSurface: Dispatch<SetStateAction<RookSurface | undefined>>;
  readonly close: () => void;
} | null>(null);

export function useRookCompanion() {
  return useContext(CompanionContext);
}

export function rookQuestion(text: ReactNode) {
  return typeof text === "string"
    ? /(?:^|[.!?]\s+)([^.!?]+\?)(?=\s|$)/.exec(text)?.[1]?.trim()
    : undefined;
}
