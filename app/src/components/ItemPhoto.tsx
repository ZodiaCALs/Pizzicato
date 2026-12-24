import { useQuery } from '@tanstack/react-query';
import { Image, StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';

import { getItemPhoto, keys } from '@/lib/api';
import type { Item } from '@/lib/types';
import { Icon, useColors } from '@/ui';

export function ItemPhoto({
  item,
  style,
  size = 56,
}: {
  item: Pick<Item, 'id' | 'photo'>;
  style?: StyleProp<ImageStyle>;
  size?: number | 'full';
}) {
  const c = useColors();
  const version = item.photo?.updated_at ?? '';
  const photo = useQuery({
    queryKey: keys.photo(item.id, version),
    queryFn: () => getItemPhoto(item.id),
    enabled: Boolean(item.photo),
    staleTime: Infinity,
  });
  const full = size === 'full';
  const box: ImageStyle = full
    ? { width: '100%', aspectRatio: 4 / 3, borderRadius: 22 }
    : { width: size, height: size, borderRadius: Math.round(size * 0.22) };
  if (item.photo && photo.data) {
    return <Image source={{ uri: photo.data }} style={[box, style]} resizeMode="cover" accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[box, styles.placeholder, { backgroundColor: c.tertiaryFill }, style]}>
      <Icon name="cube-outline" size={full ? 64 : Math.round((size as number) * 0.48)} color="secondaryLabel" />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
