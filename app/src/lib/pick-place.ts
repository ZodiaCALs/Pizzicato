// Opens the map on which people choose a place, and gives what they have chosen. Null if they closed it.
import type { FoundPlace } from './found-places';
import { openScreen } from './open-screen';
import type { MapPoint, Place } from './types';

let open: { from: Place | null; answer: (place: FoundPlace | null) => void } | null = null;

export function pickPlace(from: Place | null): Promise<FoundPlace | null> {
  open?.answer(null);
  return new Promise((answer) => {
    open = { from, answer };
    openScreen('/pick-place');
  });
}

/** For the page itself: the place to begin with. */
export const placeToBeginWith = () => open?.from ?? null;

export function givePlace(place: FoundPlace | null): void {
  open?.answer(place);
  open = null;
}

export interface Area {
  center: MapPoint;
  zoom: number;
}

let last: Area | null = null;

/** Where the map was the last time. */
export const lastArea = () => last;

/** Null when somebody signs out: it says where they have looked. */
export function keepArea(area: Area | null): void {
  last = area;
}
