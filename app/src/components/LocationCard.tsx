import * as Clipboard from 'expo-clipboard';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { fmtAgo } from '@/lib/format';
import { fmtCoordinates, mapsUrl } from '@/lib/places';
import type { SharedLocation } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import { IconTile, ListRow, ListSection, RowSeparator, Text, toast, useColors } from '@/ui';

// A shared place as a list section, with rows to open it in maps or copy it.
export function LocationCard({ location, header, footer }: { location: SharedLocation; header?: string; footer?: string }) {
  const c = useColors();
  const now = useNow();
  const url = mapsUrl(location, Platform.OS);
  const coordinates = fmtCoordinates(location);

  const openMaps = async () => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      toast(t.location.noMaps);
    }
  };

  const copy = async () => {
    await Clipboard.setStringAsync([location.label, location.address, coordinates].filter(Boolean).join('\n'));
    toast(t.location.copied);
  };

  return (
    <ListSection header={header} footer={footer}>
      <View style={styles.place}>
        <RowSeparator />
        <IconTile name="location" color={c.red} size={44} />
        <View style={styles.text}>
          <Text variant="title3">{location.label}</Text>
          {location.address ? <Text variant="body">{location.address}</Text> : null}
          {coordinates ? (
            <Text variant="footnote" color="secondaryLabel" tabular selectable>
              {coordinates}
            </Text>
          ) : null}
          {location.note ? (
            <Text variant="subheadline" style={styles.note}>
              {location.note}
            </Text>
          ) : null}
          <Text variant="footnote" color="secondaryLabel">
            {t.location.updated(fmtAgo(location.updated_at, now))}
          </Text>
        </View>
      </View>
      {url ? <ListRow title={t.location.openInMaps} icon="map-outline" tint onPress={() => void openMaps()} /> : null}
      <ListRow title={t.location.copyAddress} icon="copy-outline" tint onPress={() => void copy()} accessibilityLabel={t.location.copy} />
    </ListSection>
  );
}

const styles = StyleSheet.create({
  place: { flexDirection: 'row', gap: 14, padding: 16, alignItems: 'flex-start' },
  text: { flex: 1, gap: 3 },
  note: { marginTop: 4 },
});
