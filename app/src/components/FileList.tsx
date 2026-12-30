import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { attempt } from '@/lib/attempt';
import { openSharedFile, shareSharedFile } from '@/lib/files';
import { fileKind, fileType } from '@/lib/files-core';
import { fmtBytes, fmtDateTime, fmtDay } from '@/lib/format';
import { openScreen } from '@/lib/open-screen';
import type { FileRow, Folder } from '@/lib/types';
import { t } from '@/text';
import { confirm, Icon, ListRow, ListSection, ProgressBar, Text, useColors } from '@/ui';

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
    const label = (action === 'open' ? t.files.opening : t.files.preparing)(file.name);
    setTransfer({ label, fraction: 0 });
    await attempt(async () => {
      const onProgress = (fraction: number) => setTransfer({ label, fraction });
      if (action === 'share') {
        await shareSharedFile(file, onProgress);
      } else if (!(await openSharedFile(file, onProgress))) {
        setTransfer(null);
        const send = await confirm(t.files.noApp, t.files.noAppText, t.files.noAppSend);
        if (send) await shareSharedFile(file, () => undefined);
      }
    });
    setTransfer(null);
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
      accessibilityLabel={t.files.moreFor(name)}
      hitSlop={10}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
    >
      <Icon name="ellipsis-horizontal-circle" size={28} color={c.tint} />
    </Pressable>
  );
}

// Only the owner sees that something is hidden: those who still see it need not know.
export function FolderItem({ folder, subtitle, onMore }: { folder: Folder; subtitle?: string; onMore?: () => void }) {
  const c = useColors();
  const isHidden = Boolean(onMore) && folder.is_hidden;
  return (
    <ListRow
      title={folder.name}
      subtitle={isHidden ? t.files.hidden : subtitle}
      leading={<Icon name={isHidden ? 'folder-outline' : 'folder'} size={34} color={isHidden ? c.gray : c.blue} />}
      leadingWidth={36}
      accessory={onMore ? 'none' : 'chevron'}
      action={onMore ? <MoreButton name={folder.name} onPress={onMore} /> : undefined}
      onPress={() => openScreen({ pathname: '/folder/[id]', params: { id: folder.id, name: folder.name } })}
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
  const symbol = fileSymbol(c, fileKind(fileType(file.name, file.mime_type)));
  const isHidden = Boolean(onMore) && file.is_hidden;
  const parts = file.is_complete ? [fmtBytes(file.size_bytes), fmtDay(file.created_at)] : [t.files.unfinished];
  if (isHidden) parts.push(t.files.hidden);
  if (expiresAt) parts.push(t.files.sharedUntil(fmtDateTime(expiresAt)));
  return (
    <ListRow
      title={file.name}
      subtitle={
        <Text variant="subheadline" color={file.is_complete ? 'secondaryLabel' : 'redText'} numberOfLines={2}>
          {parts.join(' · ')}
        </Text>
      }
      leading={<Icon name={isHidden ? 'eye-off' : symbol.name} size={30} color={isHidden ? c.gray : symbol.color} />}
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
