import { useQueryClient } from '@tanstack/react-query';
import { StyleSheet } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { HeaderActions } from '@/components/HeaderActions';
import { LocationCard } from '@/components/LocationCard';
import { SavedPlaces } from '@/components/SavedPlaces';
import {
  cancelLocationAsk,
  clearOwnerLocation,
  getOwnerLocation,
  keys,
  listActive,
  listLocationAsks,
  listMemberPlaces,
  listSavedPlaces,
  revokeLocationAccess,
  setOwnerLocation,
} from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { fmtAgo, fmtDateTime, fmtTimeLeft, unbroken } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { hasCoordinates } from '@/lib/places';
import { useScreenQuery } from '@/lib/query';
import type { MemberPlace, SavedPlace } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { useSide } from '@/lib/use-side';
import { t } from '@/text';
import { Button, confirm, Empty, ListRow, ListSection, QueryView, Screen, Segmented, Swap, useColors } from '@/ui';

const openPlace = (who: string) => openScreen({ pathname: '/place', params: { who } });

// Location goes both ways: the place that the owner shares, and those that members share with the owner.
export default function OwnerLocation() {
  const now = useNow();
  const [side, setSide] = useSide<'mine' | 'members'>('mine');
  const location = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  const shares = useScreenQuery({ queryKey: keys.active('location'), queryFn: () => listActive('location') });
  const places = useScreenQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  const members = useScreenQuery({ queryKey: keys.memberPlaces, queryFn: listMemberPlaces, refetchInterval: 60_000 });
  const asks = useScreenQuery({ queryKey: keys.locationAsks, queryFn: listLocationAsks, refetchInterval: 60_000 });
  const count = (members.data ?? []).filter((m) => Date.parse(m.access_until) > now).length;

  return (
    <Screen
      largeTitle={t.tabs.location}
      tabs
      headerRight={<HeaderActions />}
      shows={side === 'mine' ? [location, shares, places] : [members, asks]}
    >
      <Segmented
        value={side}
        onChange={setSide}
        options={[
          { value: 'mine', label: t.location.mine },
          { value: 'members', label: t.location.members(count) },
        ]}
        style={styles.sides}
      />
      <Swap id={side}>
        {side === 'mine' ? (
          <Mine location={location} shares={shares} places={places} now={now} />
        ) : (
          <Members members={members} asks={asks} now={now} />
        )}
      </Swap>
    </Screen>
  );
}

type Query<T extends (...args: never[]) => Promise<unknown>> = ReturnType<typeof useScreenQuery<Awaited<ReturnType<T>>>>;

function useActions() {
  const queryClient = useQueryClient();
  return async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    void queryClient.invalidateQueries({ queryKey: keys.location });
    void queryClient.invalidateQueries({ queryKey: keys.requests });
    void queryClient.invalidateQueries({ queryKey: keys.places });
  };
}

function Mine({
  location,
  shares,
  places,
  now,
}: {
  location: Query<typeof getOwnerLocation>;
  shares: Query<typeof listActive>;
  places: Query<typeof listSavedPlaces>;
  now: number;
}) {
  const c = useColors();
  const act = useActions();
  const current = location.data && 'location' in location.data ? location.data.location : null;

  const sharePlace = (p: SavedPlace) =>
    act(
      () => setOwnerLocation({ label: p.label, address: p.address, latitude: p.latitude, longitude: p.longitude, note: null }),
      t.location.nowSharing(p.label),
    );

  return (
    <>
      <QueryView query={location}>
        {() =>
          current ? (
            <LocationCard location={current} header={t.location.sharing} onMap={() => openPlace('mine')} />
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
                      ? t.location.accessUntil(fmtDateTime(r.location.access_until), unbroken(fmtTimeLeft(r.location.access_until, now)))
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
        {(list) => <SavedPlaces places={list} text={t.location.savedPlacesText} onPress={(p) => void sharePlace(p)} />}
      </QueryView>
    </>
  );
}

function Members({ members, asks, now }: { members: Query<typeof listMemberPlaces>; asks: Query<typeof listLocationAsks>; now: number }) {
  const act = useActions();
  return (
    <>
      <QueryView query={members}>
        {(list) => {
          const shown = list.filter((m) => Date.parse(m.access_until) > now);
          if (!shown.length) {
            return <Empty compact icon="location-outline" title={t.location.noMembers} message={t.location.noMembersText} />;
          }
          const until = (m: MemberPlace) =>
            t.location.accessUntil(fmtDateTime(m.access_until), unbroken(fmtTimeLeft(m.access_until, now)));
          const onMap = shown.filter(hasCoordinates);
          return (
            <>
              {onMap.length ? (
                <ListSection header={t.location.sharedWithYou}>
                  {onMap.map((m) => (
                    <ListRow
                      key={m.user_id}
                      title={m.user?.display_name ?? t.location.member}
                      subtitle={`${m.label}\n${until(m)}`}
                      leading={<Avatar name={m.user?.display_name ?? '?'} size={44} />}
                      leadingWidth={44}
                      accessory="chevron"
                      onPress={() => openPlace(m.user_id)}
                    />
                  ))}
                  {onMap.length > 1 ? (
                    <ListRow title={t.location.showAll} icon="map-outline" tint onPress={() => openPlace(onMap[0].user_id)} />
                  ) : null}
                </ListSection>
              ) : null}
              {/* Somebody has only typed where they are, so there is no map to open. */}
              {shown
                .filter((m) => !hasCoordinates(m))
                .map((m) => (
                  <LocationCard key={m.user_id} location={m} header={m.user?.display_name ?? t.location.member} footer={until(m)} />
                ))}
            </>
          );
        }}
      </QueryView>
      <ListSection footer={t.location.askMembersText}>
        <ListRow title={t.location.askMembers} icon="help-circle-outline" tint onPress={() => openScreen('/location-ask')} />
      </ListSection>
      {asks.data?.length ? (
        <ListSection header={t.location.waitingFor}>
          {asks.data.map((ask) => (
            <ListRow
              key={ask.user_id}
              title={ask.user?.display_name ?? t.location.member}
              subtitle={t.location.askedAgo(fmtAgo(ask.created_at, now))}
              leading={<Avatar name={ask.user?.display_name ?? '?'} size={36} />}
              leadingWidth={36}
              trailing={
                <Button
                  title={t.location.takeBack}
                  variant="tinted"
                  size="small"
                  onPress={() => void act(() => cancelLocationAsk(ask.user_id), t.location.takenBack)}
                />
              }
            />
          ))}
        </ListSection>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  sides: { marginHorizontal: 16, marginTop: 10 },
});
