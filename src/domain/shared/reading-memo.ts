// A bounded memo for a pure reading of immutable chess data. A worker that
// reads a game's lines drains what it learned and the page primes the same
// memos, so the screens look the answers up instead of replaying the lines.
export interface ReadingMemo<V> {
  read(key: string, compute: () => V): V;
  // Entries computed since the last drain, oldest first.
  drain(): [string, V][];
  prime(entries: readonly (readonly [string, V])[]): void;
}

export function readingMemo<V>(size: number): ReadingMemo<V> {
  // Boxed, so a reading whose answer is undefined is still remembered.
  const known = new Map<string, { readonly value: V }>();
  let fresh: [string, V][] = [];
  const remember = (key: string, value: V) => {
    if (known.size >= size) known.clear();
    known.set(key, { value });
  };
  return {
    read(key, compute) {
      const hit = known.get(key);
      if (hit) return hit.value;
      const value = compute();
      remember(key, value);
      fresh.push([key, value]);
      return value;
    },
    drain() {
      const drained = fresh;
      fresh = [];
      return drained;
    },
    prime(entries) {
      for (const [key, value] of entries) remember(key, value);
    },
  };
}
