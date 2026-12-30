import { keys, unreadCount } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useUpdate } from '@/lib/update';
import { t } from '@/text';
import { HeaderButtonGroup } from '@/ui';

// Notifications and settings, at the top of every tab.
export function HeaderActions() {
  const unread = useScreenQuery({ queryKey: keys.unread, queryFn: unreadCount });
  const count = unread.data ?? 0;
  const { found } = useUpdate();
  return (
    <HeaderButtonGroup
      buttons={[
        {
          icon: count ? 'notifications' : 'notifications-outline',
          onPress: () => openScreen('/notifications'),
          accessibilityLabel: count ? t.notifications.unread(count) : t.notifications.title,
          badge: count,
        },
        {
          icon: 'settings-outline',
          onPress: () => openScreen('/settings'),
          accessibilityLabel: found ? t.update.inSettings : t.settings.title,
          badge: found ? 1 : 0, // as on an iPhone when there is an update
        },
      ]}
    />
  );
}
