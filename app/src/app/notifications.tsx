import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { Button, List, useTheme } from 'react-native-paper';

import { Empty, QueryView, Screen } from '@/components/ui';
import { keys, listNotifications, markNotificationsRead } from '@/lib/api';
import { fmtAgo } from '@/lib/format';
import type { AppNotification } from '@/lib/types';

export default function NotificationsScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: keys.notifications, queryFn: listNotifications });
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => markNotificationsRead(ids),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.notifications }),
  });
  const unread = (list.data ?? []).filter((n) => !n.read_at);

  const open = (n: AppNotification) => {
    if (!n.read_at) markRead.mutate([n.id]);
    if (n.request_id) router.push({ pathname: '/request/[id]', params: { id: n.request_id } });
  };

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()} padded={false}>
      <Stack.Screen
        options={{
          headerRight: unread.length
            ? () => (
                <Button compact onPress={() => markRead.mutate(undefined)}>
                  Mark all read
                </Button>
              )
            : undefined,
        }}
      />
      <QueryView query={list}>
        {(items) =>
          items.length ? (
            items.map((n) => (
              <List.Item
                key={n.id}
                title={n.title}
                titleStyle={n.read_at ? undefined : { fontWeight: '700' }}
                description={`${n.body ? `${n.body}\n` : ''}${fmtAgo(n.created_at)}`}
                descriptionNumberOfLines={6}
                left={(props) => (
                  <List.Icon
                    {...props}
                    icon={n.read_at ? 'bell-outline' : 'bell-badge-outline'}
                    color={n.read_at ? props.color : theme.colors.primary}
                  />
                )}
                onPress={() => open(n)}
              />
            ))
          ) : (
            <Empty icon="bell-sleep-outline" title="No notifications" message="Answers to your requests and other news appear here." />
          )
        }
      </QueryView>
    </Screen>
  );
}
