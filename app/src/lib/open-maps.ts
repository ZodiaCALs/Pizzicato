// Opens a place in a map app of the phone.
import { Linking, Platform } from 'react-native';

import { t } from '@/text';
import { showActions, toast } from '@/ui';

import { phoneZone } from './phone-zone';
import { chineseMapsUrls, hasCoordinates, isChineseZone, mapsUrl } from './places';
import type { Place } from './types';

const open = (url: string) => Linking.openURL(url).catch(() => toast(t.location.noMaps));

export async function openInMaps(place: Place): Promise<void> {
  const url = mapsUrl(place, Platform.OS);
  if (!url) return;
  // In China, there is no telling which of the map apps would take the ordinary link, and where it would put the place.
  if (Platform.OS === 'android' && hasCoordinates(place) && isChineseZone(phoneZone())) {
    const { amap, baidu } = chineseMapsUrls(place);
    await showActions({
      title: t.location.openInMaps,
      actions: [
        { label: t.location.amap, onPress: () => void open(amap) },
        { label: t.location.baidu, onPress: () => void open(baidu) },
        { label: t.location.otherMaps, onPress: () => void open(url) },
      ],
    });
    return;
  }
  await open(url);
}
