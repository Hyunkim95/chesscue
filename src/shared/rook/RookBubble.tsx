import type { ReactNode } from "react";

import "./rook-character.css";

// A new message replaces the previous one in the same live region.
export function RookBubble({
  children,
  tone = "default",
  understood,
}: {
  readonly children: ReactNode;
  readonly tone?: "default" | "muted" | "caption";
  readonly understood?: string | undefined;
}) {
  return (
    <div className={`rook-bubble rook-bubble--${tone}`}>
      {understood && (
        <small className="rook-bubble__understood">{understood}</small>
      )}
      <p className="rook-bubble__text" aria-live="polite">
        {children}
      </p>
    </div>
  );
}

// Rook and his bubble side by side, under the board.
export function RookSays({ children }: { readonly children: ReactNode }) {
  return <div className="rook-says">{children}</div>;
}
