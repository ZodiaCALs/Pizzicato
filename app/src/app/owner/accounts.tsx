import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { HeaderActions } from '@/components/HeaderActions';
import { accountText, deviceText, featureText, nameOf } from '@/lib/account-text';
import { keys, listAccounts } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import type { Account } from '@/lib/types';
import { t } from '@/text';
import { Empty, HeaderButton, ListRow, ListSection, QueryView, Screen, SearchField, StatusPill } from '@/ui';

const MANY = 8; // from here on, searching is quicker than looking

export default function OwnerAccounts() {
  const accounts = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const [search, setSearch] = useState('');
  return (
    <Screen
      largeTitle={t.tabs.accounts}
      tabs
      shows={[accounts]}
      headerRight={
        <>
          <HeaderButton
            icon="person-add"
            accessibilityLabel={t.accounts.new}
            onPress={() => openScreen('/account/new')}
            prominent
          />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={accounts}>
        {(list) => {
          const members = list.filter((a) => a.role === 'member');
          const q = search.trim().toLowerCase();
          const shown = members.filter((a) => `${nameOf(a)} ${accountText(a)}`.toLowerCase().includes(q));
          return (
            <>
              <ListSection header={t.accounts.yours}>
                {list
                  .filter((a) => a.role === 'owner')
                  .map((a) => (
                    <ListRow
                      key={a.id}
                      title={nameOf(a)}
                      subtitle={`${accountText(a)} · ${t.settings.owner}\n${deviceText(a)}`}
                      subtitleLines={6}
                      leading={<Avatar name={nameOf(a)} size={44} />}
                      leadingWidth={44}
                      accessory="chevron"
                      onPress={() => openAccount(a)}
                    />
                  ))}
              </ListSection>
              {members.length >= MANY ? (
                <SearchField value={search} onChangeText={setSearch} placeholder={t.accounts.search} style={styles.search} />
              ) : null}
              {members.length ? (
                <ListSection header={t.accounts.members} footer={shown.length ? t.accounts.listText : t.items.noResultsText(search.trim())}>
                  {shown.map((a) => (
                    <ListRow
                      key={a.id}
                      title={nameOf(a)}
                      subtitle={`${accountText(a)} · ${featureText(a)}\n${deviceText(a)}`}
                      subtitleLines={6}
                      leading={<Avatar name={nameOf(a)} size={44} dimmed={!a.is_active} />}
                      leadingWidth={44}
                      trailing={a.is_active ? undefined : <StatusPill label={t.accounts.disabledPill} tone="danger" />}
                      accessory="chevron"
                      onPress={() => openAccount(a)}
                    />
                  ))}
                </ListSection>
              ) : (
                <Empty compact icon="people-outline" title={t.accounts.none} message={t.accounts.noneText} />
              )}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const openAccount = ({ id }: Account) => openScreen({ pathname: '/account/[id]', params: { id } });

const styles = StyleSheet.create({
  search: { marginHorizontal: 16, marginTop: 20 },
});
