import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ItemPhoto } from '@/components/ItemPhoto';
import { RequestRow } from '@/components/RequestCard';
import { getItem, itemAvailability, keys, listActive, submitRentalRequest } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { addMinutes, fmtDuration, nextFullHour, startOfDay } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { fromLists, useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import type { Item } from '@/lib/types';
import {
  Button,
  CheckRow,
  DateTimeRow,
  Empty,
  FieldRow,
  FormError,
  HeaderTextButton,
  ListRow,
  ListSection,
  Notice,
  QueryView,
  Screen,
  StatusPill,
  StepperRow,
  Text,
  toast,
} from '@/ui';

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const item = useScreenQuery<Item | null>({
    queryKey: keys.item(id),
    queryFn: () => getItem(id),
    ...fromLists<Item>(keys.items, id),
  });
  return (
    <Screen
      title={item.data?.name ?? 'Item'}
      shows={[item]}
      headerRight={
        isOwner ? (
          <HeaderTextButton
            title="Edit"
            accessibilityLabel="Edit item"
            onPress={() => openScreen({ pathname: '/item-edit', params: { id } })}
          />
        ) : undefined
      }
    >
      <QueryView query={item}>
        {(data) =>
          data ? (
            <>
              <ItemDetails item={data} />
              {isOwner ? <ItemRentals itemId={data.id} /> : <RentalForm item={data} />}
            </>
          ) : (
            <Empty icon="cube-outline" title="Item No Longer Available" />
          )
        }
      </QueryView>
    </Screen>
  );
}

function ItemDetails({ item }: { item: Item }) {
  const free = item.available_now > 0;
  return (
    <>
      <View style={styles.hero}>
        {item.photo ? <ItemPhoto item={item} size="full" /> : null}
        <View style={styles.heading}>
          <Text variant="title1">{item.name}</Text>
          {item.category ? (
            <Text variant="subheadline" color="secondaryLabel">
              {item.category}
            </Text>
          ) : null}
          <StatusPill
            label={free ? `${item.available_now} of ${item.quantity} available now` : 'All lent out right now'}
            tone={free ? 'success' : 'danger'}
          />
        </View>
      </View>
      {item.description ? (
        <ListSection header="About">
          <ListRow title={<Text variant="body">{item.description}</Text>} />
        </ListSection>
      ) : null}
      {item.rules ? (
        <ListSection header="Rules">
          <ListRow title={<Text variant="body">{item.rules}</Text>} />
        </ListSection>
      ) : null}
    </>
  );
}

function ItemRentals({ itemId }: { itemId: string }) {
  const rentals = useScreenQuery({ queryKey: keys.active('rental'), queryFn: () => listActive('rental') });
  const list = (rentals.data ?? []).filter((r) => r.rental?.item_id === itemId);
  return (
    <ListSection header="Lent Out and to Pick Up">
      {list.length ? (
        list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
      ) : (
        <ListRow title="None right now." disabled />
      )}
    </ListSection>
  );
}

function RentalForm({ item }: { item: Item }) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState(1);
  const [pickup, setPickup] = useState(() => nextFullHour());
  const [returnAt, setReturnAt] = useState(() => addMinutes(nextFullHour(), 1440));
  const [purpose, setPurpose] = useState('');
  const [agreed, setAgreed] = useState(false);
  const validRange = returnAt > pickup;

  const availability = useScreenQuery({
    queryKey: keys.availability(item.id, pickup.toISOString(), returnAt.toISOString()),
    queryFn: () => itemAvailability(item.id, pickup, returnAt),
    enabled: validRange,
  });

  const submit = useMutation({
    mutationFn: () => {
      if (!validRange) throw new AppError('invalid_time_range', 'The return time must be after pickup.');
      if (!purpose.trim()) throw new AppError('purpose_required', 'Please say what you need it for.');
      if (item.rules && !agreed) throw new AppError('must_agree_to_rules', 'Please agree to the rental rules.');
      return submitRentalRequest({ itemId: item.id, quantity, pickupAt: pickup, returnAt, purpose, agreedToRules: agreed });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      void queryClient.invalidateQueries({ queryKey: keys.items });
      toast('Application sent. You will be notified when the owner answers.');
    },
  });

  if (item.quantity < 1) {
    return (
      <Notice tone="warning" style={styles.notice}>
        This item cannot be borrowed right now.
      </Notice>
    );
  }

  const changePickup = (next: Date) => {
    const length = returnAt.getTime() - pickup.getTime();
    setPickup(next);
    setReturnAt(new Date(next.getTime() + Math.max(length, 60 * 60000)));
  };

  const enough = availability.data !== undefined && availability.data >= quantity;

  return (
    <>
      <ListSection header="Apply to Borrow" prominent />
      <ListSection
        footer={
          validRange && availability.data !== undefined
            ? `${availability.data} available for these dates (${fmtDuration(pickup, returnAt)}).`
            : undefined
        }
        style={styles.first}
      >
        <StepperRow label="How many" value={quantity} onChange={setQuantity} max={item.quantity} />
        <DateTimeRow label="Pick up" value={pickup} onChange={changePickup} minimumDate={startOfDay(new Date())} />
        <DateTimeRow label="Return by" value={returnAt} onChange={setReturnAt} minimumDate={startOfDay(pickup)} />
      </ListSection>
      {!validRange ? (
        <Notice tone="danger" style={styles.notice}>
          The return time must be after pickup.
        </Notice>
      ) : availability.data !== undefined && !enough ? (
        <Notice tone="warning" style={styles.notice}>
          Not enough are free for these dates. You can still apply.
        </Notice>
      ) : null}
      <ListSection header="Purpose">
        <FieldRow placeholder="What do you need it for?" value={purpose} onChangeText={setPurpose} multiline maxLength={2000} />
      </ListSection>
      {item.rules ? (
        <ListSection>
          <CheckRow title="I agree to the rules above" checked={agreed} onPress={() => setAgreed(!agreed)} />
        </ListSection>
      ) : null}
      <FormError error={submit.error} />
      <Button
        title="Send Application"
        icon="paper-plane-outline"
        onPress={() =>
          submit.mutate(undefined, {
            // Not if the page was closed meanwhile.
            onSuccess: (id) => router.replace({ pathname: '/request/[id]', params: { id } }),
          })
        }
        loading={submit.isPending}
        style={styles.button}
      />
    </>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  heading: { gap: 4, paddingHorizontal: 4 },
  notice: { marginHorizontal: 16, marginTop: 12 },
  first: { marginTop: 0 },
  button: { marginHorizontal: 16, marginTop: 20 },
});
