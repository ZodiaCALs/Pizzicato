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
import { t } from '@/text';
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
      title={item.data?.name ?? t.items.item}
      shows={[item]}
      headerRight={
        isOwner ? (
          <HeaderTextButton
            title={t.items.editButton}
            accessibilityLabel={t.items.editLabel}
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
            <Empty icon="cube-outline" title={t.items.gone} />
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
            label={free ? t.items.available(item.available_now, item.quantity) : t.items.allLent}
            tone={free ? 'success' : 'danger'}
          />
        </View>
      </View>
      {item.description ? (
        <ListSection header={t.items.about}>
          <ListRow title={<Text variant="body">{item.description}</Text>} />
        </ListSection>
      ) : null}
      {item.rules ? (
        <ListSection header={t.items.rules}>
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
    <ListSection header={t.items.lentOut}>
      {list.length ? (
        list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
      ) : (
        <ListRow title={t.items.noneNow} disabled />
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
      if (!validRange) throw new AppError('invalid_time_range', t.items.returnAfterPickup);
      if (!purpose.trim()) throw new AppError('purpose_required', t.items.purposeRequired);
      if (item.rules && !agreed) throw new AppError('must_agree_to_rules', t.items.agreeRequired);
      return submitRentalRequest({ itemId: item.id, quantity, pickupAt: pickup, returnAt, purpose, agreedToRules: agreed });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      void queryClient.invalidateQueries({ queryKey: keys.items });
      toast(t.items.sent);
    },
  });

  if (item.quantity < 1) {
    return (
      <Notice tone="warning" style={styles.notice}>
        {t.items.unavailable}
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
      <ListSection header={t.items.apply} prominent />
      <ListSection
        footer={
          validRange && availability.data !== undefined
            ? t.items.availableThen(availability.data, fmtDuration(pickup, returnAt))
            : undefined
        }
        style={styles.first}
      >
        <StepperRow label={t.items.howMany} value={quantity} onChange={setQuantity} max={item.quantity} />
        <DateTimeRow label={t.items.pickUp} value={pickup} onChange={changePickup} minimumDate={startOfDay(new Date())} />
        <DateTimeRow label={t.items.returnBy} value={returnAt} onChange={setReturnAt} minimumDate={startOfDay(pickup)} />
      </ListSection>
      {!validRange ? (
        <Notice tone="danger" style={styles.notice}>
          {t.items.returnAfterPickup}
        </Notice>
      ) : availability.data !== undefined && !enough ? (
        <Notice tone="warning" style={styles.notice}>
          {t.items.notEnough}
        </Notice>
      ) : null}
      <ListSection header={t.items.purpose}>
        <FieldRow placeholder={t.items.purposeQuestion} value={purpose} onChangeText={setPurpose} multiline maxLength={2000} />
      </ListSection>
      {item.rules ? (
        <ListSection>
          <CheckRow title={t.items.agree} checked={agreed} onPress={() => setAgreed(!agreed)} />
        </ListSection>
      ) : null}
      <FormError error={submit.error} />
      <Button
        title={t.items.send}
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
