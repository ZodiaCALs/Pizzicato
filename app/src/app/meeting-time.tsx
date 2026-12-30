import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { ChosenTime, errorToShow, TimePicker, useTimeChoice } from '@/components/TimeChoice';
import { getRequest, keys, suggestMeetingTime } from '@/lib/api';
import { errorCode } from '@/lib/errors';
import { fmtRange } from '@/lib/format';
import { fromLists, useScreenQuery } from '@/lib/query';
import { meetingTime } from '@/lib/status';
import type { RequestRow } from '@/lib/types';
import { t } from '@/text';
import { Button, Empty, FieldRow, FormError, ListRow, ListSection, QueryView, Screen, toast } from '@/ui';

// A member chooses another time for a meeting, which the owner then has to confirm.
export default function MeetingTimeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const request = useScreenQuery<RequestRow | null>({
    queryKey: keys.request(id),
    queryFn: () => getRequest(id),
    ...fromLists<RequestRow>(keys.requests, id),
  });
  if (request.data?.meeting) return <Suggest r={request.data} />;
  return (
    <Screen title={t.meetingTime.title} modal scroll={false}>
      <QueryView query={request}>{() => <Empty icon="help-circle-outline" title={t.request.notFound} />}</QueryView>
    </Screen>
  );
}

function Suggest({ r }: { r: RequestRow }) {
  const queryClient = useQueryClient();
  const soFar = meetingTime(r)!;
  const suggested = r.changes.flatMap((c) => (c.starts_at && !c.answer ? [{ ...c, starts_at: c.starts_at }] : []));
  const choice = useTimeChoice({ requestId: r.id, soFar: r.status === 'approved' ? [soFar, ...suggested] : [soFar] });
  const [note, setNote] = useState('');
  const owner = choice.answer?.owner_name ?? r.meeting?.there?.name ?? null;

  const send = useMutation({
    mutationFn: () => suggestMeetingTime(r.id, choice.chosen().starts_at, choice.minutes, note),
    onSuccess: () => {
      toast(t.meetingTime.sent(owner));
      void queryClient.invalidateQueries({ queryKey: keys.requests });
    },
    onError: (e) => {
      if (errorCode(e) === 'time_not_free') void queryClient.invalidateQueries({ queryKey: keys.requests });
    },
  });

  return (
    <Screen title={t.meetingTime.title} modal shows={[choice.times]}>
      <ListSection header={t.meetingTime.soFar} footer={t.meetingTime.text(owner)}>
        <ListRow title={fmtRange(soFar.starts_at, soFar.ends_at)} icon="calendar-outline" />
      </ListSection>
      <TimePicker choice={choice}>
        <ListSection header={t.meetingTime.message}>
          <FieldRow placeholder={t.meetingTime.messageField} value={note} onChangeText={setNote} multiline maxLength={2000} />
        </ListSection>
        <ChosenTime choice={choice} />
        <FormError error={errorToShow(choice, send.error)} />
        <Button
          title={t.meetingTime.send}
          icon="paper-plane-outline"
          loading={send.isPending}
          onPress={() => send.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
          style={styles.button}
        />
      </TimePicker>
    </Screen>
  );
}

const styles = StyleSheet.create({
  button: { marginHorizontal: 16, marginTop: 14 },
});
