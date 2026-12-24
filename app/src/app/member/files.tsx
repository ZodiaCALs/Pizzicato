import { useQuery } from '@tanstack/react-query';

import { FileItem, FolderItem, TransferBar, useFileOpener } from '@/components/FileList';
import { HeaderActions } from '@/components/HeaderActions';
import { keys, listSharedWithMe } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useProfile } from '@/lib/session';
import { Empty, ListSection, QueryView, Screen } from '@/ui';

export default function MemberFiles() {
  const profile = useProfile();
  const shared = useQuery({ queryKey: keys.shared, queryFn: () => listSharedWithMe(profile.id) });
  const opener = useFileOpener();
  return (
    <Screen
      largeTitle="Files"
      tabs
      headerRight={<HeaderActions />}
      refreshing={shared.isRefetching}
      onRefresh={() => void shared.refetch()}
    >
      <TransferBar transfer={opener.transfer} />
      <QueryView query={shared}>
        {({ folders, files }) =>
          folders.length + files.length === 0 ? (
            <Empty
              icon="folder-open-outline"
              title="Nothing Shared Yet"
              message="Files and folders the owner shares with you appear here."
            />
          ) : (
            <ListSection header="Shared with You" footer="Tap a file to open it.">
              {folders.map((f) => (
                <FolderItem
                  key={f.id}
                  folder={f}
                  subtitle={f.expires_at ? `Shared until ${fmtDateTime(f.expires_at)}` : undefined}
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
