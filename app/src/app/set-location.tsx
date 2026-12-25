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
      <Screen title="Your Location" modal scroll={false}>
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
      if (!label.trim()) throw new AppError('label_required', 'Give the place a name.');
      const lat = parseCoordinate(latitude, 90);
      const lng = parseCoordinate(longitude, 180);
      if (lat === 'invalid' || lng === 'invalid' || (lat === null) !== (lng === null)) {
        throw new AppError('invalid_coordinates', 'Enter both latitude and longitude as numbers, or leave both empty.');
      }
      const place: Place = { label, address: address || null, latitude: lat, longitude: lng };
      await setOwnerLocation({ ...place, note: note || null });
      if (savePlace) await addSavedPlace(place);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.location });
      void queryClient.invalidateQueries({ queryKey: keys.places });
      toast('Location updated. Members with access see it now.');
    },
    onError: sayError,
  });

  return (
    <Screen
      title="Your Location"
      modal
      headerRight={
        <HeaderTextButton
          title="Share"
          accessibilityLabel="Share this location"
          prominent
          loading={save.isPending}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <ListSection footer="Your position is read only when you tap this. It is never tracked.">
        <ListRow
          title="Use Where I Am Now"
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
      <ListSection header="Place">
        <FieldRow placeholder="Name, e.g. Home or Studio" value={label} onChangeText={setLabel} autoCorrect={false} maxLength={120} />
        <FieldRow placeholder="Address (optional)" value={address} onChangeText={setAddress} autoCorrect={false} multiline maxLength={300} />
        {address.trim() ? (
          <ListRow title="Find Coordinates for This Address" icon="search-outline" tint onPress={() => void lookUp()} />
        ) : null}
      </ListSection>
      <ListSection header="Coordinates" footer="Optional. With coordinates, members can open the place in a maps app.">
        <FieldRow
          label="Latitude"
          placeholder="40.7128"
          accessibilityLabel="Latitude"
          value={latitude}
          onChangeText={setLatitude}
          keyboardType="numbers-and-punctuation"
        />
        <FieldRow
          label="Longitude"
          placeholder="-74.0060"
          accessibilityLabel="Longitude"
          value={longitude}
          onChangeText={setLongitude}
          keyboardType="numbers-and-punctuation"
        />
      </ListSection>
      <ListSection header="Note">
        <FieldRow placeholder="Note for members (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
      </ListSection>
      <ListSection>
        <SwitchRow title="Save to My Places" value={savePlace} onValueChange={setSavePlace} />
      </ListSection>
      <FormError error={save.error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  places: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, borderRadius: 20, paddingHorizontal: 14 },
});
