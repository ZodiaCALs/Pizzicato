import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { IconButton } from 'react-native-paper';

import { FolderBrowser } from '@/components/FolderBrowser';
import { getFolder, keys } from '@/lib/api';
import { useProfile } from '@/lib/session';

export default function FolderScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const profile = useProfile();
  const isOwner = profile.role === 'owner';
  const folder = useQuery({ queryKey: keys.folderInfo(id), queryFn: () => getFolder(id) });
  const title = folder.data?.name ?? name ?? 'Folder';
  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerRight: isOwner
            ? () => (
                <IconButton
                  icon="account-multiple-plus-outline"
                  accessibilityLabel="Share this folder"
                  onPress={() => router.push({ pathname: '/share', params: { folderId: id, name: title } })}
                />
              )
            : undefined,
        }}
      />
      <FolderBrowser folderId={id} canManage={isOwner} />
    </>
  );
}
