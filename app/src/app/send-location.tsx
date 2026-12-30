import { useLocalSearchParams } from 'expo-router';

import { PlaceForm } from '@/components/PlaceForm';
import { getMyPlace, keys, listSavedPlaces, shareMyPlace } from '@/lib/api';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { t } from '@/text';
import { Loading, Screen } from '@/ui';

// A member shares a place with the owner, for a time. It can begin with one of the saved places.
export default function SendLocationScreen() {
  const { place: id } = useLocalSearchParams<{ place?: string }>();
  const { id: me, owner_name: owner = null } = useProfile();
  const current = useScreenQuery({ queryKey: keys.myPlace, queryFn: () => getMyPlace(me) });
  const places = useScreenQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  if (id && places.isPending) {
    return (
      <Screen title={t.sendLocation.title} modal scroll={false}>
        <Loading />
      </Screen>
    );
  }
  return (
    <PlaceForm
      title={t.sendLocation.title}
      button={t.sendLocation.send}
      buttonLabel={t.sendLocation.sendLabel}
      current={current.data ?? null}
      initial={places.data?.find((p) => p.id === id) ?? null}
      hasDuration
      durationText={t.sendLocation.text(owner)}
      share={shareMyPlace}
      done={t.sendLocation.sent}
    />
  );
}
