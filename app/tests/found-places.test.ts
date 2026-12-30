import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fromPhone, fromPhoton, mergePlaces, type FoundPlace } from '../src/lib/found-places.ts';
import { distanceBetween, withShift } from '../src/lib/places.ts';

const place = (label: string, latitude: number, longitude: number, address: string | null = null): FoundPlace => ({
  label,
  address,
  latitude,
  longitude,
});

describe('what the map’s search finds', () => {
  const at = (coordinates: unknown, properties: Record<string, unknown>) =>
    fromPhoton({ geometry: { coordinates }, properties });

  it('is a place with a name', () => {
    const station = { osm_value: 'station', type: 'house', name: 'Berlin Hauptbahnhof', street: 'Europaplatz', housenumber: '1' };
    const around = { postcode: '10557', district: 'Mitte', city: 'Berlin', state: 'Berlin', country: 'Germany' };
    assert.deepEqual(at([13.36946309, 52.52511421], { ...station, ...around }), {
      label: 'Berlin Hauptbahnhof',
      address: '1 Europaplatz, Mitte, 10557 Berlin, Berlin, Germany'.replace(', Berlin, Germany', ', Germany').replace('10557 Berlin', '10557 Berlin, Berlin'),
      latitude: 52.525114,
      longitude: 13.369463,
    });
  });

  it('is a house without a name', () => {
    const house = { type: 'house', street: 'Main Street', housenumber: '12', city: 'Boston', state: 'Massachusetts', country: 'United States' };
    const { label, address } = at([-71.06, 42.36], house)!;
    assert.equal(label, 'Main Street 12');
    assert.equal(address, '12 Main Street, Boston, Massachusetts, United States');
  });

  it('is a street or a city, whose own name belongs into the address', () => {
    const street = at([139.76, 35.67], { type: 'street', name: '中央通り', district: '中央区', state: '東京都', country: '日本' })!;
    assert.deepEqual([street.label, street.address], ['中央通り', '東京都中央区中央通り']);
    const city = at([121.47, 31.23], { type: 'city', name: '上海市', country: '中国' })!;
    assert.deepEqual([city.label, city.address], ['上海市', '上海市']);
  });

  it('is nothing without a position', () => {
    for (const coordinates of [undefined, [], ['a', 'b'], [13.4]]) assert.equal(at(coordinates, { name: 'Berlin' }), null);
    assert.equal(fromPhoton({}), null);
  });
});

describe('what the phone’s own lookup finds', () => {
  const answer = {
    name: null,
    streetNumber: null,
    street: null,
    district: null,
    city: null,
    subregion: null,
    region: null,
    postalCode: null,
    country: null,
    countryCode: null,
  };

  it('stays where it is outside of China', () => {
    const found = fromPhone({ ...answer, name: 'Ueno Zoo', countryCode: 'JP', latitude: 35.7165, longitude: 139.7713 });
    assert.deepEqual(found, place('Ueno Zoo', 35.7165, 139.7713));
  });

  it('loses the shift that maps in China have', () => {
    const real = { latitude: 31.2304, longitude: 121.4737 };
    const found = fromPhone({ ...answer, ...withShift(real), name: '人民广场', city: '上海市', countryCode: 'CN' });
    assert.ok(distanceBetween(found, real) < 0.5);
    assert.equal(found.address, '上海市');
  });
});

describe('both together', () => {
  it('show a place once, if both have found it', () => {
    const [map, phone] = [place('Ueno Zoo', 35.7165, 139.7713), place('Ueno Zoo Main Gate', 35.717, 139.772)];
    const other = place('National Museum', 35.7169, 139.7715);
    assert.deepEqual(mergePlaces([map], [phone, other]), [map, other]);
    assert.deepEqual(mergePlaces([phone, other], [map]), [phone, other]);
  });

  it('keep places with the same name apart where they are not the same', () => {
    const [north, south] = [place('Starbucks', 35.7165, 139.7713), place('Starbucks', 35.71, 139.7713)];
    assert.deepEqual(mergePlaces([north], [south]), [north, south]);
  });

  it('are not more than somebody can look through', () => {
    const many = Array.from({ length: 40 }, (_, i) => place(`Shop ${i}`, 35 + i / 10, 139));
    assert.equal(mergePlaces(many.slice(0, 20), many.slice(20)).length, 15);
  });
});
