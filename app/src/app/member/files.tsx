import { useQuery } from '@tanstack/react-query';

import { FileItem, FolderItem, TransferBar, useFileOpener } from '@/components/FileList';
import { Empty, QueryView, Screen } from '@/components/ui';
import { keys, listSharedWithMe } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useProfile } from '@/lib/session';

export default function MemberFiles() {
  const profile = useProfile();
  const shared = useQuery({ queryKey: keys.shared, queryFn: () => listSharedWithMe(profile.id) });
  const opener = useFileOpener();
  return (
    <Screen refreshing={shared.isRefetching} onRefresh={() => void shared.refetch()}>
      <TransferBar transfer={opener.transfer} />
      <QueryView query={shared}>
        {({ folders, files }) =>
          folders.length + files.length === 0 ? (
            <Empty
              icon="folder-account-outline"
              title="Nothing shared with you yet"
              message="Files and folders the owner shares with you appear here."
            />
          ) : (
            <>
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
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}
