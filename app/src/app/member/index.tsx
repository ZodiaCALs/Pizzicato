import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { FEATURE_SYMBOL, featureColor } from '@/components/symbols';
import { keys, listMyRequests } from '@/lib/api';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { requestState } from '@/lib/status';
import type { Feature } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { Empty, Icon, IconTile, ListSection, Notice, QueryView, Screen, Segmented, Text, useColors } from '@/ui';

const SHORTCUTS: { feature: Feature; label: string; detail: string; href: Href }[] = [
  { feature: 'rooms', label: 'Request a Room', detail: 'Ask to get in', href: '/member/rooms' },
  { feature: 'meetings', label: 'Book a Meeting', detail: 'Find a time', href: '/member/meetings' },
  { feature: 'rentals', label: 'Rent an Item', detail: 'Borrow things', href: '/member/items' },
  { feature: 'files', label: 'Shared Files', detail: 'Open documents', href: '/member/files' },
  { feature: 'location', label: 'Location', detail: 'See where to go', href: '/member/location' },
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function dayOf(now: number): string {
  const d = new Date(now);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export default function MemberHome() {
  const c = useColors();
  const profile = useProfile();
  const now = useNow();
  const [show, setShow] = useState<'active' | 'past'>('active');
  const requests = useScreenQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
  const shortcuts = SHORTCUTS.filter((s) => profile.features.includes(s.feature));

  return (
    <Screen
      title="Home"
      largeTitle={`Hi, ${profile.display_name}`}
      eyebrow={dayOf(now)}
      tabs
      headerRight={<HeaderActions />}
      shows={[requests]}
    >
      {shortcuts.length ? (
        <View style={styles.grid}>
          {shortcuts.map((s) => (
            <Pressable
              key={s.feature}
              onPress={() => router.navigate(s.href)}
              accessibilityRole="button"
              accessibilityLabel={s.label}
              style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? c.cellPressed : c.cell }]}
            >
              <View style={styles.tileTop}>
                <IconTile name={FEATURE_SYMBOL[s.feature]} color={featureColor(c, s.feature)} size={36} />
                <Icon name="chevron-forward" size={18} color={c.tertiaryLabel} />
              </View>
              <Text variant="headline" numberOfLines={2}>
                {s.label}
              </Text>
              <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
                {s.detail}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Notice tone="warning" style={styles.notice}>
          Your account has no functions turned on yet. Ask the owner to turn them on.
        </Notice>
      )}
      <ListSection header="My Requests" prominent />
      <Segmented
        value={show}
        onChange={setShow}
        options={[
          { value: 'active', label: 'Open' },
          { value: 'past', label: 'Past' },
        ]}
        style={styles.segments}
      />
      <QueryView query={requests}>
        {(list) => {
          const shown = list.filter((r) => requestState(r, now).active === (show === 'active'));
          if (!shown.length) {
            return (
              <Empty
                compact
                icon="file-tray-outline"
                title={show === 'active' ? 'Nothing Open' : 'No Past Requests'}
                message={show === 'active' ? 'Requests you send appear here until they are over.' : undefined}
              />
            );
          }
          return (
            <ListSection key={show} style={styles.list}>
              {shown.map((r) => (
                <RequestRow key={r.id} request={r} />
              ))}
            </ListSection>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, marginTop: 14 },
  tile: { flexBasis: '46%', flexGrow: 1, borderRadius: 22, padding: 14, gap: 2 },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  notice: { marginHorizontal: 16, marginTop: 14 },
  segments: { marginHorizontal: 16 },
  list: { marginTop: 14 },
});
