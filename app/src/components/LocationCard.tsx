import * as Clipboard from 'expo-clipboard';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { fmtAgo } from '@/lib/format';
import { openInMaps } from '@/lib/open-maps';
import { fmtCoordinates, hasCoordinates, mapsUrl } from '@/lib/places';
import type { SharedLocation } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { MapPicture } from '@/map/MapPicture';
import { t } from '@/text';
import { ListRow, ListSection, RowGroup, RowSeparator, Text, toast } from '@/ui';

export async function copyPlace(place: SharedLocation): Promise<void> {
  await Clipboard.setStringAsync([place.label, place.address, fmtCoordinates(place)].filter(Boolean).join('\n'));
  toast(t.location.copied);
}

// What there is to say about a shared place.
export function PlaceText({ location }: { location: SharedLocation }) {
  const now = useNow();
  return (
    <View style={styles.text}>
      <Text variant="title3">{location.label}</Text>
      {location.address ? <Text variant="body">{location.address}</Text> : null}
      {location.note ? (
        <Text variant="subheadline" style={styles.note}>
          {location.note}
        </Text>
      ) : null}
      <Text variant="footnote" color="secondaryLabel">
        {t.location.updated(fmtAgo(location.updated_at, now))}
      </Text>
    </View>
  );
}

// A shared place as a list section: the map around it, what it is, and rows to open it in a map app or copy it.
export function LocationCard({
  location,
  header,
  footer,
  onMap,
  children,
}: {
  location: SharedLocation;
  header?: string;
  footer?: string;
  /** Opens the large map. */
  onMap?: () => void;
  children?: ReactNode;
}) {
  return (
    <ListSection header={header} footer={footer}>
      {hasCoordinates(location) ? <MapPicture at={location} onPress={onMap} /> : null}
      <View style={styles.place}>
        <RowSeparator inset={0} />
        <PlaceText location={location} />
      </View>
      {mapsUrl(location) ? (
        <ListRow title={t.location.openInMaps} icon="map-outline" tint onPress={() => void openInMaps(location)} />
      ) : null}
      <ListRow title={t.location.copyAddress} icon="copy-outline" tint onPress={() => void copyPlace(location)} accessibilityLabel={t.location.copy} />
      <RowGroup>{children}</RowGroup>
    </ListSection>
  );
}

const styles = StyleSheet.create({
  place: { padding: 16 },
  text: { gap: 3 },
  note: { marginTop: 4 },
});
