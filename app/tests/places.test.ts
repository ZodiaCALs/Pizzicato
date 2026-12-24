import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fmtCoordinates, formatAddress, mapsUrl, parseCoordinate, placeLabel } from '../src/lib/places.ts';

describe('places', () => {
  it('builds an address without repeats', () => {
    assert.equal(
      formatAddress({ streetNumber: '12', street: 'Main St', city: 'Boston', region: 'MA', postalCode: '02115', country: 'United States' }),
      '12 Main St, 02115 Boston, MA, United States',
    );
    assert.equal(formatAddress({ city: 'Paris', region: 'Paris', country: 'France' }), 'Paris, France');
    assert.equal(formatAddress({}), null);
  });

  it('picks a short label', () => {
    assert.equal(placeLabel({ name: 'Symphony Hall', street: 'Huntington Ave' }), 'Symphony Hall');
    assert.equal(placeLabel({ name: '301', street: 'Huntington Ave', streetNumber: '301' }), 'Huntington Ave 301');
    assert.equal(placeLabel({}), 'Current position');
  });

  it('makes map links', () => {
    const place = { label: 'Studio A', address: '1 Main St', latitude: 42.34, longitude: -71.08 };
    assert.equal(mapsUrl(place, 'android'), 'geo:42.34,-71.08?q=42.34,-71.08(Studio%20A)');
    assert.equal(mapsUrl({ ...place, latitude: null, longitude: null }, 'android'), 'geo:0,0?q=1%20Main%20St');
    assert.equal(mapsUrl(place, 'web'), 'https://www.google.com/maps/search/?api=1&query=42.34%2C-71.08');
    assert.equal(mapsUrl({ label: 'x', address: null, latitude: null, longitude: null }), null);
    assert.equal(fmtCoordinates(place), '42.34000, -71.08000');
  });

  it('reads typed coordinates', () => {
    assert.equal(parseCoordinate('42.3601', 90), 42.3601);
    assert.equal(parseCoordinate('-71,0589', 180), -71.0589);
    assert.equal(parseCoordinate('', 90), null);
    assert.equal(parseCoordinate('91', 90), 'invalid');
    assert.equal(parseCoordinate('north', 90), 'invalid');
  });
});
