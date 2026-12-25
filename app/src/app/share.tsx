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

type Ends = 'never' | '1d' | '7d' | '30d' | 'date';
const ENDS: { value: Ends; label: string; minutes?: number }[] = [
  { value: 'never', label: 'No end' },
  { value: '1d', label: '1 day', minutes: 1440 },
  { value: '7d', label: '1 week', minutes: 10080 },
  { value: '30d', label: '30 days', minutes: 43200 },
  { value: 'date', label: 'On a date…' },
];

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
      const option = ENDS.find((e) => e.value === ends);
      const expiresAt = ends === 'never' ? null : ends === 'date' ? until : addMinutes(new Date(), option?.minutes ?? 0);
      return shareWith(selected, target, expiresAt);
    },
    onSuccess: (count) => {
      toast(`Shared with ${count} ${count === 1 ? 'person' : 'people'}. They have been notified.`);
      setSelected([]);
      refresh();
    },
  });

  const unshare = async (id: string, who: string) => {
    if (!(await confirm('Stop Sharing?', `${who} will no longer see it.`, 'Stop'))) return;
    await attempt(() => revokeGrant(id), 'Stopped sharing');
    refresh();
  };

  return (
    <Screen title={`Share ${params.name ?? ''}`.trim()}>
      <QueryView query={grants}>
        {(list) => (
          <ListSection
            header="Shared With"
            footer={
              params.folderId
                ? 'Sharing a folder shares everything in it, including what you add later and its subfolders.'
                : undefined
            }
          >
            {list.length ? (
              list.map((g) => {
                const who = g.user?.display_name ?? 'Member';
                const expired = g.expires_at !== null && Date.parse(g.expires_at) <= now;
                return (
                  <ListRow
                    key={g.id}
                    title={who}
                    subtitle={g.expires_at ? `${expired ? 'Ended' : 'Until'} ${fmtDateTime(g.expires_at)}` : 'No end date'}
                    icon="person"
                    iconColor={expired ? c.gray : c.teal}
                    trailing={
                      <Button
                        title="Stop"
                        variant="tinted"
                        size="small"
                        destructive
                        accessibilityLabel={`Stop sharing with ${who}`}
                        onPress={() => void unshare(g.id, who)}
                      />
                    }
                  />
                );
              })
            ) : (
              <ListRow title="Not shared with anyone." disabled />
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
            <ListSection header="Add People">
              {offered.length ? (
                <MemberRows members={offered} selected={selected} onChange={setSelected} feature="files" />
              ) : (
                <ListRow title={list.some((m) => m.role === 'member') ? 'Everyone already has it.' : 'No accounts yet.'} disabled />
              )}
            </ListSection>
          );
        }}
      </QueryView>
      <ListSection header="Access Ends">
        <PickerRow label="Ends" value={ends} onChange={setEnds} options={ENDS} />
        {ends === 'date' ? <DateTimeRow label="On" value={until} onChange={setUntil} minimumDate={new Date()} /> : null}
      </ListSection>
      <FormError error={share.error} />
      <Button
        title={selected.length > 1 ? `Share with ${selected.length} People` : 'Share'}
        accessibilityLabel="Share"
        icon="person-add-outline"
        disabled={!selected.length}
        loading={share.isPending}
        onPress={() => share.mutate()}
        style={styles.button}
      />

      {params.fileId ? (
        <QueryView query={views}>
          {(list) => (
            <ListSection header="Opened By">
              {list.length ? (
                list.map((v, i) => <ListRow key={i} title={v.name} value={fmtAgo(v.viewed_at, now)} icon="eye" iconColor={c.indigo} />)
              ) : (
                <ListRow title="Nobody has opened it yet." disabled />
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
