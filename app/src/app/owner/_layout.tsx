import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';

import { HeaderActions } from '@/components/HeaderActions';
import { tabIcon } from '@/components/tabIcon';
import { keys, listInbox } from '@/lib/api';

export default function OwnerTabs() {
  const pending = useQuery({ queryKey: keys.inbox('pending'), queryFn: () => listInbox('pending') });
  const count = pending.data?.length ?? 0;
  return (
    <Tabs screenOptions={{ headerRight: () => <HeaderActions /> }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Requests', tabBarIcon: tabIcon('inbox-outline'), tabBarBadge: count ? count : undefined }}
      />
      <Tabs.Screen name="rooms" options={{ title: 'Rooms', tabBarIcon: tabIcon('door') }} />
      <Tabs.Screen name="items" options={{ title: 'Items', tabBarIcon: tabIcon('package-variant-closed') }} />
      <Tabs.Screen name="files" options={{ title: 'Files', tabBarIcon: tabIcon('folder-outline') }} />
      <Tabs.Screen name="location" options={{ title: 'Location', tabBarIcon: tabIcon('map-marker-outline') }} />
      <Tabs.Screen name="accounts" options={{ title: 'People', tabBarIcon: tabIcon('account-multiple-outline') }} />
    </Tabs>
  );
}
