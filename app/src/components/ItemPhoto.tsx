import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, StyleSheet, View, type ImageStyle } from 'react-native';

import { keys, type PhotoSize } from '@/lib/api';
import { forgetPhoto, savedPhoto } from '@/lib/photo-cache';
import { loadPhoto } from '@/lib/photos';
import type { Item } from '@/lib/types';
import { Icon, useColors } from '@/ui';

// An item's photo, or a symbol when it has none: a small square for lists, or
// 'full' for the item's own page.
export function ItemPhoto({ item, size = 56 }: { item: Pick<Item, 'id' | 'photo'>; size?: number | 'full' }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const full = size === 'full';
  const kind: PhotoSize = full ? 'full' : 'thumb';
  const version = item.photo?.updated_at ?? '';
  const queryKey = keys.photo(item.id, version, kind);
  const photo = useQuery({
    queryKey,
    queryFn: () => loadPhoto(item.id, version, kind),
    enabled: Boolean(version),
    // Photos already on this phone are drawn at once.
    initialData: () => (version && savedPhoto(item.id, version, kind)) || undefined,
    staleTime: Infinity,
  });
  // The list's small version stands in until the full photo is here.
  const small = full && version ? savedPhoto(item.id, version, 'thumb') : null;

  // Android can delete the saved photos while the app is open. Download again, once.
  const recover = () => {
    forgetPhoto(item.id, version, kind);
    queryClient.setQueryData(queryKey, null);
    if (failed) return;
    setFailed(true);
    void photo.refetch();
  };

  const box: ImageStyle = full
    ? { width: '100%', aspectRatio: 4 / 3, borderRadius: 22 }
    : { width: size, height: size, borderRadius: Math.round(size * 0.22) };
  if (small) {
    return (
      <View style={[box, styles.layers]}>
        <Image source={{ uri: small }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />
        {photo.data ? (
          <Image
            source={{ uri: photo.data }}
            onError={recover}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            fadeDuration={150}
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </View>
    );
  }
  if (photo.data) {
    return (
      <Image
        source={{ uri: photo.data }}
        onError={recover}
        style={box}
        resizeMode="cover"
        fadeDuration={0}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[box, styles.placeholder, { backgroundColor: c.tertiaryFill }]}>
      <Icon name="cube-outline" size={full ? 64 : Math.round(size * 0.48)} color="secondaryLabel" />
    </View>
  );
}

const styles = StyleSheet.create({
  layers: { overflow: 'hidden' },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
