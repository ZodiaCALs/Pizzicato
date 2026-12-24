import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';

import { keys, listInbox } from '@/lib/api';
import { TabBar, tabIcon } from '@/ui';

export default function OwnerTabs() {
  // Stays on whatever screen is in front: the number is part of the tab bar.
  const pending = useQuery({
    queryKey: keys.inbox('pending'),
    queryFn: () => listInbox('pending'),
    select: (list) => list.length,
  });
  const count = pending.data ?? 0;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Requests', tabBarIcon: tabIcon('file-tray-full'), tabBarBadge: count ? count : undefined }}
      />
      <Tabs.Screen name="rooms" options={{ title: 'Rooms', tabBarIcon: tabIcon('key') }} />
      <Tabs.Screen name="items" options={{ title: 'Items', tabBarIcon: tabIcon('cube') }} />
      <Tabs.Screen name="files" options={{ title: 'Files', tabBarIcon: tabIcon('folder') }} />
      <Tabs.Screen name="location" options={{ title: 'Location', tabBarIcon: tabIcon('location') }} />
      <Tabs.Screen name="accounts" options={{ title: 'People', tabBarIcon: tabIcon('people') }} />
    </Tabs>
  );
}
