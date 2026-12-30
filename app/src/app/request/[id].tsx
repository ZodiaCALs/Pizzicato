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
import { dayPerLine, fmtDateTime, fmtMinutes, fmtRange, fmtRangeAndLength, minutesBetween } from '@/lib/format';
import { findLink, findPhone } from '@/lib/meetings';
import { fromLists, useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { cancelAction, requestElsewhere, requestState, requestTitle } from '@/lib/status';
import type { RequestRow } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { fmtClockRange, zoneName } from '@/lib/zones';
import { t } from '@/text';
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
  Swap,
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
    <Screen title={request.data ? t.request.titles[request.data.kind] : t.request.title} shows={[request]}>
      <QueryView query={request}>
        {(r) => (r ? <RequestDetails r={r} /> : <Empty icon="help-circle-outline" title={t.request.notFound} />)}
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
            {t.request.from(r.requester.display_name, r.requester.username)}
          </Text>
        ) : !isOwner && r.meeting?.there?.name ? (
          <Text variant="subheadline" color="secondaryLabel" align="center">
            {t.request.with(r.meeting.there.name)}
          </Text>
        ) : null}
        <StatusPill label={state.label} tone={state.tone} style={styles.centered} />
      </View>
      {r.response ? (
        <Notice tone={r.status === 'rejected' ? 'danger' : 'info'} icon="chatbubble-ellipses" style={styles.notice}>
          {r.status === 'rejected' ? t.request.reasonIs(r.response) : t.request.messageIs(r.response)}
        </Notice>
      ) : null}
      <ListSection header={t.request.details}>
        <KindDetails r={r} />
        {r.purpose ? <Detail label={t.request.purposes[r.kind]} value={r.purpose} /> : null}
      </ListSection>
      {r.meeting && state.active ? <MeetingLinks r={r} isOwner={isOwner} /> : null}
      <ListSection header={t.request.history}>
        <ListRow title={t.request.sentAt} value={fmtDateTime(r.created_at)} />
        {r.decided_at ? (
          <ListRow title={r.status === 'rejected' ? t.request.declinedAt : t.request.approvedAt} value={fmtDateTime(r.decided_at)} />
        ) : null}
        {r.cancelled_at ? <ListRow title={t.request.cancelledAt} value={fmtDateTime(r.cancelled_at)} /> : null}
      </ListSection>
      {isOwner ? <OwnerActions r={r} /> : <MemberActions r={r} />}
    </>
  );
}

function KindDetails({ r }: { r: RequestRow }) {
  const texts = t.request;
  if (r.kind === 'room' && r.room) {
    const room = r.room;
    return (
      <RowGroup>
        <ListRow title={texts.kinds.room} value={room.room_name} />
        <Detail label={texts.askedFor} value={fmtRangeAndLength(room.starts_at, room.ends_at)} />
        {room.unlock_from && room.unlock_until ? (
          <Detail label={texts.unlockedFor} value={fmtRangeAndLength(room.unlock_from, room.unlock_until)} />
        ) : null}
        {room.visitor_names ? (
          <Detail label={texts.visitors} value={texts.visitorNames(room.visitor_count, room.visitor_names)} />
        ) : (
          <ListRow title={texts.visitors} value={texts.visitorNames(room.visitor_count, null)} />
        )}
        {room.items_moved.length ? (
          <Detail
            label={texts.itemsMoved}
            value={room.items_moved
              .map((i) => (i.direction === 'in' ? texts.movedIn : texts.movedOut)(texts.quantity(i.quantity, i.name)))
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
        <Detail label={there ? texts.yourTime : texts.when} value={fmtRangeAndLength(meeting.starts_at, meeting.ends_at)} />
        {there ? (
          <Detail
            label={texts.timeOf(there.name, zoneName(there.timezone))}
            value={dayPerLine(fmtClockRange(there.starts_at, there.ends_at))}
          />
        ) : null}
        {meeting.asked_for ? (
          <Detail label={there ? texts.askedForYourTime : texts.askedFor} value={fmtDateTime(meeting.asked_for)} />
        ) : null}
        {meeting.details ? <Detail label={t.meetBy[meeting.meet_by].details} value={meeting.details} /> : null}
      </RowGroup>
    );
  }
  if (r.kind === 'location' && r.location) {
    const loc = r.location;
    return (
      <RowGroup>
        <ListRow title={texts.askedFor} value={fmtMinutes(loc.requested_minutes)} />
        {loc.access_from && loc.access_until ? (
          <Detail
            label={loc.revoked_at ? texts.couldSee : texts.canSee}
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
        <ListRow title={texts.item} value={texts.quantity(rental.quantity, rental.item_name)} />
        <ListRow title={texts.pickUp} value={fmtDateTime(rental.pickup_at)} />
        <ListRow title={texts.returnBy} value={fmtDateTime(rental.return_at)} />
        <ListRow title={texts.rules} value={rental.agreed_to_rules ? texts.rulesAgreed : texts.rulesNone} />
        {rental.picked_up_at ? <ListRow title={texts.pickedUp} value={fmtDateTime(rental.picked_up_at)} /> : null}
        {rental.returned_at ? (
          rental.return_note ? (
            <Detail label={texts.returned} value={`${fmtDateTime(rental.returned_at)}\n${rental.return_note}`} />
          ) : (
            <ListRow title={texts.returned} value={fmtDateTime(rental.returned_at)} />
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
  const open = (url: string) => void Linking.openURL(url).catch(() => toast(t.request.cannotOpen));
  if (!link && !phone) return null;
  return (
    <ListSection>
      {link ? <ListRow title={t.request.openLink} icon="videocam-outline" tint onPress={() => open(link)} /> : null}
      {phone && details ? <ListRow title={t.request.call(details)} icon="call-outline" tint onPress={() => open(phone)} /> : null}
    </ListSection>
  );
}

function MemberActions({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const action = cancelAction(r, now);
  const cancel = useMutation({
    mutationFn: () => cancelRequest(r.id),
    onSuccess: () => {
      toast(t.request.cancelledDone);
      return refresh();
    },
  });
  const unlocked =
    r.status === 'approved' && r.kind === 'room' && r.room?.unlock_until && Date.parse(r.room.unlock_until) > now ? r.room : null;
  return (
    <>
      {unlocked ? (
        <Notice tone="success" icon="lock-open" style={styles.notice}>
          {t.request.isUnlocked(
            unlocked.room_name,
            fmtRange(unlocked.unlock_from ?? unlocked.starts_at, unlocked.unlock_until ?? unlocked.ends_at),
          )}
        </Notice>
      ) : null}
      {action ? (
        <>
          <ListSection>
            <ListRow
              title={action.label}
              destructive
              centered
              disabled={cancel.isPending}
              onPress={async () => {
                if (await confirm(action.question, t.cancel.text, action.label, true, t.cancel.goBack)) cancel.mutate();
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
      <ListSection header={t.decision.rental}>
        {!pickedUp ? (
          <ListRow
            title={t.decision.markPickedUp}
            icon="hand-left-outline"
            tint
            onPress={() => void act(() => markPickedUp(r.id), t.decision.markedPickedUp)}
          />
        ) : null}
        <ListRow
          title={t.decision.markReturned}
          icon="return-down-back-outline"
          tint
          onPress={async () => {
            const note = await prompt({
              title: t.decision.markReturned,
              message: t.decision.markReturnedText,
              placeholder: t.decision.note,
              confirmLabel: t.decision.returned,
              allowEmpty: true,
            });
            if (note !== null) await act(() => markReturned(r.id, note), t.decision.markedReturned);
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
          title={t.decision.stopSharing}
          destructive
          centered
          onPress={async () => {
            if (await confirm(t.decision.stopSharingQuestion, t.decision.stopSharingText, t.decision.stop)) {
              await act(() => revokeLocationAccess(r.id), t.decision.stoppedSharing);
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
      <ListRow title={t.decision.changeTime} icon="calendar-outline" tint onPress={() => setMoving(true)} />
      <ListRow
        title={t.decision.cancelMeeting}
        icon="close-circle-outline"
        destructive
        onPress={async () => {
          const reason = await prompt({
            title: t.decision.cancelMeetingQuestion,
            message: t.decision.cancelMeetingText,
            placeholder: t.decision.reason,
            confirmLabel: t.decision.cancelMeetingConfirm,
            cancelLabel: t.cancel.goBack,
          });
          if (reason === null) return;
          await attempt(() => cancelMeeting(r.id, reason), t.decision.cancelled);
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
      toast(t.decision.moved);
      await refresh();
      onDone();
    },
    onError: () => void refresh(), // perhaps something else is at that time by now
  });

  return (
    <>
      <MeetingTime r={r} from={from} minutes={minutes} onFrom={setFrom} onMinutes={setMinutes} check={check} now={now} />
      <ListSection header={t.decision.message}>
        <FieldRow
          placeholder={t.decision.messageToMember}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={2000}
        />
      </ListSection>
      <FormError error={move.error} />
      <Button
        title={overlaps ? t.decision.moveAnyway : t.decision.moveMeeting}
        icon="checkmark"
        onPress={() => move.mutate()}
        loading={move.isPending}
        disabled={!moved || from.getTime() <= now}
        style={styles.button}
      />
      <Button title={t.decision.keepTime} variant="plain" onPress={onDone} disabled={move.isPending} />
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
      toast(t.decision.approved);
      return refresh();
    },
    onError: () => void refresh(), // shows what is in the way
  });
  const reject = useMutation({
    mutationFn: () => rejectRequest(r.id, reason),
    onSuccess: () => {
      toast(t.decision.declined);
      return refresh();
    },
    onError: () => void refresh(),
  });

  const onApprove = async () => {
    if (needsForce) {
      const ok = await confirm(
        t.decision.approveAnywayQuestion,
        doubleBooked ? t.decision.meetingOverlaps : overlapping.length ? t.decision.visitOverlaps : t.decision.notEnough,
        t.decision.approve,
      );
      if (!ok) return;
    }
    approve.mutate();
  };

  return (
    <>
      <ListSection header={t.decision.title} prominent />
      <Segmented
        value={decision}
        onChange={setDecision}
        options={[
          { value: 'approve', label: t.decision.approve },
          { value: 'reject', label: t.decision.decline },
        ]}
        style={styles.segments}
      />
      <Swap id={decision}>
        {decision === 'approve' ? (
          <>
            {r.kind === 'room' ? (
              <>
                <ListSection header={t.decision.unlockRoom} footer={t.decision.unlockRoomText}>
                  <DateTimeRow label={t.decision.from} value={from} onChange={setFrom} />
                  <DateTimeRow label={t.decision.until} value={until} onChange={setUntil} minimumDate={from} />
                </ListSection>
                {until <= from ? (
                  <Notice tone="danger" style={styles.notice}>
                    {t.decision.endAfterStart}
                  </Notice>
                ) : null}
                {overlapping.length ? (
                  <Notice tone="warning" style={styles.notice}>
                    {t.decision.overlaps(
                      t.dates.list(overlapping.map((o) => t.decision.booking(o.requester_name, fmtRange(o.unlock_from, o.unlock_until)))),
                    )}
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
                header={t.decision.seeLocation}
                footer={t.decision.seeLocationText(fmtDateTime(now + minutes * 60000))}
              >
                <DurationPicker label={t.decision.seeFor} value={minutes} onChange={setMinutes} />
              </ListSection>
            ) : null}
            {rental ? (
              !rental.item_id ? (
                <Notice tone="warning" style={styles.notice}>
                  {t.decision.itemRemoved}
                </Notice>
              ) : availability.data !== undefined ? (
                <Notice tone={shortage ? 'warning' : 'success'} style={styles.notice}>
                  {t.decision.itemsFree(availability.data, rental.quantity)}
                </Notice>
              ) : null
            ) : null}
            <ListSection header={t.decision.message}>
              <FieldRow
                placeholder={r.kind === 'room' ? t.decision.roomMessageExample : t.decision.messageToMember}
                accessibilityLabel={t.decision.messageToMember}
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={2000}
              />
            </ListSection>
            <FormError error={approve.error} />
            <Button
              title={needsForce ? t.decision.approveAnyway : t.decision.approve}
              icon="checkmark"
              onPress={() => void onApprove()}
              loading={approve.isPending}
              disabled={(r.kind === 'room' && until <= from) || (r.kind === 'meeting' && from.getTime() <= now)}
              style={styles.button}
            />
          </>
        ) : (
          <>
            <ListSection header={t.decision.reason} footer={t.decision.reasonText}>
              <FieldRow
                placeholder={t.decision.reasonQuestion}
                accessibilityLabel={t.decision.reasonLabel}
                value={reason}
                onChangeText={setReason}
                multiline
                maxLength={2000}
              />
            </ListSection>
            <FormError error={reject.error} />
            <Button
              title={t.decision.decline}
              icon="close"
              destructive
              onPress={() => reject.mutate()}
              loading={reject.isPending}
              disabled={!reason.trim()}
              style={styles.button}
            />
          </>
        )}
      </Swap>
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
