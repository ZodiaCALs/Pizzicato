// Turns the answers of the two place lookups into places, and puts them into one list.
//
// Photon (photon.komoot.io) searches OpenStreetMap. It is free, needs no key, and is meant for small projects that
// search now and then. The other one is the phone's own lookup, which knows more in some countries.
import type { PhoneAddress } from '../../modules/place-lookup';
import { distanceBetween, formatAddress, placeLabel, roundCoordinate, withoutShift } from './places.ts';
import type { MapPoint, Place } from './types.ts';

export type FoundPlace = Place & MapPoint;

export interface PhotonFeature {
  geometry?: { coordinates?: unknown };
  properties?: Record<string, unknown>;
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

export function fromPhoton({ geometry, properties: p = {} }: PhotonFeature): FoundPlace | null {
  const [longitude, latitude] = Array.isArray(geometry?.coordinates) ? geometry.coordinates.map(Number) : [];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  // A street, a city or a country has its own name only as its name.
  const own = text(p.type) ?? text(p.osm_value);
  const parts = {
    name: text(p.name),
    streetNumber: text(p.housenumber),
    street: text(p.street) ?? (own === 'street' ? text(p.name) : null),
    district: text(p.district) ?? text(p.locality),
    city: text(p.city) ?? (own === 'city' ? text(p.name) : null),
    subregion: text(p.county),
    region: text(p.state),
    postalCode: text(p.postcode),
    country: text(p.country),
  };
  return {
    label: placeLabel(parts).slice(0, 120),
    address: formatAddress(parts)?.slice(0, 300) ?? null,
    latitude: roundCoordinate(latitude),
    longitude: roundCoordinate(longitude),
  };
}

export function fromPhone(a: PhoneAddress): FoundPlace {
  const point = a.countryCode === 'CN' ? withoutShift(a) : a;
  return {
    label: placeLabel(a).slice(0, 120),
    address: formatAddress(a)?.slice(0, 300) ?? null,
    latitude: roundCoordinate(point.latitude),
    longitude: roundCoordinate(point.longitude),
  };
}

const same = (a: FoundPlace, b: FoundPlace) =>
  distanceBetween(a, b) < 150 && (a.label === b.label || a.label.includes(b.label) || b.label.includes(a.label));

// The lists one after the other, without what an earlier one already has.
export function mergePlaces(...lists: FoundPlace[][]): FoundPlace[] {
  const all: FoundPlace[] = [];
  for (const place of lists.flat()) if (!all.some((other) => same(other, place))) all.push(place);
  return all.slice(0, 15);
}
