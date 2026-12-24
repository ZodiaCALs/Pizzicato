// Turns many single lookups made at the same moment, such as one per row of a
// list, into one request.
export function batched<T>(
  load: (keys: string[]) => Promise<Map<string, T>>,
  max = 100,
): (key: string) => Promise<T | null> {
  let keys = new Set<string>();
  let answers: Promise<Map<string, T>> | null = null;

  const send = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0)); // the rest of the list asks first
    const all = [...keys];
    keys = new Set();
    answers = null;
    const parts: string[][] = [];
    for (let start = 0; start < all.length; start += max) parts.push(all.slice(start, start + max));
    return new Map((await Promise.all(parts.map(load))).flatMap((found) => [...found]));
  };

  return async (key) => {
    keys.add(key);
    answers ??= send();
    return (await answers).get(key) ?? null;
  };
}
