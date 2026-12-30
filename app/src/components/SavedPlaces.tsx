import { useQueryClient } from '@tanstack/react-query';
import { Pressable } from 'react-native';

import { deleteSavedPlace, keys } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import type { SavedPlace } from '@/lib/types';
import { t } from '@/text';
import { confirm, Icon, ListRow, ListSection, useColors } from '@/ui';

// The places that somebody has saved. A tap shares one.
export function SavedPlaces({ places, text, onPress }: { places: SavedPlace[]; text: string; onPress: (place: SavedPlace) => void }) {
  const c = useColors();
  const queryClient = useQueryClient();

  const remove = async (place: SavedPlace) => {
    if (!(await confirm(t.location.deletePlaceQuestion, place.label, t.rooms.deleteConfirm, true))) return;
    await attempt(() => deleteSavedPlace(place.id), t.location.placeDeleted);
    void queryClient.invalidateQueries({ queryKey: keys.places });
  };

  return (
    <ListSection header={t.location.savedPlaces} footer={places.length ? text : t.location.noSavedPlacesText}>
      {places.length ? (
        places.map((p) => (
          <ListRow
            key={p.id}
            title={p.label}
            subtitle={p.address ?? undefined}
            icon="bookmark"
            iconColor={c.indigo}
            onPress={() => onPress(p)}
            action={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.location.deletePlace(p.label)}
                hitSlop={10}
                onPress={() => void remove(p)}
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
  );
}
