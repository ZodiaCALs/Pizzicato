// Long lists are drawn in pieces, so a page with hundreds of rows opens as fast
// as a short one: the first rows at once, more whenever the page has been
// scrolled close to its end.
import { createContext, startTransition, use, useEffect, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

const FIRST_ROWS = 20;
const MORE_ROWS = 30;
const AHEAD = 1200; // how far before the end the next rows are drawn

// Follows a page's scrolling and tells waiting lists when its end is near.
export function createPageEnd() {
  const waiting = new Set<() => void>();
  let top = 0;
  let height = 0;
  let length = 0;
  const look = () => {
    if (!height || !length || top + height < length - AHEAD) return;
    const lists = [...waiting];
    waiting.clear();
    for (const drawMore of lists) drawMore();
  };
  return {
    wait(drawMore: () => void): () => void {
      waiting.add(drawMore);
      return () => waiting.delete(drawMore);
    },
    onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
      top = nativeEvent.contentOffset.y;
      if (waiting.size) look();
    },
    onLayout({ nativeEvent }: LayoutChangeEvent) {
      height = nativeEvent.layout.height;
      look();
    },
    onContentSizeChange(_width: number, newLength: number) {
      length = newLength;
      look();
    },
  };
}

export type PageEnd = ReturnType<typeof createPageEnd>;
export const PageEndContext = createContext<PageEnd | null>(null);

// How many rows of a list to draw now.
export function useRowsToDraw(total: number): number {
  const pageEnd = use(PageEndContext);
  const [rows, setRows] = useState(FIRST_ROWS);
  const more = rows < total;
  useEffect(() => {
    if (!more || !pageEnd) return;
    return pageEnd.wait(() => startTransition(() => setRows(rows + MORE_ROWS)));
  }, [more, pageEnd, rows]);
  return pageEnd ? rows : total;
}
