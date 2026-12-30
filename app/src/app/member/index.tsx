import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { FEATURE_SYMBOL, featureColor } from '@/components/symbols';
import { nameOf } from '@/lib/account-text';
import { keys, listMessages, listMyRequests } from '@/lib/api';
import { dayOf, fmtAgo } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { requestState } from '@/lib/status';
import type { Feature } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import {
  Empty,
  Icon,
  IconTile,
  ListRow,
  ListSection,
  Notice,
  QueryView,
  Screen,
  Segmented,
  Swap,
  Text,
  useColors,
  useSquish,
} from '@/ui';

const SHORTCUTS: { feature: Feature; href: Href }[] = [
  { feature: 'rooms', href: '/member/rooms' },
  { feature: 'meetings', href: '/member/meetings' },
  { feature: 'rentals', href: '/member/items' },
  { feature: 'files', href: '/member/files' },
  { feature: 'location', href: '/member/location' },
];

export default function MemberHome() {
  const c = useColors();
  const profile = useProfile();
  const now = useNow();
  const [show, setShow] = useState<'active' | 'past'>('active');
  const requests = useScreenQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
  const messages = useScreenQuery({ queryKey: keys.messages, queryFn: listMessages });
  const last = messages.data?.[0];
  const shortcuts = SHORTCUTS.filter((s) => profile.features.includes(s.feature));

  return (
    <Screen
      title={t.tabs.home}
      largeTitle={t.home.hello(nameOf(profile))}
      eyebrow={t.dates.today(dayOf(now))}
      tabs
      headerRight={<HeaderActions />}
      shows={[requests, messages]}
    >
      {shortcuts.length ? (
        <View style={styles.grid}>
          {shortcuts.map(({ feature, href }) => (
            <Tile key={feature} feature={feature} onPress={() => router.navigate(href)} />
          ))}
        </View>
      ) : (
        <Notice tone="warning" style={styles.notice}>
          {t.home.noFunctions}
        </Notice>
      )}
      {last ? (
        <ListSection style={styles.messages}>
          <ListRow
            title={t.messages.from(profile.owner_name ?? null)}
            subtitle={`${fmtAgo(last.created_at, now)} · ${last.body.replace(/\s+/g, ' ')}`}
            subtitleLines={2}
            icon="megaphone"
            iconColor={c.indigo}
            accessory="chevron"
            onPress={() => openScreen('/messages')}
          />
        </ListSection>
      ) : null}
      <ListSection header={t.home.myRequests} prominent />
      <Segmented
        value={show}
        onChange={setShow}
        options={[
          { value: 'active', label: t.home.open },
          { value: 'past', label: t.home.past },
        ]}
        style={styles.segments}
      />
      <Swap id={show}>
        <QueryView query={requests}>
          {(list) => {
            const shown = list
              .filter((r) => requestState(r, now, 'member').active === (show === 'active'))
              .sort((a, b) => Number(b.waits_for === 'member') - Number(a.waits_for === 'member')); // those to answer first
            if (!shown.length) {
              return (
                <Empty
                  compact
                  icon="file-tray-outline"
                  title={show === 'active' ? t.home.nothingOpen : t.home.noPast}
                  message={show === 'active' ? t.home.nothingOpenText : undefined}
                />
              );
            }
            return (
              <ListSection style={styles.list}>
                {shown.map((r) => (
                  <RequestRow key={r.id} request={r} />
                ))}
              </ListSection>
            );
          }}
        </QueryView>
      </Swap>
    </Screen>
  );
}

function Tile({ feature, onPress }: { feature: Feature; onPress: () => void }) {
  const c = useColors();
  const { style, ...squish } = useSquish(0.96);
  return (
    <Animated.View style={[styles.tileSpace, style]}>
      <Pressable
        {...squish}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t.home.shortcuts[feature].label}
        style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? c.cellPressed : c.cell }]}
      >
        <View style={styles.tileTop}>
          <IconTile name={FEATURE_SYMBOL[feature]} color={featureColor(c, feature)} size={36} />
          <Icon name="chevron-forward" size={18} color={c.tertiaryLabel} />
        </View>
        <Text variant="headline" numberOfLines={2}>
          {t.home.shortcuts[feature].label}
        </Text>
        <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
          {t.home.shortcuts[feature].detail}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16, marginTop: 14 },
  tileSpace: { flexBasis: '46%', flexGrow: 1 },
  tile: { flexGrow: 1, borderRadius: 22, padding: 14, gap: 2 },
  tileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  notice: { marginHorizontal: 16, marginTop: 14 },
  messages: { marginTop: 14 },
  segments: { marginHorizontal: 16 },
  list: { marginTop: 14 },
});
