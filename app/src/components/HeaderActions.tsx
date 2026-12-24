import { keys, unreadCount } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { HeaderButtonGroup } from '@/ui';

// Notifications and settings, at the top of every tab.
export function HeaderActions() {
  const unread = useScreenQuery({ queryKey: keys.unread, queryFn: unreadCount });
  const count = unread.data ?? 0;
  return (
    <HeaderButtonGroup
      buttons={[
        {
          icon: count ? 'notifications' : 'notifications-outline',
          onPress: () => openScreen('/notifications'),
          accessibilityLabel: count ? `Notifications, ${count} unread` : 'Notifications',
          badge: count,
        },
        { icon: 'settings-outline', onPress: () => openScreen('/settings'), accessibilityLabel: 'Settings' },
      ]}
    />
  );
}
