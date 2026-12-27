import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { addSavedPlace, getOwnerLocation, keys, listSavedPlaces, setOwnerLocation } from '@/lib/api';
import { attempt, sayError } from '@/lib/attempt';
import { AppError } from '@/lib/errors';
import { currentPlace, findCoordinates } from '@/lib/geo';
import { parseCoordinate } from '@/lib/places';
import { useScreenQuery } from '@/lib/query';
import type { Place, SharedLocation } from '@/lib/types';
import { t } from '@/text';
import {
  FieldRow,
  FormError,
  HeaderTextButton,
  Icon,
  ListRow,
  ListSection,
  Loading,
  RowSeparator,
  Screen,
  Spinner,
  SwitchRow,
  Text,
  toast,
  useColors,
} from '@/ui';

export default function SetLocationScreen() {
  const current = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  if (current.isPending) {
    return (
      <Screen title={t.setLocation.title} modal scroll={false}>
        <Loading />
      </Screen>
    );
  }
  const location = current.data && 'location' in current.data ? current.data.location : null;
  return <LocationForm initial={location} />;
}

function LocationForm({ initial }: { initial: SharedLocation | null }) {
  const c = useColors();
  const queryClient = useQueryClient();
  const places = useScreenQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  const [label, setLabel] = useState(initial?.label ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [latitude, setLatitude] = useState(initial?.latitude?.toString() ?? '');
  const [longitude, setLongitude] = useState(initial?.longitude?.toString() ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [savePlace, setSavePlace] = useState(false);
  const [locating, setLocating] = useState(false);

  const fill = (p: Place) => {
    setLabel(p.label);
    setAddress(p.address ?? '');
    setLatitude(p.latitude?.toString() ?? '');
    setLongitude(p.longitude?.toString() ?? '');
  };

  const fillFromGps = async () => {
    setLocating(true);
    await attempt(async () => fill(await currentPlace()));
    setLocating(false);
  };

  const lookUp = () =>
    attempt(async () => {
      const found = await findCoordinates(address);
      setLatitude(String(found.latitude));
      setLongitude(String(found.longitude));
    });

  const save = useMutation({
    mutationFn: async () => {
      if (!label.trim()) throw new AppError('label_required', t.setLocation.nameRequired);
      const lat = parseCoordinate(latitude, 90);
      const lng = parseCoordinate(longitude, 180);
      if (lat === 'invalid' || lng === 'invalid' || (lat === null) !== (lng === null)) {
        throw new AppError('invalid_coordinates', t.setLocation.coordinatesInvalid);
      }
      const place: Place = { label, address: address || null, latitude: lat, longitude: lng };
      await setOwnerLocation({ ...place, note: note || null });
      if (savePlace) await addSavedPlace(place);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.location });
      void queryClient.invalidateQueries({ queryKey: keys.places });
      toast(t.setLocation.updated);
    },
    onError: sayError,
  });

  return (
    <Screen
      title={t.setLocation.title}
      modal
      headerRight={
        <HeaderTextButton
          title={t.setLocation.share}
          accessibilityLabel={t.setLocation.shareLabel}
          prominent
          loading={save.isPending}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <ListSection footer={t.setLocation.whereIAmText}>
        <ListRow
          title={t.setLocation.whereIAm}
          icon="locate-outline"
          tint
          disabled={locating}
          trailing={locating ? <Spinner size={18} /> : undefined}
          onPress={() => void fillFromGps()}
        />
        {places.data?.length ? (
          <View>
            <RowSeparator />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.places}
            >
              {places.data.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => fill(p)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.place, { backgroundColor: c.tertiaryFill, opacity: pressed ? 0.6 : 1 }]}
                >
                  <Icon name="bookmark" size={14} color={c.tint} />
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
        <FieldRow placeholder={t.setLocation.placeName} value={label} onChangeText={setLabel} autoCorrect={false} maxLength={120} />
        <FieldRow placeholder={t.setLocation.address} value={address} onChangeText={setAddress} autoCorrect={false} multiline maxLength={300} />
        {address.trim() ? (
          <ListRow title={t.setLocation.findCoordinates} icon="search-outline" tint onPress={() => void lookUp()} />
        ) : null}
      </ListSection>
      <ListSection header={t.setLocation.coordinates} footer={t.setLocation.coordinatesText}>
        <FieldRow
          label={t.setLocation.latitude}
          placeholder="40.7128"
          accessibilityLabel={t.setLocation.latitude}
          value={latitude}
          onChangeText={setLatitude}
          keyboardType="numbers-and-punctuation"
        />
        <FieldRow
          label={t.setLocation.longitude}
          placeholder="-74.0060"
          accessibilityLabel={t.setLocation.longitude}
          value={longitude}
          onChangeText={setLongitude}
          keyboardType="numbers-and-punctuation"
        />
      </ListSection>
      <ListSection header={t.setLocation.note}>
        <FieldRow placeholder={t.setLocation.noteField} value={note} onChangeText={setNote} multiline maxLength={500} />
      </ListSection>
      <ListSection>
        <SwitchRow title={t.setLocation.save} value={savePlace} onValueChange={setSavePlace} />
      </ListSection>
      <FormError error={save.error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  places: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, borderRadius: 20, paddingHorizontal: 14 },
});
