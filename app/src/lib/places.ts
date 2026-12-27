// Addresses and map links for the location you share.
import { t } from '../text/index.ts';
import type { Place } from './types.ts';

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

export function formatAddress(a: AddressParts): string | null {
  const street = [a.streetNumber, a.street].filter(Boolean).join(' ').trim();
  const cityLine = [a.postalCode, a.city ?? a.subregion].filter(Boolean).join(' ').trim();
  const parts = [street, a.district, cityLine, a.region, a.country]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);
  const unique = parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i);
  return unique.length ? unique.join(', ') : null;
}

export function placeLabel(a: AddressParts): string {
  const street = [a.street, a.streetNumber].filter(Boolean).join(' ').trim();
  return (a.name && !/^\d+$/.test(a.name) ? a.name : '') || street || a.district || a.city || t.setLocation.currentPosition;
}

export function hasCoordinates(p: Place): p is Place & { latitude: number; longitude: number } {
  return typeof p.latitude === 'number' && typeof p.longitude === 'number';
}

export function fmtCoordinates(p: Place): string | null {
  if (!hasCoordinates(p)) return null;
  return `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;
}

// A link that opens the place in the phone's maps app.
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

export function parseCoordinate(text: string, max: number): number | null | 'invalid' {
  const typed = text.trim().replace(',', '.');
  if (!typed) return null;
  if (!/^-?\d{1,3}(\.\d+)?$/.test(typed)) return 'invalid';
  const n = Number(typed);
  return Math.abs(n) <= max ? n : 'invalid';
}

export function roundCoordinate(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
