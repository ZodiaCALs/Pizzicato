import { useLocalSearchParams } from 'expo-router';

import { FolderBrowser } from '@/components/FolderBrowser';
import { getFolder, keys } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { HeaderButton } from '@/ui';

export default function FolderScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const folder = useScreenQuery({ queryKey: keys.folderInfo(id), queryFn: () => getFolder(id) });
  const title = folder.data?.name ?? name ?? 'Folder';
  return (
    <FolderBrowser
      folderId={id}
      canManage={isOwner}
      title={title}
      headerRight={
        isOwner ? (
          <HeaderButton
            icon="person-add-outline"
            accessibilityLabel="Share this folder"
            onPress={() => openScreen({ pathname: '/share', params: { folderId: id, name: title } })}
          />
        ) : undefined
      }
    />
  );
}
