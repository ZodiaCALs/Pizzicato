import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton, List, ProgressBar, Text, useTheme } from 'react-native-paper';

import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { openSharedFile, shareSharedFile } from '@/lib/files';
import { fileIcon } from '@/lib/files-core';
import { fmtBytes, fmtDateTime, fmtDay } from '@/lib/format';
import type { FileRow, Folder } from '@/lib/types';

import { useToast } from './toast';

export interface Transfer {
  label: string;
  fraction: number;
}

export function TransferBar({ transfer }: { transfer: Transfer | null }) {
  const theme = useTheme();
  if (!transfer) return null;
  return (
    <View style={[styles.transfer, { backgroundColor: theme.colors.secondaryContainer }]}>
      <Text variant="bodyMedium" numberOfLines={1} style={{ color: theme.colors.onSecondaryContainer }}>
        {transfer.label} {Math.round(transfer.fraction * 100)}%
      </Text>
      <ProgressBar progress={transfer.fraction} />
    </View>
  );
}

// Downloads a shared file and opens it, showing progress.
export function useFileOpener() {
  const toast = useToast();
  const [transfer, setTransfer] = useState<Transfer | null>(null);

  const run = async (file: FileRow, action: 'open' | 'share') => {
    if (transfer) return;
    const label = `${action === 'open' ? 'Opening' : 'Preparing'} ${file.name}…`;
    setTransfer({ label, fraction: 0 });
    try {
      const onProgress = (fraction: number) => setTransfer({ label, fraction });
      if (action === 'share') {
        await shareSharedFile(file, onProgress);
      } else if (!(await openSharedFile(file, onProgress))) {
        setTransfer(null);
        const send = await confirm(
          'No app can open this file',
          'No app on this phone can show this type of file. Send it to another app instead?',
          'Send to…',
        );
        if (send) await shareSharedFile(file, () => undefined);
      }
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      setTransfer(null);
    }
  };

  return {
    transfer,
    open: (file: FileRow) => void run(file, 'open'),
    share: (file: FileRow) => void run(file, 'share'),
  };
}

export function FolderItem({
  folder,
  subtitle,
  onMore,
}: {
  folder: Folder;
  subtitle?: string;
  onMore?: () => void;
}) {
  return (
    <List.Item
      title={folder.name}
      description={subtitle}
      left={(props) => <List.Icon {...props} icon="folder-outline" />}
      right={
        onMore
          ? () => <IconButton icon="dots-vertical" onPress={onMore} accessibilityLabel={`More for ${folder.name}`} />
          : (props) => <List.Icon {...props} icon="chevron-right" />
      }
      onPress={() => router.push({ pathname: '/folder/[id]', params: { id: folder.id, name: folder.name } })}
    />
  );
}

export function FileItem({
  file,
  expiresAt,
  onPress,
  onMore,
}: {
  file: FileRow;
  expiresAt?: string | null;
  onPress: () => void;
  onMore?: () => void;
}) {
  const theme = useTheme();
  const parts = file.is_complete
    ? [fmtBytes(file.size_bytes), fmtDay(file.created_at)]
    : ['Upload not finished'];
  if (expiresAt) parts.push(`shared until ${fmtDateTime(expiresAt)}`);
  return (
    <List.Item
      title={file.name}
      titleNumberOfLines={2}
      description={parts.join(' · ')}
      descriptionStyle={file.is_complete ? undefined : { color: theme.colors.error }}
      left={(props) => <List.Icon {...props} icon={fileIcon(file.mime_type)} />}
      right={
        onMore
          ? () => <IconButton icon="dots-vertical" onPress={onMore} accessibilityLabel={`More for ${file.name}`} />
          : undefined
      }
      onPress={file.is_complete ? onPress : onMore}
    />
  );
}

const styles = StyleSheet.create({
  transfer: { padding: 12, borderRadius: 12, gap: 8, marginBottom: 12 },
});
