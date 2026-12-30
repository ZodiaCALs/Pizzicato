import { useQueryClient } from '@tanstack/react-query';
import { useNavigation } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import {
  createFolder,
  deleteFile,
  deleteFolder,
  keys,
  listFolder,
  renameFile,
  renameFolder,
  setHidden,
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
  ListRow,
  ListSection,
  prompt,
  QueryView,
  Screen,
  showActions,
  toast,
  type SheetAction,
  useColors,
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
  const c = useColors();
  const queryClient = useQueryClient();
  const showUsage = canManage && folderId === null;
  const listing = useScreenQuery({
    queryKey: keys.folder(folderId),
    queryFn: () => listFolder(folderId),
    refetchInterval: canManage ? false : 60_000, // nobody tells members when something is hidden
  });
  const usage = useScreenQuery({ queryKey: keys.usage, queryFn: storageUsage, enabled: showUsage });
  const opener = useFileOpener();
  const navigation = useNavigation();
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

  const share = (params: { folderId?: string; fileId?: string; name: string }) => openScreen({ pathname: '/share', params });

  // Only in a folder: it could be shared with people who should not see everything in it.
  const hiding = (target: { folderId?: string; fileId?: string }, name: string, isHidden: boolean): SheetAction[] =>
    folderId === null
      ? []
      : [
          isHidden
            ? {
                label: t.files.stopHiding,
                icon: 'eye-outline',
                onPress: () => void act(() => setHidden(target, false), t.files.noLongerHidden),
              }
            : {
                label: t.files.hide,
                icon: 'eye-off-outline',
                onPress: async () => {
                  if (!(await attempt(() => setHidden(target, true), t.files.nowHidden))) return;
                  void refresh();
                  share({ ...target, name });
                },
              },
        ];

  // forSome: the owner chooses at once who can see it, and nobody else ever does.
  const startUpload = async (forSome: boolean) => {
    const picked = await pickFile().catch((e: unknown) => {
      toast(errorMessage(e));
      return null;
    });
    if (!picked) return;
    const label = t.files.uploading(picked.name);
    setUpload({ label, fraction: 0 });
    let fileId = '';
    const done = await attempt(
      async () => {
        const isHidden = forSome && folderId !== null;
        fileId = await uploadFile(picked, folderId, isHidden, (fraction) => setUpload({ label, fraction }));
      },
      (forSome ? t.files.uploadedHidden : t.files.uploaded)(picked.name),
    );
    setUpload(null);
    void refresh();
    if (done && forSome && navigation.isFocused()) share({ fileId, name: picked.name });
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
          onPress: () => share({ folderId: f.id, name: f.name }),
        },
        ...hiding({ folderId: f.id }, f.name, f.is_hidden),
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
              onPress: () => share({ fileId: f.id, name: f.name }),
            },
            ...hiding({ fileId: f.id }, f.name, f.is_hidden),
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
        { label: t.files.upload, icon: 'cloud-upload-outline', onPress: () => void startUpload(false) },
        { label: t.files.uploadHidden, icon: 'eye-off-outline', onPress: () => void startUpload(true) },
      ],
    });

  const storage = showUsage && usage.data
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
      {showUsage ? (
        <ListSection style={styles.downloads}>
          <ListRow
            title={t.downloads.title}
            subtitle={t.downloads.text}
            icon="cloud-download"
            iconColor={c.indigo}
            accessory="chevron"
            onPress={() => openScreen('/downloads')}
          />
        </ListSection>
      ) : null}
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

const styles = StyleSheet.create({
  downloads: { marginTop: 12 },
});
