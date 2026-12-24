import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, Chip, Dialog, IconButton, List, Portal, Text, TextInput, useTheme } from 'react-native-paper';

import { LocationCard } from '@/components/LocationCard';
import { DurationPicker, MemberPicker } from '@/components/pickers';
import { useToast } from '@/components/toast';
import { Empty, FormError, QueryView, Row, Screen, Section } from '@/components/ui';
import {
  clearOwnerLocation,
  deleteSavedPlace,
  getOwnerLocation,
  grantLocationAccess,
  keys,
  listAccounts,
  listActive,
  listSavedPlaces,
  revokeLocationAccess,
  setOwnerLocation,
} from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { fmtDateTime, fmtTimeLeft } from '@/lib/format';
import type { SavedPlace } from '@/lib/types';

export default function OwnerLocation() {
  const theme = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const location = useQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  const shares = useQuery({ queryKey: keys.active('location'), queryFn: () => listActive('location') });
  const places = useQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  const [granting, setGranting] = useState(false);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.location });
    void queryClient.invalidateQueries({ queryKey: keys.requests });
    void queryClient.invalidateQueries({ queryKey: keys.places });
  };

  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast(done);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      refresh();
    }
  };

  const sharePlace = (p: SavedPlace) =>
    act(
      () => setOwnerLocation({ label: p.label, address: p.address, latitude: p.latitude, longitude: p.longitude, note: null }),
      `Now sharing: ${p.label}`,
    );

  return (
    <Screen
      refreshing={location.isRefetching || shares.isRefetching}
      onRefresh={() => {
        void location.refetch();
        void shares.refetch();
        void places.refetch();
      }}
    >
      <Section title="The location you share">
        <QueryView query={location}>
          {(result) =>
            'location' in result && result.location ? (
              <LocationCard location={result.location} />
            ) : (
              <Text style={{ color: theme.colors.onSurfaceVariant }}>
                You are not sharing a location. Members who have access see nothing until you set one.
              </Text>
            )
          }
        </QueryView>
        <Row>
          <Button mode="contained" icon="map-marker-plus-outline" onPress={() => router.push('/set-location')}>
            Set location
          </Button>
          {location.data && 'location' in location.data && location.data.location ? (
            <Button
              icon="map-marker-remove-outline"
              onPress={async () => {
                if (await confirm('Stop sharing a location?', 'Members with access will see no location.', 'Clear')) {
                  await act(clearOwnerLocation, 'Location cleared');
                }
              }}
            >
              Clear
            </Button>
          ) : null}
        </Row>
        {places.data?.length ? (
          <Row>
            {places.data.map((p) => (
              <Chip key={p.id} icon="map-marker-outline" onPress={() => void sharePlace(p)}>
                {p.label}
              </Chip>
            ))}
          </Row>
        ) : null}
      </Section>

      <Section
        title="Who can see it now"
        right={
          <Button compact icon="account-plus-outline" onPress={() => setGranting(true)}>
            Share
          </Button>
        }
      >
        <QueryView query={shares}>
          {(list) =>
            list.length ? (
              list.map((r) => (
                <List.Item
                  key={r.id}
                  title={r.requester?.display_name ?? 'Member'}
                  description={
                    r.location?.access_until
                      ? `Until ${fmtDateTime(r.location.access_until)} · ${fmtTimeLeft(r.location.access_until)}`
                      : undefined
                  }
                  left={(props) => <List.Icon {...props} icon="eye-outline" />}
                  onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })}
                  right={() => (
                    <Button
                      onPress={async () => {
                        if (await confirm('Stop sharing?', `${r.requester?.display_name ?? 'This member'} will no longer see your location.`, 'Stop')) {
                          await act(() => revokeLocationAccess(r.id), 'Stopped sharing');
                        }
                      }}
                    >
                      Stop
                    </Button>
                  )}
                />
              ))
            ) : (
              <Text style={{ color: theme.colors.onSurfaceVariant }}>Nobody can see your location.</Text>
            )
          }
        </QueryView>
      </Section>

      <Section title="Saved places">
        <QueryView query={places}>
          {(list) =>
            list.length ? (
              list.map((p) => (
                <List.Item
                  key={p.id}
                  title={p.label}
                  description={p.address ?? undefined}
                  left={(props) => <List.Icon {...props} icon="map-marker-outline" />}
                  onPress={() => void sharePlace(p)}
                  right={() => (
                    <IconButton
                      icon="delete-outline"
                      accessibilityLabel={`Delete ${p.label}`}
                      onPress={async () => {
                        if (await confirm('Delete saved place?', p.label, 'Delete', true)) {
                          await act(() => deleteSavedPlace(p.id), 'Place deleted');
                        }
                      }}
                    />
                  )}
                />
              ))
            ) : (
              <Empty
                icon="map-marker-star-outline"
                title="No saved places"
                message="When you set a location, tick “Save to my places” to pick it with one tap next time."
              />
            )
          }
        </QueryView>
      </Section>

      <GrantDialog visible={granting} onDismiss={() => setGranting(false)} onDone={refresh} />
    </Screen>
  );
}

function GrantDialog({ visible, onDismiss, onDone }: { visible: boolean; onDismiss: () => void; onDone: () => void }) {
  const toast = useToast();
  const members = useQuery({ queryKey: keys.accounts, queryFn: listAccounts, enabled: visible });
  const [selected, setSelected] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(60);
  const [message, setMessage] = useState('');
  const grant = useMutation({
    mutationFn: async () => {
      for (const id of selected) await grantLocationAccess(id, minutes, message);
    },
    onSuccess: () => {
      toast('Location shared');
      setSelected([]);
      setMessage('');
      onDone();
      onDismiss();
    },
  });
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss} style={styles.dialog}>
        <Dialog.Title>Share your location</Dialog.Title>
        <Dialog.ScrollArea>
          <ScrollView contentContainerStyle={styles.scroll}>
            <Text variant="labelLarge">With</Text>
            <MemberPicker
              members={(members.data ?? []).filter((m) => m.role === 'member')}
              selected={selected}
              onChange={setSelected}
              feature="location"
            />
            <Text variant="labelLarge">For</Text>
            <DurationPicker value={minutes} onChange={setMinutes} />
            <TextInput mode="outlined" label="Message (optional)" value={message} onChangeText={setMessage} multiline />
            <FormError error={grant.error} />
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>Cancel</Button>
          <Button disabled={!selected.length || grant.isPending} loading={grant.isPending} onPress={() => grant.mutate()}>
            Share
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  dialog: { maxHeight: '85%' },
  scroll: { gap: 10, paddingVertical: 12 },
});
