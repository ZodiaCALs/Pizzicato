import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';

import { MAP_CREDIT, MAP_SERVER, mapStyle } from '../src/map/style.ts';
import { LANGUAGES } from '../src/text/index.ts';

// What is in the tiles: https://openmaptiles.org/schema
const IN_THE_TILES =
  'aerodrome_label aeroway boundary building housenumber landcover landuse mountain_peak park place poi transportation transportation_name water water_name waterway'.split(' ');

describe('the look of the map', () => {
  for (const { value: language } of LANGUAGES) {
    it(`follows the rules for maps, by day and by night: ${language}`, () => {
      for (const dark of [false, true]) {
        const style = mapStyle(dark, language);
        assert.deepEqual(validateStyleMin(style).map(({ message }) => message), []);
        for (const layer of style.layers) if ('source-layer' in layer) assert.ok(IN_THE_TILES.includes(layer['source-layer']!), layer.id);
      }
    });
  }

  it('has other colors at night', () => {
    const colors = (dark: boolean) => JSON.stringify(mapStyle(dark, 'en')).match(/#[0-9A-F]{6}/gi);
    assert.notDeepEqual(colors(false), colors(true));
  });

  it('asks one server for everything, and says where the map comes from', () => {
    const { sources, glyphs, sprite } = mapStyle(false, 'en');
    assert.deepEqual(sources, { map: { type: 'vector', url: `${MAP_SERVER}/planet` } });
    assert.ok(glyphs?.startsWith(`${MAP_SERVER}/`));
    assert.equal(sprite, undefined);
    for (const name of ['OpenFreeMap', 'OpenMapTiles', 'OpenStreetMap']) assert.ok(MAP_CREDIT.includes(`© ${name}`));
  });
});
