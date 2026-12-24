// Picks one reading out of a stream of positions. Wi-Fi and mobile networks
// answer within a second or two, but roughly; GPS is exact, but slow, and
// indoors it may never answer.
interface Reading {
  coords: { accuracy: number | null };
}

interface Limits {
  exact: number; // a reading good to this many meters is taken at once
  settle: number; // after this many milliseconds, the best one so far will do
  end: number; // after this many milliseconds it is over, with or without one
}

export function bestReading<R extends Reading>(
  watch: (take: (reading: R) => void) => Promise<{ remove: () => void }>,
  { exact, settle, end }: Limits,
): Promise<R | null> {
  return new Promise((resolve, reject) => {
    let best: R | null = null;
    let settled = false;
    let stop: (() => void) | null = null;
    let over = false;

    const finish = (answer: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(settling);
      clearTimeout(ending);
      stop?.();
      answer();
    };
    const radius = (reading: R) => reading.coords.accuracy ?? Infinity;

    const settling = setTimeout(() => {
      settled = true;
      if (best) finish(() => resolve(best));
    }, settle);
    const ending = setTimeout(() => finish(() => resolve(null)), end);

    watch((reading) => {
      if (!best || radius(reading) < radius(best)) best = reading;
      if (settled || radius(best) <= exact) finish(() => resolve(best));
    }).then((watching) => {
      stop = () => watching.remove();
      if (over) stop();
    }, (error: unknown) => finish(() => reject(error)));
  });
}
