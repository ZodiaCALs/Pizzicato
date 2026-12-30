import { StyleSheet, View } from 'react-native';

import { fileKind, fileType } from '@/lib/files-core';
import { fmtDateTime, fmtTime } from '@/lib/format';
import type { Download } from '@/lib/types';
import { t } from '@/text';
import { Icon, ListRow, StatusPill, useColors } from '@/ui';

import { Avatar } from './Avatar';
import { fileSymbol } from './symbols';

// Who has downloaded a file, when, and on which phone. `of`: what the list around it is about.
export function DownloadRow({ download, of }: { download: Download; of: 'everything' | 'person' | 'file' }) {
  const c = useColors();
  const { user, device_name, signed_in_at, viewed_at, finished_at } = download;
  const who = user?.display_name ?? t.share.someone;
  const file = download.file_name ?? '–';
  const symbol = fileSymbol(c, fileKind(fileType(file)));
  const when = of === 'file' ? fmtDateTime(viewed_at) : fmtTime(viewed_at); // else the day is above it
  const lines = [
    of === 'everything' ? file : null,
    `${when} · ${t.downloads.phone(device_name)}`,
    signed_in_at ? t.downloads.session(fmtDateTime(signed_in_at)) : null,
  ];
  return (
    <ListRow
      title={of === 'person' ? file : who}
      subtitle={lines.filter(Boolean).join('\n')}
      subtitleLines={8}
      leading={of === 'person' ? <Icon name={symbol.name} size={30} color={symbol.color} /> : <Avatar name={who} size={36} />}
      leadingWidth={36}
    >
      {finished_at ? null : (
        <View style={styles.pill}>
          <StatusPill label={t.downloads.broken} tone="warning" />
        </View>
      )}
    </ListRow>
  );
}

const styles = StyleSheet.create({
  pill: { marginTop: 4 },
});
