import { StyleSheet, View } from 'react-native';

import { fmtAgo } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { requestState, requestTitle, requestWhen } from '@/lib/status';
import type { RequestRow as Request } from '@/lib/types';
import { IconTile, ListRow, StatusPill, Text, useColors } from '@/ui';

import { KIND_SYMBOL, kindColor } from './symbols';

// One request in a list section: what, who, when and where it stands.
export function RequestRow({ request, showRequester }: { request: Request; showRequester?: boolean }) {
  const c = useColors();
  const state = requestState(request);
  const when = requestWhen(request);
  const title = requestTitle(request);
  return (
    <ListRow
      onPress={() => openScreen({ pathname: '/request/[id]', params: { id: request.id } })}
      accessibilityLabel={`${title}, ${state.label}`}
      leading={<IconTile name={KIND_SYMBOL[request.kind]} color={kindColor(c, request.kind)} size={38} />}
      leadingWidth={38}
      accessory="chevron"
      title={
        <View style={styles.top}>
          <Text variant="headline" numberOfLines={1} style={styles.flex}>
            {title}
          </Text>
          <Text variant="footnote" color="secondaryLabel">
            {fmtAgo(request.created_at)}
          </Text>
        </View>
      }
    >
      {showRequester && request.requester ? (
        <Text variant="subheadline" numberOfLines={1}>
          {request.requester.display_name}
        </Text>
      ) : null}
      {when ? (
        <Text variant="subheadline" color="secondaryLabel" numberOfLines={2}>
          {when}
        </Text>
      ) : null}
      <View style={styles.pill}>
        <StatusPill label={state.label} tone={state.tone} />
      </View>
    </ListRow>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  pill: { marginTop: 4 },
});
