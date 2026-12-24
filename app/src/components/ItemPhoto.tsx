import { useQuery } from '@tanstack/react-query';
import { Image, StyleSheet, View, type StyleProp, type ImageStyle } from 'react-native';
import { Icon, useTheme } from 'react-native-paper';

import { getItemPhoto, keys } from '@/lib/api';
import type { Item } from '@/lib/types';

export function ItemPhoto({
  item,
  style,
  size = 56,
}: {
  item: Pick<Item, 'id' | 'photo'>;
  style?: StyleProp<ImageStyle>;
  size?: number | 'full';
}) {
  const theme = useTheme();
  const version = item.photo?.updated_at ?? '';
  const photo = useQuery({
    queryKey: keys.photo(item.id, version),
    queryFn: () => getItemPhoto(item.id),
    enabled: Boolean(item.photo),
    staleTime: Infinity,
  });
  const box: ImageStyle = size === 'full' ? { width: '100%', aspectRatio: 4 / 3 } : { width: size, height: size };
  if (item.photo && photo.data) {
    return <Image source={{ uri: photo.data }} style={[box, styles.image, style]} resizeMode="cover" />;
  }
  return (
    <View
      style={[
        box,
        { backgroundColor: theme.colors.surfaceVariant },
        styles.image,
        styles.placeholder,
        style,
      ]}
    >
      <Icon source="package-variant-closed" size={size === 'full' ? 64 : size / 2} color={theme.colors.onSurfaceVariant} />
    </View>
  );
}

const styles = StyleSheet.create({
  image: { borderRadius: 12 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
