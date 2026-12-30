// What the owner decides about a new request for a room, an item or the location. For meetings, see Meeting.tsx.
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { DurationPicker } from '@/components/pickers';
import {
  approveLocationRequest,
  approveRentalRequest,
  approveRoomRequest,
  itemAvailability,
  keys,
  rejectRequest,
  roomConflicts,
} from '@/lib/api';
import { fmtDateTime, fmtRange } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import type { RequestRow } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import { Button, confirm, DateTimeRow, FieldRow, FormError, ListSection, Notice, Segmented, Swap, toast } from '@/ui';

import { styles, useRefreshAfterChange } from './shared';

export function DecisionPanel({ r }: { r: RequestRow }) {
  const refresh = useRefreshAfterChange();
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState(() => new Date(r.room?.starts_at ?? Date.now()));
  const [until, setUntil] = useState(() => new Date(r.room?.ends_at ?? Date.now()));
  const [minutes, setMinutes] = useState(r.location?.requested_minutes ?? 60);
  const now = useNow();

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
  const needsForce = overlapping.length > 0 || Boolean(shortage);

  const approve = useMutation({
    mutationFn: async () => {
      if (r.kind === 'room') return approveRoomRequest(r.id, from, until, message, overlapping.length > 0);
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
      const why = overlapping.length ? t.decision.visitOverlaps : t.decision.notEnough;
      if (!(await confirm(t.decision.approveAnywayQuestion, why, t.decision.approve))) return;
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
              disabled={r.kind === 'room' && until <= from}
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
