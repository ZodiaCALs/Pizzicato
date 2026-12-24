import { useEffect, useState } from 'react';

// The current time as a number, refreshed every `everyMs` milliseconds.
// Screens use it to decide whether something is still unlocked or shared
// without reading the clock while they render.
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
