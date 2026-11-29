import { RookCharacter, type RookMood } from "../RookCharacter";

// Rook's model sheet: every mood at the two sizes the app uses, and large.
const moods: readonly RookMood[] = [
  "idle",
  "think",
  "happy",
  "hmm",
  "warm",
  "cool",
];

export function MascotSheet() {
  return (
    <main style={{ display: "grid", gap: 24, padding: 24 }}>
      <h1 style={{ margin: 0, font: "600 28px var(--ui-font-display)" }}>
        Rook
      </h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 28 }}>
        {moods.map((mood) => (
          <figure
            key={mood}
            style={{
              display: "grid",
              gap: 8,
              justifyItems: "center",
              margin: 0,
            }}
          >
            <div style={{ width: 150 }} className="mascot-large">
              <RookCharacter mood={mood} size="lg" />
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "flex-end" }}>
              <RookCharacter mood={mood} />
              <RookCharacter mood={mood} size="lg" />
            </div>
            <figcaption style={{ color: "var(--ui-color-muted)" }}>
              {mood}
            </figcaption>
          </figure>
        ))}
      </div>
      <style>{".mascot-large .rook-character { width: 150px; }"}</style>
    </main>
  );
}
