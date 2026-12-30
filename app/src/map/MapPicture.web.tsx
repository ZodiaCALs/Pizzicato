import { StyleSheet, View } from 'react-native';

import type { MapPoint } from '@/lib/types';

import { MapView } from './MapView';
import { PictureFrame } from './PictureFrame';

export function MapPicture({ at, height = 160, onPress }: { at: MapPoint; height?: number; onPress?: () => void }) {
  return (
    <PictureFrame height={height} onPress={onPress}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <MapView key={`${at.latitude},${at.longitude}`} center={at} zoom={15} />
      </View>
    </PictureFrame>
  );
}
