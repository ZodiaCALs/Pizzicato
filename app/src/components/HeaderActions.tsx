import { keys, unreadCount } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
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
          accessibilityLabel: count ? t.notifications.unread(count) : t.notifications.title,
          badge: count,
        },
        { icon: 'settings-outline', onPress: () => openScreen('/settings'), accessibilityLabel: t.settings.title },
      ]}
    />
  );
}
