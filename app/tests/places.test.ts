import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  centerOf,
  chineseMapsUrls,
  distanceBetween,
  fmtCoordinates,
  formatAddress,
  isChineseZone,
  mapsUrl,
  parsePoint,
  placeLabel,
  withoutShift,
  withShift,
} from '../src/lib/places.ts';

const at = (latitude: number, longitude: number) => ({ latitude, longitude });

describe('places', () => {
  it('builds an address without repeats', () => {
    assert.equal(
      formatAddress({ streetNumber: '12', street: 'Main St', city: 'Boston', region: 'MA', postalCode: '02115', country: 'United States' }),
      '12 Main St, 02115 Boston, MA, United States',
    );
    assert.equal(formatAddress({ city: 'Paris', region: 'Paris', country: 'France' }), 'Paris, France');
    assert.equal(formatAddress({}), null);
  });

  it('writes an address in China, Japan and Korea as people there do', () => {
    assert.equal(
      formatAddress({ streetNumber: '1号', street: '世纪大道', district: '浦东新区', city: '上海市', region: '上海市', country: '中国' }),
      '上海市浦东新区世纪大道1号',
    );
    assert.equal(formatAddress({ street: '丸の内', district: '千代田区', region: '東京都', country: '日本' }), '東京都千代田区丸の内');
    assert.equal(
      formatAddress({ streetNumber: '110', street: '세종대로', district: '중구', region: '서울특별시', country: '대한민국' }),
      '서울특별시 중구 세종대로 110',
    );
  });

  it('picks a short label', () => {
    assert.equal(placeLabel({ name: 'Symphony Hall', street: 'Huntington Ave' }), 'Symphony Hall');
    assert.equal(placeLabel({ name: '301', street: 'Huntington Ave', streetNumber: '301' }), 'Huntington Ave 301');
    assert.equal(placeLabel({ street: '世纪大道', streetNumber: '1号' }), '世纪大道1号');
    assert.equal(placeLabel({}), 'Current position');
  });

  it('reads a position that somebody has pasted', () => {
    for (const text of ['31.2304, 121.4737', ' 31.2304 121.4737 ', '31.2304，121.4737', '31.2304;121.4737']) {
      assert.deepEqual(parsePoint(text), at(31.2304, 121.4737), text);
    }
    assert.deepEqual(parsePoint('-33.86,-151'), at(-33.86, -151));
    for (const text of ['', '31.2304', '91, 10', '10, 181', '12 Main St', '1, 2, 3']) assert.equal(parsePoint(text), null, text);
  });

  it('knows how far apart they are', () => {
    const shanghai = at(31.2304, 121.4737);
    assert.equal(distanceBetween(shanghai, shanghai), 0);
    assert.equal(Math.round(distanceBetween(shanghai, at(31.2314, 121.4737))), 111);
    assert.equal(Math.round(distanceBetween(shanghai, at(39.9042, 116.4074)) / 1000), 1067); // Beijing
    assert.equal(Math.round(distanceBetween(at(0, 179.5), at(0, -179.5)) / 1000), 111); // over the date line
  });

  it('fit on one map together', () => {
    assert.deepEqual(centerOf([at(31, 121)]), { center: at(31, 121), zoom: 15.5 });
    const { center, zoom } = centerOf([at(31, 121), at(40, 116)]);
    assert.deepEqual(center, at(35.5, 118.5));
    assert.ok(zoom > 4 && zoom < 5, String(zoom));
  });
});

describe('the shift of maps in China', () => {
  it('is what the map apps there use', () => {
    const { latitude, longitude } = withShift(at(31.1774276, 121.5272106));
    assert.ok(Math.abs(latitude - 31.17530398364597) < 1e-8, String(latitude));
    assert.ok(Math.abs(longitude - 121.531541859215) < 1e-8, String(longitude));
  });

  it('can be taken away again', () => {
    for (const point of [at(31.2304, 121.4737), at(39.9042, 116.4074), at(22.5431, 114.0579), at(43.8256, 87.6168)]) {
      const shifted = withShift(point);
      assert.ok(distanceBetween(point, shifted) > 50); // that is why it matters
      assert.ok(distanceBetween(point, withoutShift(shifted)) < 0.5);
    }
  });
});

describe('links to map apps', () => {
  const place = { label: 'Studio A', address: '1 Main St', latitude: 42.34, longitude: -71.08 };

  it('open the place in the phone’s own map app', () => {
    assert.equal(mapsUrl(place, 'android'), 'geo:42.34,-71.08?q=42.34,-71.08(Studio%20A)');
    assert.equal(mapsUrl({ ...place, latitude: null, longitude: null }, 'android'), 'geo:0,0?q=1%20Main%20St');
    assert.equal(mapsUrl(place, 'web'), 'https://www.google.com/maps/search/?api=1&query=42.34%2C-71.08');
    assert.equal(mapsUrl({ label: 'x', address: null, latitude: null, longitude: null }), null);
    assert.equal(fmtCoordinates(place), '42.34000, -71.08000');
  });

  it('tell the Chinese map apps that the position has no shift yet', () => {
    const { amap, baidu } = chineseMapsUrls({ label: '人民广场 & 地铁', address: null, latitude: 31.23, longitude: 121.47 });
    const inAmap = new URL(amap);
    assert.equal(`${inAmap.protocol}//${inAmap.host}`, 'androidamap://viewMap');
    assert.equal(inAmap.searchParams.get('dev'), '1');
    assert.equal(inAmap.searchParams.get('poiname'), '人民广场 & 地铁');
    assert.deepEqual([inAmap.searchParams.get('lat'), inAmap.searchParams.get('lon')], ['31.23', '121.47']);
    const inBaidu = new URL(baidu);
    assert.equal(inBaidu.searchParams.get('coord_type'), 'wgs84');
    assert.equal(inBaidu.searchParams.get('location'), '31.23,121.47');
    assert.equal(inBaidu.searchParams.get('content'), '人民广场 & 地铁');
  });

  it('are only the Chinese ones on a phone whose clock is set to China', () => {
    for (const zone of ['Asia/Shanghai', 'Asia/Urumqi', 'PRC']) assert.ok(isChineseZone(zone), zone);
    for (const zone of ['Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Tokyo', 'Europe/Zurich', null]) assert.ok(!isChineseZone(zone), String(zone));
  });
});
