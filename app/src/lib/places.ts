// Places: how they are written, how far apart they are, and links that open them in a map app.
import { t } from '../text/index.ts';
import type { MapPoint, Place } from './types.ts';

export interface AddressParts {
  name?: string | null;
  streetNumber?: string | null;
  street?: string | null;
  district?: string | null;
  city?: string | null;
  subregion?: string | null;
  region?: string | null;
  postalCode?: string | null;
  country?: string | null;
}

// Chinese, Japanese and Korean addresses go from the country down to the house.
const EASTERN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

export function formatAddress(a: AddressParts): string | null {
  const isEastern = EASTERN.test(`${a.city ?? ''}${a.region ?? ''}${a.district ?? ''}`);
  const street = [a.streetNumber, a.street].filter(Boolean).join(' ').trim();
  const cityLine = [a.postalCode, a.city ?? a.subregion].filter(Boolean).join(' ').trim();
  const parts = isEastern
    ? [a.region, a.city ?? a.subregion, a.district, a.street, a.streetNumber]
    : [street, a.district, cityLine, a.region, a.country];
  const written = parts.map((p) => (p ?? '').trim()).filter(Boolean);
  const unique = written.filter((p, i) => written.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  if (!unique.length) return null;
  return isEastern ? unique.join(/[\uac00-\ud7af]/.test(unique.join('')) ? ' ' : '') : unique.join(', ');
}

export function placeLabel(a: AddressParts): string {
  const isEastern = EASTERN.test(a.street ?? '');
  const street = [a.street, a.streetNumber].filter(Boolean).join(isEastern ? '' : ' ').trim();
  return (a.name && !/^[\d-]+$/.test(a.name) ? a.name : '') || street || a.district || a.city || t.setLocation.currentPosition;
}

export function hasCoordinates<P extends Place>(p: P): p is P & MapPoint {
  return typeof p.latitude === 'number' && typeof p.longitude === 'number';
}

export function fmtCoordinates(p: Place): string | null {
  if (!hasCoordinates(p)) return null;
  return `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;
}

// A position that somebody has typed or pasted, such as "31.2304, 121.4737".
export function parsePoint(text: string): MapPoint | null {
  const [, latitude, longitude] = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,，;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text) ?? [];
  if (!longitude || Math.abs(Number(latitude)) > 90 || Math.abs(Number(longitude)) > 180) return null;
  return { latitude: Number(latitude), longitude: Number(longitude) };
}

export function roundCoordinate(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

// In meters.
export function distanceBetween(a: MapPoint, b: MapPoint): number {
  const north = Math.sin(radians(b.latitude - a.latitude) / 2) ** 2;
  const east = Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(north + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * east));
}

// The part of the map that has all of these points in it, with some room around them.
export function centerOf(points: MapPoint[]): { center: MapPoint; zoom: number } {
  const range = (values: number[]) => [Math.min(...values), Math.max(...values)];
  const [south, north] = range(points.map((p) => p.latitude));
  const [west, east] = range(points.map((p) => p.longitude));
  const center = { latitude: (south + north) / 2, longitude: (west + east) / 2 };
  const size = Math.max((east - west) * Math.cos(radians(center.latitude)), north - south);
  return { center, zoom: size ? Math.min(15.5, Math.max(1, Math.log2(360 / size) - 0.6)) : 15.5 };
}

// --- China -----------------------------------------------------------------------------------------------------
//
// By law, maps in China are drawn some hundred meters off, by a rule that is not public but well known (GCJ-02).
// The phone's own lookup gives places there with that shift. OpenStreetMap and GPS do not have it.

function shiftOf({ latitude, longitude }: MapPoint): MapPoint {
  const [x, y] = [longitude - 105, latitude - 35];
  const wave = (n: number, divisor: number) => Math.sin((n / divisor) * Math.PI);
  const both = 20 * wave(x, 1 / 6) + 20 * wave(x, 1 / 2);
  const north =
    -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x)) +
    (2 / 3) * (both + 20 * wave(y, 1) + 40 * wave(y, 3) + 160 * wave(y, 12) + 320 * wave(y, 30));
  const east =
    300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x)) +
    (2 / 3) * (both + 20 * wave(x, 1) + 40 * wave(x, 3) + 150 * wave(x, 12) + 300 * wave(x, 30));
  const [radius, flattening] = [6_378_245, 0.00669342162296594323];
  const sin = Math.sin(radians(latitude));
  const magic = 1 - flattening * sin * sin;
  return {
    latitude: (north * 180) / (((radius * (1 - flattening)) / (magic * Math.sqrt(magic))) * Math.PI),
    longitude: (east * 180) / ((radius / Math.sqrt(magic)) * Math.cos(radians(latitude)) * Math.PI),
  };
}

export function withShift(p: MapPoint): MapPoint {
  const shift = shiftOf(p);
  return { latitude: p.latitude + shift.latitude, longitude: p.longitude + shift.longitude };
}

export function withoutShift(p: MapPoint): MapPoint {
  let guess = p;
  for (let i = 0; i < 3; i++) {
    const shift = shiftOf(guess);
    guess = { latitude: p.latitude - shift.latitude, longitude: p.longitude - shift.longitude };
  }
  return guess;
}

export const isChineseZone = (zone: string | null) =>
  /^(PRC|Asia\/(Shanghai|Urumqi|Chongqing|Harbin|Kashgar))$/.test(zone ?? '');

// --- Map apps ----------------------------------------------------------------------------------------------------

// A link that opens the place in the phone's map app.
export function mapsUrl(p: Place, platform: 'android' | 'web' | string = 'android'): string | null {
  const query = hasCoordinates(p) ? `${p.latitude},${p.longitude}` : (p.address ?? '').trim();
  if (!query) return null;
  if (platform === 'android') {
    const label = encodeURIComponent(p.label);
    return hasCoordinates(p)
      ? `geo:${p.latitude},${p.longitude}?q=${p.latitude},${p.longitude}(${label})`
      : `geo:0,0?q=${encodeURIComponent(query)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

// The two map apps that most phones in China have. They are told that the position has no shift, and add it themselves.
export function chineseMapsUrls(p: Place & MapPoint): { amap: string; baidu: string } {
  const [name, about] = [p.label, p.address ?? p.label].map(encodeURIComponent);
  return {
    amap: `androidamap://viewMap?sourceApplication=Pizzicato&poiname=${name}&lat=${p.latitude}&lon=${p.longitude}&dev=1`,
    baidu: `baidumap://map/marker?location=${p.latitude},${p.longitude}&title=${name}&content=${about}&coord_type=wgs84&src=andr.pizzicato.app`,
  };
}
