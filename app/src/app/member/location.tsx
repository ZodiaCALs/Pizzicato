import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, Text, TextInput } from 'react-native-paper';

import { LocationCard } from '@/components/LocationCard';
import { DurationPicker } from '@/components/pickers';
import { RequestCard } from '@/components/RequestCard';
import { useToast } from '@/components/toast';
import { Empty, FormError, Gap, Notice, QueryView, Screen, Section } from '@/components/ui';
import { getOwnerLocation, keys, listMyRequests, submitLocationRequest } from '@/lib/api';
import { fmtDateTime, fmtTimeLeft } from '@/lib/format';
import { useProfile } from '@/lib/session';

export default function MemberLocation() {
  const profile = useProfile();
  const toast = useToast();
  const queryClient = useQueryClient();
  const location = useQuery({ queryKey: keys.location, queryFn: getOwnerLocation, refetchInterval: 60_000 });
  const requests = useQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
  const [minutes, setMinutes] = useState(60);
  const [reason, setReason] = useState('');

  const send = useMutation({
    mutationFn: () => submitLocationRequest(minutes, reason),
    onSuccess: () => {
      setReason('');
      toast('Request sent. You will be notified when the owner answers.');
      void queryClient.invalidateQueries({ queryKey: keys.location });
      void queryClient.invalidateQueries({ queryKey: keys.requests });
    },
  });

  const history = (requests.data ?? []).filter((r) => r.kind === 'location').slice(0, 10);

  const refresh = () => {
    void location.refetch();
    void requests.refetch();
  };

  return (
    <Screen refreshing={location.isRefetching} onRefresh={refresh}>
      <QueryView query={location}>
        {(result) => {
          if (result.status === 'not_allowed') {
            return <Empty icon="map-marker-off-outline" title="Location is not turned on for your account" />;
          }
          if (result.status === 'no_access') {
            if (result.pending) {
              return (
                <Notice tone="warning" icon="timer-sand">
                  Your request is waiting for the owner. You will get a notification when it is answered.
                </Notice>
              );
            }
            return (
              <Section title="Ask to see the owner's location">
                <Text variant="bodyMedium">
                  The owner chooses which place to share. You can see it for the time they allow.
                </Text>
                <Text variant="labelLarge">For how long?</Text>
                <DurationPicker value={minutes} onChange={setMinutes} />
                <TextInput
                  mode="outlined"
                  label="Reason (optional)"
                  value={reason}
                  onChangeText={setReason}
                  multiline
                  maxLength={2000}
                />
                <FormError error={send.error} />
                <Button mode="contained" icon="send" loading={send.isPending} disabled={send.isPending} onPress={() => send.mutate()}>
                  Send request
                </Button>
              </Section>
            );
          }
          return (
            <>
              {result.access_until ? (
                <Notice tone="success" icon="eye-outline">
                  {`You can see this until ${fmtDateTime(result.access_until)} (${fmtTimeLeft(result.access_until)}).`}
                </Notice>
              ) : null}
              <Gap />
              {result.location ? (
                <LocationCard location={result.location} title="The owner is at" />
              ) : (
                <Empty
                  icon="map-marker-question-outline"
                  title="No location shared right now"
                  message="You have access, but the owner has not set a location. Pull down to check again."
                />
              )}
            </>
          );
        }}
      </QueryView>
      {history.length ? (
        <Section title="Your location requests" style={{ marginTop: 24 }}>
          {history.map((r) => (
            <RequestCard key={r.id} request={r} />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
