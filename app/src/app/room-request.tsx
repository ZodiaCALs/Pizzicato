import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { keys, listRooms, roomBusySlots, submitRoomRequest } from '@/lib/api';
import { AppError } from '@/lib/errors';
import {
  addMinutes,
  endOfDay,
  fmtDuration,
  fmtMinutes,
  fmtRange,
  minutesBetween,
  nextFullHour,
  overlaps,
  startOfDay,
} from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import type { MovedItem } from '@/lib/types';
import {
  CheckRow,
  DateTimeRow,
  Empty,
  FieldRow,
  font,
  FormError,
  HeaderTextButton,
  Icon,
  ListRow,
  ListSection,
  Notice,
  QueryView,
  RowSeparator,
  Screen,
  Segmented,
  StepperRow,
  Text,
  toast,
  useColors,
  WEB_INPUT,
} from '@/ui';

const QUICK_DURATIONS = [30, 60, 120, 180, 240, 480];

export default function RoomRequest() {
  const c = useColors();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ roomId?: string }>();
  const rooms = useScreenQuery({ queryKey: keys.rooms, queryFn: () => listRooms(false) });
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
  const busy = useScreenQuery({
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

  const length = minutesBetween(start, end);

  return (
    <Screen
      title="Request a Room"
      modal
      headerRight={
        <HeaderTextButton
          title="Send"
          accessibilityLabel="Send request"
          prominent
          loading={submit.isPending}
          onPress={() => submit.mutate()}
        />
      }
    >
      <QueryView query={rooms}>
        {(list) =>
          list.length === 0 ? (
            <Empty icon="key-outline" title="No Rooms Available" />
          ) : (
            <>
              <ListSection header="Room" footer={room?.description ?? undefined}>
                {list.map((r) => (
                  <CheckRow
                    key={r.id}
                    title={r.name}
                    subtitle={r.capacity ? `Up to ${r.capacity} ${r.capacity === 1 ? 'person' : 'people'}` : undefined}
                    checked={room?.id === r.id}
                    multiple={false}
                    onPress={() => setRoomId(r.id)}
                  />
                ))}
              </ListSection>

              <ListSection
                header="When"
                footer={validRange ? `Duration: ${fmtDuration(start, end)}` : undefined}
              >
                <DateTimeRow label="Starts" value={start} onChange={changeStart} minimumDate={startOfDay(new Date())} />
                <DateTimeRow label="Ends" value={end} onChange={setEnd} minimumDate={startOfDay(start)} />
                <View>
                  <RowSeparator />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.quick}
                  >
                    {QUICK_DURATIONS.map((m) => {
                      const on = length === m;
                      return (
                        <Pressable
                          key={m}
                          onPress={() => setEnd(addMinutes(start, m))}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          style={[styles.quickChip, { backgroundColor: on ? c.tintFill : c.tertiaryFill }]}
                        >
                          <Text variant="subheadline" weight="semibold" color={on ? c.onTint : c.label}>
                            {fmtMinutes(m)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              </ListSection>
              {!validRange ? (
                <Notice tone="danger" style={styles.notice}>
                  The end must be after the start, and a visit can last 30 days at most.
                </Notice>
              ) : clashing.length ? (
                <Notice tone="warning" style={styles.notice}>
                  {`Already booked: ${clashing.map((s) => fmtRange(s.unlock_from, s.unlock_until)).join('; ')}. You can still ask.`}
                </Notice>
              ) : busy.data?.length ? (
                <Notice tone="neutral" icon="calendar-outline" style={styles.notice}>
                  {`Booked on these days: ${busy.data.map((s) => fmtRange(s.unlock_from, s.unlock_until)).join('; ')}`}
                </Notice>
              ) : null}

              <ListSection header="Visitors" footer={room?.capacity ? `${room.name} holds up to ${room.capacity}.` : undefined}>
                <StepperRow label="Number of visitors" value={visitors} onChange={setVisitors} max={room?.capacity ?? 10000} />
                <FieldRow
                  placeholder="Names of visitors (optional)"
                  value={names}
                  onChangeText={setNames}
                  autoCapitalize="words"
                  autoCorrect={false}
                  multiline
                  maxLength={2000}
                />
              </ListSection>

              <ListSection
                header="Items Moved In or Out"
                footer={items.length ? undefined : 'Add the things you will bring in or take out.'}
              >
                {items.map((item, index) => (
                  <MovedItemRow
                    key={index}
                    item={item}
                    onChange={(change) => updateItem(index, change)}
                    onRemove={() => setItems(items.filter((_, i) => i !== index))}
                  />
                ))}
                <ListRow
                  title="Add Item"
                  tint
                  leading={<Icon name="add-circle" size={26} color={c.green} />}
                  leadingWidth={26}
                  onPress={() => setItems([...items, { name: '', quantity: 1, direction: 'in' }])}
                />
              </ListSection>

              <ListSection header="Purpose">
                <FieldRow
                  placeholder="What is the visit for?"
                  value={purpose}
                  onChangeText={setPurpose}
                  multiline
                  maxLength={2000}
                />
              </ListSection>
              <FormError error={submit.error} />
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}

function MovedItemRow({
  item,
  onChange,
  onRemove,
}: {
  item: MovedItem;
  onChange: (change: Partial<MovedItem>) => void;
  onRemove: () => void;
}) {
  const c = useColors();
  return (
    <View style={styles.item}>
      <RowSeparator />
      <View style={styles.itemTop}>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove item" hitSlop={8}>
          <Icon name="remove-circle" size={26} color={c.red} />
        </Pressable>
        <TextInput
          value={item.name}
          onChangeText={(name) => onChange({ name })}
          placeholder="Item"
          placeholderTextColor={c.tertiaryLabel}
          accessibilityLabel="Item"
          autoCorrect={false}
          maxLength={120}
          selectionColor={c.tint}
          cursorColor={c.tint}
          underlineColorAndroid="transparent"
          style={[font('body'), styles.itemName, { color: c.label }, WEB_INPUT]}
        />
        <TextInput
          value={String(item.quantity)}
          onChangeText={(text) => onChange({ quantity: Math.max(1, parseInt(text.replace(/\D/g, ''), 10) || 1) })}
          keyboardType="number-pad"
          accessibilityLabel="Quantity"
          selectionColor={c.tint}
          cursorColor={c.tint}
          underlineColorAndroid="transparent"
          style={[font('body'), styles.itemQty, { color: c.label, backgroundColor: c.tertiaryFill }, WEB_INPUT]}
        />
      </View>
      <Segmented
        value={item.direction}
        onChange={(direction) => onChange({ direction })}
        options={[
          { value: 'in', label: 'Bringing in' },
          { value: 'out', label: 'Taking out' },
        ]}
        style={styles.itemDirection}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  quick: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  quickChip: { height: 34, borderRadius: 17, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  notice: { marginHorizontal: 16, marginTop: 12 },
  item: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemName: { flex: 1, minWidth: 0, paddingVertical: 6, includeFontPadding: false },
  itemQty: { width: 60, height: 36, borderRadius: 10, textAlign: 'center', paddingVertical: 0, includeFontPadding: false },
  itemDirection: { marginLeft: 38 },
});
