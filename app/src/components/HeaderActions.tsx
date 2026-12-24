import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Badge, IconButton } from 'react-native-paper';

import { keys, unreadCount } from '@/lib/api';

export function HeaderActions() {
  const unread = useQuery({ queryKey: keys.unread, queryFn: unreadCount, refetchInterval: 60_000 });
  const count = unread.data ?? 0;
  return (
    <View style={styles.row}>
      <View>
        <IconButton
          icon={count ? 'bell-ring-outline' : 'bell-outline'}
          onPress={() => router.push('/notifications')}
          accessibilityLabel={count ? `Notifications, ${count} unread` : 'Notifications'}
        />
        {count ? (
          <Badge style={styles.badge} size={18}>
            {count > 99 ? '99+' : count}
          </Badge>
        ) : null}
      </View>
      <IconButton icon="cog-outline" onPress={() => router.push('/settings')} accessibilityLabel="Settings" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  badge: { position: 'absolute', top: 4, right: 4 },
});
