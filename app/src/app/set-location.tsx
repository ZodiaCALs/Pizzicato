import { PlaceForm } from '@/components/PlaceForm';
import { getOwnerLocation, keys, setOwnerLocation } from '@/lib/api';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';

// The place that the owner shares with the members who may see it.
export default function SetLocationScreen() {
  const current = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  return (
    <PlaceForm
      title={t.setLocation.title}
      button={t.setLocation.share}
      buttonLabel={t.setLocation.shareLabel}
      current={current.data && 'location' in current.data ? current.data.location : null}
      share={(place) => setOwnerLocation(place)}
      done={t.setLocation.updated}
    />
  );
}
