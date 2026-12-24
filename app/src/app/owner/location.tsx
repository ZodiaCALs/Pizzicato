import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { LocationCard } from '@/components/LocationCard';
import {
  clearOwnerLocation,
  deleteSavedPlace,
  getOwnerLocation,
  keys,
  listActive,
  listSavedPlaces,
  revokeLocationAccess,
  setOwnerLocation,
} from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { fmtDateTime, fmtTimeLeft } from '@/lib/format';
import type { SavedPlace } from '@/lib/types';
import { Button, confirm, Icon, ListRow, ListSection, QueryView, Screen, toast, useColors } from '@/ui';

export default function OwnerLocation() {
  const c = useColors();
  const queryClient = useQueryClient();
  const location = useQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  const shares = useQuery({ queryKey: keys.active('location'), queryFn: () => listActive('location') });
  const places = useQuery({ queryKey: keys.places, queryFn: listSavedPlaces });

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

  const current = location.data && 'location' in location.data ? location.data.location : null;

  return (
    <Screen
      largeTitle="Location"
      tabs
      headerRight={<HeaderActions />}
      refreshing={location.isRefetching || shares.isRefetching}
      onRefresh={() => {
        void location.refetch();
        void shares.refetch();
        void places.refetch();
      }}
    >
      <QueryView query={location}>
        {() =>
          current ? (
            <LocationCard location={current} header="You Are Sharing" />
          ) : (
            <ListSection header="You Are Sharing" footer="Members who have access see nothing until you set a location.">
              <ListRow title="No location" icon="location-outline" iconColor={c.gray} disabled />
            </ListSection>
          )
        }
      </QueryView>
      <ListSection>
        <ListRow title="Set Location" icon="navigate" tint onPress={() => router.push('/set-location')} />
        {current ? (
          <ListRow
            title="Stop Sharing This Place"
            icon="close-circle-outline"
            destructive
            onPress={async () => {
              if (await confirm('Stop Sharing a Location?', 'Members with access will see no location.', 'Clear')) {
                await act(clearOwnerLocation, 'Location cleared');
              }
            }}
          />
        ) : null}
      </ListSection>

      <QueryView query={shares}>
        {(list) => (
          <ListSection
            header="Who Can See It"
            headerRight={
              <Button
                title="Share"
                icon="person-add-outline"
                variant="plain"
                size="small"
                onPress={() => router.push('/location-share')}
                accessibilityLabel="Share with members"
              />
            }
            footer="Members can also ask for access. You approve each request."
          >
            {list.length ? (
              list.map((r) => (
                <ListRow
                  key={r.id}
                  title={r.requester?.display_name ?? 'Member'}
                  subtitle={
                    r.location?.access_until
                      ? `Until ${fmtDateTime(r.location.access_until)} · ${fmtTimeLeft(r.location.access_until)}`
                      : undefined
                  }
                  icon="eye"
                  iconColor={c.green}
                  onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })}
                  action={
                    <Button
                      title="Stop"
                      variant="tinted"
                      size="small"
                      destructive
                      onPress={async () => {
                        const who = r.requester?.display_name ?? 'This member';
                        if (await confirm('Stop Sharing?', `${who} will no longer see your location.`, 'Stop')) {
                          await act(() => revokeLocationAccess(r.id), 'Stopped sharing');
                        }
                      }}
                    />
                  }
                />
              ))
            ) : (
              <ListRow title="Nobody can see your location." disabled />
            )}
          </ListSection>
        )}
      </QueryView>

      <QueryView query={places}>
        {(list) => (
          <ListSection
            header="Saved Places"
            footer={
              list.length
                ? 'Tap a place to share it now.'
                : 'When you set a location, turn on “Save to My Places” to pick it with one tap next time.'
            }
          >
            {list.length ? (
              list.map((p) => (
                <ListRow
                  key={p.id}
                  title={p.label}
                  subtitle={p.address ?? undefined}
                  icon="bookmark"
                  iconColor={c.indigo}
                  onPress={() => void sharePlace(p)}
                  action={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${p.label}`}
                      hitSlop={10}
                      onPress={async () => {
                        if (await confirm('Delete Saved Place?', p.label, 'Delete', true)) {
                          await act(() => deleteSavedPlace(p.id), 'Place deleted');
                        }
                      }}
                    >
                      <Icon name="trash-outline" size={22} color={c.redText} />
                    </Pressable>
                  }
                />
              ))
            ) : (
              <ListRow title="No saved places" disabled />
            )}
          </ListSection>
        )}
      </QueryView>
    </Screen>
  );
}
