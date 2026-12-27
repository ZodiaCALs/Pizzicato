import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { RequestRow } from '@/components/RequestCard';
import { FEATURE_SYMBOL, featureColor } from '@/components/symbols';
import { keys, listMyRequests } from '@/lib/api';
import { dayOf } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { requestState } from '@/lib/status';
import type { Feature } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import { Empty, Icon, IconTile, ListSection, Notice, QueryView, Screen, Segmented, Text, useColors } from '@/ui';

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
  const shortcuts = SHORTCUTS.filter((s) => profile.features.includes(s.feature));

  return (
    <Screen
      title={t.tabs.home}
      largeTitle={t.home.hello(profile.display_name)}
      eyebrow={t.dates.today(dayOf(now))}
      tabs
      headerRight={<HeaderActions />}
      shows={[requests]}
    >
      {shortcuts.length ? (
        <View style={styles.grid}>
          {shortcuts.map(({ feature, href }) => (
            <Pressable
              key={feature}
              onPress={() => router.navigate(href)}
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
          ))}
        </View>
      ) : (
        <Notice tone="warning" style={styles.notice}>
          {t.home.noFunctions}
        </Notice>
      )}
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
      <QueryView query={requests}>
        {(list) => {
          const shown = list.filter((r) => requestState(r, now).active === (show === 'active'));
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
