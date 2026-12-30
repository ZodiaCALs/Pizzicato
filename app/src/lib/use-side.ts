import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

// Which of the two halves of the location page is open. A notification can ask for one of them (openLocation).
export function useSide<S extends string>(first: S): [S, (side: S) => void] {
  const { show, at } = useLocalSearchParams<{ show?: string; at?: string }>();
  const [side, setSide] = useState<S>((show as S | undefined) ?? first);
  const [seen, setSeen] = useState(at);
  if (at !== seen) {
    setSeen(at);
    if (show) setSide(show as S);
  }
  return [side, setSide];
}
