import { useQueryClient } from '@tanstack/react-query';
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
import { attempt } from '@/lib/attempt';
import { errorMessage } from '@/lib/errors';
import { pickFile, uploadFile } from '@/lib/files';
import { fmtBytes } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import type { FileRow, Folder } from '@/lib/types';
import { t } from '@/text';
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
  const showUsage = canManage && folderId === null;
  const listing = useScreenQuery({ queryKey: keys.folder(folderId), queryFn: () => listFolder(folderId) });
  const usage = useScreenQuery({ queryKey: keys.usage, queryFn: storageUsage, enabled: showUsage });
  const opener = useFileOpener();
  const [upload, setUpload] = useState<Transfer | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.files });

  const act = async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    void refresh();
  };

  const rename = async (kind: 'folder' | 'file', id: string, name: string) => {
    const [title, save, done] =
      kind === 'folder'
        ? [t.files.renameFolder, renameFolder, t.files.folderRenamed]
        : [t.files.renameFile, renameFile, t.files.fileRenamed];
    const next = await prompt({
      title,
      placeholder: t.files.name,
      initial: name,
      confirmLabel: t.files.rename,
      isName: true,
    });
    if (next) await act(() => save(id, next), done);
  };

  const startUpload = async () => {
    const picked = await pickFile().catch((e: unknown) => {
      toast(errorMessage(e));
      return null;
    });
    if (!picked) return;
    const label = t.files.uploading(picked.name);
    setUpload({ label, fraction: 0 });
    await attempt(
      () => uploadFile(picked, folderId, (fraction) => setUpload({ label, fraction })),
      t.files.uploaded(picked.name),
    );
    setUpload(null);
    void refresh();
  };

  const newFolder = async () => {
    const name = await prompt({
      title: t.files.newFolderTitle,
      placeholder: t.files.folderName,
      confirmLabel: t.files.create,
      isName: true,
    });
    if (name) await act(() => createFolder(name, folderId), t.files.folderCreated);
  };

  const folderMenu = (f: Folder) =>
    void showActions({
      title: f.name,
      actions: [
        {
          label: t.files.share,
          icon: 'person-add-outline',
          onPress: () => openScreen({ pathname: '/share', params: { folderId: f.id, name: f.name } }),
        },
        { label: t.files.rename, icon: 'pencil-outline', onPress: () => void rename('folder', f.id, f.name) },
        {
          label: t.files.delete,
          icon: 'trash-outline',
          destructive: true,
          onPress: async () => {
            const ok = await confirm(t.files.deleteFolderQuestion, t.files.deleteFolderText(f.name), t.files.delete, true);
            if (ok) await act(() => deleteFolder(f.id), t.files.folderDeleted);
          },
        },
      ],
    });

  const fileMenu = (f: FileRow) => {
    const remove: SheetAction = {
      label: f.is_complete ? t.files.delete : t.files.deleteUnfinished,
      icon: 'trash-outline',
      destructive: true,
      onPress: async () => {
        const ok = await confirm(t.files.deleteFileQuestion, t.files.deleteFileText(f.name), t.files.delete, true);
        if (ok) await act(() => deleteFile(f.id), t.files.fileDeleted);
      },
    };
    void showActions({
      title: f.name,
      actions: f.is_complete
        ? [
            { label: t.files.open, icon: 'open-outline', onPress: () => opener.open(f) },
            {
              label: t.files.share,
              icon: 'person-add-outline',
              onPress: () => openScreen({ pathname: '/share', params: { fileId: f.id, name: f.name } }),
            },
            { label: t.files.send, icon: 'share-outline', onPress: () => opener.share(f) },
            { label: t.files.rename, icon: 'pencil-outline', onPress: () => void rename('file', f.id, f.name) },
            remove,
          ]
        : [remove],
    });
  };

  const addMenu = () =>
    void showActions({
      actions: [
        { label: t.files.newFolder, icon: 'folder-outline', onPress: () => void newFolder() },
        { label: t.files.upload, icon: 'cloud-upload-outline', onPress: () => void startUpload() },
      ],
    });

  const storage = usage.data
    ? t.files.storage(usage.data.file_count, fmtBytes(usage.data.file_bytes), fmtBytes(usage.data.database_bytes))
    : undefined;

  return (
    <Screen
      title={title}
      largeTitle={largeTitle}
      tabs={tabs}
      shows={showUsage ? [listing, usage] : [listing]}
      headerRight={
        <>
          {canManage ? <HeaderButton icon="add" accessibilityLabel={t.files.add} onPress={addMenu} prominent /> : null}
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
              title={t.files.emptyFolder}
              message={canManage ? t.files.emptyFolderText : undefined}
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
