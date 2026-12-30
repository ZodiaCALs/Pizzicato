import { useMutation, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { keys, listNotifications, markNotificationsRead } from '@/lib/api';
import { fmtAgo } from '@/lib/format';
import { openLocation, openScreen } from '@/lib/open-screen';
import { newsHere } from '@/lib/phone-zone';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import type { AppNotification } from '@/lib/types';
import { useNow } from '@/lib/use-now';
import { t } from '@/text';
import { Empty, HeaderTextButton, ListRow, ListSection, QueryView, Screen, Text, useColors } from '@/ui';

export default function NotificationsScreen() {
  const c = useColors();
  const now = useNow();
  const queryClient = useQueryClient();
  const { role } = useProfile();
  const list = useScreenQuery({ queryKey: keys.notifications, queryFn: listNotifications });
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => markNotificationsRead(ids),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.notifications }),
  });
  const unread = (list.data ?? []).filter((n) => !n.read_at);

  const open = (n: AppNotification) => {
    if (!n.read_at) markRead.mutate([n.id]);
    if (n.request_id) openScreen({ pathname: '/request/[id]', params: { id: n.request_id } });
    else if (n.message_id) openScreen({ pathname: '/message/[id]', params: { id: n.message_id } });
    else if (n.page === 'location') openLocation(role);
  };

  return (
    <Screen
      title={t.notifications.title}
      shows={[list]}
      headerRight={unread.length ? <HeaderTextButton title={t.notifications.readAll} accessibilityLabel={t.notifications.markAllRead} onPress={() => markRead.mutate(undefined)} /> : undefined}
    >
      <QueryView query={list}>
        {(items) =>
          items.length ? (
            <ListSection>
              {items.map((n) => {
                const news = newsHere(n);
                return (
                  <ListRow
                    key={n.id}
                    onPress={() => open(n)}
                    accessory={n.request_id || n.message_id || n.page ? 'chevron' : 'none'}
                    leading={<View style={[styles.dot, { backgroundColor: n.read_at ? 'transparent' : c.tint }]} />}
                    leadingWidth={10}
                    title={
                      <View style={styles.top}>
                        <Text variant="body" weight={n.read_at ? 'regular' : 'semibold'} style={styles.flex} numberOfLines={3}>
                          {news.title}
                        </Text>
                        <Text variant="footnote" color="secondaryLabel">
                          {fmtAgo(n.created_at, now)}
                        </Text>
                      </View>
                    }
                    subtitle={news.body || undefined}
                    subtitleLines={6}
                  />
                );
              })}
            </ListSection>
          ) : (
            <Empty icon="notifications-off-outline" title={t.notifications.none} message={t.notifications.noneText} />
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', gap: 8, alignItems: 'baseline' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
