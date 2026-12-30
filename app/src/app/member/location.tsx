import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { LocationCard } from '@/components/LocationCard';
import { DurationPicker } from '@/components/pickers';
import { RequestRow } from '@/components/RequestCard';
import { SavedPlaces } from '@/components/SavedPlaces';
import {
  declineLocationAsk,
  getMyPlace,
  getOwnerLocation,
  keys,
  listLocationAsks,
  listMyRequests,
  listSavedPlaces,
  stopMyPlace,
  submitLocationRequest,
} from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { fmtDateTime, fmtTimeLeft, unbroken } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { accessNow } from '@/lib/status';
import { useNow } from '@/lib/use-now';
import { useSide } from '@/lib/use-side';
import { t } from '@/text';
import {
  Appear,
  Button,
  confirm,
  Empty,
  FieldRow,
  FormError,
  ListRow,
  ListSection,
  Notice,
  prompt,
  QueryView,
  Screen,
  Segmented,
  Swap,
  toast,
  useColors,
} from '@/ui';

// Location goes both ways: where the owner is, for as long as the owner allows it, and the place that the member shares.
export default function MemberLocation() {
  const profile = useProfile();
  const owner = profile.owner_name ?? null;
  const [side, setSide] = useSide<'owner' | 'mine'>('owner');
  const location = useScreenQuery({ queryKey: keys.location, queryFn: getOwnerLocation, refetchInterval: 60_000 });
  const requests = useScreenQuery({ queryKey: keys.myRequests, queryFn: () => listMyRequests(profile.id) });
  const mine = useScreenQuery({ queryKey: keys.myPlace, queryFn: () => getMyPlace(profile.id) });
  const asks = useScreenQuery({ queryKey: keys.locationAsks, queryFn: listLocationAsks, refetchInterval: 60_000 });
  const places = useScreenQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  const isOff = !profile.features.includes('location');

  // While the form covers the page, the page turns to the half where the shared place will be.
  const share = () => {
    openScreen('/send-location');
    setTimeout(() => setSide('mine'), 600);
  };

  return (
    <Screen
      largeTitle={t.tabs.location}
      tabs
      headerRight={<HeaderActions />}
      shows={side === 'owner' ? [location, requests] : [mine, asks, places]}
    >
      {isOff ? (
        <Empty icon="location-outline" title={t.location.off} message={t.location.offText} />
      ) : (
        <>
          <Segmented
            value={side}
            onChange={setSide}
            options={[
              { value: 'owner', label: owner ?? t.settings.owner },
              { value: 'mine', label: t.location.mine },
            ]}
            style={styles.sides}
          />
          {asks.data?.length ? (
            <Asked owner={owner} message={asks.data[0].message} sharesUntil={mine.data?.access_until} onShare={share} />
          ) : null}
          <Swap id={side}>
            {side === 'owner' ? (
              <OwnerPlace location={location} requests={requests} />
            ) : (
              <MyPlace mine={mine} places={places} owner={owner} />
            )}
          </Swap>
        </>
      )}
    </Screen>
  );
}

type Query<T extends (...args: never[]) => Promise<unknown>> = ReturnType<typeof useScreenQuery<Awaited<ReturnType<T>>>>;

function OwnerPlace({ location, requests }: { location: Query<typeof getOwnerLocation>; requests: Query<typeof listMyRequests> }) {
  const queryClient = useQueryClient();
  const now = useNow();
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
    <>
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
                  {t.location.youCanSee(fmtDateTime(result.access_until), unbroken(fmtTimeLeft(result.access_until, now)))}
                </Notice>
              ) : null}
              {result.location ? (
                <LocationCard
                  location={result.location}
                  header={t.location.ownerIsAt}
                  onMap={() => openScreen({ pathname: '/place', params: { who: 'owner' } })}
                />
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
    </>
  );
}

// The owner has asked where the member is.
function Asked({
  owner,
  message,
  sharesUntil,
  onShare,
}: {
  owner: string | null;
  message: string | null;
  sharesUntil: string | undefined;
  onShare: () => void;
}) {
  const c = useColors();
  const queryClient = useQueryClient();
  const decline = async () => {
    // Saying no also ends a place that is shared from before.
    const isSharing = sharesUntil !== undefined && Date.parse(sharesUntil) > Date.now();
    const reason = await prompt({
      title: t.location.declineQuestion,
      message: isSharing ? `${t.location.stopMineText(owner)}\n${t.location.declineText}` : t.location.declineText,
      placeholder: t.location.reason,
      confirmLabel: t.location.declineConfirm,
      allowEmpty: true,
    });
    if (reason === null) return;
    await attempt(() => declineLocationAsk(reason), t.location.declined);
    void queryClient.invalidateQueries({ queryKey: keys.location });
  };
  return (
    <Appear>
      <ListSection header={t.location.asksYou(owner)}>
        <ListRow title={message ?? t.location.asksYouText} titleLines={12} icon="help" iconColor={c.orange} />
        <ListRow title={t.location.sendMine} icon="paper-plane-outline" tint onPress={onShare} />
        <ListRow title={t.location.decline} icon="close-circle-outline" destructive onPress={() => void decline()} />
      </ListSection>
    </Appear>
  );
}

function MyPlace({
  mine,
  places,
  owner,
}: {
  mine: Query<typeof getMyPlace>;
  places: Query<typeof listSavedPlaces>;
  owner: string | null;
}) {
  const c = useColors();
  const queryClient = useQueryClient();
  const now = useNow();
  const current = mine.data && Date.parse(mine.data.access_until) > now ? mine.data : null;

  const stop = async () => {
    if (!(await confirm(t.location.stopQuestion, t.location.stopMineText(owner), t.location.stop))) return;
    await attempt(stopMyPlace, t.location.stopped);
    void queryClient.invalidateQueries({ queryKey: keys.location });
  };

  return (
    <>
      <QueryView query={mine}>
        {() =>
          current ? (
            <LocationCard
              location={current}
              header={t.location.sharing}
              footer={t.location.canSeeUntil(owner, fmtDateTime(current.access_until), unbroken(fmtTimeLeft(current.access_until, now)))}
              onMap={() => openScreen({ pathname: '/place', params: { who: 'mine' } })}
            >
              <ListRow title={t.location.stopMine} icon="close-circle-outline" destructive onPress={() => void stop()} />
            </LocationCard>
          ) : (
            <ListSection header={t.location.sharing} footer={t.location.notSharingMineText(owner)}>
              <ListRow title={t.location.none} icon="location-outline" iconColor={c.gray} disabled />
            </ListSection>
          )
        }
      </QueryView>
      <ListSection>
        <ListRow
          title={current ? t.location.sendAnother : t.location.sendMine}
          icon="paper-plane-outline"
          tint
          onPress={() => openScreen('/send-location')}
        />
      </ListSection>
      <QueryView query={places}>
        {(list) => (
          <SavedPlaces
            places={list}
            text={t.location.savedPlacesMineText}
            onPress={(p) => openScreen({ pathname: '/send-location', params: { place: p.id } })}
          />
        )}
      </QueryView>
    </>
  );
}

const styles = StyleSheet.create({
  sides: { marginHorizontal: 16, marginTop: 10 },
  notice: { marginHorizontal: 16, marginTop: 14 },
  button: { marginHorizontal: 16, marginTop: 20 },
});
