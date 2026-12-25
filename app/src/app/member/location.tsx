import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { LocationCard } from '@/components/LocationCard';
import { DurationPicker } from '@/components/pickers';
import { RequestRow } from '@/components/RequestCard';
import { getOwnerLocation, keys, listMyRequests, submitLocationRequest } from '@/lib/api';
import { fmtDateTime, fmtTimeLeft } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { accessNow } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import { Button, Empty, FieldRow, FormError, ListSection, Notice, QueryView, Screen, toast } from '@/ui';

export default function MemberLocation() {
  const profile = useProfile();
  const queryClient = useQueryClient();
  const now = useNow();
  const location = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation, refetchInterval: 60_000 });
  const requests = useScreenQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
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

  return (
    <Screen largeTitle="Location" tabs headerRight={<HeaderActions />} shows={[location, requests]}>
      <QueryView query={location}>
        {(answer) => {
          const result = accessNow(answer, now);
          if (result.status === 'not_allowed') {
            return <Empty icon="location-outline" title="Location Is Off" message="Location is not turned on for your account." />;
          }
          if (result.status === 'no_access') {
            if (result.pending) {
              return (
                <Notice tone="warning" icon="hourglass-outline" style={styles.notice}>
                  Your request is waiting for the owner. You will get a notification when it is answered.
                </Notice>
              );
            }
            return (
              <>
                <ListSection
                  header="Ask to See the Owner's Location"
                  footer="The owner chooses which place to share. You can see it for the time they allow."
                >
                  <DurationPicker label="For how long" value={minutes} onChange={setMinutes} />
                  <FieldRow placeholder="Reason (optional)" value={reason} onChangeText={setReason} multiline maxLength={2000} />
                </ListSection>
                <FormError error={send.error} />
                <Button
                  title="Send Request"
                  icon="paper-plane-outline"
                  loading={send.isPending}
                  onPress={() => send.mutate()}
                  style={styles.button}
                />
              </>
            );
          }
          return (
            <>
              {result.access_until ? (
                <Notice tone="success" icon="eye" style={styles.notice}>
                  {`You can see this until ${fmtDateTime(result.access_until)} (${fmtTimeLeft(result.access_until, now)}).`}
                </Notice>
              ) : null}
              {result.location ? (
                <LocationCard location={result.location} header="The Owner Is At" />
              ) : (
                <Empty
                  icon="help-circle-outline"
                  title="No Location Shared"
                  message="You have access, but the owner has not set a location. Pull down to check again."
                />
              )}
            </>
          );
        }}
      </QueryView>
      {history.length ? (
        <ListSection header="Your Location Requests">
          {history.map((r) => (
            <RequestRow key={r.id} request={r} />
          ))}
        </ListSection>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: { marginHorizontal: 16, marginTop: 14 },
  button: { marginHorizontal: 16, marginTop: 20 },
});
