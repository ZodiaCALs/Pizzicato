import * as Clipboard from 'expo-clipboard';
import { Linking, Platform } from 'react-native';
import { Button, Card, Text, useTheme } from 'react-native-paper';

import { fmtAgo } from '@/lib/format';
import { fmtCoordinates, mapsUrl } from '@/lib/places';
import type { SharedLocation } from '@/lib/types';

import { useToast } from './toast';
import { styles } from './ui';

export function LocationCard({ location, title }: { location: SharedLocation; title?: string }) {
  const theme = useTheme();
  const toast = useToast();
  const url = mapsUrl(location, Platform.OS);
  const coordinates = fmtCoordinates(location);

  const openMaps = async () => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      toast('No maps app found on this phone.');
    }
  };

  const copy = async () => {
    await Clipboard.setStringAsync([location.label, location.address, coordinates].filter(Boolean).join('\n'));
    toast('Copied');
  };

  return (
    <Card mode="outlined" style={styles.card}>
      <Card.Title title={title ?? location.label} subtitle={title ? location.label : undefined} />
      <Card.Content style={{ gap: 4 }}>
        {location.address ? <Text variant="bodyLarge">{location.address}</Text> : null}
        {coordinates ? (
          <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
            {coordinates}
          </Text>
        ) : null}
        {location.note ? <Text variant="bodyMedium">{location.note}</Text> : null}
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          Updated {fmtAgo(location.updated_at)}
        </Text>
      </Card.Content>
      <Card.Actions>
        <Button icon="content-copy" onPress={() => void copy()}>
          Copy
        </Button>
        {url ? (
          <Button mode="contained" icon="map-outline" onPress={() => void openMaps()}>
            Open in maps
          </Button>
        ) : null}
      </Card.Actions>
    </Card>
  );
}
