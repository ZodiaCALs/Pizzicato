import { Tabs } from 'expo-router/js-tabs';

import { useProfile } from '@/lib/session';
import type { Feature } from '@/lib/types';
import { TabBar, tabIcon } from '@/ui';

export default function MemberTabs() {
  const profile = useProfile();
  const shown = (feature: Feature) => (profile.features.includes(feature) ? undefined : null);
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="rooms" options={{ title: 'Rooms', href: shown('rooms'), tabBarIcon: tabIcon('key') }} />
      <Tabs.Screen
        name="meetings"
        options={{ title: 'Meetings', href: shown('meetings'), tabBarIcon: tabIcon('calendar') }}
      />
      <Tabs.Screen name="items" options={{ title: 'Rent', href: shown('rentals'), tabBarIcon: tabIcon('cube') }} />
      <Tabs.Screen name="files" options={{ title: 'Files', href: shown('files'), tabBarIcon: tabIcon('folder') }} />
      <Tabs.Screen
        name="location"
        options={{ title: 'Location', href: shown('location'), tabBarIcon: tabIcon('location') }}
      />
    </Tabs>
  );
}
