import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { Avatar } from '@/components/Avatar';
import { HeaderActions } from '@/components/HeaderActions';
import { deviceText, featureText } from '@/lib/account-text';
import { keys, listAccounts } from '@/lib/api';
import { Empty, HeaderButton, ListRow, ListSection, QueryView, Screen, StatusPill } from '@/ui';

export default function OwnerAccounts() {
  const accounts = useQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  return (
    <Screen
      largeTitle="People"
      tabs
      refreshing={accounts.isRefetching}
      onRefresh={() => void accounts.refetch()}
      headerRight={
        <>
          <HeaderButton
            icon="person-add"
            accessibilityLabel="New account"
            onPress={() => router.push('/account/new')}
            prominent
          />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={accounts}>
        {(list) => {
          const members = list.filter((a) => a.role === 'member');
          if (!members.length) {
            return (
              <Empty
                icon="people-outline"
                title="No Accounts Yet"
                message="Create an account for each person with the + button, then give them the username and password."
              />
            );
          }
          return (
            <ListSection footer="Each account can be signed in on one phone at a time.">
              {members.map((a) => (
                <ListRow
                  key={a.id}
                  title={a.display_name}
                  subtitle={`@${a.username} · ${featureText(a)}\n${deviceText(a)}`}
                  leading={<Avatar name={a.display_name} size={44} dimmed={!a.is_active} />}
                  leadingWidth={44}
                  trailing={a.is_active ? undefined : <StatusPill label="Disabled" tone="danger" />}
                  accessory="chevron"
                  onPress={() => router.push({ pathname: '/account/[id]', params: { id: a.id } })}
                />
              ))}
            </ListSection>
          );
        }}
      </QueryView>
    </Screen>
  );
}
