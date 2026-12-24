import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { FAB, List } from 'react-native-paper';

import { Empty, QueryView, Screen, StatusChip, styles } from '@/components/ui';
import { keys, listAccounts } from '@/lib/api';
import { deviceText, featureText } from '@/lib/account-text';

export default function OwnerAccounts() {
  const accounts = useQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  return (
    <View style={styles.flex}>
      <Screen refreshing={accounts.isRefetching} onRefresh={() => void accounts.refetch()} padded={false}>
        <QueryView query={accounts}>
          {(list) => {
            const members = list.filter((a) => a.role === 'member');
            if (!members.length) {
              return (
                <Empty
                  icon="account-multiple-plus-outline"
                  title="No accounts yet"
                  message="Create an account for each person, then give them the username and password."
                />
              );
            }
            return members.map((a) => (
              <List.Item
                key={a.id}
                title={a.display_name}
                description={`@${a.username} · ${featureText(a)}\n${deviceText(a)}`}
                descriptionNumberOfLines={2}
                left={(props) => <List.Icon {...props} icon={a.is_active ? 'account-circle-outline' : 'account-off-outline'} />}
                right={() => (a.is_active ? null : <StatusChip label="Disabled" tone="danger" />)}
                onPress={() => router.push({ pathname: '/account/[id]', params: { id: a.id } })}
              />
            ));
          }}
        </QueryView>
      </Screen>
      <FAB icon="account-plus-outline" label="New account" style={styles.fab} onPress={() => router.push('/account/new')} />
    </View>
  );
}
