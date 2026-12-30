// What the two people of a meeting do about it: agree on a time, move it, or call it off. A time only counts once the
// other one has confirmed it.
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { MeetingTime, useMeetingCheck } from '@/components/MeetingTime';
import { RemindersSection } from '@/components/RemindersSection';
import {
  answerChange,
  approveMeetingRequest,
  cancelMeeting,
  rejectRequest,
  suggestMeetingTime,
  takeBackChange,
} from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { addToCalendar } from '@/lib/calendar';
import { dayPerLine, fmtDateTime, fmtRange, fmtRangeAndLength, minutesBetween } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { setLeads, useLeads } from '@/lib/reminder-choices';
import { meetingTime, openChange } from '@/lib/status';
import type { RequestChange, RequestRow, Side } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { clockHere, fmtClockRange, otherTime, zoneName } from '@/lib/zones';
import { t } from '@/text';
import {
  Button,
  confirm,
  FieldRow,
  FormError,
  ListRow,
  ListSection,
  Notice,
  prompt,
  Segmented,
  Swap,
  toast,
} from '@/ui';

import { Detail, styles, useRefreshAfterChange, useWork } from './shared';

const nameOfOther = (r: RequestRow, side: Side) =>
  (side === 'owner' ? r.requester?.display_name : r.meeting?.there?.name) ?? null;

export function MeetingParts({ r, side }: { r: RequestRow; side: Side }) {
  const now = useNow();
  const change = openChange(r);
  if (r.status === 'rejected' || r.status === 'cancelled') return null;
  if (r.status === 'approved' && Date.parse(r.meeting!.ends_at) <= now) return null;
  return (
    <>
      {change ? <SuggestedTime r={r} change={change} side={side} /> : null}
      {r.waits_for === side ? (
        side === 'owner' ? <OwnerDecision key={change?.id ?? 'first'} r={r} change={change} /> : <MemberAnswer r={r} change={change!} />
      ) : side === 'owner' ? (
        <OwnerActions r={r} />
      ) : (
        <ListSection>
          <ListRow
            title={change ? t.meetingTime.suggestAnother : t.decision.changeTime}
            icon="calendar-outline"
            tint
            onPress={() => openScreen({ pathname: '/meeting-time', params: { id: r.id } })}
          />
        </ListSection>
      )}
      {r.status === 'approved' && Date.parse(r.meeting!.starts_at) > now ? <BeforeIt r={r} side={side} /> : null}
    </>
  );
}

// The time that is not agreed on yet, on both clocks.
function SuggestedTime({ r, change, side }: { r: RequestRow; change: RequestChange; side: Side }) {
  const refresh = useRefreshAfterChange();
  const [isBusy, work] = useWork();
  const name = nameOfOther(r, side);
  const isMine = change.by_owner === (side === 'owner');
  const from = change.starts_at!;
  const there = change.there && otherTime(clockHere(from), change.there.starts_at) ? change.there : null;
  const waiting = r.status === 'pending' ? t.meetingTime.waiting(name) : t.meetingTime.waitingToMove(name, fmtDateTime(r.meeting!.starts_at));
  return (
    <ListSection
      header={isMine ? t.meetingTime.yourSuggestion : t.meetingTime.suggestionOf(name)}
      footer={isMine ? waiting : undefined}
    >
      <Detail label={there ? t.request.yourTime : t.request.when} value={fmtRangeAndLength(from, change.ends_at)} />
      {there ? (
        <Detail
          label={t.request.timeOf(there.name, zoneName(there.timezone))}
          value={dayPerLine(fmtClockRange(there.starts_at, there.ends_at))}
        />
      ) : null}
      <Detail label={t.meetingTime.insteadOf} value={fmtDateTime(change.instead_of)} />
      {change.note ? <Detail label={t.meetingTime.message} value={change.note} /> : null}
      {isMine ? (
        <ListRow
          title={t.meetingTime.takeBack}
          icon="arrow-undo-outline"
          tint
          disabled={isBusy}
          onPress={() =>
            work(async () => {
              await attempt(() => takeBackChange(change.id), t.meetingTime.tookBack);
              await refresh();
            })
          }
        />
      ) : null}
    </ListSection>
  );
}

// The owner has suggested another time.
function MemberAnswer({ r, change }: { r: RequestRow; change: RequestChange }) {
  const refresh = useRefreshAfterChange();
  const hasPassed = Date.parse(change.starts_at!) <= useNow();
  const agree = useMutation({
    mutationFn: () => answerChange(change.id, { agree: true }),
    onSuccess: () => {
      toast(t.meetingTime.confirmed);
      return refresh();
    },
    onError: () => void refresh(), // perhaps somebody else has got this time
  });
  return (
    <>
      {hasPassed ? (
        <Notice tone="danger" style={styles.notice}>
          {t.decision.timePassed}
        </Notice>
      ) : null}
      <FormError error={agree.error} />
      <Button
        title={t.meetingTime.confirm}
        icon="checkmark"
        onPress={() => agree.mutate()}
        loading={agree.isPending}
        disabled={hasPassed}
        style={styles.button}
      />
      <Button
        title={t.meetingTime.suggestAnother}
        icon="calendar-outline"
        variant="tinted"
        onPress={() => openScreen({ pathname: '/meeting-time', params: { id: r.id } })}
        disabled={agree.isPending}
        style={styles.nextButton}
      />
      {r.status === 'approved' ? (
        <Button
          title={t.meetingTime.keep}
          variant="plain"
          disabled={agree.isPending}
          onPress={async () => {
            const note = await prompt({
              title: t.meetingTime.keepQuestion,
              message: t.meetingTime.keepText(fmtDateTime(r.meeting!.starts_at)),
              placeholder: t.meetingTime.messageField,
              confirmLabel: t.meetingTime.keepConfirm,
              allowEmpty: true,
            });
            if (note === null) return;
            await attempt(() => answerChange(change.id, { agree: false, note }), t.meetingTime.kept);
            void refresh();
          }}
        />
      ) : null}
    </>
  );
}

type Decision = 'approve' | 'other' | 'decline';

// A new request, or another time that the member has suggested.
function OwnerDecision({ r, change }: { r: RequestRow; change: RequestChange | null }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const [decision, setDecision] = useState<Decision>('approve');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const draft = useDraft(r); // here, so that it is still there after a look at the other two
  const { starts_at, ends_at } = change?.starts_at ? { starts_at: change.starts_at, ends_at: change.ends_at } : meetingTime(r)!;
  const from = new Date(starts_at);
  const check = useMeetingCheck(r, from, minutesBetween(starts_at, ends_at));
  const overlaps = Boolean(check?.overlaps.length);
  const hasPassed = from.getTime() <= now;
  const isBooked = r.status === 'approved';

  const approve = useMutation({
    mutationFn: () =>
      change
        ? answerChange(change.id, { agree: true, note: message, force: overlaps })
        : approveMeetingRequest(r.id, message, overlaps),
    onSuccess: () => {
      toast(t.decision.approved);
      return refresh();
    },
    onError: () => void refresh(), // shows what is in the way
  });
  const decline = useMutation({
    mutationFn: () => (isBooked ? answerChange(change!.id, { agree: false, note: reason }) : rejectRequest(r.id, reason)),
    onSuccess: () => {
      toast(isBooked ? t.meetingTime.kept : t.decision.declined);
      return refresh();
    },
    onError: () => void refresh(),
  });

  const onApprove = async () => {
    if (overlaps && !(await confirm(t.decision.approveAnywayQuestion, t.decision.meetingOverlaps, t.decision.approve))) return;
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
          { value: 'other', label: t.decision.otherTime },
          { value: 'decline', label: t.decision.decline },
        ]}
        style={styles.segments}
      />
      <Swap id={decision}>
        {decision === 'approve' ? (
          <>
            {hasPassed ? (
              <Notice tone="danger" style={styles.notice}>
                {t.decision.timePassed}
              </Notice>
            ) : overlaps ? (
              <Notice tone="warning" style={styles.notice}>
                {t.decision.overlaps(
                  t.dates.list(check!.overlaps.map((o) => t.decision.booking(o.name, fmtRange(o.starts_at, o.ends_at)))),
                )}
              </Notice>
            ) : null}
            <ListSection header={t.decision.message}>
              <FieldRow
                placeholder={t.decision.messageToMember}
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={2000}
              />
            </ListSection>
            <FormError error={approve.error} />
            <Button
              title={overlaps ? t.decision.approveAnyway : t.decision.approve}
              icon="checkmark"
              onPress={() => void onApprove()}
              loading={approve.isPending}
              disabled={hasPassed}
              style={styles.button}
            />
          </>
        ) : decision === 'other' ? (
          <SuggestForm r={r} draft={draft} />
        ) : (
          <>
            <ListSection
              header={isBooked ? t.meetingTime.message : t.decision.reason}
              footer={isBooked ? t.meetingTime.keepText(fmtDateTime(r.meeting!.starts_at)) : t.decision.reasonText}
            >
              <FieldRow
                placeholder={isBooked ? t.meetingTime.messageField : t.decision.reasonQuestion}
                accessibilityLabel={isBooked ? t.meetingTime.messageField : t.decision.reasonLabel}
                value={reason}
                onChangeText={setReason}
                multiline
                maxLength={2000}
              />
            </ListSection>
            <FormError error={decline.error} />
            <Button
              title={isBooked ? t.meetingTime.keepConfirm : t.decision.decline}
              icon="close"
              destructive
              onPress={() => decline.mutate()}
              loading={decline.isPending}
              disabled={!isBooked && !reason.trim()}
              style={styles.button}
            />
          </>
        )}
      </Swap>
    </>
  );
}

// Another time that the owner has not sent yet. It begins with the one so far.
function useDraft(r: RequestRow) {
  const { starts_at, ends_at } = meetingTime(r)!;
  const [from, setFrom] = useState(() => new Date(starts_at));
  const [minutes, setMinutes] = useState(() => minutesBetween(starts_at, ends_at));
  const [message, setMessage] = useState('');
  return { from, setFrom, minutes, setMinutes, message, setMessage };
}

// The owner can suggest any time, also outside of the meeting hours.
function SuggestForm({ r, draft, onDone }: { r: RequestRow; draft: ReturnType<typeof useDraft>; onDone?: () => void }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const name = nameOfOther(r, 'owner');
  const { from, setFrom, minutes, setMinutes, message, setMessage } = draft;
  const { starts_at, ends_at } = meetingTime(r)!;
  const check = useMeetingCheck(r, from, minutes);
  const overlaps = Boolean(check?.overlaps.length);
  const isOther = from.getTime() !== Date.parse(starts_at) || minutes !== minutesBetween(starts_at, ends_at);

  const send = useMutation({
    mutationFn: () => suggestMeetingTime(r.id, from.toISOString(), minutes, message, overlaps),
    onSuccess: async () => {
      toast(t.meetingTime.sent(name));
      await refresh();
      onDone?.();
    },
    onError: () => void refresh(), // perhaps something else is at that time by now
  });

  return (
    <>
      <MeetingTime r={r} from={from} minutes={minutes} onFrom={setFrom} onMinutes={setMinutes} check={check} now={now} />
      <ListSection header={t.decision.message} footer={t.meetingTime.text(name)}>
        <FieldRow
          placeholder={t.decision.messageToMember}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={2000}
        />
      </ListSection>
      <FormError error={send.error} />
      <Button
        title={overlaps ? t.meetingTime.sendAnyway : t.meetingTime.send}
        icon="paper-plane-outline"
        onPress={() => send.mutate()}
        loading={send.isPending}
        disabled={!isOther || from.getTime() <= now}
        style={styles.button}
      />
      {onDone ? <Button title={t.kit.cancel} variant="plain" onPress={onDone} disabled={send.isPending} /> : null}
    </>
  );
}

function ChangeForm({ r, onDone }: { r: RequestRow; onDone: () => void }) {
  return <SuggestForm r={r} draft={useDraft(r)} onDone={onDone} />;
}

// While nobody waits for the owner: a booked meeting, or a time that the member has to confirm.
function OwnerActions({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const [changing, setChanging] = useState(false);
  if (changing) return <ChangeForm r={r} onDone={() => setChanging(false)} />;
  const isBooked = r.status === 'approved';
  const end = async () => {
    const reason = await prompt({
      title: isBooked ? t.decision.cancelMeetingQuestion : t.decision.declineQuestion,
      message: t.decision.cancelMeetingText,
      placeholder: t.decision.reason,
      confirmLabel: isBooked ? t.decision.cancelMeetingConfirm : t.decision.decline,
      cancelLabel: t.cancel.goBack,
    });
    if (reason === null) return;
    await attempt(
      () => (isBooked ? cancelMeeting(r.id, reason) : rejectRequest(r.id, reason)),
      isBooked ? t.decision.cancelled : t.decision.declined,
    );
    void refresh();
  };
  return (
    <ListSection>
      <ListRow
        title={openChange(r) ? t.meetingTime.suggestAnother : t.decision.changeTime}
        icon="calendar-outline"
        tint
        onPress={() => setChanging(true)}
      />
      <ListRow
        title={isBooked ? t.decision.cancelMeeting : t.decision.declineRequest}
        icon="close-circle-outline"
        destructive
        onPress={() => void end()}
      />
    </ListSection>
  );
}

// So that nobody forgets a booked meeting.
function BeforeIt({ r, side }: { r: RequestRow; side: Side }) {
  const leads = useLeads(r.id);
  const [isBusy, work] = useWork();
  const minutesLeft = (Date.parse(r.meeting!.starts_at) - useNow()) / 60_000;
  return (
    <>
      <RemindersSection
        header={t.reminders.title}
        footer={t.reminders.text}
        value={leads}
        onChange={(next) => setLeads(next, r.id)}
        minutesLeft={minutesLeft}
      />
      {addToCalendar ? (
        <ListSection footer={t.calendar.text}>
          <ListRow
            title={t.calendar.add}
            icon="calendar-number-outline"
            tint
            disabled={isBusy}
            onPress={() =>
              work(async () => {
                const opened = await addToCalendar?.(r, nameOfOther(r, side));
                if (!opened) toast(t.calendar.none);
              })
            }
          />
        </ListSection>
      ) : null}
    </>
  );
}
