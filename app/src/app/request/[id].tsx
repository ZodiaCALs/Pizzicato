import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { DecisionPanel } from '@/components/request/Decision';
import { MeetingParts } from '@/components/request/Meeting';
import { TimeParts } from '@/components/request/MoreTime';
import { Detail, styles as shared, useRefreshAfterChange } from '@/components/request/shared';
import { KIND_SYMBOL, kindColor } from '@/components/symbols';
import { cancelRequest, getRequest, keys, markPickedUp, markReturned, revokeLocationAccess } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { dayPerLine, fmtDateTime, fmtMinutes, fmtRange, fmtRangeAndLength } from '@/lib/format';
import { findLink, findPhone } from '@/lib/meetings';
import { fromLists, useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { cancelAction, openChange, requestState, requestTitle } from '@/lib/status';
import type { RequestChange, RequestRow } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { clockHere, fmtClockRange, otherTime, zoneName } from '@/lib/zones';
import { t } from '@/text';
import {
  confirm,
  Empty,
  FormError,
  IconTile,
  ListRow,
  ListSection,
  Notice,
  prompt,
  QueryView,
  RowGroup,
  Screen,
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
    <Screen title={request.data ? t.request.titles[request.data.kind] : t.request.title} shows={[request]}>
      <QueryView query={request}>
        {(r) => (r ? <RequestDetails r={r} /> : <Empty icon="help-circle-outline" title={t.request.notFound} />)}
      </QueryView>
    </Screen>
  );
}

function RequestDetails({ r }: { r: RequestRow }) {
  const c = useColors();
  const { role } = useProfile();
  const isOwner = role === 'owner';
  const state = requestState(r, useNow(), role);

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
        <Notice tone={r.status === 'rejected' ? 'danger' : 'info'} icon="chatbubble-ellipses" style={shared.notice}>
          {r.status === 'rejected' ? t.request.reasonIs(r.response) : t.request.messageIs(r.response)}
        </Notice>
      ) : null}
      <ListSection header={t.request.details}>
        <KindDetails r={r} />
        {r.purpose ? <Detail label={t.request.purposes[r.kind]} value={r.purpose} /> : null}
      </ListSection>
      {r.meeting && state.active ? <MeetingLinks r={r} isOwner={isOwner} /> : null}
      {r.meeting ? <MeetingParts r={r} side={role} /> : null}
      {r.room || r.rental ? <TimeParts r={r} side={role} /> : null}
      {isOwner ? <OwnerActions r={r} /> : <MemberActions r={r} />}
      <History r={r} />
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
        {room.booked_until ? <ListRow title={texts.bookedUntil} value={fmtDateTime(room.booked_until)} /> : null}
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
    const there = meeting.there && otherTime(clockHere(meeting.starts_at), meeting.there.starts_at) ? meeting.there : null;
    // Once somebody has suggested another time, this one is only what was asked for at first.
    const isOpen = r.status === 'pending' && openChange(r) !== null;
    return (
      <RowGroup>
        <Detail
          label={isOpen ? texts.askedFor : there ? texts.yourTime : texts.when}
          value={fmtRangeAndLength(meeting.starts_at, meeting.ends_at)}
        />
        {there && !isOpen ? (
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

function History({ r }: { r: RequestRow }) {
  return (
    <ListSection header={t.request.history}>
      <ListRow title={t.request.sentAt} value={fmtDateTime(r.created_at)} />
      {r.changes.map((change) => (change.answer ? <PastChange key={change.id} r={r} change={change} answer={change.answer} /> : null))}
      {r.decided_at ? (
        <ListRow title={r.status === 'rejected' ? t.request.declinedAt : t.request.approvedAt} value={fmtDateTime(r.decided_at)} />
      ) : null}
      {r.cancelled_at ? <ListRow title={t.request.cancelledAt} value={fmtDateTime(r.cancelled_at)} /> : null}
      {r.completed_at ? <ListRow title={t.request.completedAt} value={fmtDateTime(r.completed_at)} /> : null}
    </ListSection>
  );
}

// Another time that was suggested, or more time that was asked for, and what came of it.
function PastChange({ r, change, answer }: { r: RequestRow; change: RequestChange; answer: NonNullable<RequestChange['answer']> }) {
  const { role } = useProfile();
  const isMine = change.by_owner === (role === 'owner');
  const other = (role === 'owner' ? r.requester?.display_name : r.meeting?.there?.name) ?? null;
  const what = change.starts_at
    ? fmtRange(change.starts_at, change.ends_at)
    : t.request.until(fmtDateTime(change.agreed_until ?? change.ends_at));
  return (
    <Detail
      label={
        !change.starts_at ? t.status.moreTime : isMine ? t.meetingTime.youSuggested : t.meetingTime.theySuggested(other)
      }
      value={[`${what} · ${t.meetingTime.answers[answer]}`, change.note, change.answer_note].filter(Boolean).join('\n')}
    />
  );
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
  if (!action) return null;
  return (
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
  );
}

function OwnerActions({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();

  const act = async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    void refresh();
  };

  if (r.meeting) return null; // see MeetingParts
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

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingTop: 8 },
  centered: { alignSelf: 'center' },
});
