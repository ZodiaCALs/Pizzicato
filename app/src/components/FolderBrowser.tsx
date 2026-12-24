import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';

import {
  createFolder,
  deleteFile,
  deleteFolder,
  keys,
  listFolder,
  renameFile,
  renameFolder,
  storageUsage,
} from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { pickFile, uploadFile } from '@/lib/files';
import { fmtBytes } from '@/lib/format';
import type { FileRow, Folder } from '@/lib/types';
import {
  confirm,
  Empty,
  HeaderButton,
  ListSection,
  prompt,
  QueryView,
  Screen,
  showActions,
  toast,
  type SheetAction,
} from '@/ui';

import { FileItem, FolderItem, TransferBar, useFileOpener, type Transfer } from './FileList';

export function FolderBrowser({
  folderId,
  canManage,
  title,
  largeTitle,
  tabs,
  headerRight,
}: {
  folderId: string | null;
  canManage: boolean;
  title?: string;
  largeTitle?: string;
  tabs?: boolean;
  headerRight?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const listing = useQuery({ queryKey: keys.folder(folderId), queryFn: () => listFolder(folderId) });
  const usage = useQuery({ queryKey: keys.usage, queryFn: storageUsage, enabled: canManage && folderId === null });
  const opener = useFileOpener();
  const [upload, setUpload] = useState<Transfer | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.files });

  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast(done);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      void refresh();
    }
  };

  const rename = async (kind: 'folder' | 'file', id: string, name: string) => {
    const next = await prompt({
      title: kind === 'folder' ? 'Rename Folder' : 'Rename File',
      placeholder: 'Name',
      initial: name,
      confirmLabel: 'Rename',
    });
    if (next) await act(() => (kind === 'folder' ? renameFolder(id, next) : renameFile(id, next)), kind === 'folder' ? 'Folder renamed' : 'File renamed');
  };

  const startUpload = async () => {
    const picked = await pickFile().catch((e: unknown) => {
      toast(errorMessage(e));
      return null;
    });
    if (!picked) return;
    const label = `Uploading ${picked.name}…`;
    setUpload({ label, fraction: 0 });
    try {
      await uploadFile(picked, folderId, (fraction) => setUpload({ label, fraction }));
      toast(`${picked.name} uploaded. Share it to let members see it.`);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setUpload(null);
      void refresh();
    }
  };

  const newFolder = async () => {
    const name = await prompt({ title: 'New Folder', placeholder: 'Folder name', confirmLabel: 'Create' });
    if (name) await act(() => createFolder(name, folderId), 'Folder created');
  };

  const folderMenu = (f: Folder) =>
    void showActions({
      title: f.name,
      actions: [
        {
          label: 'Share with members',
          icon: 'person-add-outline',
          onPress: () => router.push({ pathname: '/share', params: { folderId: f.id, name: f.name } }),
        },
        { label: 'Rename', icon: 'pencil-outline', onPress: () => void rename('folder', f.id, f.name) },
        {
          label: 'Delete',
          icon: 'trash-outline',
          destructive: true,
          onPress: async () => {
            const ok = await confirm('Delete Folder?', `"${f.name}" and everything in it will be deleted.`, 'Delete', true);
            if (ok) await act(() => deleteFolder(f.id), 'Folder deleted');
          },
        },
      ],
    });

  const fileMenu = (f: FileRow) => {
    const remove: SheetAction = {
      label: f.is_complete ? 'Delete' : 'Delete unfinished upload',
      icon: 'trash-outline',
      destructive: true,
      onPress: async () => {
        const ok = await confirm('Delete File?', `"${f.name}" will be deleted.`, 'Delete', true);
        if (ok) await act(() => deleteFile(f.id), 'File deleted');
      },
    };
    void showActions({
      title: f.name,
      actions: f.is_complete
        ? [
            { label: 'Open', icon: 'open-outline', onPress: () => opener.open(f) },
            {
              label: 'Share with members',
              icon: 'person-add-outline',
              onPress: () => router.push({ pathname: '/share', params: { fileId: f.id, name: f.name } }),
            },
            { label: 'Send to another app', icon: 'share-outline', onPress: () => opener.share(f) },
            { label: 'Rename', icon: 'pencil-outline', onPress: () => void rename('file', f.id, f.name) },
            remove,
          ]
        : [remove],
    });
  };

  const addMenu = () =>
    void showActions({
      actions: [
        { label: 'New folder', icon: 'folder-outline', onPress: () => void newFolder() },
        { label: 'Upload a file (up to 25 MB)', icon: 'cloud-upload-outline', onPress: () => void startUpload() },
      ],
    });

  const storage = usage.data
    ? `${usage.data.file_count} ${usage.data.file_count === 1 ? 'file' : 'files'}, ${fmtBytes(usage.data.file_bytes)}. Database: ${fmtBytes(
        usage.data.database_bytes,
      )} of the free 500 MB.`
    : undefined;

  return (
    <Screen
      title={title}
      largeTitle={largeTitle}
      tabs={tabs}
      refreshing={listing.isRefetching}
      onRefresh={() => void listing.refetch()}
      headerRight={
        <>
          {canManage ? <HeaderButton icon="add" accessibilityLabel="Add" onPress={addMenu} prominent /> : null}
          {headerRight}
        </>
      }
    >
      <TransferBar transfer={upload ?? opener.transfer} />
      <QueryView query={listing}>
        {({ folders, files }) =>
          folders.length + files.length === 0 ? (
            <Empty
              icon="folder-open-outline"
              title="This Folder Is Empty"
              message={canManage ? 'Add a folder or upload a file with the + button.' : undefined}
            />
          ) : (
            <ListSection footer={storage}>
              {folders.map((f) => (
                <FolderItem key={f.id} folder={f} onMore={canManage ? () => folderMenu(f) : undefined} />
              ))}
              {files.map((f) => (
                <FileItem
                  key={f.id}
                  file={f}
                  onPress={() => opener.open(f)}
                  onMore={canManage ? () => fileMenu(f) : undefined}
                />
              ))}
            </ListSection>
          )
        }
      </QueryView>
    </Screen>
  );
}
