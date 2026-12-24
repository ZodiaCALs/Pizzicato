import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { keys, unreadCount } from '@/lib/api';
import { HeaderButtonGroup } from '@/ui';

// Notifications and settings, at the top of every tab.
export function HeaderActions() {
  const unread = useQuery({ queryKey: keys.unread, queryFn: unreadCount, refetchInterval: 60_000 });
  const count = unread.data ?? 0;
  return (
    <HeaderButtonGroup
      buttons={[
        {
          icon: count ? 'notifications' : 'notifications-outline',
          onPress: () => router.push('/notifications'),
          accessibilityLabel: count ? `Notifications, ${count} unread` : 'Notifications',
          badge: count,
        },
        { icon: 'settings-outline', onPress: () => router.push('/settings'), accessibilityLabel: 'Settings' },
      ]}
    />
  );
}
