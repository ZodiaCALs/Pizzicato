import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Card, Icon, Text, useTheme } from 'react-native-paper';

import { fmtAgo } from '@/lib/format';
import { KIND_ICON, requestState, requestTitle, requestWhen } from '@/lib/status';
import type { RequestRow } from '@/lib/types';

import { StatusChip } from './ui';

export function RequestCard({ request, showRequester }: { request: RequestRow; showRequester?: boolean }) {
  const theme = useTheme();
  const state = requestState(request);
  const when = requestWhen(request);
  return (
    <Card
      mode="outlined"
      style={styles.card}
      onPress={() => router.push({ pathname: '/request/[id]', params: { id: request.id } })}
      accessibilityLabel={`${requestTitle(request)}, ${state.label}`}
    >
      <Card.Content style={styles.content}>
        <Icon source={KIND_ICON[request.kind]} size={28} color={theme.colors.primary} />
        <View style={styles.body}>
          <Text variant="titleMedium" numberOfLines={1}>
            {requestTitle(request)}
          </Text>
          {showRequester && request.requester ? (
            <Text variant="bodyMedium" numberOfLines={1}>
              {request.requester.display_name}
            </Text>
          ) : null}
          {when ? (
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {when}
            </Text>
          ) : null}
          <View style={styles.footer}>
            <StatusChip label={state.label} tone={state.tone} />
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {fmtAgo(request.created_at)}
            </Text>
          </View>
        </View>
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 10 },
  content: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  body: { flex: 1, gap: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 8 },
});
