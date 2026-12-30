// Visits and rentals that go on: members complete them before their time is over, or ask for more time, which the owner
// has to approve.
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { DurationChips } from '@/components/pickers';
import {
  answerChange,
  askForMoreTime,
  completeRequest,
  itemAvailability,
  keys,
  reopenRental,
  roomBusySlots,
  roomConflicts,
  takeBackChange,
} from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { addMinutes, fmtDateTime, fmtMinutes, fmtRange, minutesBetween, startOfDay, unbroken } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import { canComplete, endToExtend, openChange } from '@/lib/status';
import type { RequestChange, RequestRow, Side } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import {
  Button,
  confirm,
  DateTimeRow,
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

const FIVE_MINUTES = 5 * 60_000;
// How much longer, in minutes.
const STEPS = { room: [15, 30, 60, 120, 240], rental: [60, 240, 1440, 2880, 4320, 10080] };

export function TimeParts({ r, side }: { r: RequestRow; side: Side }) {
  const now = useNow();
  const change = openChange(r);
  const end = endToExtend(r, now);
  if (side === 'owner') {
    return (
      <>
        {change ? <MoreTimeDecision key={change.id} r={r} change={change} /> : null}
        <OwnerActions r={r} now={now} />
      </>
    );
  }
  const isUnlocked = r.room?.unlock_until && end !== null;
  return (
    <>
      {isUnlocked ? (
        <Notice tone="success" icon="lock-open" style={styles.notice}>
          {t.request.isUnlocked(r.room!.room_name, fmtRange(r.room!.unlock_from ?? r.room!.starts_at, r.room!.unlock_until!))}
        </Notice>
      ) : null}
      {canComplete(r, now) ? <Complete r={r} /> : null}
      {change ? <Asked change={change} /> : end ? <AskForMore key={end} r={r} end={end} /> : null}
    </>
  );
}

function Complete({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const texts = r.kind === 'room' ? t.complete.visit : t.complete.rental;
  const complete = useMutation({
    mutationFn: (note: string) => completeRequest(r.id, note),
    onSuccess: () => {
      toast(t.complete.done);
      return refresh();
    },
    onError: () => void refresh(),
  });
  return (
    <>
      <Button
        title={texts.label}
        icon="checkmark-done"
        loading={complete.isPending}
        onPress={async () => {
          const note = await prompt({
            title: texts.question,
            message: texts.text,
            placeholder: t.decision.note,
            confirmLabel: t.complete.confirm,
            allowEmpty: true,
          });
          if (note !== null) complete.mutate(note);
        }}
        style={styles.button}
      />
      <FormError error={complete.error} />
    </>
  );
}

// Something of the same room or item that is in the way of a later end.
function useInTheWay(r: RequestRow, end: string, until: Date) {
  const later = until.getTime() > Date.parse(end);
  const from = new Date(end);
  const roomId = r.room?.room_id ?? '';
  const itemId = r.rental?.item_id ?? '';
  const busy = useScreenQuery({
    queryKey: keys.busy(roomId, end, until.toISOString()),
    queryFn: () => roomBusySlots(roomId, from, until),
    enabled: Boolean(roomId) && later,
  });
  const free = useScreenQuery({
    queryKey: keys.availability(itemId, end, until.toISOString(), r.id),
    queryFn: () => itemAvailability(itemId, from, until, r.id),
    enabled: Boolean(itemId) && later,
  });
  if (r.rental) return free.data !== undefined && free.data < r.rental.quantity ? t.items.notEnough : null;
  return busy.data?.length ? t.visit.booked(t.dates.list(busy.data.map((s) => fmtRange(s.unlock_from, s.unlock_until)))) : null;
}

function AskForMore({ r, end }: { r: RequestRow; end: string }) {
  const refresh = useRefreshAfterChange();
  const [isOpen, setOpen] = useState(false);
  const steps = r.kind === 'room' ? STEPS.room : STEPS.rental;
  // An item that is overdue needs a time that is still to come, and that looks like one that somebody has chosen.
  const [start] = useState(() => Math.max(Date.parse(end), Math.ceil(Date.now() / FIVE_MINUTES) * FIVE_MINUTES));
  const [until, setUntil] = useState(() => addMinutes(start, steps[2]));
  const [note, setNote] = useState('');
  const inTheWay = useInTheWay(r, end, until);
  const isLater = until.getTime() > Math.max(Date.parse(end), useNow());

  const ask = useMutation({
    mutationFn: () => askForMoreTime(r.id, until, note),
    onSuccess: async () => {
      toast(t.request.sent);
      await refresh();
      setOpen(false);
    },
    onError: () => void refresh(),
  });

  if (!isOpen) {
    return <Button title={t.moreTime.ask} icon="time-outline" variant="tinted" onPress={() => setOpen(true)} style={styles.nextButton} />;
  }
  return (
    <>
      <ListSection header={t.moreTime.ask} footer={t.moreTime.soFar(fmtDateTime(end))}>
        <DurationChips value={minutesBetween(start, until)} onChange={(m) => setUntil(addMinutes(start, m))} options={steps} />
        <DateTimeRow label={t.moreTime.until} value={until} onChange={setUntil} minimumDate={startOfDay(new Date(start))} />
        <FieldRow placeholder={t.moreTime.reason} value={note} onChangeText={setNote} multiline maxLength={2000} />
      </ListSection>
      {!isLater ? (
        <Notice tone="danger" style={styles.notice}>
          {t.moreTime.mustBeLater}
        </Notice>
      ) : inTheWay ? (
        <Notice tone="warning" style={styles.notice}>
          {inTheWay}
        </Notice>
      ) : null}
      <FormError error={ask.error} />
      <Button
        title={t.request.send}
        icon="paper-plane-outline"
        onPress={() => ask.mutate()}
        loading={ask.isPending}
        disabled={!isLater}
        style={styles.button}
      />
      <Button title={t.kit.cancel} variant="plain" onPress={() => setOpen(false)} disabled={ask.isPending} />
    </>
  );
}

// The member waits for the owner.
function Asked({ change }: { change: RequestChange }) {
  const refresh = useRefreshAfterChange();
  const [isBusy, work] = useWork();
  return (
    <ListSection header={t.moreTime.requested} footer={t.moreTime.waiting}>
      <Detail label={t.moreTime.until} value={fmtDateTime(change.ends_at)} />
      {change.note ? <Detail label={t.meetingTime.message} value={change.note} /> : null}
      <ListRow
        title={t.moreTime.takeBack}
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
    </ListSection>
  );
}

function MoreTimeDecision({ r, change }: { r: RequestRow; change: RequestChange }) {
  const refresh = useRefreshAfterChange();
  const now = useNow();
  const [decision, setDecision] = useState<'approve' | 'decline'>('approve');
  const [until, setUntil] = useState(() => new Date(change.ends_at));
  const [message, setMessage] = useState('');
  const end = change.instead_of;
  const isLater = until.getTime() > Math.max(Date.parse(end), now);

  const roomId = r.room?.room_id ?? '';
  const others = useScreenQuery({
    queryKey: keys.conflicts(r.id, end, until.toISOString()),
    queryFn: () => roomConflicts(roomId, new Date(end), until, r.id),
    enabled: Boolean(roomId) && isLater,
  });
  const itemId = r.rental?.item_id ?? '';
  const free = useScreenQuery({
    queryKey: keys.availability(itemId, end, until.toISOString(), r.id),
    queryFn: () => itemAvailability(itemId, new Date(end), until, r.id),
    enabled: Boolean(itemId) && isLater,
  });
  const overlapping = others.data ?? [];
  const isShort = r.rental ? free.data !== undefined && free.data < r.rental.quantity : false;
  const inTheWay = overlapping.length
    ? t.decision.overlaps(
        t.dates.list(overlapping.map((o) => t.decision.booking(o.requester_name, fmtRange(o.unlock_from, o.unlock_until)))),
      )
    : isShort
      ? t.decision.itemsFree(free.data ?? 0, r.rental!.quantity)
      : null;

  const answer = useMutation({
    mutationFn: (agree: boolean) =>
      answerChange(change.id, { agree, note: message, until: agree ? until : undefined, force: inTheWay !== null }),
    onSuccess: (_, agree) => {
      toast(agree ? t.decision.approved : t.decision.declined);
      return refresh();
    },
    onError: () => void refresh(), // shows what is in the way
  });
  const approve = async () => {
    const why = overlapping.length ? t.decision.visitOverlaps : t.decision.notEnough;
    if (inTheWay && !(await confirm(t.decision.approveAnywayQuestion, why, t.decision.approve))) return;
    answer.mutate(true);
  };

  return (
    <>
      <ListSection header={t.moreTime.requested} footer={t.moreTime.soFar(fmtDateTime(end))}>
        <Detail
          label={t.moreTime.until}
          value={t.dates.withLength(
            fmtDateTime(change.ends_at),
            unbroken(t.moreTime.more(fmtMinutes(minutesBetween(end, change.ends_at)))),
          )}
        />
        {change.note ? <Detail label={t.meetingTime.message} value={change.note} /> : null}
      </ListSection>
      <ListSection header={t.decision.title} prominent />
      <Segmented
        value={decision}
        onChange={setDecision}
        options={[
          { value: 'approve', label: t.decision.approve },
          { value: 'decline', label: t.decision.decline },
        ]}
        style={styles.segments}
      />
      <Swap id={decision}>
        {decision === 'approve' ? (
          <>
            <ListSection footer={t.moreTime.untilText}>
              <DateTimeRow label={t.moreTime.until} value={until} onChange={setUntil} minimumDate={startOfDay(new Date(end))} />
            </ListSection>
            {!isLater ? (
              <Notice tone="danger" style={styles.notice}>
                {t.moreTime.mustBeLater}
              </Notice>
            ) : inTheWay ? (
              <Notice tone="warning" style={styles.notice}>
                {inTheWay}
              </Notice>
            ) : null}
          </>
        ) : null}
        <ListSection header={t.decision.message}>
          <FieldRow placeholder={t.decision.messageToMember} value={message} onChangeText={setMessage} multiline maxLength={2000} />
        </ListSection>
        <FormError error={answer.error} />
        {decision === 'approve' ? (
          <Button
            title={inTheWay ? t.decision.approveAnyway : t.decision.approve}
            icon="checkmark"
            onPress={() => void approve()}
            loading={answer.isPending}
            disabled={!isLater}
            style={styles.button}
          />
        ) : (
          <Button
            title={t.decision.decline}
            icon="close"
            destructive
            onPress={() => answer.mutate(false)}
            loading={answer.isPending}
            style={styles.button}
          />
        )}
      </Swap>
    </>
  );
}

// The owner can end a visit, and say that an item is not back although the member says so.
function OwnerActions({ r, now }: { r: RequestRow; now: number }) {
  const refresh = useRefreshAfterChange();
  const act = async (texts: { question: string; text: string; confirm: string; done: string }, work: (note: string) => Promise<unknown>) => {
    const note = await prompt({
      title: texts.question,
      message: texts.text,
      placeholder: t.decision.note,
      confirmLabel: texts.confirm,
      allowEmpty: true,
    });
    if (note === null) return;
    await attempt(() => work(note), texts.done);
    void refresh();
  };
  if (r.room && canComplete(r, now)) {
    return (
      <ListSection>
        <ListRow
          title={t.complete.end.label}
          destructive
          centered
          onPress={() => void act(t.complete.end, (note) => completeRequest(r.id, note))}
        />
      </ListSection>
    );
  }
  if (r.rental?.returned_at && r.completed_by === 'member') {
    return (
      <ListSection footer={t.complete.saidByMember}>
        <ListRow
          title={t.complete.notBack.label}
          icon="help-buoy-outline"
          tint
          onPress={() => void act(t.complete.notBack, (note) => reopenRental(r.id, note))}
        />
      </ListSection>
    );
  }
  return null;
}
