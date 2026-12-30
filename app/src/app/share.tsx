import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { DownloadRow } from '@/components/DownloadRow';
import { MemberRows } from '@/components/pickers';
import {
  getFile,
  getFolder,
  keys,
  listAccounts,
  listDownloads,
  listGrants,
  revokeGrant,
  seenThroughFolders,
  setHidden,
  shareWith,
} from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { addMinutes, fmtDateTime, nextFullHour } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import type { FileRow, Folder } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import {
  Button,
  confirm,
  DateTimeRow,
  ErrorView,
  FormError,
  ListRow,
  ListSection,
  PickerRow,
  QueryView,
  Screen,
  SwitchRow,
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
  const downloads = useScreenQuery({
    queryKey: keys.downloads({ fileId: targetId }),
    queryFn: () => listDownloads({ fileId: targetId }),
    enabled: Boolean(params.fileId),
  });
  const info = useScreenQuery<Folder | FileRow | null>({
    queryKey: params.folderId ? keys.folderInfo(targetId) : keys.fileInfo(targetId),
    queryFn: () => (params.folderId ? getFolder(targetId) : getFile(targetId)),
  });
  const through = useScreenQuery({ queryKey: keys.throughFolders(targetId), queryFn: () => seenThroughFolders(target) });
  // Without one of these, the page would say less than there is, such as that nobody sees the file.
  const about = [info, grants, through];
  const failed = about.find((query) => query.isError && query.data === undefined);
  const isHidden = Boolean(info.data?.is_hidden);
  const around = info.data && ('parent_id' in info.data ? info.data.parent_id : info.data.folder_id);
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

  const hide = async (hidden: boolean) => {
    await attempt(() => setHidden(target, hidden));
    refresh();
  };

  const unshare = async (id: string, who: string) => {
    if (!(await confirm(t.share.stopQuestion, t.share.stopText(who), t.share.stop))) return;
    await attempt(() => revokeGrant(id), t.share.stopped);
    refresh();
  };

  // Those who have it anyway are not listed a second time.
  const isDirect = (userId: string) =>
    grants.data?.some((g) => g.user_id === userId && (g.expires_at === null || Date.parse(g.expires_at) > now)) ?? false;
  const throughFolder = (through.data ?? []).filter((s) => !isDirect(s.user_id));

  return (
    <Screen
      title={t.share.title(params.name ?? '')}
      shows={[...about, members, ...(params.fileId ? [downloads] : [])]}
    >
      {failed ? (
        <ErrorView error={failed.error} onRetry={() => about.forEach((query) => void query.refetch())} />
      ) : (
        <>
          {around ? (
            <ListSection footer={t.share.hiddenText}>
              <SwitchRow title={t.files.hidden} icon="eye-off" iconColor={c.gray} value={isHidden} onValueChange={hide} />
            </ListSection>
          ) : null}
          <QueryView query={grants}>
            {(list) => (
              <ListSection
                header={t.share.sharedWith}
                footer={params.folderId ? t.share.folderText : info.data && (isHidden || !around) ? t.share.onlyThese : undefined}
              >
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

          {throughFolder.length ? (
            <ListSection header={isHidden ? t.share.hiddenFrom : t.share.throughFolder}>
              {throughFolder.map((s) => (
                <ListRow
                  key={`${s.user_id} ${s.folder_id}`}
                  title={s.name}
                  subtitle={[t.share.folder(s.folder_name), s.expires_at ? t.share.until(fmtDateTime(s.expires_at)) : null]
                    .filter(Boolean)
                    .join(' · ')}
                  icon={isHidden ? 'eye-off' : 'folder'}
                  iconColor={isHidden ? c.gray : c.teal}
                />
              ))}
            </ListSection>
          ) : null}
        </>
      )}

      <QueryView query={members}>
        {(list) => {
          // People who still have access are listed above, not offered again.
          const offered = list.filter((m) => m.role === 'member' && !isDirect(m.id));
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
        <QueryView query={downloads}>
          {(list) => (
            <ListSection header={t.downloads.title} footer={list.length ? t.downloads.footer : undefined}>
              {list.length ? (
                list.map((download) => <DownloadRow key={download.id} download={download} of="file" />)
              ) : (
                <ListRow title={t.downloads.none} disabled />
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
