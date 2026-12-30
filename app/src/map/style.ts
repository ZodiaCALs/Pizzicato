// How the map looks: in the colors of a map on an iPhone, light or dark, with the names in the app's language.
//
// The map comes in vector tiles from OpenFreeMap, which is free, needs no key and has no limits. It is made from
// OpenStreetMap. The phone draws it by these rules. What is in the tiles: https://openmaptiles.org/schema
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

import type { Language } from '../text/index.ts';

export const MAP_SERVER = 'https://tiles.openfreemap.org';

/** Has to be readable on every map. */
export const MAP_CREDIT = '© OpenFreeMap © OpenMapTiles © OpenStreetMap';

interface Palette {
  land: string;
  built: string;
  school: string;
  hospital: string;
  park: string;
  wood: string;
  sand: string;
  water: string;
  building: string;
  buildingEdge: string;
  road: string;
  roadEdge: string;
  main: string;
  mainEdge: string;
  motorway: string;
  motorwayEdge: string;
  path: string;
  rail: string;
  border: string;
  text: string;
  strong: string;
  halo: string;
  waterText: string;
  greenText: string;
}

const LIGHT: Palette = {
  land: '#F8F5EF',
  built: '#F2EEE6',
  school: '#F3EAD9',
  hospital: '#F9E6E3',
  park: '#CFEABC',
  wood: '#C2E3B0',
  sand: '#F6EBCB',
  water: '#9BD5F3',
  building: '#E8E3DA',
  buildingEdge: '#DAD4C9',
  road: '#FFFFFF',
  roadEdge: '#DED8CD',
  main: '#FFF1BF',
  mainEdge: '#E5D29A',
  motorway: '#FFD983',
  motorwayEdge: '#E2B357',
  path: '#D8CFBF',
  rail: '#C6C1B9',
  border: '#A79BB5',
  text: '#5A5A60',
  strong: '#2C2C2E',
  halo: 'rgba(255,255,255,0.92)',
  waterText: '#2F7FAE',
  greenText: '#3B7A2F',
};

const DARK: Palette = {
  land: '#1E1F22',
  built: '#232428',
  school: '#29272A',
  hospital: '#2E2527',
  park: '#1F3426',
  wood: '#1C2F22',
  sand: '#2E2B22',
  water: '#10293C',
  building: '#2B2C31',
  buildingEdge: '#35363C',
  road: '#3B3D43',
  roadEdge: '#17181A',
  main: '#4B4A48',
  mainEdge: '#17181A',
  motorway: '#6A5A35',
  motorwayEdge: '#1A1814',
  path: '#45474D',
  rail: '#4A4B50',
  border: '#7C7289',
  text: '#AEAEB4',
  strong: '#EDEDF0',
  halo: 'rgba(20,20,22,0.9)',
  waterText: '#6FAFD6',
  greenText: '#86BE7C',
};

// The names of places in OpenStreetMap by language. Where there is none, the name that people there use.
const NAMES: Record<Language, string[]> = {
  en: ['name:en', 'name:latin'],
  es: ['name:es', 'name:latin'],
  ja: ['name:ja'],
  zh: ['name:zh-Hans', 'name:zh'],
  ko: ['name:ko'],
  ru: ['name:ru'],
};

const get = (key: string): ExpressionSpecification => ['get', key];
const isOneOf = (key: string, values: string[]): ExpressionSpecification => ['match', get(key), values, true, false];

// A size that grows with the zoom: byZoom([12, 1], [18, 20]).
const byZoom = (...stops: [number, number | ExpressionSpecification][]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flat()] as unknown as ExpressionSpecification;

// One value for each kind of road.
const ofRoad = (motorway: unknown, main: unknown, medium: unknown, minor: unknown, service: unknown): ExpressionSpecification =>
  ['match', get('class'), 'motorway', motorway, ['trunk', 'primary'], main, ['secondary', 'tertiary'], medium, 'minor', minor, service] as unknown as ExpressionSpecification;

const ROADS: ExpressionSpecification = isOneOf('class', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track']);
const roadWidth = (edge: number) =>
  byZoom(
    [5, ofRoad(0.6 + edge / 2, 0.4, 0, 0, 0)],
    [9, ofRoad(1.8 + edge, 1.2 + edge / 2, 0.5, 0, 0)],
    [12, ofRoad(3.4 + edge, 2.6 + edge, 1.8 + edge, 0.6, 0)],
    [14, ofRoad(6 + edge, 5 + edge, 4 + edge, 2.2 + edge, 0.8)],
    [16, ofRoad(12 + edge, 11 + edge, 9 + edge, 6 + edge, 3 + edge)],
    [19, ofRoad(42, 38, 32, 22, 11)],
  );

/** Which of the places of interest have which color, as on an iPhone: food is orange, shops are yellow and so on. */
const POINT_COLOR: ExpressionSpecification = [
  'match',
  get('class'),
  ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream', 'bakery'], '#FF9500',
  ['shop', 'grocery', 'clothing_store', 'alcohol_shop', 'music', 'laundry', 'hairdresser', 'car'], '#E0A800',
  ['railway', 'bus', 'ferry_terminal', 'aerialway', 'harbor', 'fuel', 'parking', 'bicycle_rental'], '#0A84FF',
  ['hospital', 'pharmacy', 'dentist', 'veterinary', 'doctors'], '#FF5A52',
  ['park', 'garden', 'zoo', 'playground', 'pitch', 'golf', 'campsite', 'picnic_site', 'stadium', 'swimming', 'sports_centre'], '#34A853',
  ['museum', 'art_gallery', 'theatre', 'cinema', 'attraction', 'castle', 'monument', 'library'], '#D9569B',
  ['school', 'college', 'kindergarten'], '#A2845E',
  ['lodging'], '#8E6BD6',
  '#8E8E93',
] as unknown as ExpressionSpecification;

export function mapStyle(dark: boolean, language: Language): StyleSpecification {
  const c = dark ? DARK : LIGHT;
  const name = ['coalesce', ...NAMES[language].map(get), get('name')] as unknown as ExpressionSpecification;
  const label = (color: string, width = 1.4) => ({ 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': width, 'text-halo-blur': 0.4 });
  const regular = ['Noto Sans Regular'];
  const bold = ['Noto Sans Bold'];
  const tiles = (layer: string) => ({ source: 'map', 'source-layer': layer }) as const;
  const roads = {
    'line-cap': 'round',
    'line-join': 'round',
    'line-sort-key': ['+', ['*', 10, ['coalesce', get('layer'), 0]], ofRoad(5, 4, 3, 2, 1)] as ExpressionSpecification,
  } as const;

  const layers: LayerSpecification[] = [
    { id: 'land', type: 'background', paint: { 'background-color': c.land } },
    {
      id: 'built', type: 'fill', ...tiles('landuse'),
      filter: isOneOf('class', ['residential', 'suburb', 'neighbourhood', 'commercial', 'retail', 'industrial', 'railway', 'garages']),
      paint: { 'fill-color': c.built },
    },
    {
      id: 'landcover', type: 'fill', ...tiles('landcover'),
      filter: isOneOf('class', ['wood', 'grass', 'sand', 'wetland']),
      paint: {
        'fill-color': ['match', get('class'), 'wood', c.wood, 'sand', c.sand, c.park],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 12, 0.85],
        'fill-antialias': false,
      },
    },
    { id: 'ice', type: 'fill', ...tiles('landcover'), filter: isOneOf('class', ['ice']), paint: { 'fill-color': dark ? '#34363B' : '#FFFFFF' } },
    { id: 'park', type: 'fill', ...tiles('park'), paint: { 'fill-color': c.park, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.4, 11, 0.8] } },
    {
      id: 'grounds', type: 'fill', ...tiles('landuse'),
      filter: isOneOf('class', ['school', 'university', 'college', 'kindergarten', 'hospital', 'cemetery', 'stadium', 'pitch', 'playground', 'zoo', 'theme_park']),
      paint: {
        'fill-color': ['match', get('class'), 'hospital', c.hospital, ['cemetery', 'stadium', 'pitch', 'playground', 'zoo', 'theme_park'], c.park, c.school],
      },
    },
    { id: 'stream', type: 'line', ...tiles('waterway'), paint: { 'line-color': c.water, 'line-width': byZoom([8, 0.5], [13, 1.6], [18, 8]) } },
    { id: 'water', type: 'fill', ...tiles('water'), filter: ['!=', get('brunnel'), 'tunnel'], paint: { 'fill-color': c.water } },
    {
      id: 'airfield', type: 'line', ...tiles('aeroway'), minzoom: 11, filter: isOneOf('class', ['runway', 'taxiway']),
      paint: { 'line-color': c.roadEdge, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 11, ['match', get('class'), 'runway', 3, 0.6], 17, ['match', get('class'), 'runway', 50, 16]] },
    },
    {
      id: 'building', type: 'fill', ...tiles('building'), minzoom: 14,
      paint: { 'fill-color': c.building, 'fill-outline-color': c.buildingEdge, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, 1] },
    },
    {
      id: 'ferry', type: 'line', ...tiles('transportation'), filter: ['==', get('class'), 'ferry'],
      paint: { 'line-color': c.waterText, 'line-opacity': 0.5, 'line-width': 1, 'line-dasharray': [3, 3] },
    },
    {
      id: 'path', type: 'line', ...tiles('transportation'), minzoom: 14.5, filter: isOneOf('class', ['path', 'pier']),
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': c.path, 'line-width': byZoom([14.5, 0.8], [19, 5]), 'line-dasharray': [1.5, 1.8] },
    },
    {
      id: 'rail', type: 'line', ...tiles('transportation'), minzoom: 10, filter: isOneOf('class', ['rail', 'transit']),
      paint: { 'line-color': c.rail, 'line-width': byZoom([10, 0.5], [14, 1.4], [19, 4]), 'line-opacity': ['match', get('brunnel'), 'tunnel', 0.4, 1] },
    },
    {
      id: 'road-edge', type: 'line', ...tiles('transportation'), minzoom: 5, filter: ROADS, layout: roads,
      paint: {
        'line-color': ofRoad(c.motorwayEdge, c.mainEdge, c.roadEdge, c.roadEdge, c.roadEdge),
        'line-width': roadWidth(1.6),
        'line-opacity': ['match', get('brunnel'), 'tunnel', 0.35, 1],
      },
    },
    {
      id: 'road', type: 'line', ...tiles('transportation'), minzoom: 5, filter: ROADS, layout: roads,
      paint: {
        'line-color': ofRoad(c.motorway, c.main, c.road, c.road, c.road),
        'line-width': roadWidth(0),
        'line-opacity': ['match', get('brunnel'), 'tunnel', 0.5, 1],
      },
    },
    {
      id: 'border', type: 'line', ...tiles('boundary'),
      filter: ['all', ['<=', get('admin_level'), 4], ['!=', get('maritime'), 1]],
      paint: {
        'line-color': c.border,
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, ['match', get('admin_level'), 2, 0.7, 0.2], 10, ['match', get('admin_level'), 2, 2, 1]],
        'line-dasharray': [4, 2],
        'line-opacity': ['match', get('admin_level'), 2, 0.8, 0.5],
      },
    },
    {
      id: 'house-number', type: 'symbol', ...tiles('housenumber'), minzoom: 17.5,
      layout: { 'text-field': get('housenumber'), 'text-font': regular, 'text-size': 10 },
      paint: label(c.text, 1),
    },
    {
      id: 'road-name', type: 'symbol', ...tiles('transportation_name'), minzoom: 12.5,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-field': name,
        'text-font': regular,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 10, 17, 13],
        'text-max-angle': 35,
      },
      paint: label(c.text),
    },
    {
      id: 'water-name', type: 'symbol', ...tiles('water_name'),
      layout: { 'text-field': name, 'text-font': ['Noto Sans Italic'], 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 10, 12, 14], 'text-max-width': 7 },
      paint: label(c.waterText, 1),
    },
    {
      id: 'point', type: 'symbol', ...tiles('poi'), minzoom: 14,
      filter: [
        'all',
        ['has', 'name'],
        // The more important, the earlier. Bus stops only show when one is close.
        ['<=', ['+', ['coalesce', get('rank'), 99], ['match', get('class'), 'bus', 30, 0]], ['step', ['zoom'], 2, 15, 5, 16, 14, 17, 45, 18, 999]],
      ],
      layout: {
        // A dot over the name, so that the map needs no pictures.
        'text-field': ['format', '●\n', { 'font-scale': 1.15 }, name, {}],
        'text-font': regular,
        'text-size': 11.5,
        'text-max-width': 8,
        'text-anchor': 'top',
        'text-offset': [0, -0.75],
        'text-padding': 6,
        'symbol-sort-key': ['coalesce', get('rank'), 99],
      },
      paint: label(POINT_COLOR as unknown as string),
    },
    {
      id: 'district-name', type: 'symbol', ...tiles('place'), minzoom: 11, maxzoom: 16,
      filter: isOneOf('class', ['suburb', 'quarter', 'neighbourhood', 'hamlet', 'island', 'islet']),
      layout: { 'text-field': name, 'text-font': regular, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10.5, 15, 14], 'text-max-width': 7 },
      paint: label(c.text),
    },
    {
      id: 'state-name', type: 'symbol', ...tiles('place'), minzoom: 4, maxzoom: 8, filter: isOneOf('class', ['state', 'province']),
      layout: { 'text-field': name, 'text-font': regular, 'text-size': 11, 'text-max-width': 7 },
      paint: label(c.text),
    },
    {
      id: 'town-name', type: 'symbol', ...tiles('place'), minzoom: 7, maxzoom: 15, filter: isOneOf('class', ['town', 'village']),
      layout: { 'text-field': name, 'text-font': regular, 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 10.5, 13, 15], 'text-max-width': 8 },
      paint: label(c.strong),
    },
    {
      id: 'city-name', type: 'symbol', ...tiles('place'), minzoom: 3, maxzoom: 14, filter: ['==', get('class'), 'city'],
      layout: {
        'text-field': name,
        'text-font': bold,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10.5, 7, 14, 12, 20],
        'text-max-width': 8,
        'symbol-sort-key': ['coalesce', get('rank'), 99],
      },
      paint: label(c.strong),
    },
    {
      id: 'country-name', type: 'symbol', ...tiles('place'), maxzoom: 7, filter: ['==', get('class'), 'country'],
      layout: {
        'text-field': name,
        'text-font': bold,
        'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9.5, 5, 16],
        'text-max-width': 7,
        'symbol-sort-key': ['coalesce', get('rank'), 99],
      },
      paint: label(c.strong),
    },
  ];

  return {
    version: 8,
    sources: { map: { type: 'vector', url: `${MAP_SERVER}/planet` } },
    glyphs: `${MAP_SERVER}/fonts/{fontstack}/{range}.pbf`,
    layers,
  };
}
