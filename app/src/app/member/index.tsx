import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, SegmentedButtons, Text } from 'react-native-paper';

import { RequestCard } from '@/components/RequestCard';
import { Empty, Notice, QueryView, Screen, Section } from '@/components/ui';
import { keys, listMyRequests } from '@/lib/api';
import { useProfile } from '@/lib/session';
import { requestState } from '@/lib/status';

const SHORTCUTS = [
  { feature: 'rooms', label: 'Request a room', icon: 'door', href: '/member/rooms' },
  { feature: 'rentals', label: 'Rent an item', icon: 'package-variant-closed', href: '/member/items' },
  { feature: 'files', label: 'Shared files', icon: 'folder-account-outline', href: '/member/files' },
  { feature: 'location', label: 'Location', icon: 'map-marker-outline', href: '/member/location' },
] as const;

export default function MemberHome() {
  const profile = useProfile();
  const [show, setShow] = useState<'active' | 'past'>('active');
  const requests = useQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
  const shortcuts = SHORTCUTS.filter((s) => profile.features.includes(s.feature));

  return (
    <Screen refreshing={requests.isRefetching} onRefresh={() => void requests.refetch()}>
      <Text variant="headlineSmall" style={styles.hello}>
        Hi, {profile.display_name}
      </Text>
      {shortcuts.length ? (
        <View style={styles.shortcuts}>
          {shortcuts.map((s) => (
            <Button key={s.feature} mode="contained-tonal" icon={s.icon} onPress={() => router.navigate(s.href)} style={styles.shortcut}>
              {s.label}
            </Button>
          ))}
        </View>
      ) : (
        <Notice tone="warning" icon="information-outline">
          Your account has no functions turned on yet. Ask the owner to turn them on.
        </Notice>
      )}
      <Section title="My requests">
        <SegmentedButtons
          value={show}
          onValueChange={(v) => setShow(v as 'active' | 'past')}
          buttons={[
            { value: 'active', label: 'Open' },
            { value: 'past', label: 'Past' },
          ]}
        />
        <QueryView query={requests}>
          {(list) => {
            const shown = list.filter((r) => requestState(r).active === (show === 'active'));
            if (!shown.length) {
              return (
                <Empty
                  icon="inbox-outline"
                  title={show === 'active' ? 'Nothing open' : 'No past requests'}
                  message={show === 'active' ? 'Requests you send appear here until they are over.' : undefined}
                />
              );
            }
            return shown.map((r) => <RequestCard key={r.id} request={r} />);
          }}
        </QueryView>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hello: { marginBottom: 16 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 },
  shortcut: { flexGrow: 1 },
});
