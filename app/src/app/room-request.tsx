import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, IconButton, SegmentedButtons, Text, TextInput, useTheme } from 'react-native-paper';

import { DateTimeField } from '@/components/DateTimeField';
import { Stepper } from '@/components/pickers';
import { useToast } from '@/components/toast';
import { Empty, FormError, Notice, QueryView, Row, Screen, Section } from '@/components/ui';
import { keys, listRooms, roomBusySlots, submitRoomRequest } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { addMinutes, endOfDay, fmtDuration, fmtMinutes, fmtRange, minutesBetween, nextFullHour, overlaps, startOfDay } from '@/lib/format';
import type { MovedItem } from '@/lib/types';

const QUICK_DURATIONS = [30, 60, 120, 180, 240, 480];

export default function RoomRequest() {
  const theme = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ roomId?: string }>();
  const rooms = useQuery({ queryKey: keys.rooms, queryFn: () => listRooms(false) });
  const [roomId, setRoomId] = useState<string | null>(params.roomId ?? null);
  const [start, setStart] = useState(() => nextFullHour());
  const [end, setEnd] = useState(() => addMinutes(nextFullHour(), 60));
  const [visitors, setVisitors] = useState(1);
  const [names, setNames] = useState('');
  const [items, setItems] = useState<MovedItem[]>([]);
  const [purpose, setPurpose] = useState('');

  const room = rooms.data?.find((r) => r.id === roomId) ?? (rooms.data?.length === 1 ? rooms.data[0] : undefined);
  const validRange = end > start && minutesBetween(start, end) <= 30 * 1440;
  const dayFrom = startOfDay(start);
  const dayUntil = endOfDay(end);
  const busy = useQuery({
    queryKey: keys.busy(room?.id ?? '', dayFrom.toISOString(), dayUntil.toISOString()),
    queryFn: () => roomBusySlots(room?.id ?? '', dayFrom, dayUntil),
    enabled: Boolean(room) && validRange,
  });
  const clashing = (busy.data ?? []).filter((s) => overlaps(s.unlock_from, s.unlock_until, start, end));

  const submit = useMutation({
    mutationFn: () => {
      if (!room) throw new AppError('room_required', 'Choose a room.');
      if (!validRange) throw new AppError('invalid_time_range', 'The end must be after the start (30 days at most).');
      if (!purpose.trim()) throw new AppError('purpose_required', 'Please give the purpose of the visit.');
      if (items.some((i) => !i.name.trim())) throw new AppError('invalid_items', 'Give each moved item a name, or remove it.');
      return submitRoomRequest({
        roomId: room.id,
        startsAt: start,
        endsAt: end,
        purpose,
        visitorCount: visitors,
        visitorNames: names,
        itemsMoved: items.map((i) => ({ ...i, name: i.name.trim() })),
      });
    },
    onSuccess: (id) => {
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      toast('Request sent. You will be notified when the owner answers.');
      router.replace({ pathname: '/request/[id]', params: { id } });
    },
  });

  const changeStart = (next: Date) => {
    const length = end.getTime() - start.getTime();
    setStart(next);
    setEnd(new Date(next.getTime() + Math.max(length, 15 * 60000)));
  };

  const updateItem = (index: number, change: Partial<MovedItem>) =>
    setItems(items.map((item, i) => (i === index ? { ...item, ...change } : item)));

  return (
    <Screen>
      <QueryView query={rooms}>
        {(list) =>
          list.length === 0 ? (
            <Empty icon="door-closed" title="No rooms available" />
          ) : (
            <>
              <Section title="Room">
                <Row>
                  {list.map((r) => (
                    <Chip key={r.id} selected={room?.id === r.id} showSelectedOverlay onPress={() => setRoomId(r.id)}>
                      {r.name}
                    </Chip>
                  ))}
                </Row>
                {room?.description ? <Text variant="bodyMedium">{room.description}</Text> : null}
              </Section>

              <Section title="When">
                <DateTimeField label="Start" value={start} onChange={changeStart} minimumDate={startOfDay(new Date())} />
                <DateTimeField label="End" value={end} onChange={setEnd} minimumDate={startOfDay(start)} />
                <Row>
                  {QUICK_DURATIONS.map((m) => (
                    <Chip
                      key={m}
                      compact
                      selected={minutesBetween(start, end) === m}
                      onPress={() => setEnd(addMinutes(start, m))}
                    >
                      {fmtMinutes(m)}
                    </Chip>
                  ))}
                </Row>
                {validRange ? (
                  <Text variant="bodyMedium">{`Duration: ${fmtDuration(start, end)}`}</Text>
                ) : (
                  <Notice tone="danger">The end must be after the start, and a visit can last 30 days at most.</Notice>
                )}
                {clashing.length ? (
                  <Notice tone="warning" icon="calendar-alert">
                    {`Already booked: ${clashing.map((s) => fmtRange(s.unlock_from, s.unlock_until)).join('; ')}. You can still ask.`}
                  </Notice>
                ) : busy.data?.length ? (
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {`Booked on these days: ${busy.data.map((s) => fmtRange(s.unlock_from, s.unlock_until)).join('; ')}`}
                  </Text>
                ) : null}
              </Section>

              <Section title="Visitors">
                <Stepper label="Number of visitors" value={visitors} onChange={setVisitors} max={room?.capacity ?? 10000} />
                {room?.capacity ? (
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {`${room.name} holds up to ${room.capacity}.`}
                  </Text>
                ) : null}
                <TextInput mode="outlined" label="Names of visitors (optional)" value={names} onChangeText={setNames} multiline maxLength={2000} />
              </Section>

              <Section
                title="Items moved in or out"
                right={
                  <Button compact icon="plus" onPress={() => setItems([...items, { name: '', quantity: 1, direction: 'in' }])}>
                    Add item
                  </Button>
                }
              >
                {items.length === 0 ? (
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    None. Add the things you will bring in or take out.
                  </Text>
                ) : null}
                {items.map((item, index) => (
                  <View key={index} style={[styles.item, { borderColor: theme.colors.outlineVariant }]}>
                    <View style={styles.itemTop}>
                      <TextInput
                        mode="outlined"
                        dense
                        label="Item"
                        value={item.name}
                        onChangeText={(name) => updateItem(index, { name })}
                        style={styles.flex}
                        maxLength={120}
                      />
                      <TextInput
                        mode="outlined"
                        dense
                        label="Qty"
                        value={String(item.quantity)}
                        keyboardType="number-pad"
                        onChangeText={(text) => updateItem(index, { quantity: Math.max(1, parseInt(text.replace(/\D/g, ''), 10) || 1) })}
                        style={styles.qty}
                      />
                      <IconButton icon="delete-outline" onPress={() => setItems(items.filter((_, i) => i !== index))} accessibilityLabel="Remove item" />
                    </View>
                    <SegmentedButtons
                      density="small"
                      value={item.direction}
                      onValueChange={(v) => updateItem(index, { direction: v as MovedItem['direction'] })}
                      buttons={[
                        { value: 'in', label: 'Bringing in' },
                        { value: 'out', label: 'Taking out' },
                      ]}
                    />
                  </View>
                ))}
              </Section>

              <Section title="Purpose">
                <TextInput
                  mode="outlined"
                  label="What is the visit for?"
                  value={purpose}
                  onChangeText={setPurpose}
                  multiline
                  maxLength={2000}
                />
              </Section>

              <FormError error={submit.error} />
              <Button mode="contained" icon="send" onPress={() => submit.mutate()} loading={submit.isPending} disabled={submit.isPending}>
                Send request
              </Button>
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  item: { borderWidth: 1, borderRadius: 12, padding: 8, gap: 8 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  qty: { width: 70 },
});
