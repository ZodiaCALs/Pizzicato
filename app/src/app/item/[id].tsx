import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Checkbox, IconButton, Text, TextInput, useTheme } from 'react-native-paper';

import { DateTimeField } from '@/components/DateTimeField';
import { ItemPhoto } from '@/components/ItemPhoto';
import { Stepper } from '@/components/pickers';
import { RequestCard } from '@/components/RequestCard';
import { useToast } from '@/components/toast';
import { Empty, FormError, Gap, Notice, QueryView, Screen, Section } from '@/components/ui';
import { getItem, itemAvailability, keys, listActive, submitRentalRequest } from '@/lib/api';
import { AppError } from '@/lib/errors';
import { addMinutes, fmtDuration, nextFullHour, startOfDay } from '@/lib/format';
import { useProfile } from '@/lib/session';
import type { Item } from '@/lib/types';

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const item = useQuery({ queryKey: keys.item(id), queryFn: () => getItem(id) });
  return (
    <Screen refreshing={item.isRefetching} onRefresh={() => void item.refetch()}>
      <Stack.Screen
        options={{
          title: item.data?.name ?? 'Item',
          headerRight: isOwner
            ? () => (
                <IconButton
                  icon="pencil-outline"
                  accessibilityLabel="Edit item"
                  onPress={() => router.push({ pathname: '/item-edit', params: { id } })}
                />
              )
            : undefined,
        }}
      />
      <QueryView query={item}>
        {(data) =>
          data ? (
            <>
              <ItemDetails item={data} />
              {isOwner ? <ItemRentals itemId={data.id} /> : <RentalForm item={data} />}
            </>
          ) : (
            <Empty icon="package-variant-remove" title="This item is no longer available" />
          )
        }
      </QueryView>
    </Screen>
  );
}

function ItemDetails({ item }: { item: Item }) {
  const theme = useTheme();
  return (
    <Section>
      {item.photo ? <ItemPhoto item={item} size="full" /> : null}
      <Text variant="headlineSmall">{item.name}</Text>
      {item.category ? (
        <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
          {item.category}
        </Text>
      ) : null}
      {item.description ? <Text variant="bodyLarge">{item.description}</Text> : null}
      <Text variant="bodyMedium" style={{ color: item.available_now > 0 ? theme.colors.primary : theme.colors.error }}>
        {`${item.available_now} of ${item.quantity} available now`}
      </Text>
      {item.rules ? (
        <Notice tone="neutral" icon="clipboard-text-outline">
          {`Rules: ${item.rules}`}
        </Notice>
      ) : null}
    </Section>
  );
}

function ItemRentals({ itemId }: { itemId: string }) {
  const rentals = useQuery({ queryKey: keys.active('rental'), queryFn: () => listActive('rental') });
  const list = (rentals.data ?? []).filter((r) => r.rental?.item_id === itemId);
  return (
    <Section title="Lent out and to pick up">
      {list.length ? list.map((r) => <RequestCard key={r.id} request={r} showRequester />) : <Text>None right now.</Text>}
    </Section>
  );
}

function RentalForm({ item }: { item: Item }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState(1);
  const [pickup, setPickup] = useState(() => nextFullHour());
  const [returnAt, setReturnAt] = useState(() => addMinutes(nextFullHour(), 1440));
  const [purpose, setPurpose] = useState('');
  const [agreed, setAgreed] = useState(false);
  const validRange = returnAt > pickup;

  const availability = useQuery({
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
    onSuccess: (id) => {
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      void queryClient.invalidateQueries({ queryKey: keys.items });
      toast('Application sent. You will be notified when the owner answers.');
      router.replace({ pathname: '/request/[id]', params: { id } });
    },
  });

  if (item.quantity < 1) {
    return <Notice tone="warning">This item cannot be borrowed right now.</Notice>;
  }

  const changePickup = (next: Date) => {
    const length = returnAt.getTime() - pickup.getTime();
    setPickup(next);
    setReturnAt(new Date(next.getTime() + Math.max(length, 60 * 60000)));
  };

  return (
    <Section title="Apply to borrow">
      <Stepper label="How many" value={quantity} onChange={setQuantity} max={item.quantity} />
      <DateTimeField label="Pick up" value={pickup} onChange={changePickup} minimumDate={startOfDay(new Date())} />
      <DateTimeField label="Return by" value={returnAt} onChange={setReturnAt} minimumDate={startOfDay(pickup)} />
      {validRange ? (
        availability.data !== undefined ? (
          <Notice tone={availability.data >= quantity ? 'success' : 'warning'} icon={availability.data >= quantity ? 'check' : 'alert-outline'}>
            {`${availability.data} available for these dates (${fmtDuration(pickup, returnAt)}).`}
          </Notice>
        ) : null
      ) : (
        <Notice tone="danger">The return time must be after pickup.</Notice>
      )}
      <TextInput mode="outlined" label="What do you need it for?" value={purpose} onChangeText={setPurpose} multiline maxLength={2000} />
      {item.rules ? (
        <Checkbox.Item
          label="I agree to the rules above"
          status={agreed ? 'checked' : 'unchecked'}
          onPress={() => setAgreed(!agreed)}
          mode="android"
          position="leading"
          labelStyle={styles.left}
        />
      ) : null}
      <FormError error={submit.error} />
      <Gap size={4} />
      <Button mode="contained" icon="send" onPress={() => submit.mutate()} loading={submit.isPending} disabled={submit.isPending}>
        Send application
      </Button>
    </Section>
  );
}

const styles = StyleSheet.create({
  left: { textAlign: 'left' },
});
