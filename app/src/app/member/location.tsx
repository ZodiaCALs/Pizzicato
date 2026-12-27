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
import { t } from '@/text';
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
      toast(t.request.sent);
      void queryClient.invalidateQueries({ queryKey: keys.location });
      void queryClient.invalidateQueries({ queryKey: keys.requests });
    },
  });

  const history = (requests.data ?? []).filter((r) => r.kind === 'location').slice(0, 10);

  return (
    <Screen largeTitle={t.tabs.location} tabs headerRight={<HeaderActions />} shows={[location, requests]}>
      <QueryView query={location}>
        {(answer) => {
          const result = accessNow(answer, now);
          if (result.status === 'not_allowed') {
            return <Empty icon="location-outline" title={t.location.off} message={t.location.offText} />;
          }
          if (result.status === 'no_access') {
            if (result.pending) {
              return (
                <Notice tone="warning" icon="hourglass-outline" style={styles.notice}>
                  {t.location.waiting}
                </Notice>
              );
            }
            return (
              <>
                <ListSection header={t.location.ask} footer={t.location.askText}>
                  <DurationPicker label={t.location.forHowLong} value={minutes} onChange={setMinutes} />
                  <FieldRow placeholder={t.location.reason} value={reason} onChangeText={setReason} multiline maxLength={2000} />
                </ListSection>
                <FormError error={send.error} />
                <Button
                  title={t.request.send}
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
                  {t.location.youCanSee(fmtDateTime(result.access_until), fmtTimeLeft(result.access_until, now))}
                </Notice>
              ) : null}
              {result.location ? (
                <LocationCard location={result.location} header={t.location.ownerIsAt} />
              ) : (
                <Empty icon="help-circle-outline" title={t.location.notShared} message={t.location.notSharedText} />
              )}
            </>
          );
        }}
      </QueryView>
      {history.length ? (
        <ListSection header={t.location.yourRequests}>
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
