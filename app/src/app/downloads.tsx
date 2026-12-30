import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { DownloadRow } from '@/components/DownloadRow';
import { nameOf } from '@/lib/account-text';
import { keys, listAccounts, listDownloads } from '@/lib/api';
import { dayKey, fmtDay } from '@/lib/format';
import { useScreenQuery } from '@/lib/query';
import type { Download } from '@/lib/types';
import { t } from '@/text';
import { Empty, ListSection, PickerRow, QueryView, Screen } from '@/ui';

function byDay(list: Download[]): Download[][] {
  const days = new Map<string, Download[]>();
  for (const download of list) {
    const day = dayKey(download.viewed_at);
    days.set(day, [...(days.get(day) ?? []), download]);
  }
  return [...days.values()];
}

// Everything that members have downloaded, the newest first: of everybody, or of one person.
export default function DownloadsScreen() {
  const params = useLocalSearchParams<{ userId?: string }>();
  const [person, setPerson] = useState(params.userId ?? '');
  const of = { userId: person || undefined };
  const accounts = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const downloads = useScreenQuery({ queryKey: keys.downloads(of), queryFn: () => listDownloads(of) });
  const members = (accounts.data ?? []).filter((a) => a.role === 'member');
  return (
    <Screen title={t.downloads.title} shows={[downloads, accounts]}>
      {members.length ? (
        <ListSection>
          <PickerRow
            label={t.downloads.person}
            value={person}
            onChange={setPerson}
            options={[{ value: '', label: t.downloads.everybody }, ...members.map((m) => ({ value: m.id, label: nameOf(m) }))]}
          />
        </ListSection>
      ) : null}
      <QueryView query={downloads}>
        {(list) => {
          if (!list.length) {
            return <Empty icon="cloud-download-outline" title={t.downloads.none} message={t.downloads.noneText} />;
          }
          const days = byDay(list);
          return days.map((day, i) => (
            <ListSection
              key={dayKey(day[0].viewed_at)}
              header={fmtDay(day[0].viewed_at)}
              footer={i === days.length - 1 ? t.downloads.footer : undefined}
            >
              {day.map((download) => (
                <DownloadRow key={download.id} download={download} of={person ? 'person' : 'everything'} />
              ))}
            </ListSection>
          ));
        }}
      </QueryView>
    </Screen>
  );
}
