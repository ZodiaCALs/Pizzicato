import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Divider, Icon, SegmentedButtons, Text, TextInput, useTheme } from 'react-native-paper';

import { DateTimeField } from '@/components/DateTimeField';
import { PromptDialog } from '@/components/dialogs';
import { DurationPicker } from '@/components/pickers';
import { useToast } from '@/components/toast';
import { Detail, Empty, FormError, Gap, Notice, QueryView, Screen, Section, StatusChip } from '@/components/ui';
import {
  approveLocationRequest,
  approveRentalRequest,
  approveRoomRequest,
  cancelRequest,
  getRequest,
  itemAvailability,
  keys,
  markPickedUp,
  markReturned,
  rejectRequest,
  revokeLocationAccess,
  roomConflicts,
} from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { fmtDateTime, fmtDuration, fmtMinutes, fmtRange, fmtTime } from '@/lib/format';
import { useProfile } from '@/lib/session';
import { cancelAction, KIND_ICON, KIND_LABEL, requestState, requestTitle } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import type { RequestRow } from '@/lib/types';

export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = useQuery({ queryKey: keys.request(id), queryFn: () => getRequest(id) });
  return (
    <Screen refreshing={request.isRefetching} onRefresh={() => void request.refetch()}>
      <Stack.Screen options={{ title: request.data ? `${KIND_LABEL[request.data.kind]} request` : 'Request' }} />
      <QueryView query={request}>
        {(r) => (r ? <RequestDetails r={r} /> : <Empty icon="file-question-outline" title="This request was not found" />)}
      </QueryView>
    </Screen>
  );
}

function useRefreshAfterChange() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: keys.requests });
    void queryClient.invalidateQueries({ queryKey: keys.items });
    void queryClient.invalidateQueries({ queryKey: keys.location });
    void queryClient.invalidateQueries({ queryKey: keys.notifications });
  };
}

function RequestDetails({ r }: { r: RequestRow }) {
  const theme = useTheme();
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const state = requestState(r);

  return (
    <>
      <View style={styles.header}>
        <Icon source={KIND_ICON[r.kind]} size={32} color={theme.colors.primary} />
        <View style={styles.flex}>
          <Text variant="titleLarge">{requestTitle(r)}</Text>
          {isOwner && r.requester ? (
            <Text variant="bodyMedium">
              From {r.requester.display_name} (@{r.requester.username})
            </Text>
          ) : null}
        </View>
      </View>
      <StatusChip label={state.label} tone={state.tone} />
      <Gap />
      {r.response ? (
        <>
          <Notice tone={r.status === 'rejected' ? 'danger' : 'info'} icon="message-text-outline">
            {`${r.status === 'rejected' ? 'Reason' : 'Message'}: ${r.response}`}
          </Notice>
          <Gap />
        </>
      ) : null}
      <KindDetails r={r} />
      {r.purpose ? <Detail icon="text" label={r.kind === 'rental' ? 'What it is for' : r.kind === 'room' ? 'Purpose' : 'Reason'} value={r.purpose} /> : null}
      <Detail
        icon="history"
        label="History"
        value={[
          `Sent ${fmtDateTime(r.created_at)}`,
          r.decided_at ? `${r.status === 'rejected' ? 'Declined' : 'Approved'} ${fmtDateTime(r.decided_at)}` : null,
          r.cancelled_at ? `Cancelled ${fmtDateTime(r.cancelled_at)}` : null,
        ]
          .filter(Boolean)
          .join('\n')}
      />
      <Divider style={styles.divider} />
      {isOwner ? <OwnerActions r={r} /> : <MemberActions r={r} />}
    </>
  );
}

function KindDetails({ r }: { r: RequestRow }) {
  if (r.kind === 'room' && r.room) {
    const room = r.room;
    return (
      <>
        <Detail icon="door" label="Room" value={room.room_name} />
        <Detail
          icon="calendar-clock"
          label="Asked for"
          value={`${fmtRange(room.starts_at, room.ends_at)} (${fmtDuration(room.starts_at, room.ends_at)})`}
        />
        {room.unlock_from && room.unlock_until ? (
          <Detail
            icon="lock-open-variant-outline"
            label="Unlocked"
            value={`${fmtRange(room.unlock_from, room.unlock_until)} (${fmtDuration(room.unlock_from, room.unlock_until)})`}
          />
        ) : null}
        <Detail
          icon="account-group-outline"
          label="Visitors"
          value={room.visitor_names ? `${room.visitor_count}: ${room.visitor_names}` : String(room.visitor_count)}
        />
        {room.items_moved.length ? (
          <Detail
            icon="dolly"
            label="Items moved"
            value={room.items_moved
              .map((i) => `${i.quantity} × ${i.name} (${i.direction === 'in' ? 'bringing in' : 'taking out'})`)
              .join('\n')}
          />
        ) : null}
      </>
    );
  }
  if (r.kind === 'location' && r.location) {
    const loc = r.location;
    return (
      <>
        <Detail icon="timer-outline" label="Asked for" value={fmtMinutes(loc.requested_minutes)} />
        {loc.access_from && loc.access_until ? (
          <Detail
            icon="eye-outline"
            label={loc.revoked_at ? 'Could see the location (stopped early)' : 'Can see the location'}
            value={fmtRange(loc.access_from, loc.access_until)}
          />
        ) : null}
      </>
    );
  }
  if (r.kind === 'rental' && r.rental) {
    const rental = r.rental;
    return (
      <>
        <Detail icon="package-variant-closed" label="Item" value={`${rental.quantity} × ${rental.item_name}`} />
        <Detail icon="calendar-arrow-right" label="Pick up" value={fmtDateTime(rental.pickup_at)} />
        <Detail icon="calendar-arrow-left" label="Return by" value={fmtDateTime(rental.return_at)} />
        <Detail icon="check-decagram-outline" label="Rental rules" value={rental.agreed_to_rules ? 'Agreed' : 'No rules to agree to'} />
        {rental.picked_up_at ? <Detail icon="hand-extended-outline" label="Picked up" value={fmtDateTime(rental.picked_up_at)} /> : null}
        {rental.returned_at ? (
          <Detail
            icon="keyboard-return"
            label="Returned"
            value={rental.return_note ? `${fmtDateTime(rental.returned_at)}\n${rental.return_note}` : fmtDateTime(rental.returned_at)}
          />
        ) : null}
      </>
    );
  }
  return null;
}

function MemberActions({ r }: { r: RequestRow }) {
  const toast = useToast();
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const label = cancelAction(r);
  const cancel = useMutation({
    mutationFn: () => cancelRequest(r.id),
    onSuccess: () => {
      toast('Cancelled');
      refresh();
    },
  });
  if (r.status === 'approved' && r.kind === 'room' && r.room?.unlock_until && Date.parse(r.room.unlock_until) > now) {
    return (
      <>
        <Notice tone="success" icon="lock-open-variant-outline">
          {`${r.room.room_name} is unlocked ${fmtRange(r.room.unlock_from ?? r.room.starts_at, r.room.unlock_until)}.`}
        </Notice>
        <Gap />
        <CancelButton label={label} busy={cancel.isPending} error={cancel.error} onPress={() => cancel.mutate()} />
      </>
    );
  }
  return <CancelButton label={label} busy={cancel.isPending} error={cancel.error} onPress={() => cancel.mutate()} />;
}

function CancelButton({ label, busy, error, onPress }: { label: string | null; busy: boolean; error: unknown; onPress: () => void }) {
  if (!label) return null;
  return (
    <>
      <FormError error={error} />
      <Button
        mode="outlined"
        icon="close-circle-outline"
        loading={busy}
        disabled={busy}
        onPress={async () => {
          if (await confirm(`${label}?`, 'The owner will see that you cancelled.', label, true)) onPress();
        }}
      >
        {label}
      </Button>
    </>
  );
}

function OwnerActions({ r }: { r: RequestRow }) {
  const toast = useToast();
  const refresh = useRefreshAfterChange();
  const [returning, setReturning] = useState(false);
  const now = useNow();

  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast(done);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      refresh();
    }
  };

  if (r.status === 'pending') return <DecisionPanel r={r} />;

  if (r.status === 'approved' && r.kind === 'rental' && r.rental && !r.rental.returned_at) {
    return (
      <Section title="Rental">
        {!r.rental.picked_up_at ? (
          <Button mode="contained" icon="hand-extended-outline" onPress={() => void act(() => markPickedUp(r.id), 'Marked as picked up')}>
            Mark as picked up
          </Button>
        ) : null}
        <Button mode={r.rental.picked_up_at ? 'contained' : 'outlined'} icon="keyboard-return" onPress={() => setReturning(true)}>
          Mark as returned
        </Button>
        <PromptDialog
          visible={returning}
          title="Mark as returned"
          label="Note (optional), e.g. its condition"
          initial=""
          confirmLabel="Returned"
          allowEmpty
          onDismiss={() => setReturning(false)}
          onSubmit={(note) => {
            setReturning(false);
            void act(() => markReturned(r.id, note), 'Marked as returned');
          }}
        />
      </Section>
    );
  }

  if (r.status === 'approved' && r.kind === 'location' && r.location?.access_until && Date.parse(r.location.access_until) > now) {
    return (
      <Button
        mode="outlined"
        icon="eye-off-outline"
        onPress={async () => {
          if (await confirm('Stop sharing now?', 'This member will no longer see your location.', 'Stop')) {
            await act(() => revokeLocationAccess(r.id), 'Stopped sharing');
          }
        }}
      >
        Stop sharing now
      </Button>
    );
  }
  return null;
}

function DecisionPanel({ r }: { r: RequestRow }) {
  const toast = useToast();
  const refresh = useRefreshAfterChange();
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState(() => new Date(r.room?.starts_at ?? Date.now()));
  const [until, setUntil] = useState(() => new Date(r.room?.ends_at ?? Date.now()));
  const [minutes, setMinutes] = useState(r.location?.requested_minutes ?? 60);
  const now = useNow();

  const roomId = r.kind === 'room' ? r.room?.room_id ?? null : null;
  const conflicts = useQuery({
    queryKey: ['requests', 'conflicts', r.id, from.toISOString(), until.toISOString()],
    queryFn: () => roomConflicts(roomId ?? '', from, until, r.id),
    enabled: Boolean(roomId) && until > from,
  });
  const rental = r.kind === 'rental' ? r.rental : null;
  const availability = useQuery({
    queryKey: keys.availability(rental?.item_id ?? '', rental?.pickup_at ?? '', rental?.return_at ?? ''),
    queryFn: () => itemAvailability(rental?.item_id ?? '', new Date(rental?.pickup_at ?? 0), new Date(rental?.return_at ?? 0)),
    enabled: Boolean(rental?.item_id),
  });

  const overlapping = conflicts.data ?? [];
  const shortage = rental && (!rental.item_id || (availability.data !== undefined && availability.data < rental.quantity));
  const needsForce = overlapping.length > 0 || Boolean(shortage);

  const approve = useMutation({
    mutationFn: async () => {
      if (r.kind === 'room') return approveRoomRequest(r.id, from, until, message, overlapping.length > 0);
      if (r.kind === 'location') return approveLocationRequest(r.id, minutes, message);
      return approveRentalRequest(r.id, message, Boolean(shortage));
    },
    onSuccess: () => {
      toast('Approved. The member has been notified.');
      refresh();
    },
  });
  const reject = useMutation({
    mutationFn: () => rejectRequest(r.id, reason),
    onSuccess: () => {
      toast('Declined. The member has been notified.');
      refresh();
    },
  });

  const onApprove = async () => {
    if (needsForce) {
      const ok = await confirm(
        'Approve anyway?',
        overlapping.length ? 'This visit overlaps other approved visits.' : 'Not enough of this item is free for those dates.',
        'Approve',
      );
      if (!ok) return;
    }
    approve.mutate();
  };

  return (
    <Section title="Your decision">
      <SegmentedButtons
        value={decision}
        onValueChange={(v) => setDecision(v as 'approve' | 'reject')}
        buttons={[
          { value: 'approve', label: 'Approve', icon: 'check' },
          { value: 'reject', label: 'Decline', icon: 'close' },
        ]}
      />
      {decision === 'approve' ? (
        <>
          {r.kind === 'room' ? (
            <>
              <Text variant="bodyMedium">The room is unlocked for this time. You can change it.</Text>
              <DateTimeField label="Unlock from" value={from} onChange={setFrom} />
              <DateTimeField label="Unlock until" value={until} onChange={setUntil} minimumDate={from} />
              {until <= from ? <Notice tone="danger">The end must be after the start.</Notice> : null}
              {overlapping.length ? (
                <Notice tone="warning" icon="alert-outline">
                  {`Overlaps: ${overlapping
                    .map((c) => `${c.requester_name} ${fmtRange(c.unlock_from, c.unlock_until)}`)
                    .join('; ')}`}
                </Notice>
              ) : null}
            </>
          ) : null}
          {r.kind === 'location' ? (
            <>
              <Text variant="bodyMedium">They can see your location for:</Text>
              <DurationPicker value={minutes} onChange={setMinutes} />
              <Text variant="bodySmall">{`Starting now, until about ${fmtTime(new Date(now + minutes * 60000))}.`}</Text>
            </>
          ) : null}
          {rental ? (
            !rental.item_id ? (
              <Notice tone="warning" icon="alert-outline">
                This item was removed from the catalog.
              </Notice>
            ) : availability.data !== undefined ? (
              <Notice tone={shortage ? 'warning' : 'success'} icon={shortage ? 'alert-outline' : 'check'}>
                {`${availability.data} free for those dates (${rental.quantity} asked).`}
              </Notice>
            ) : null
          ) : null}
          <TextInput
            mode="outlined"
            label="Message to the member (optional)"
            placeholder={r.kind === 'room' ? 'e.g. The key is in the box by the door.' : undefined}
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={2000}
          />
          <FormError error={approve.error} />
          <Button
            mode="contained"
            icon="check"
            onPress={() => void onApprove()}
            loading={approve.isPending}
            disabled={approve.isPending || (r.kind === 'room' && until <= from)}
          >
            {needsForce ? 'Approve anyway' : 'Approve'}
          </Button>
        </>
      ) : (
        <>
          <TextInput
            mode="outlined"
            label="Reason (the member sees this)"
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={2000}
          />
          <FormError error={reject.error} />
          <Button
            mode="contained"
            icon="close"
            buttonColor="#B3261E"
            onPress={() => reject.mutate()}
            loading={reject.isPending}
            disabled={reject.isPending || !reason.trim()}
          >
            Decline
          </Button>
        </>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 10 },
  divider: { marginVertical: 16 },
});
