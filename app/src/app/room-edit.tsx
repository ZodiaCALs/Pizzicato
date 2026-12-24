import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Switch, Text, TextInput } from 'react-native-paper';

import { useToast } from '@/components/toast';
import { FormError, Loading, Row, Screen, Section } from '@/components/ui';
import { deleteRoom, getRoom, keys, saveRoom } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { AppError } from '@/lib/errors';
import type { Room } from '@/lib/types';

export default function RoomEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const room = useQuery({ queryKey: keys.room(id ?? 'new'), queryFn: () => getRoom(id ?? ''), enabled: Boolean(id) });
  if (id && room.isPending) return <Loading />;
  return <RoomForm room={room.data ?? null} />;
}

function RoomForm({ room }: { room: Room | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState(room?.name ?? '');
  const [description, setDescription] = useState(room?.description ?? '');
  const [capacity, setCapacity] = useState(room?.capacity ? String(room.capacity) : '');
  const [active, setActive] = useState(room?.is_active ?? true);

  const done = (message: string) => {
    void queryClient.invalidateQueries({ queryKey: keys.rooms });
    toast(message);
    router.back();
  };

  const save = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new AppError('name_required', 'Give the room a name.');
      const cap = capacity.trim() ? parseInt(capacity, 10) : null;
      if (cap !== null && (!Number.isFinite(cap) || cap < 1)) {
        throw new AppError('invalid_capacity', 'Capacity is a number of people, or empty.');
      }
      return saveRoom(room?.id ?? null, { name, description, capacity: cap, is_active: active });
    },
    onSuccess: () => done(room ? 'Room saved' : 'Room added'),
  });
  const remove = useMutation({
    mutationFn: () => deleteRoom(room?.id ?? ''),
    onSuccess: () => done('Room deleted'),
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: room ? 'Edit room' : 'New room' }} />
      <Section>
        <TextInput mode="outlined" label="Name" value={name} onChangeText={setName} maxLength={80} />
        <TextInput mode="outlined" label="Description (optional)" value={description} onChangeText={setDescription} multiline maxLength={2000} />
        <TextInput
          mode="outlined"
          label="Capacity, people (optional)"
          value={capacity}
          onChangeText={(t) => setCapacity(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
        />
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="bodyLarge">Members can request it</Text>
          <Switch accessibilityLabel="Members can request it" value={active} onValueChange={setActive} />
        </Row>
      </Section>
      <FormError error={save.error ?? remove.error} />
      <Button mode="contained" onPress={() => save.mutate()} loading={save.isPending} disabled={save.isPending}>
        Save
      </Button>
      {room ? (
        <Button
          style={{ marginTop: 12 }}
          icon="delete-outline"
          textColor="#B3261E"
          onPress={async () => {
            if (await confirm('Delete room?', 'Past requests keep the room name. To keep it but stop new requests, turn it off instead.', 'Delete', true)) {
              remove.mutate();
            }
          }}
        >
          Delete room
        </Button>
      ) : null}
    </Screen>
  );
}
