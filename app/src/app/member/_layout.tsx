import { Tabs } from 'expo-router/js-tabs';

import { useProfile } from '@/lib/session';
import type { Feature } from '@/lib/types';
import { t } from '@/text';
import { TAB_MOTION, TabBar, tabIcon } from '@/ui';

export default function MemberTabs() {
  const profile = useProfile();
  const shown = (feature: Feature) => (profile.features.includes(feature) ? undefined : null);
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={TAB_MOTION}>
      <Tabs.Screen name="index" options={{ title: t.tabs.home, tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="rooms" options={{ title: t.tabs.rooms, href: shown('rooms'), tabBarIcon: tabIcon('key') }} />
      <Tabs.Screen
        name="meetings"
        options={{ title: t.tabs.meetings, href: shown('meetings'), tabBarIcon: tabIcon('calendar') }}
      />
      <Tabs.Screen name="items" options={{ title: t.tabs.rent, href: shown('rentals'), tabBarIcon: tabIcon('cube') }} />
      <Tabs.Screen name="files" options={{ title: t.tabs.files, href: shown('files'), tabBarIcon: tabIcon('folder') }} />
      <Tabs.Screen
        name="location"
        options={{ title: t.tabs.location, href: shown('location'), tabBarIcon: tabIcon('location') }}
      />
    </Tabs>
  );
}
