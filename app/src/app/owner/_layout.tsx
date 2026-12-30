import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';

import { keys, listInbox } from '@/lib/api';
import { t } from '@/text';
import { TAB_MOTION, TabBar, tabIcon } from '@/ui';

export default function OwnerTabs() {
  // Stays on whatever screen is in front: the number is part of the tab bar.
  const pending = useQuery({
    queryKey: keys.inbox('pending'),
    queryFn: () => listInbox('pending'),
    select: (list) => list.length,
  });
  const count = pending.data ?? 0;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={TAB_MOTION}>
      <Tabs.Screen
        name="index"
        options={{ title: t.tabs.requests, tabBarIcon: tabIcon('file-tray-full'), tabBarBadge: count ? count : undefined }}
      />
      <Tabs.Screen name="rooms" options={{ title: t.tabs.rooms, tabBarIcon: tabIcon('key') }} />
      <Tabs.Screen name="items" options={{ title: t.tabs.items, tabBarIcon: tabIcon('cube') }} />
      <Tabs.Screen name="files" options={{ title: t.tabs.files, tabBarIcon: tabIcon('folder') }} />
      <Tabs.Screen name="location" options={{ title: t.tabs.location, tabBarIcon: tabIcon('location') }} />
      <Tabs.Screen name="accounts" options={{ title: t.tabs.accounts, tabBarIcon: tabIcon('people') }} />
    </Tabs>
  );
}
