// The map in the browser version of the app, which is only for trying changes on a computer: picture tiles from
// OpenStreetMap that can be dragged, and zoomed with the wheel.
import { createContext, use, useImperativeHandle, useRef, useState, type ReactElement } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { MapPoint } from '@/lib/types';

import { MapCredit } from './MapCredit';
import type { MapViewProps } from './MapView';

const TILE = 256;

interface Pixel {
  x: number;
  y: number;
}

function toPixel({ latitude, longitude }: MapPoint, zoom: number): Pixel {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((latitude * Math.PI) / 180);
  return { x: ((longitude + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

function toPoint({ x, y }: Pixel, zoom: number): MapPoint {
  const size = TILE * 2 ** zoom;
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI,
    longitude: (x / size) * 360 - 180,
  };
}

// Where a position is, from the upper left corner.
const Place = createContext<(at: MapPoint) => Pixel>(() => ({ x: 0, y: 0 }));

export function MapView({ ref, center, zoom, onMove, onStop, onPress, creditBottom, children }: MapViewProps) {
  const [view, setView] = useState({ center, zoom: Math.round(zoom) });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const now = useRef(view);
  const drag = useRef({ x: 0, y: 0, from: { x: 0, y: 0 }, isOn: false });

  const show = (next: typeof view) => {
    now.current = next;
    setView(next);
  };

  useImperativeHandle(ref, () => ({
    moveTo: (to, newZoom) => {
      show({ center: to, zoom: Math.round(newZoom ?? now.current.zoom) });
      onStop?.(to, now.current.zoom, false);
    },
  }));

  const middle = toPixel(view.center, view.zoom);
  const corner = { x: middle.x - size.width / 2, y: middle.y - size.height / 2 };
  const count = 2 ** view.zoom;
  const tiles: { x: number; y: number }[] = [];
  for (let x = Math.floor(corner.x / TILE); x * TILE < corner.x + size.width; x++) {
    for (let y = Math.max(0, Math.floor(corner.y / TILE)); y < count && y * TILE < corner.y + size.height; y++) tiles.push({ x, y });
  }
  const mouse = {
    onClick: ({ nativeEvent: { offsetX, offsetY } }: { nativeEvent: { offsetX: number; offsetY: number } }) => {
      if (!drag.current.isOn) onPress?.(toPoint({ x: corner.x + offsetX, y: corner.y + offsetY }, view.zoom));
    },
    onWheel: ({ deltaY }: { deltaY: number }) => {
      const next = { ...now.current, zoom: Math.min(19, Math.max(1, now.current.zoom - Math.sign(deltaY))) };
      show(next);
      onStop?.(next.center, next.zoom, true);
    },
  };

  return (
    <View
      testID="map"
      style={styles.map}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
      onStartShouldSetResponderCapture={({ nativeEvent: { pageX, pageY } }) => {
        drag.current = { x: pageX, y: pageY, from: toPixel(now.current.center, now.current.zoom), isOn: false };
        return false;
      }}
      onMoveShouldSetResponder={({ nativeEvent: { pageX, pageY } }) =>
        Math.abs(pageX - drag.current.x) + Math.abs(pageY - drag.current.y) > 3
      }
      onResponderGrant={() => {
        drag.current.isOn = true;
        onMove?.();
      }}
      onResponderMove={({ nativeEvent: { pageX, pageY } }) => {
        const { x, y, from } = drag.current;
        const { zoom: z } = now.current;
        show({ center: toPoint({ x: from.x + x - pageX, y: from.y + y - pageY }, z), zoom: z });
      }}
      onResponderRelease={() => onStop?.(now.current.center, now.current.zoom, true)}
      {...(mouse as object)}
    >
      {tiles.map(({ x, y }) => (
        <Image
          pointerEvents="none"
          key={`${view.zoom}/${x}/${y}`}
          source={{ uri: `https://tile.openstreetmap.org/${view.zoom}/${((x % count) + count) % count}/${y}.png` }}
          style={[styles.tile, { left: x * TILE - corner.x, top: y * TILE - corner.y }]}
        />
      ))}
      <Place value={(at) => {
        const p = toPixel(at, view.zoom);
        return { x: p.x - corner.x, y: p.y - corner.y };
      }}>{children}</Place>
      <MapCredit bottom={creditBottom} />
    </View>
  );
}

export function MapMarker({ at, flat, onPress, children }: { at: MapPoint; flat?: boolean; onPress?: () => void; children: ReactElement }) {
  const { x, y } = use(Place)(at);
  return (
    <Pressable onPress={onPress} style={[styles.marker, { left: x, top: y }, flat ? styles.flat : null]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1, overflow: 'hidden', backgroundColor: '#F1EDE5' },
  tile: { position: 'absolute', width: TILE, height: TILE },
  marker: { position: 'absolute', transform: [{ translateX: '-50%' }, { translateY: '-100%' }] },
  flat: { transform: [{ translateX: '-50%' }, { translateY: '-50%' }] },
});
