import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/lib/errors';
import { openSharedFile, shareSharedFile } from '@/lib/files';
import { fileKind } from '@/lib/files-core';
import { fmtBytes, fmtDateTime, fmtDay } from '@/lib/format';
import type { FileRow, Folder } from '@/lib/types';
import { confirm, Icon, ListRow, ListSection, ProgressBar, Text, toast, useColors } from '@/ui';

import { fileSymbol } from './symbols';

export interface Transfer {
  label: string;
  fraction: number;
}

export function TransferBar({ transfer }: { transfer: Transfer | null }) {
  if (!transfer) return null;
  return (
    <ListSection>
      <View style={styles.transfer}>
        <View style={styles.transferText}>
          <Text variant="subheadline" numberOfLines={1} style={styles.flex}>
            {transfer.label}
          </Text>
          <Text variant="subheadline" color="secondaryLabel" tabular>
            {`${Math.round(transfer.fraction * 100)}%`}
          </Text>
        </View>
        <ProgressBar fraction={transfer.fraction} />
      </View>
    </ListSection>
  );
}

// Downloads a shared file and opens it, showing progress.
export function useFileOpener() {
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
          'No App Can Open This File',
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

function MoreButton({ name, onPress }: { name: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`More for ${name}`}
      hitSlop={10}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
    >
      <Icon name="ellipsis-horizontal-circle" size={28} color={c.tint} />
    </Pressable>
  );
}

export function FolderItem({ folder, subtitle, onMore }: { folder: Folder; subtitle?: string; onMore?: () => void }) {
  const c = useColors();
  return (
    <ListRow
      title={folder.name}
      subtitle={subtitle}
      leading={<Icon name="folder" size={34} color={c.blue} />}
      leadingWidth={36}
      accessory={onMore ? 'none' : 'chevron'}
      action={onMore ? <MoreButton name={folder.name} onPress={onMore} /> : undefined}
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
  const c = useColors();
  const symbol = fileSymbol(c, fileKind(file.mime_type));
  const parts = file.is_complete ? [fmtBytes(file.size_bytes), fmtDay(file.created_at)] : ['Upload not finished'];
  if (expiresAt) parts.push(`shared until ${fmtDateTime(expiresAt)}`);
  return (
    <ListRow
      title={file.name}
      subtitle={
        <Text variant="subheadline" color={file.is_complete ? 'secondaryLabel' : 'redText'} numberOfLines={2}>
          {parts.join(' · ')}
        </Text>
      }
      leading={<Icon name={symbol.name} size={30} color={symbol.color} />}
      leadingWidth={36}
      action={onMore ? <MoreButton name={file.name} onPress={onMore} /> : undefined}
      onPress={file.is_complete ? onPress : onMore}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  transfer: { padding: 16, gap: 10 },
  transferText: { flexDirection: 'row', gap: 8 },
});
