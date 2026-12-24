import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Checkbox, Chip, Text, TextInput } from 'react-native-paper';

import { useToast } from '@/components/toast';
import { FormError, Loading, Row, Screen, Section } from '@/components/ui';
import { addSavedPlace, getOwnerLocation, keys, listSavedPlaces, setOwnerLocation } from '@/lib/api';
import { AppError, errorMessage } from '@/lib/errors';
import { currentPlace, findCoordinates } from '@/lib/geo';
import { parseCoordinate } from '@/lib/places';
import type { Place, SharedLocation } from '@/lib/types';

export default function SetLocationScreen() {
  const current = useQuery({ queryKey: keys.location, queryFn: getOwnerLocation });
  if (current.isPending) return <Loading />;
  const location = current.data && 'location' in current.data ? current.data.location : null;
  return <LocationForm initial={location} />;
}

function LocationForm({ initial }: { initial: SharedLocation | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const places = useQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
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
    try {
      fill(await currentPlace());
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setLocating(false);
    }
  };

  const lookUp = async () => {
    try {
      const found = await findCoordinates(address);
      setLatitude(String(found.latitude));
      setLongitude(String(found.longitude));
    } catch (e) {
      toast(errorMessage(e));
    }
  };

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
      router.back();
    },
  });

  return (
    <Screen>
      <Section title="Pick">
        <Button mode="contained-tonal" icon="crosshairs-gps" loading={locating} disabled={locating} onPress={() => void fillFromGps()}>
          Use where I am now
        </Button>
        {places.data?.length ? (
          <Row>
            {places.data.map((p) => (
              <Chip key={p.id} icon="map-marker-outline" onPress={() => fill(p)}>
                {p.label}
              </Chip>
            ))}
          </Row>
        ) : null}
        <Text variant="bodySmall">Your position is read only when you tap the button. It is never tracked.</Text>
      </Section>
      <Section title="Place">
        <TextInput mode="outlined" label="Name, e.g. Home or Studio" value={label} onChangeText={setLabel} maxLength={120} />
        <TextInput mode="outlined" label="Address (optional)" value={address} onChangeText={setAddress} multiline maxLength={300} />
        {address.trim() ? (
          <Button icon="map-search-outline" onPress={() => void lookUp()} style={{ alignSelf: 'flex-start' }}>
            Find coordinates for this address
          </Button>
        ) : null}
        <Row>
          <TextInput mode="outlined" label="Latitude" value={latitude} onChangeText={setLatitude} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
          <TextInput mode="outlined" label="Longitude" value={longitude} onChangeText={setLongitude} keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
        </Row>
        <TextInput mode="outlined" label="Note for members (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
        <Checkbox.Item
          label="Save to my places"
          status={savePlace ? 'checked' : 'unchecked'}
          onPress={() => setSavePlace(!savePlace)}
          mode="android"
          position="leading"
          labelStyle={{ textAlign: 'left' }}
        />
      </Section>
      <FormError error={save.error} />
      <Button mode="contained" icon="map-marker-check-outline" onPress={() => save.mutate()} loading={save.isPending} disabled={save.isPending}>
        Share this location
      </Button>
    </Screen>
  );
}
