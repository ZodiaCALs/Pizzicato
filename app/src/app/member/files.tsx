import { FileItem, FolderItem, TransferBar, useFileOpener } from '@/components/FileList';
import { HeaderActions } from '@/components/HeaderActions';
import { keys, listSharedWithMe } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { t } from '@/text';
import { Empty, ListSection, QueryView, Screen } from '@/ui';

export default function MemberFiles() {
  const profile = useProfile();
  const shared = useScreenQuery({
    queryKey: keys.shared,
    queryFn: () => listSharedWithMe(profile.id),
    refetchInterval: 60_000, // nobody tells members when something is not shared any more
  });
  const opener = useFileOpener();
  return (
    <Screen largeTitle={t.tabs.files} tabs headerRight={<HeaderActions />} shows={[shared]}>
      <TransferBar transfer={opener.transfer} />
      <QueryView query={shared}>
        {({ folders, files }) =>
          folders.length + files.length === 0 ? (
            <Empty icon="folder-open-outline" title={t.files.nothingShared} message={t.files.nothingSharedText} />
          ) : (
            <ListSection header={t.files.sharedWithYou} footer={t.files.sharedWithYouText}>
              {folders.map((f) => (
                <FolderItem
                  key={f.id}
                  folder={f}
                  subtitle={f.expires_at ? t.files.folderSharedUntil(fmtDateTime(f.expires_at)) : undefined}
                />
              ))}
              {files.map((f) => (
                <FileItem key={f.id} file={f} expiresAt={f.expires_at} onPress={() => opener.open(f)} />
              ))}
            </ListSection>
          )
        }
      </QueryView>
    </Screen>
  );
}
