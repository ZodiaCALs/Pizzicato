import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { MeetingTime, useMeetingCheck } from '@/components/MeetingTime';
import { DurationPicker } from '@/components/pickers';
import { KIND_SYMBOL, kindColor } from '@/components/symbols';
import {
  approveLocationRequest,
  approveMeetingRequest,
  approveRentalRequest,
  approveRoomRequest,
  cancelMeeting,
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
import { attempt } from '@/lib/attempt';
import { dayPerLine, fmtDateTime, fmtMinutes, fmtRange, fmtRangeAndLength, fmtTime, minutesBetween } from '@/lib/format';
import { findLink, findPhone, MEET_BY } from '@/lib/meetings';
import { fromLists, useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { cancelAction, KIND_LABEL, requestElsewhere, requestState, requestTitle } from '@/lib/status';
import type { RequestKind, RequestRow } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { fmtClockRange, zoneName } from '@/lib/zones';
import {
  Button,
  confirm,
  DateTimeRow,
  Empty,
  FieldRow,
  FormError,
  IconTile,
  ListRow,
  ListSection,
  RowGroup,
  Notice,
  prompt,
  QueryView,
  Screen,
  Segmented,
  StatusPill,
  Text,
  toast,
  useColors,
} from '@/ui';

export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = useScreenQuery<RequestRow | null>({
    queryKey: keys.request(id),
    queryFn: () => getRequest(id),
    ...fromLists<RequestRow>(keys.requests, id),
  });
  return (
    <Screen title={request.data ? `${KIND_LABEL[request.data.kind]} Request` : 'Request'} shows={[request]}>
      <QueryView query={request}>
        {(r) => (r ? <RequestDetails r={r} /> : <Empty icon="help-circle-outline" title="Request Not Found" />)}
      </QueryView>
    </Screen>
  );
}

// Loads again what a decision changes. A button that waits for it stays busy
// until the page shows the result.
function useRefreshAfterChange() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: keys.items });
    void queryClient.invalidateQueries({ queryKey: keys.location });
    void queryClient.invalidateQueries({ queryKey: keys.notifications });
    return queryClient.invalidateQueries({ queryKey: keys.requests });
  };
}

// A label above its value, for details that can be long.
function Detail({ label, value }: { label: string; value: string }) {
  return (
    <ListRow
      title={
        <Text variant="footnote" color="secondaryLabel">
          {label}
        </Text>
      }
      subtitle={
        <Text variant="body" selectable>
          {value}
        </Text>
      }
    />
  );
}

const PURPOSE: Record<RequestKind, string> = {
  room: 'Purpose',
  meeting: 'Topic',
  rental: 'What it is for',
  location: 'Reason',
};

function RequestDetails({ r }: { r: RequestRow }) {
  const c = useColors();
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const state = requestState(r, useNow());

  return (
    <>
      <View style={styles.header}>
        <IconTile name={KIND_SYMBOL[r.kind]} color={kindColor(c, r.kind)} size={60} />
        <Text variant="title2" align="center">
          {requestTitle(r)}
        </Text>
        {isOwner && r.requester ? (
          <Text variant="subheadline" color="secondaryLabel" align="center">
            {`From ${r.requester.display_name} (@${r.requester.username})`}
          </Text>
        ) : !isOwner && r.meeting?.there?.name ? (
          <Text variant="subheadline" color="secondaryLabel" align="center">
            {`With ${r.meeting.there.name}`}
          </Text>
        ) : null}
        <StatusPill label={state.label} tone={state.tone} style={styles.centered} />
      </View>
      {r.response ? (
        <Notice tone={r.status === 'rejected' ? 'danger' : 'info'} icon="chatbubble-ellipses" style={styles.notice}>
          {`${r.status === 'rejected' ? 'Reason' : 'Message'}: ${r.response}`}
        </Notice>
      ) : null}
      <ListSection header="Details">
        <KindDetails r={r} />
        {r.purpose ? <Detail label={PURPOSE[r.kind]} value={r.purpose} /> : null}
      </ListSection>
      {r.meeting && state.active ? <MeetingLinks r={r} isOwner={isOwner} /> : null}
      <ListSection header="History">
        <ListRow title="Sent" value={fmtDateTime(r.created_at)} />
        {r.decided_at ? (
          <ListRow title={r.status === 'rejected' ? 'Declined' : 'Approved'} value={fmtDateTime(r.decided_at)} />
        ) : null}
        {r.cancelled_at ? <ListRow title="Cancelled" value={fmtDateTime(r.cancelled_at)} /> : null}
      </ListSection>
      {isOwner ? <OwnerActions r={r} /> : <MemberActions r={r} />}
    </>
  );
}

function KindDetails({ r }: { r: RequestRow }) {
  if (r.kind === 'room' && r.room) {
    const room = r.room;
    return (
      <RowGroup>
        <ListRow title="Room" value={room.room_name} />
        <Detail label="Asked for" value={fmtRangeAndLength(room.starts_at, room.ends_at)} />
        {room.unlock_from && room.unlock_until ? (
          <Detail label="Unlocked" value={fmtRangeAndLength(room.unlock_from, room.unlock_until)} />
        ) : null}
        {room.visitor_names ? (
          <Detail label="Visitors" value={`${room.visitor_count}: ${room.visitor_names}`} />
        ) : (
          <ListRow title="Visitors" value={String(room.visitor_count)} />
        )}
        {room.items_moved.length ? (
          <Detail
            label="Items moved"
            value={room.items_moved
              .map((i) => `${i.quantity} × ${i.name} (${i.direction === 'in' ? 'bringing in' : 'taking out'})`)
              .join('\n')}
          />
        ) : null}
      </RowGroup>
    );
  }
  if (r.kind === 'meeting' && r.meeting) {
    const meeting = r.meeting;
    const there = requestElsewhere(r) ? meeting.there : null;
    return (
      <RowGroup>
        <Detail label={there ? 'Your time' : 'When'} value={fmtRangeAndLength(meeting.starts_at, meeting.ends_at)} />
        {there ? (
          <Detail
            label={`${there.name ? `${there.name}'s` : 'Their'} time (${zoneName(there.timezone)})`}
            value={dayPerLine(fmtClockRange(there.starts_at, there.ends_at))}
          />
        ) : null}
        {meeting.asked_for ? (
          <Detail label={there ? 'Asked for (your time)' : 'Asked for'} value={fmtDateTime(meeting.asked_for)} />
        ) : null}
        {meeting.details ? <Detail label={MEET_BY[meeting.meet_by].details} value={meeting.details} /> : null}
      </RowGroup>
    );
  }
  if (r.kind === 'location' && r.location) {
    const loc = r.location;
    return (
      <RowGroup>
        <ListRow title="Asked for" value={fmtMinutes(loc.requested_minutes)} />
        {loc.access_from && loc.access_until ? (
          <Detail
            label={loc.revoked_at ? 'Could see the location (stopped early)' : 'Can see the location'}
            value={dayPerLine(fmtRange(loc.access_from, loc.access_until))}
          />
        ) : null}
      </RowGroup>
    );
  }
  if (r.kind === 'rental' && r.rental) {
    const rental = r.rental;
    return (
      <RowGroup>
        <ListRow title="Item" value={`${rental.quantity} × ${rental.item_name}`} />
        <ListRow title="Pick up" value={fmtDateTime(rental.pickup_at)} />
        <ListRow title="Return by" value={fmtDateTime(rental.return_at)} />
        <ListRow title="Rental rules" value={rental.agreed_to_rules ? 'Agreed' : 'None'} />
        {rental.picked_up_at ? <ListRow title="Picked up" value={fmtDateTime(rental.picked_up_at)} /> : null}
        {rental.returned_at ? (
          rental.return_note ? (
            <Detail label="Returned" value={`${fmtDateTime(rental.returned_at)}\n${rental.return_note}`} />
          ) : (
            <ListRow title="Returned" value={fmtDateTime(rental.returned_at)} />
          )
        ) : null}
      </RowGroup>
    );
  }
  return null;
}

// Gets you into the call: by the link in the owner's message, or what the member gave.
function MeetingLinks({ r, isOwner }: { r: RequestRow; isOwner: boolean }) {
  const { meet_by, details } = r.meeting!;
  const link = findLink(r.response) ?? findLink(details);
  const phone = isOwner && meet_by === 'phone' ? findPhone(details) : null;
  const open = (url: string) => void Linking.openURL(url).catch(() => toast('No app on this phone can open this.'));
  if (!link && !phone) return null;
  return (
    <ListSection>
      {link ? <ListRow title="Open Link" icon="videocam-outline" tint onPress={() => open(link)} /> : null}
      {phone ? <ListRow title={`Call ${details}`} icon="call-outline" tint onPress={() => open(phone)} /> : null}
    </ListSection>
  );
}

function MemberActions({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const label = cancelAction(r, now);
  const cancel = useMutation({
    mutationFn: () => cancelRequest(r.id),
    onSuccess: () => {
      toast('Cancelled');
      return refresh();
    },
  });
  const unlocked =
    r.status === 'approved' && r.kind === 'room' && r.room?.unlock_until && Date.parse(r.room.unlock_until) > now ? r.room : null;
  return (
    <>
      {unlocked ? (
        <Notice tone="success" icon="lock-open" style={styles.notice}>
          {`${unlocked.room_name} is unlocked ${fmtRange(unlocked.unlock_from ?? unlocked.starts_at, unlocked.unlock_until ?? unlocked.ends_at)}.`}
        </Notice>
      ) : null}
      {label ? (
        <>
          <ListSection>
            <ListRow
              title={label}
              destructive
              centered
              disabled={cancel.isPending}
              onPress={async () => {
                if (await confirm(`${label}?`, 'The owner will see that you cancelled.', label, true, 'Go Back')) cancel.mutate();
              }}
            />
          </ListSection>
          <FormError error={cancel.error} />
        </>
      ) : null}
    </>
  );
}

function OwnerActions({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();

  const act = async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    void refresh();
  };

  if (r.status === 'pending') return <DecisionPanel r={r} />;

  if (r.status === 'approved' && r.kind === 'rental' && r.rental && !r.rental.returned_at) {
    const pickedUp = Boolean(r.rental.picked_up_at);
    return (
      <ListSection header="Rental">
        {!pickedUp ? (
          <ListRow
            title="Mark as Picked Up"
            icon="hand-left-outline"
            tint
            onPress={() => void act(() => markPickedUp(r.id), 'Marked as picked up')}
          />
        ) : null}
        <ListRow
          title="Mark as Returned"
          icon="return-down-back-outline"
          tint
          onPress={async () => {
            const note = await prompt({
              title: 'Mark as Returned',
              message: 'You can add a note, e.g. its condition.',
              placeholder: 'Note (optional)',
              confirmLabel: 'Returned',
              allowEmpty: true,
            });
            if (note !== null) await act(() => markReturned(r.id, note), 'Marked as returned');
          }}
        />
      </ListSection>
    );
  }

  if (r.status === 'approved' && r.meeting && Date.parse(r.meeting.ends_at) > now) return <MeetingActions r={r} />;

  if (r.status === 'approved' && r.kind === 'location' && r.location?.access_until && Date.parse(r.location.access_until) > now) {
    return (
      <ListSection>
        <ListRow
          title="Stop Sharing Now"
          destructive
          centered
          onPress={async () => {
            if (await confirm('Stop Sharing Now?', 'This member will no longer see your location.', 'Stop')) {
              await act(() => revokeLocationAccess(r.id), 'Stopped sharing');
            }
          }}
        />
      </ListSection>
    );
  }
  return null;
}

function MeetingActions({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const [moving, setMoving] = useState(false);
  if (moving) return <MoveMeeting r={r} onDone={() => setMoving(false)} />;
  return (
    <ListSection>
      <ListRow title="Change Time" icon="calendar-outline" tint onPress={() => setMoving(true)} />
      <ListRow
        title="Cancel Meeting"
        icon="close-circle-outline"
        destructive
        onPress={async () => {
          const reason = await prompt({
            title: 'Cancel This Meeting?',
            message: 'The member gets your reason as a notification.',
            placeholder: 'Reason',
            confirmLabel: 'Cancel It',
            cancelLabel: 'Go Back',
          });
          if (reason === null) return;
          await attempt(() => cancelMeeting(r.id, reason), 'Cancelled. The member has been notified.');
          void refresh();
        }}
      />
    </ListSection>
  );
}

function MoveMeeting({ r, onDone }: { r: RequestRow; onDone: () => void }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const { starts_at, ends_at } = r.meeting!;
  const [from, setFrom] = useState(() => new Date(starts_at));
  const [minutes, setMinutes] = useState(() => minutesBetween(starts_at, ends_at));
  const [message, setMessage] = useState('');
  const check = useMeetingCheck(r, from, minutes);
  const overlaps = Boolean(check?.overlaps.length);
  const moved = from.getTime() !== Date.parse(starts_at) || minutes !== minutesBetween(starts_at, ends_at);

  const move = useMutation({
    mutationFn: () => approveMeetingRequest(r.id, from, minutes, message, overlaps),
    onSuccess: async () => {
      toast('Moved. The member has been notified.');
      await refresh();
      onDone();
    },
    onError: () => void refresh(), // perhaps something else is at that time by now
  });

  return (
    <>
      <MeetingTime r={r} from={from} minutes={minutes} onFrom={setFrom} onMinutes={setMinutes} check={check} now={now} />
      <ListSection header="Message">
        <FieldRow
          placeholder="Message to the member (optional)"
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={2000}
        />
      </ListSection>
      <FormError error={move.error} />
      <Button
        title={overlaps ? 'Move Anyway' : 'Move Meeting'}
        icon="checkmark"
        onPress={() => move.mutate()}
        loading={move.isPending}
        disabled={!moved || from.getTime() <= now}
        style={styles.button}
      />
      <Button title="Keep the Time" variant="plain" onPress={onDone} disabled={move.isPending} />
    </>
  );
}

function DecisionPanel({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState(() => new Date(r.room?.starts_at ?? r.meeting?.starts_at ?? Date.now()));
  const [until, setUntil] = useState(() => new Date(r.room?.ends_at ?? Date.now()));
  const [minutes, setMinutes] = useState(
    r.meeting ? minutesBetween(r.meeting.starts_at, r.meeting.ends_at) : (r.location?.requested_minutes ?? 60),
  );
  const now = useNow();
  const meetingCheck = useMeetingCheck(r, from, minutes);

  const roomId = r.kind === 'room' ? (r.room?.room_id ?? null) : null;
  const conflicts = useScreenQuery({
    queryKey: keys.conflicts(r.id, from.toISOString(), until.toISOString()),
    queryFn: () => roomConflicts(roomId ?? '', from, until, r.id),
    enabled: Boolean(roomId) && until > from,
  });
  const rental = r.kind === 'rental' ? r.rental : null;
  const availability = useScreenQuery({
    queryKey: keys.availability(rental?.item_id ?? '', rental?.pickup_at ?? '', rental?.return_at ?? ''),
    queryFn: () => itemAvailability(rental?.item_id ?? '', new Date(rental?.pickup_at ?? 0), new Date(rental?.return_at ?? 0)),
    enabled: Boolean(rental?.item_id),
  });

  const overlapping = conflicts.data ?? [];
  const shortage = rental && (!rental.item_id || (availability.data !== undefined && availability.data < rental.quantity));
  const doubleBooked = Boolean(meetingCheck?.overlaps.length);
  const needsForce = overlapping.length > 0 || Boolean(shortage) || doubleBooked;

  const approve = useMutation({
    mutationFn: async () => {
      if (r.kind === 'room') return approveRoomRequest(r.id, from, until, message, overlapping.length > 0);
      if (r.kind === 'meeting') return approveMeetingRequest(r.id, from, minutes, message, doubleBooked);
      if (r.kind === 'location') return approveLocationRequest(r.id, minutes, message);
      return approveRentalRequest(r.id, message, Boolean(shortage));
    },
    onSuccess: () => {
      toast('Approved. The member has been notified.');
      return refresh();
    },
    onError: () => void refresh(), // shows what is in the way
  });
  const reject = useMutation({
    mutationFn: () => rejectRequest(r.id, reason),
    onSuccess: () => {
      toast('Declined. The member has been notified.');
      return refresh();
    },
    onError: () => void refresh(),
  });

  const onApprove = async () => {
    if (needsForce) {
      const ok = await confirm(
        'Approve Anyway?',
        doubleBooked
          ? 'This meeting overlaps other approved meetings.'
          : overlapping.length
            ? 'This visit overlaps other approved visits.'
            : 'Not enough of this item is free for those dates.',
        'Approve',
      );
      if (!ok) return;
    }
    approve.mutate();
  };

  return (
    <>
      <ListSection header="Your Decision" prominent />
      <Segmented
        value={decision}
        onChange={setDecision}
        options={[
          { value: 'approve', label: 'Approve' },
          { value: 'reject', label: 'Decline' },
        ]}
        style={styles.segments}
      />
      {decision === 'approve' ? (
        <>
          {r.kind === 'room' ? (
            <>
              <ListSection header="Unlock the Room" footer="The room is unlocked for this time. You can change it.">
                <DateTimeRow label="From" value={from} onChange={setFrom} />
                <DateTimeRow label="Until" value={until} onChange={setUntil} minimumDate={from} />
              </ListSection>
              {until <= from ? (
                <Notice tone="danger" style={styles.notice}>
                  The end must be after the start.
                </Notice>
              ) : null}
              {overlapping.length ? (
                <Notice tone="warning" style={styles.notice}>
                  {`Overlaps: ${overlapping
                    .map((o) => `${o.requester_name} ${fmtRange(o.unlock_from, o.unlock_until)}`)
                    .join('; ')}`}
                </Notice>
              ) : null}
            </>
          ) : null}
          {r.kind === 'meeting' ? (
            <MeetingTime
              r={r}
              from={from}
              minutes={minutes}
              onFrom={setFrom}
              onMinutes={setMinutes}
              check={meetingCheck}
              now={now}
            />
          ) : null}
          {r.kind === 'location' ? (
            <ListSection
              header="They Can See Your Location"
              footer={`Starting now, until about ${fmtTime(new Date(now + minutes * 60000))}.`}
            >
              <DurationPicker value={minutes} onChange={setMinutes} />
            </ListSection>
          ) : null}
          {rental ? (
            !rental.item_id ? (
              <Notice tone="warning" style={styles.notice}>
                This item was removed from the catalog.
              </Notice>
            ) : availability.data !== undefined ? (
              <Notice tone={shortage ? 'warning' : 'success'} style={styles.notice}>
                {`${availability.data} free for those dates (${rental.quantity} asked).`}
              </Notice>
            ) : null
          ) : null}
          <ListSection header="Message">
            <FieldRow
              placeholder={r.kind === 'room' ? 'e.g. The key is in the box by the door.' : 'Message to the member (optional)'}
              accessibilityLabel="Message to the member (optional)"
              value={message}
              onChangeText={setMessage}
              multiline
              maxLength={2000}
            />
          </ListSection>
          <FormError error={approve.error} />
          <Button
            title={needsForce ? 'Approve Anyway' : 'Approve'}
            icon="checkmark"
            onPress={() => void onApprove()}
            loading={approve.isPending}
            disabled={(r.kind === 'room' && until <= from) || (r.kind === 'meeting' && from.getTime() <= now)}
            style={styles.button}
          />
        </>
      ) : (
        <>
          <ListSection header="Reason" footer="The member sees this.">
            <FieldRow
              placeholder="Why is it declined?"
              accessibilityLabel="Reason (the member sees this)"
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={2000}
            />
          </ListSection>
          <FormError error={reject.error} />
          <Button
            title="Decline"
            icon="close"
            destructive
            onPress={() => reject.mutate()}
            loading={reject.isPending}
            disabled={!reason.trim()}
            style={styles.button}
          />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingTop: 8 },
  centered: { alignSelf: 'center' },
  notice: { marginHorizontal: 16, marginTop: 14 },
  segments: { marginHorizontal: 16 },
  button: { marginHorizontal: 16, marginTop: 20 },
});
