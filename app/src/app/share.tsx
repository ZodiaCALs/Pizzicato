import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Chip, List, Text, useTheme } from 'react-native-paper';

import { DateTimeField } from '@/components/DateTimeField';
import { MemberPicker } from '@/components/pickers';
import { useToast } from '@/components/toast';
import { FormError, Notice, QueryView, Row, Screen, Section } from '@/components/ui';
import { keys, listAccounts, listFileViews, listGrants, revokeGrant, shareWith } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { addMinutes, fmtAgo, fmtDateTime, nextFullHour } from '@/lib/format';

type Ends = 'never' | '1d' | '7d' | '30d' | 'date';
const ENDS: { value: Ends; label: string; minutes?: number }[] = [
  { value: 'never', label: 'No end' },
  { value: '1d', label: '1 day', minutes: 1440 },
  { value: '7d', label: '1 week', minutes: 10080 },
  { value: '30d', label: '30 days', minutes: 43200 },
  { value: 'date', label: 'Until…' },
];

export default function ShareScreen() {
  const theme = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ folderId?: string; fileId?: string; name?: string }>();
  const target = params.folderId ? { folderId: params.folderId } : { fileId: params.fileId ?? '' };
  const targetId = params.folderId ?? params.fileId ?? '';
  const grants = useQuery({ queryKey: keys.grants(targetId), queryFn: () => listGrants(target) });
  const members = useQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const views = useQuery({ queryKey: keys.views(targetId), queryFn: () => listFileViews(targetId), enabled: Boolean(params.fileId) });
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
    if (!(await confirm('Stop sharing?', `${who} will no longer see it.`, 'Stop'))) return;
    try {
      await revokeGrant(id);
      toast('Stopped sharing');
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      refresh();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: `Share ${params.name ?? ''}`.trim() }} />
      {params.folderId ? (
        <Notice tone="neutral" icon="information-outline">
          Sharing a folder shares everything in it, including what you add later and its subfolders.
        </Notice>
      ) : null}
      <Section title="Shared with" style={{ marginTop: 12 }}>
        <QueryView query={grants}>
          {(list) =>
            list.length ? (
              list.map((g) => {
                const who = g.user?.display_name ?? 'Member';
                const expired = g.expires_at !== null && Date.parse(g.expires_at) <= Date.now();
                return (
                  <List.Item
                    key={g.id}
                    title={who}
                    description={g.expires_at ? `${expired ? 'Ended' : 'Until'} ${fmtDateTime(g.expires_at)}` : 'No end date'}
                    left={(props) => <List.Icon {...props} icon="account-outline" />}
                    right={() => <Button onPress={() => void unshare(g.id, who)}>Stop</Button>}
                  />
                );
              })
            ) : (
              <Text style={{ color: theme.colors.onSurfaceVariant }}>Not shared with anyone.</Text>
            )
          }
        </QueryView>
      </Section>

      <Section title="Share with more people">
        <QueryView query={members}>
          {(list) => (
            <MemberPicker
              members={list.filter((m) => m.role === 'member')}
              selected={selected}
              onChange={setSelected}
              feature="files"
            />
          )}
        </QueryView>
        <Text variant="labelLarge">Until</Text>
        <Row>
          {ENDS.map((e) => (
            <Chip key={e.value} selected={ends === e.value} showSelectedOverlay onPress={() => setEnds(e.value)}>
              {e.label}
            </Chip>
          ))}
        </Row>
        {ends === 'date' ? <DateTimeField label="Share until" value={until} onChange={setUntil} minimumDate={new Date()} /> : null}
        <FormError error={share.error} />
        <Button
          mode="contained"
          icon="share-variant-outline"
          disabled={!selected.length || share.isPending}
          loading={share.isPending}
          onPress={() => share.mutate()}
        >
          Share
        </Button>
      </Section>

      {params.fileId ? (
        <Section title="Opened by">
          <QueryView query={views}>
            {(list) =>
              list.length ? (
                list.map((v, i) => (
                  <List.Item key={i} title={v.name} description={fmtAgo(v.viewed_at)} left={(props) => <List.Icon {...props} icon="eye-outline" />} />
                ))
              ) : (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>Nobody has opened it yet.</Text>
              )
            }
          </QueryView>
        </Section>
      ) : null}
    </Screen>
  );
}
