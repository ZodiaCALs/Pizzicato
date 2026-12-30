import { StyleSheet, View } from 'react-native';

import { fmtAgo } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { useProfile } from '@/lib/session';
import { requestElsewhere, requestState, requestTitle, requestWhen } from '@/lib/status';
import type { RequestRow as Request } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { IconTile, ListRow, StatusPill, Text, useColors } from '@/ui';

import { KIND_SYMBOL, kindColor } from './symbols';

// One request in a list section: what, who, when and where it stands.
export function RequestRow({ request, showRequester }: { request: Request; showRequester?: boolean }) {
  const c = useColors();
  const now = useNow();
  const state = requestState(request, now, useProfile().role);
  const who = showRequester ? request.requester?.display_name : null;
  const when = requestWhen(request);
  const elsewhere = requestElsewhere(request);
  const title = requestTitle(request);
  return (
    <ListRow
      onPress={() => openScreen({ pathname: '/request/[id]', params: { id: request.id } })}
      accessibilityLabel={[title, who, when, elsewhere, state.label].filter(Boolean).join(', ')}
      leading={<IconTile name={KIND_SYMBOL[request.kind]} color={kindColor(c, request.kind)} size={38} />}
      leadingWidth={38}
      accessory="chevron"
      title={
        <View style={styles.top}>
          <Text variant="headline" numberOfLines={2} style={styles.title}>
            {title}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1} style={styles.ago}>
            {fmtAgo(request.created_at, now)}
          </Text>
        </View>
      }
    >
      {who ? (
        <Text variant="subheadline" numberOfLines={1}>
          {who}
        </Text>
      ) : null}
      {when ? (
        <Text variant="subheadline" color="secondaryLabel" numberOfLines={2}>
          {when}
        </Text>
      ) : null}
      {elsewhere ? (
        <Text variant="subheadline" color="secondaryLabel" numberOfLines={2}>
          {elsewhere}
        </Text>
      ) : null}
      <View style={styles.pill}>
        <StatusPill label={state.label} tone={state.tone} />
      </View>
    </ListRow>
  );
}

const styles = StyleSheet.create({
  // A long title has the line for itself (both can shrink, or the line would never break).
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  title: { flexGrow: 1, flexShrink: 1 },
  ago: { flexShrink: 1 },
  pill: { marginTop: 4 },
});
