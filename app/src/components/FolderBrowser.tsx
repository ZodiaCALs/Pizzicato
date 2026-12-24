import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { FAB } from 'react-native-paper';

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
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { pickFile, uploadFile } from '@/lib/files';
import { fmtBytes } from '@/lib/format';
import type { FileRow, Folder } from '@/lib/types';

import { ActionsDialog, PromptDialog, type Action } from './dialogs';
import { FileItem, FolderItem, TransferBar, useFileOpener, type Transfer } from './FileList';
import { useToast } from './toast';
import { Empty, Notice, QueryView, Screen, styles } from './ui';

interface Prompt {
  title: string;
  label: string;
  initial: string;
  confirmLabel: string;
  submit: (value: string) => Promise<unknown>;
  done: string;
}

export function FolderBrowser({ folderId, canManage }: { folderId: string | null; canManage: boolean }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const listing = useQuery({ queryKey: keys.folder(folderId), queryFn: () => listFolder(folderId) });
  const usage = useQuery({ queryKey: keys.usage, queryFn: storageUsage, enabled: canManage && folderId === null });
  const opener = useFileOpener();
  const [upload, setUpload] = useState<Transfer | null>(null);
  const [menu, setMenu] = useState<{ title: string; actions: Action[] } | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [fabOpen, setFabOpen] = useState(false);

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

  const folderActions = (f: Folder): Action[] => [
    {
      label: 'Share with members',
      icon: 'account-multiple-plus-outline',
      onPress: () => router.push({ pathname: '/share', params: { folderId: f.id, name: f.name } }),
    },
    {
      label: 'Rename',
      icon: 'pencil-outline',
      onPress: () =>
        setPrompt({
          title: 'Rename folder',
          label: 'Name',
          initial: f.name,
          confirmLabel: 'Rename',
          submit: (name) => renameFolder(f.id, name),
          done: 'Folder renamed',
        }),
    },
    {
      label: 'Delete',
      icon: 'delete-outline',
      destructive: true,
      onPress: async () => {
        const ok = await confirm('Delete folder?', `"${f.name}" and everything in it will be deleted.`, 'Delete', true);
        if (ok) await act(() => deleteFolder(f.id), 'Folder deleted');
      },
    },
  ];

  const fileActions = (f: FileRow): Action[] => {
    const remove: Action = {
      label: f.is_complete ? 'Delete' : 'Delete unfinished upload',
      icon: 'delete-outline',
      destructive: true,
      onPress: async () => {
        const ok = await confirm('Delete file?', `"${f.name}" will be deleted.`, 'Delete', true);
        if (ok) await act(() => deleteFile(f.id), 'File deleted');
      },
    };
    if (!f.is_complete) return [remove];
    return [
      { label: 'Open', icon: 'open-in-app', onPress: () => opener.open(f) },
      {
        label: 'Share with members',
        icon: 'account-multiple-plus-outline',
        onPress: () => router.push({ pathname: '/share', params: { fileId: f.id, name: f.name } }),
      },
      { label: 'Send to another app', icon: 'share-variant-outline', onPress: () => opener.share(f) },
      {
        label: 'Rename',
        icon: 'pencil-outline',
        onPress: () =>
          setPrompt({
            title: 'Rename file',
            label: 'Name',
            initial: f.name,
            confirmLabel: 'Rename',
            submit: (name) => renameFile(f.id, name),
            done: 'File renamed',
          }),
      },
      remove,
    ];
  };

  return (
    <View style={styles.flex}>
      <Screen refreshing={listing.isRefetching} onRefresh={() => void listing.refetch()}>
        <TransferBar transfer={upload ?? opener.transfer} />
        {usage.data ? (
          <Notice tone="neutral" icon="database-outline">
            {`${usage.data.file_count} ${usage.data.file_count === 1 ? 'file' : 'files'}, ${fmtBytes(usage.data.file_bytes)}. Database: ${fmtBytes(
              usage.data.database_bytes,
            )} of the free 500 MB.`}
          </Notice>
        ) : null}
        <QueryView query={listing}>
          {({ folders, files }) =>
            folders.length + files.length === 0 ? (
              <Empty
                icon="folder-open-outline"
                title="This folder is empty"
                message={canManage ? 'Add a folder or upload a file with the + button.' : undefined}
              />
            ) : (
              <>
                {folders.map((f) => (
                  <FolderItem
                    key={f.id}
                    folder={f}
                    onMore={canManage ? () => setMenu({ title: f.name, actions: folderActions(f) }) : undefined}
                  />
                ))}
                {files.map((f) => (
                  <FileItem
                    key={f.id}
                    file={f}
                    onPress={() => opener.open(f)}
                    onMore={canManage ? () => setMenu({ title: f.name, actions: fileActions(f) }) : undefined}
                  />
                ))}
              </>
            )
          }
        </QueryView>
      </Screen>
      {canManage ? (
        <FAB.Group
          open={fabOpen}
          visible
          icon={fabOpen ? 'close' : 'plus'}
          accessibilityLabel="Add"
          actions={[
            {
              icon: 'folder-plus-outline',
              label: 'New folder',
              onPress: () =>
                setPrompt({
                  title: 'New folder',
                  label: 'Folder name',
                  initial: '',
                  confirmLabel: 'Create',
                  submit: (name) => createFolder(name, folderId),
                  done: 'Folder created',
                }),
            },
            { icon: 'upload', label: 'Upload a file (up to 25 MB)', onPress: () => void startUpload() },
          ]}
          onStateChange={({ open }) => setFabOpen(open)}
        />
      ) : null}
      <ActionsDialog title={menu?.title ?? null} actions={menu?.actions ?? []} onDismiss={() => setMenu(null)} />
      <PromptDialog
        visible={prompt !== null}
        title={prompt?.title ?? ''}
        label={prompt?.label ?? ''}
        initial={prompt?.initial ?? ''}
        confirmLabel={prompt?.confirmLabel ?? 'OK'}
        onDismiss={() => setPrompt(null)}
        onSubmit={(value) => {
          const current = prompt;
          setPrompt(null);
          if (current) void act(() => current.submit(value), current.done);
        }}
      />
    </View>
  );
}
