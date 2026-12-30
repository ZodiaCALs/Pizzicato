import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RemindersSection } from '@/components/RemindersSection';
import { ChosenTime, errorToShow, TimePicker, useTimeChoice } from '@/components/TimeChoice';
import { keys, submitMeetingRequest } from '@/lib/api';
import { AppError, errorCode } from '@/lib/errors';
import { MEET_BY } from '@/lib/meetings';
import { setLeads, useLeads } from '@/lib/reminder-choices';
import type { MeetBy } from '@/lib/types';
import { t } from '@/text';
import { Button, FieldRow, FormError, ListSection, Screen, Segmented, toast } from '@/ui';

export default function MeetingRequestScreen() {
  const queryClient = useQueryClient();
  // All of this lives here and not next to the fields: those go away when there is no time of some length.
  const choice = useTimeChoice();
  const [pickedWay, setPickedWay] = useState<MeetBy | null>(null);
  const [details, setDetails] = useState<Record<MeetBy, string>>({ in_person: '', phone: '', video: '' });
  const [purpose, setPurpose] = useState('');
  const usual = useLeads();
  const [leads, setOwnLeads] = useState<number[] | null>(null);
  // People with other clocks are rarely in the same place.
  const way = pickedWay ?? (choice.difference ? 'video' : 'in_person');

  const submit = useMutation({
    mutationFn: () => {
      const { starts_at } = choice.chosen();
      if (!purpose.trim()) throw new AppError('purpose_required', t.meetings.topicRequired);
      return submitMeetingRequest({ startsAt: starts_at, minutes: choice.minutes, purpose, meetBy: way, details: details[way] });
    },
    onSuccess: (id) => {
      if (leads) setLeads(leads, id);
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      toast(t.request.sent);
    },
    onError: (e) => {
      // Somebody was faster: show what is left.
      if (errorCode(e) === 'time_not_free') void queryClient.invalidateQueries({ queryKey: keys.requests });
    },
  });

  return (
    <Screen title={t.meetings.book} modal shows={[choice.times]}>
      <TimePicker choice={choice}>
        <ListSection header={t.meetings.howToMeet}>
          <View style={styles.ways}>
            <Segmented
              value={way}
              onChange={setPickedWay}
              options={MEET_BY.map((value) => ({ value, label: t.meetBy[value].label }))}
            />
          </View>
          <FieldRow
            key={way}
            placeholder={t.meetBy[way].question}
            value={details[way]}
            onChangeText={(text) => setDetails({ ...details, [way]: text })}
            keyboardType={way === 'phone' ? 'phone-pad' : way === 'video' ? 'url' : 'default'}
            autoCapitalize={way === 'video' ? 'none' : 'sentences'}
            autoCorrect={false}
            maxLength={500}
          />
        </ListSection>

        <ListSection header={t.meetings.topic}>
          <FieldRow placeholder={t.meetings.topicQuestion} value={purpose} onChangeText={setPurpose} multiline maxLength={2000} />
        </ListSection>

        <RemindersSection
          header={t.reminders.title}
          footer={t.reminders.whenBooked}
          value={leads ?? usual}
          onChange={setOwnLeads}
        />

        <ChosenTime choice={choice} />
        <FormError error={errorToShow(choice, submit.error)} />
        <Button
          title={t.request.send}
          icon="paper-plane-outline"
          loading={submit.isPending}
          onPress={() =>
            submit.mutate(undefined, {
              // Not if the form was closed meanwhile.
              onSuccess: (id) => router.replace({ pathname: '/request/[id]', params: { id } }),
            })
          }
          style={styles.button}
        />
      </TimePicker>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ways: { padding: 12 },
  button: { marginHorizontal: 16, marginTop: 14 },
});
