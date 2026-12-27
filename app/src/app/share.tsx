import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { MemberRows } from '@/components/pickers';
import { keys, listAccounts, listFileViews, listGrants, revokeGrant, shareWith } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { addMinutes, fmtAgo, fmtDateTime, nextFullHour } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import {
  Button,
  confirm,
  DateTimeRow,
  FormError,
  ListRow,
  ListSection,
  PickerRow,
  QueryView,
  Screen,
  toast,
  useColors,
} from '@/ui';

const LENGTHS = { oneDay: 1440, oneWeek: 10080, thirtyDays: 43200 };
type Ends = 'never' | keyof typeof LENGTHS | 'onDate';
const ENDS: Ends[] = ['never', 'oneDay', 'oneWeek', 'thirtyDays', 'onDate'];

export default function ShareScreen() {
  const c = useColors();
  const now = useNow();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ folderId?: string; fileId?: string; name?: string }>();
  const target = params.folderId ? { folderId: params.folderId } : { fileId: params.fileId ?? '' };
  const targetId = params.folderId ?? params.fileId ?? '';
  const grants = useScreenQuery({ queryKey: keys.grants(targetId), queryFn: () => listGrants(target) });
  const members = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const views = useScreenQuery({ queryKey: keys.views(targetId), queryFn: () => listFileViews(targetId), enabled: Boolean(params.fileId) });
  const [selected, setSelected] = useState<string[]>([]);
  const [ends, setEnds] = useState<Ends>('never');
  const [until, setUntil] = useState(() => addMinutes(nextFullHour(), 7 * 1440));

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.grants(targetId) });
    void queryClient.invalidateQueries({ queryKey: keys.files });
  };

  const share = useMutation({
    mutationFn: () => {
      const expiresAt = ends === 'never' ? null : ends === 'onDate' ? until : addMinutes(new Date(), LENGTHS[ends]);
      return shareWith(selected, target, expiresAt);
    },
    onSuccess: (count) => {
      toast(t.share.shared(count));
      setSelected([]);
      refresh();
    },
  });

  const unshare = async (id: string, who: string) => {
    if (!(await confirm(t.share.stopQuestion, t.share.stopText(who), t.share.stop))) return;
    await attempt(() => revokeGrant(id), t.share.stopped);
    refresh();
  };

  return (
    <Screen title={t.share.title(params.name ?? '')}>
      <QueryView query={grants}>
        {(list) => (
          <ListSection header={t.share.sharedWith} footer={params.folderId ? t.share.folderText : undefined}>
            {list.length ? (
              list.map((g) => {
                const who = g.user?.display_name ?? t.share.member;
                const expired = g.expires_at !== null && Date.parse(g.expires_at) <= now;
                const { ended, until: untilTime, noEndDate } = t.share;
                return (
                  <ListRow
                    key={g.id}
                    title={who}
                    subtitle={g.expires_at ? (expired ? ended : untilTime)(fmtDateTime(g.expires_at)) : noEndDate}
                    icon="person"
                    iconColor={expired ? c.gray : c.teal}
                    trailing={
                      <Button
                        title={t.share.stop}
                        variant="tinted"
                        size="small"
                        destructive
                        accessibilityLabel={t.share.stopWith(who)}
                        onPress={() => void unshare(g.id, who)}
                      />
                    }
                  />
                );
              })
            ) : (
              <ListRow title={t.share.notShared} disabled />
            )}
          </ListSection>
        )}
      </QueryView>

      <QueryView query={members}>
        {(list) => {
          // People who still have access are listed above, not offered again.
          const current = new Set(
            (grants.data ?? []).filter((g) => g.expires_at === null || Date.parse(g.expires_at) > now).map((g) => g.user_id),
          );
          const offered = list.filter((m) => m.role === 'member' && !current.has(m.id));
          return (
            <ListSection header={t.share.addPeople}>
              {offered.length ? (
                <MemberRows members={offered} selected={selected} onChange={setSelected} feature="files" />
              ) : (
                <ListRow title={list.some((m) => m.role === 'member') ? t.share.everyoneHasIt : t.share.noAccounts} disabled />
              )}
            </ListSection>
          );
        }}
      </QueryView>
      <ListSection header={t.share.accessEnds}>
        <PickerRow
          label={t.share.ends}
          value={ends}
          onChange={setEnds}
          options={ENDS.map((value) => ({ value, label: t.share[value] }))}
        />
        {ends === 'onDate' ? <DateTimeRow label={t.share.on} value={until} onChange={setUntil} minimumDate={new Date()} /> : null}
      </ListSection>
      <FormError error={share.error} />
      <Button
        title={selected.length > 1 ? t.share.shareWith(selected.length) : t.share.share}
        accessibilityLabel={t.share.share}
        icon="person-add-outline"
        disabled={!selected.length}
        loading={share.isPending}
        onPress={() => share.mutate()}
        style={styles.button}
      />

      {params.fileId ? (
        <QueryView query={views}>
          {(list) => (
            <ListSection header={t.share.openedBy}>
              {list.length ? (
                list.map((v, i) => <ListRow key={i} title={v.name} value={fmtAgo(v.viewed_at, now)} icon="eye" iconColor={c.indigo} />)
              ) : (
                <ListRow title={t.share.nobodyOpened} disabled />
              )}
            </ListSection>
          )}
        </QueryView>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  button: { marginHorizontal: 16, marginTop: 20 },
});
