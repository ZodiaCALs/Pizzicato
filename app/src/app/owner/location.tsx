import { useQueryClient } from '@tanstack/react-query';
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
import { attempt } from '@/lib/attempt';
import { fmtDateTime, fmtTimeLeft } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import type { SavedPlace } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import { Button, confirm, Icon, ListRow, ListSection, QueryView, Screen, useColors } from '@/ui';

export default function OwnerLocation() {
  const c = useColors();
  const now = useNow();
  const queryClient = useQueryClient();
  const location = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  const shares = useScreenQuery({ queryKey: keys.active('location'), queryFn: () => listActive('location') });
  const places = useScreenQuery({ queryKey: keys.places, queryFn: listSavedPlaces });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.location });
    void queryClient.invalidateQueries({ queryKey: keys.requests });
    void queryClient.invalidateQueries({ queryKey: keys.places });
  };

  const act = async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    refresh();
  };

  const sharePlace = (p: SavedPlace) =>
    act(
      () => setOwnerLocation({ label: p.label, address: p.address, latitude: p.latitude, longitude: p.longitude, note: null }),
      t.location.nowSharing(p.label),
    );

  const current = location.data && 'location' in location.data ? location.data.location : null;

  return (
    <Screen largeTitle={t.tabs.location} tabs headerRight={<HeaderActions />} shows={[location, shares, places]}>
      <QueryView query={location}>
        {() =>
          current ? (
            <LocationCard location={current} header={t.location.sharing} />
          ) : (
            <ListSection header={t.location.sharing} footer={t.location.notSharingText}>
              <ListRow title={t.location.none} icon="location-outline" iconColor={c.gray} disabled />
            </ListSection>
          )
        }
      </QueryView>
      <ListSection>
        <ListRow title={t.location.set} icon="navigate" tint onPress={() => openScreen('/set-location')} />
        {current ? (
          <ListRow
            title={t.location.clear}
            icon="close-circle-outline"
            destructive
            onPress={async () => {
              if (await confirm(t.location.clearQuestion, t.location.clearText, t.location.clearConfirm)) {
                await act(clearOwnerLocation, t.location.cleared);
              }
            }}
          />
        ) : null}
      </ListSection>

      <QueryView query={shares}>
        {(list) => (
          <ListSection
            header={t.location.whoCanSee}
            headerRight={
              <Button
                title={t.location.share}
                icon="person-add-outline"
                variant="plain"
                size="small"
                onPress={() => openScreen('/location-share')}
                accessibilityLabel={t.location.shareLabel}
              />
            }
            footer={t.location.whoCanSeeText}
          >
            {list.length ? (
              list.map((r) => (
                <ListRow
                  key={r.id}
                  title={r.requester?.display_name ?? t.location.member}
                  subtitle={
                    r.location?.access_until
                      ? t.location.accessUntil(fmtDateTime(r.location.access_until), fmtTimeLeft(r.location.access_until, now))
                      : undefined
                  }
                  icon="eye"
                  iconColor={c.green}
                  onPress={() => openScreen({ pathname: '/request/[id]', params: { id: r.id } })}
                  action={
                    <Button
                      title={t.location.stop}
                      variant="tinted"
                      size="small"
                      destructive
                      onPress={async () => {
                        const text = t.location.stopText(r.requester?.display_name ?? null);
                        if (await confirm(t.location.stopQuestion, text, t.location.stop)) {
                          await act(() => revokeLocationAccess(r.id), t.location.stopped);
                        }
                      }}
                    />
                  }
                />
              ))
            ) : (
              <ListRow title={t.location.nobody} disabled />
            )}
          </ListSection>
        )}
      </QueryView>

      <QueryView query={places}>
        {(list) => (
          <ListSection
            header={t.location.savedPlaces}
            footer={list.length ? t.location.savedPlacesText : t.location.noSavedPlacesText}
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
                      accessibilityLabel={t.location.deletePlace(p.label)}
                      hitSlop={10}
                      onPress={async () => {
                        if (await confirm(t.location.deletePlaceQuestion, p.label, t.rooms.deleteConfirm, true)) {
                          await act(() => deleteSavedPlace(p.id), t.location.placeDeleted);
                        }
                      }}
                    >
                      <Icon name="trash-outline" size={22} color={c.redText} />
                    </Pressable>
                  }
                />
              ))
            ) : (
              <ListRow title={t.location.noSavedPlaces} disabled />
            )}
          </ListSection>
        )}
      </QueryView>
    </Screen>
  );
}
