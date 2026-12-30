// The form for a place that somebody shares: chosen on the map, by searching, from the saved ones, or where the phone is.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { addSavedPlace, keys, listSavedPlaces } from '@/lib/api';
import { attempt, sayError } from '@/lib/attempt';
import { AppError } from '@/lib/errors';
import { currentPoint } from '@/lib/geo';
import { pickPlace } from '@/lib/pick-place';
import { placeAt } from '@/lib/place-search';
import { hasCoordinates } from '@/lib/places';
import { useScreenQuery } from '@/lib/query';
import type { Place } from '@/lib/types';
import { MapPicture } from '@/map/MapPicture';
import { t } from '@/text';
import {
  Appear,
  FieldRow,
  FormError,
  HeaderTextButton,
  Icon,
  ListRow,
  ListSection,
  RowSeparator,
  Screen,
  Spinner,
  SwitchRow,
  Text,
  toast,
  useColors,
} from '@/ui';

import { DurationPicker } from './pickers';

export interface PlaceToShare extends Place {
  note: string | null;
}

const EMPTY: Place = { label: '', address: null, latitude: null, longitude: null };
const isSame = (a: Place, b: Place) => a.label === b.label && a.address === b.address && a.latitude === b.latitude;

export function PlaceForm({
  title,
  button,
  buttonLabel,
  current,
  initial = null,
  hasDuration,
  durationText,
  share,
  done,
}: {
  title: string;
  button: string;
  buttonLabel: string;
  /** The one that is shared now. The form does not begin with it, so that nothing old stays in a new place. */
  current: PlaceToShare | null;
  initial?: Place | null;
  /** Whether the person says for how long it is shared. */
  hasDuration?: boolean;
  durationText?: string;
  share: (place: PlaceToShare, minutes: number) => Promise<unknown>;
  done: string;
}) {
  const c = useColors();
  const queryClient = useQueryClient();
  const places = useScreenQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  const [place, setPlace] = useState<Place | null>(initial);
  const [found, setFound] = useState(initial?.address ?? null); // the address that belongs to the point on the map
  const [note, setNote] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [savePlace, setSavePlace] = useState(false);
  const [locating, setLocating] = useState(false);
  const choices = useRef(0);
  const save = useMutation({
    mutationFn: async () => {
      if (!place?.label.trim()) throw new AppError('label_required', place ? t.setLocation.nameRequired : t.setLocation.placeRequired);
      await share({ ...place, note: note.trim() || null }, minutes);
      // By now it is shared, also if it cannot be saved.
      return savePlace ? addSavedPlace(place).then(() => null, (problem: unknown) => problem) : null;
    },
    onSuccess: (problem) => {
      void queryClient.invalidateQueries({ queryKey: keys.location });
      void queryClient.invalidateQueries({ queryKey: keys.places });
      if (problem) sayError(problem);
      else toast(done);
    },
    onError: sayError,
  });

  const change = (values: Partial<Place>) => {
    save.reset(); // what was wrong with the last one
    setPlace((now) => ({ ...EMPTY, ...now, ...values }));
  };

  const put = (chosen: Place) => {
    choices.current += 1;
    change(chosen);
    setFound(chosen.address);
  };

  // An address that only gets longer or shorter, such as by a floor or a country, still belongs to the same point on
  // the map. Any other one does not, and the map would lead people to a wrong place.
  const writeAddress = (address: string) => {
    choices.current += 1;
    const belongs = !found || address.includes(found) || found.includes(address);
    change(belongs ? { address } : { address, latitude: null, longitude: null });
    if (!belongs) setFound(null);
  };

  const choose = async () => {
    const chosen = await pickPlace(place && hasCoordinates(place) ? place : current);
    if (chosen) put(chosen);
  };

  // Finding the position can take a while. A place that was chosen meanwhile stays, and so does a name that was typed.
  const chooseHere = async () => {
    const choice = ++choices.current;
    const name = place?.label ?? '';
    setLocating(true);
    await attempt(async () => {
      const here = await placeAt(await currentPoint(), t.setLocation.currentPosition);
      if (choices.current !== choice) return;
      setPlace((now) => ({ ...here, label: now?.label.trim() && now.label !== name ? now.label : here.label }));
      setFound(here.address);
      save.reset();
    });
    setLocating(false);
  };

  const saved = (places.data ?? []).filter((p) => !current || !isSame(p, current)).map((p) => ({ ...p, note: null }));
  const offered: PlaceToShare[] = current ? [current, ...saved] : saved;

  return (
    <Screen
      title={title}
      modal
      headerRight={
        <HeaderTextButton
          title={button}
          accessibilityLabel={buttonLabel}
          prominent
          loading={save.isPending}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <ListSection footer={t.setLocation.whereIAmText}>
        {place && hasCoordinates(place) ? <MapPicture at={place} height={170} onPress={() => void choose()} /> : null}
        <ListRow
          title={place && hasCoordinates(place) ? t.setLocation.changePlace : t.setLocation.choosePlace}
          icon="map-outline"
          tint
          accessory="chevron"
          onPress={() => void choose()}
        />
        <ListRow
          title={t.setLocation.whereIAm}
          icon="locate-outline"
          tint
          disabled={locating}
          trailing={locating ? <Spinner size={18} /> : undefined}
          onPress={() => void chooseHere()}
        />
        {offered.length ? (
          <View>
            <RowSeparator />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.places}
            >
              {offered.map((p, i) => (
                <Pressable
                  key={i}
                  onPress={() => {
                    put({ label: p.label, address: p.address, latitude: p.latitude, longitude: p.longitude });
                    if (p === current) setNote(p.note ?? '');
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.place, { backgroundColor: c.tertiaryFill, opacity: pressed ? 0.6 : 1 }]}
                >
                  <Icon name={p === current ? 'location' : 'bookmark'} size={14} color={c.tint} />
                  <Text variant="subheadline" weight="medium">
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ListSection>
      <ListSection header={t.setLocation.place}>
        <FieldRow
          placeholder={t.setLocation.placeName}
          value={place?.label ?? ''}
          onChangeText={(label) => change({ label })}
          autoCorrect={false}
          maxLength={120}
        />
        <FieldRow
          placeholder={t.setLocation.address}
          value={place?.address ?? ''}
          onChangeText={writeAddress}
          autoCorrect={false}
          multiline
          maxLength={300}
        />
      </ListSection>
      {hasDuration ? (
        <ListSection header={t.shareLocation.howLong} footer={durationText}>
          <DurationPicker label={t.shareLocation.duration} value={minutes} onChange={setMinutes} />
        </ListSection>
      ) : null}
      <ListSection header={t.setLocation.note}>
        <FieldRow placeholder={t.setLocation.noteField} value={note} onChangeText={setNote} multiline maxLength={500} />
      </ListSection>
      <ListSection>
        <SwitchRow title={t.setLocation.save} value={savePlace} onValueChange={setSavePlace} />
      </ListSection>
      {save.error ? (
        <Appear>
          <FormError error={save.error} />
        </Appear>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  places: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, borderRadius: 20, paddingHorizontal: 14 },
});
