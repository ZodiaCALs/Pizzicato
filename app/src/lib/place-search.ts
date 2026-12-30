// Asks for places: by name, or what is at a position. Only what is typed and the position go out, never who asks.
import phone from '../../modules/place-lookup';
import { t, tagOf } from '../text';

import { AppError } from './errors';
import { fromPhone, fromPhoton, mergePlaces, type FoundPlace, type PhotonFeature } from './found-places';
import { LANGUAGE_AT_START } from './language';
import { phoneZone } from './phone-zone';
import { fmtCoordinates, isChineseZone, parsePoint, roundCoordinate } from './places';
import type { MapPoint, Place } from './types';

const PHOTON = 'https://photon.komoot.io';
const PATIENCE = 8000;

async function askPhoton(path: string, values: Record<string, string | number>): Promise<FoundPlace[]> {
  // Its names are English, German or French, or else what people call a place where it is.
  const language = LANGUAGE_AT_START === 'en' ? { lang: 'en' } : {};
  const query = new URLSearchParams(Object.entries({ ...values, ...language }).map(([key, value]) => [key, String(value)]));
  const answer = await fetch(`${PHOTON}/${path}?${query}`, { signal: AbortSignal.timeout(PATIENCE) });
  if (!answer.ok) throw new Error(`Photon: ${answer.status}`);
  const { features } = (await answer.json()) as { features?: PhotonFeature[] };
  return (features ?? []).map(fromPhoton).filter((place) => place !== null);
}

// The phone's lookup has no time limit of its own.
async function askPhone(question: Promise<Parameters<typeof fromPhone>[0][]> | undefined): Promise<FoundPlace[]> {
  const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The lookup did not answer.')), PATIENCE));
  return (await Promise.race([question ?? [], late])).map(fromPhone);
}

const tag = tagOf(LANGUAGE_AT_START);

export async function searchPlaces(text: string, near: MapPoint | null): Promise<FoundPlace[]> {
  const typed = parsePoint(text);
  if (typed) return [{ label: fmtCoordinates({ ...typed, label: '', address: null })!, address: null, ...typed }];
  const around: Record<string, number> = near ? { lat: roundCoordinate(near.latitude), lon: roundCoordinate(near.longitude), location_bias_scale: 0.3 } : {};
  const answers = await Promise.allSettled([
    askPhoton('api/', { q: text, limit: 10, ...around }),
    askPhone(phone?.search(text, tag)),
  ]);
  const [map, own] = answers.map((answer) => (answer.status === 'fulfilled' ? answer.value : []));
  // Without the map's answer, nobody can say that there is no such place.
  if (!own.length && answers[0].status === 'rejected') throw new AppError('no_search', t.pickPlace.noSearch);
  // The map knows few shops and houses in China, the phones that are sold there know them well.
  return isChineseZone(phoneZone()) ? mergePlaces(own, map) : mergePlaces(map, own);
}

// What to call a position. The map's own name for it comes first, if it is quick.
export async function placeAt(point: MapPoint, unnamed: string): Promise<Place & MapPoint> {
  const at = { latitude: roundCoordinate(point.latitude), longitude: roundCoordinate(point.longitude) };
  const first = async (answer: Promise<FoundPlace[]>) => (await answer.catch(() => []))[0] ?? null;
  // Android's lookup takes positions as Android gives them, which is without the shift that maps in China have.
  const own = first(askPhone(phone?.at(at.latitude, at.longitude, tag)));
  const map = first(askPhoton('reverse', { lat: at.latitude, lon: at.longitude, limit: 1 }));
  const quick = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
  const found = (await Promise.race([map, quick])) ?? (await own) ?? (await map);
  return { label: found?.label ?? unnamed, address: found?.address ?? null, ...at };
}
