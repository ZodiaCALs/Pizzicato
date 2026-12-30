import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { copyPlace, PlaceText } from '@/components/LocationCard';
import { getMyPlace, getOwnerLocation, keys, listMemberPlaces } from '@/lib/api';
import { fmtDateTime, fmtTimeLeft, unbroken } from '@/lib/format';
import { openInMaps } from '@/lib/open-maps';
import { hasCoordinates } from '@/lib/places';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { accessNow } from '@/lib/status';
import type { MapPoint, SharedLocation } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { MapPin } from '@/map/MapPin';
import { MapMarker, MapView, type MapHandle } from '@/map/MapView';
import { t } from '@/text';
import { Appear, Button, Empty, HeaderButton, Loading, Text, useArrived, useColors } from '@/ui';

interface Shared {
  id: string; // of a member, or 'owner', or 'mine'
  name: string;
  place: SharedLocation & MapPoint;
  until: string | null;
}

// Everything that this person may see on a map now: places that others share, and the own one.
function useSharedPlaces(): { list: Shared[]; isLoading: boolean } {
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const now = useNow();
  const owner = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation, refetchInterval: 60_000 });
  const members = useScreenQuery({ queryKey: keys.memberPlaces, queryFn: listMemberPlaces, enabled: isOwner, refetchInterval: 60_000 });
  const mine = useScreenQuery({ queryKey: keys.myPlace, queryFn: () => getMyPlace(profile.id), enabled: !isOwner });

  const all: { id: string; name: string; place: SharedLocation | null; until: string | null }[] = [];
  const answer = owner.data ? accessNow(owner.data, now) : null;
  if (answer && 'location' in answer) {
    const { location: place, access_until: until = null } = answer;
    if (isOwner) all.push({ id: 'mine', name: t.location.me, place, until });
    else all.push({ id: 'owner', name: profile.owner_name ?? t.settings.owner, place, until });
  }
  for (const m of members.data ?? []) all.push({ id: m.user_id, name: m.user?.display_name ?? t.location.member, place: m, until: m.access_until });
  if (mine.data) all.push({ id: 'mine', name: t.location.me, place: mine.data, until: mine.data.access_until });

  const list = all.filter(
    (one): one is Shared => one.place !== null && hasCoordinates(one.place) && (!one.until || Date.parse(one.until) > now),
  );
  return { list, isLoading: owner.isPending || (isOwner ? members.isPending : mine.isPending) };
}

// A large map with all of them. The chosen one is described below it.
export default function PlaceScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const arrived = useArrived();
  const now = useNow();
  const map = useRef<MapHandle>(null);
  const { who } = useLocalSearchParams<{ who?: string }>();
  const { list, isLoading } = useSharedPlaces();
  const [chosenId, setChosenId] = useState(who);
  // Never somebody else's in the place of one that is over.
  const chosen = chosenId ? list.find((one) => one.id === chosenId) : list[0];

  const choose = (one: Shared) => {
    setChosenId(one.id);
    map.current?.moveTo(one.place, 15.5);
  };

  return (
    <View style={[styles.page, { backgroundColor: c.background }]}>
      {chosen ? (
        <>
          <View style={styles.map}>
            {arrived ? (
              <Appear from={0} style={styles.map}>
                <MapView ref={map} center={chosen.place} zoom={15.5} creditBottom={26}>
                  {list.map((one) => (
                    <MapMarker key={`${one.id} ${one.place.updated_at}`} at={one.place} onPress={() => choose(one)}>
                      <MapPin name={one.id === 'mine' ? undefined : one.name} color={one.id === chosen.id ? c.red : c.indigo} />
                    </MapMarker>
                  ))}
                </MapView>
              </Appear>
            ) : null}
          </View>
          <View style={[styles.card, { backgroundColor: c.elevated, paddingBottom: Math.max(insets.bottom, 8) + 10 }]}>
            {list.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.people}
                style={styles.peopleRow}
              >
                {list.map((one) => (
                  <Button
                    key={one.id}
                    title={one.name}
                    size="medium"
                    variant={one.id === chosen.id ? 'filled' : 'gray'}
                    onPress={() => choose(one)}
                  />
                ))}
              </ScrollView>
            ) : (
              <Text variant="footnote" weight="semibold" color="secondaryLabel">
                {chosen.name}
              </Text>
            )}
            <Appear key={chosen.id} from={6}>
              <PlaceText location={chosen.place} />
              {chosen.until ? (
                <Text variant="footnote" color="secondaryLabel">
                  {t.location.accessUntil(fmtDateTime(chosen.until), unbroken(fmtTimeLeft(chosen.until, now)))}
                </Text>
              ) : null}
            </Appear>
            <View style={styles.actions}>
              <Button title={t.location.openInMaps} icon="map-outline" onPress={() => void openInMaps(chosen.place)} style={styles.wide} />
              <Button
                icon="copy-outline"
                accessibilityLabel={t.location.copy}
                variant="gray"
                onPress={() => void copyPlace(chosen.place)}
                style={styles.round}
              />
            </View>
          </View>
        </>
      ) : isLoading ? (
        <Loading />
      ) : (
        <Empty icon="location-outline" title={t.location.over} message={t.location.overText} />
      )}
      <View style={[styles.back, { top: insets.top + 6 }]}>
        <HeaderButton icon="chevron-back" accessibilityLabel={t.kit.back} onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  map: { flex: 1 },
  back: { position: 'absolute', left: 12 },
  card: {
    marginTop: -20,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 12,
    boxShadow: '0 -6px 24px rgba(0,0,0,0.12)',
  },
  peopleRow: { marginHorizontal: -20, flexGrow: 0 },
  people: { gap: 8, paddingHorizontal: 20 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  wide: { flex: 1 },
  round: { width: 52, paddingHorizontal: 0 },
});
