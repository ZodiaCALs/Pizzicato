import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { deleteRoom, getRoom, keys, saveRoom } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { AppError } from '@/lib/errors';
import { fromLists, useScreenQuery } from '@/lib/query';
import type { Room } from '@/lib/types';
import { t } from '@/text';
import {
  confirm,
  Empty,
  FieldRow,
  FormError,
  HeaderTextButton,
  ListRow,
  ListSection,
  QueryView,
  Screen,
  SwitchRow,
  toast,
} from '@/ui';

export default function RoomEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <EditRoom id={id} /> : <RoomForm room={null} />;
}

function EditRoom({ id }: { id: string }) {
  const query = useScreenQuery<Room | null>({
    queryKey: keys.room(id),
    queryFn: () => getRoom(id),
    ...fromLists<Room>(keys.rooms, id),
  });
  const room = query.data;
  if (room) {
    // Starts over if the server turns out to have other values.
    return <RoomForm key={JSON.stringify([room.name, room.description, room.capacity, room.is_active])} room={room} />;
  }
  return (
    <Screen title={t.rooms.edit} modal scroll={false}>
      <QueryView query={query}>{() => <Empty icon="key-outline" title={t.rooms.notFound} />}</QueryView>
    </Screen>
  );
}

function RoomForm({ room }: { room: Room | null }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(room?.name ?? '');
  const [description, setDescription] = useState(room?.description ?? '');
  const [capacity, setCapacity] = useState(room?.capacity ? String(room.capacity) : '');
  const [active, setActive] = useState(room?.is_active ?? true);

  const done = (message: string) => {
    void queryClient.invalidateQueries({ queryKey: keys.rooms });
    toast(message);
  };
  const leave = { onSuccess: () => router.back() }; // unless closed meanwhile

  const save = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new AppError('name_required', t.rooms.nameRequired);
      const cap = capacity.trim() ? parseInt(capacity, 10) : null;
      if (cap !== null && (!Number.isFinite(cap) || cap < 1)) {
        throw new AppError('invalid_capacity', t.rooms.capacityInvalid);
      }
      return saveRoom(room?.id ?? null, { name, description, capacity: cap, is_active: active });
    },
    onSuccess: () => done(room ? t.rooms.saved : t.rooms.added),
    onError: sayError,
  });
  const remove = useMutation({
    mutationFn: () => deleteRoom(room?.id ?? ''),
    onSuccess: () => done(t.rooms.deleted),
  });

  return (
    <Screen
      title={room ? t.rooms.edit : t.rooms.new}
      modal
      headerRight={
        <HeaderTextButton title={t.rooms.save} prominent loading={save.isPending} onPress={() => save.mutate(undefined, leave)} />
      }
    >
      <ListSection header={t.rooms.room}>
        <FieldRow placeholder={t.rooms.name} value={name} onChangeText={setName} autoCorrect={false} maxLength={80} />
        <FieldRow placeholder={t.rooms.description} value={description} onChangeText={setDescription} multiline maxLength={2000} />
      </ListSection>
      <ListSection footer={t.rooms.capacityText}>
        <FieldRow
          label={t.rooms.capacity}
          placeholder={t.rooms.capacityUnit}
          accessibilityLabel={t.rooms.capacityLabel}
          value={capacity}
          onChangeText={(typed) => setCapacity(typed.replace(/\D/g, ''))}
          keyboardType="number-pad"
        />
        <SwitchRow title={t.rooms.canRequest} value={active} onValueChange={setActive} />
      </ListSection>
      <FormError error={save.error ?? remove.error} />
      {room ? (
        <ListSection footer={t.rooms.deleteText}>
          <ListRow
            title={t.rooms.delete}
            destructive
            centered
            onPress={async () => {
              if (await confirm(t.rooms.deleteQuestion, t.rooms.noUndo, t.rooms.deleteConfirm, true)) remove.mutate(undefined, leave);
            }}
          />
        </ListSection>
      ) : null}
    </Screen>
  );
}
