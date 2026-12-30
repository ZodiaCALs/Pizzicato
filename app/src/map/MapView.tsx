// A map that people can move. Android draws it with MapLibre. The browser version of the app has its own (MapView.web.tsx).
import { Camera, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useImperativeHandle, useMemo, useRef, type ReactElement, type ReactNode, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { LANGUAGE_AT_START } from '@/lib/language';
import type { MapPoint } from '@/lib/types';
import { useColors } from '@/ui';

import { MapCredit } from './MapCredit';
import { mapStyle } from './style';

export interface MapHandle {
  moveTo(center: MapPoint, zoom?: number): void;
}

export interface MapViewProps {
  ref?: Ref<MapHandle>;
  /** Where it opens. After that, people move it, or moveTo() does. */
  center: MapPoint;
  zoom: number;
  /** Somebody has begun to move it. */
  onMove?: () => void;
  /** It stands still again. */
  onStop?: (center: MapPoint, zoom: number, byHand: boolean) => void;
  /** Somebody has tapped this point. */
  onPress?: (point: MapPoint) => void;
  /** How far from the lower edge it says who made the map, if something covers that edge. */
  creditBottom?: number;
  /** MapMarkers */
  children?: ReactNode;
}

export function MapView({ ref, center, zoom, onMove, onStop, onPress, creditBottom, children }: MapViewProps) {
  const { dark } = useColors();
  const camera = useRef<CameraRef>(null);
  const look = useMemo(() => mapStyle(dark, LANGUAGE_AT_START), [dark]);
  // The library loses a movement that comes before the map is ready.
  const isReady = useRef(false);
  const waiting = useRef<(() => void) | null>(null);

  useImperativeHandle(ref, () => ({
    moveTo: ({ latitude, longitude }, newZoom) => {
      const move = () =>
        camera.current?.easeTo({ center: [longitude, latitude], ...(newZoom ? { zoom: newZoom } : {}), duration: 700 });
      if (isReady.current) move();
      else waiting.current = move;
    },
  }));

  return (
    // Screen readers get nothing from a map. What is on it is written below it, and the search finds the rest.
    <View style={styles.fill} importantForAccessibility="no-hide-descendants">
      <Map
        mapStyle={look}
        style={styles.fill}
        androidView="texture" // the other kind does not move with the page
        logo={false}
        attribution={false} // written below
        compass={false}
        touchRotate={false}
        touchPitch={false}
        onDidFinishLoadingStyle={() => {
          isReady.current = true;
          waiting.current?.();
          waiting.current = null;
        }}
        onRegionWillChange={({ nativeEvent }) => {
          if (nativeEvent.userInteraction) onMove?.();
        }}
        onRegionDidChange={({ nativeEvent }) => {
          const [longitude, latitude] = nativeEvent.center;
          onStop?.({ latitude, longitude }, nativeEvent.zoom, nativeEvent.userInteraction);
        }}
        onPress={({ nativeEvent }) => {
          const [longitude, latitude] = nativeEvent.lngLat;
          onPress?.({ latitude, longitude });
        }}
      >
        <Camera ref={camera} initialViewState={{ center: [center.longitude, center.latitude], zoom }} minZoom={1} maxZoom={19} />
        {children}
      </Map>
      <MapCredit bottom={creditBottom} />
    </View>
  );
}

/** Something that stands on the map with its lowest point at a position, or lies on it with its middle there. */
export function MapMarker({ at, flat, onPress, children }: { at: MapPoint; flat?: boolean; onPress?: () => void; children: ReactElement }) {
  return (
    <Marker lngLat={[at.longitude, at.latitude]} anchor={flat ? 'center' : 'bottom'} onPress={onPress}>
      {children}
    </Marker>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
