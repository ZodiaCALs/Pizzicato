// A still picture of the map around a place, with a pin in it.
import { useEffect, useState } from 'react';
import { Animated, Image, StyleSheet } from 'react-native';

import { LANGUAGE_AT_START } from '@/lib/language';
import type { MapPoint } from '@/lib/types';
import { glide, NORMAL, useColors } from '@/ui';
import { useAnimatedValue } from '@/ui/anim';

import draw from '../../modules/map-picture';
import { PictureFrame } from './PictureFrame';
import { mapStyle } from './style';

const ZOOM = 15.2;
const KEPT = 12;
const drawn = new Map<string, Promise<string>>();

// Drawn once for each place and size, and kept in memory only.
function picture(at: MapPoint, width: number, height: number, dark: boolean): Promise<string> {
  const key = [at.latitude, at.longitude, width, height, dark].join();
  const known = drawn.get(key);
  if (known) return known;
  const request = { style: JSON.stringify(mapStyle(dark, LANGUAGE_AT_START)), ...at, zoom: ZOOM, width, height };
  const made = draw ? draw.draw(request) : Promise.reject(new Error('This build has no maps.'));
  made.catch(() => drawn.delete(key)); // the next time, it is tried again
  drawn.set(key, made);
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value!);
  return made;
}

export function MapPicture({ at: { latitude, longitude }, height = 160, onPress }: { at: MapPoint; height?: number; onPress?: () => void }) {
  const { dark } = useColors();
  const [width, setWidth] = useState(0);
  const place = `${latitude},${longitude}`;
  const [shown, setShown] = useState<{ place: string; uri: string } | null>(null);

  useEffect(() => {
    if (!width) return;
    let isCurrent = true;
    picture({ latitude, longitude }, width, height, dark).then(
      (uri) => isCurrent && setShown({ place: `${latitude},${longitude}`, uri }),
      () => undefined, // then there is only the pin
    );
    return () => {
      isCurrent = false;
    };
  }, [latitude, longitude, width, height, dark]);

  return (
    <PictureFrame height={height} onWidth={setWidth} onPress={onPress}>
      {/* Never the picture of another place: the pin would be in the wrong one. */}
      {shown?.place === place ? <Drawn key={place} uri={shown.uri} /> : null}
    </PictureFrame>
  );
}

function Drawn({ uri }: { uri: string }) {
  const appear = useAnimatedValue(0);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: appear }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} fadeDuration={0} onLoad={() => glide(appear, 1, NORMAL).start()} />
    </Animated.View>
  );
}
