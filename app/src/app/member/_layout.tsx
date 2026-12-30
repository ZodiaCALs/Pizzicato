import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router/js-tabs';

import { keys, listMyRequests } from '@/lib/api';
import { useProfile } from '@/lib/session';
import type { Feature } from '@/lib/types';
import { t } from '@/text';
import { TAB_MOTION, TabBar, tabIcon } from '@/ui';

export default function MemberTabs() {
  const profile = useProfile();
  // The owner has suggested another time for a meeting. Stays on whatever screen is in front, as for the owner.
  const { data: count } = useQuery({
    queryKey: keys.myRequests,
    queryFn: () => listMyRequests(profile.id),
    select: (list) => list.filter((r) => r.waits_for === 'member').length,
  });
  const shown = (feature: Feature) => (profile.features.includes(feature) ? undefined : null);
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={TAB_MOTION}>
      <Tabs.Screen
        name="index"
        options={{ title: t.tabs.home, tabBarIcon: tabIcon('home'), tabBarBadge: count ? count : undefined }}
      />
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
