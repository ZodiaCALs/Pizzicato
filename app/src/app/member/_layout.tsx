import { Tabs } from 'expo-router/js-tabs';

import { HeaderActions } from '@/components/HeaderActions';
import { tabIcon } from '@/components/tabIcon';
import { useProfile } from '@/lib/session';
import type { Feature } from '@/lib/types';

export default function MemberTabs() {
  const profile = useProfile();
  const shown = (feature: Feature) => (profile.features.includes(feature) ? undefined : null);
  return (
    <Tabs screenOptions={{ headerRight: () => <HeaderActions /> }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline') }} />
      <Tabs.Screen name="rooms" options={{ title: 'Rooms', href: shown('rooms'), tabBarIcon: tabIcon('door') }} />
      <Tabs.Screen
        name="items"
        options={{ title: 'Rent', href: shown('rentals'), tabBarIcon: tabIcon('package-variant-closed') }}
      />
      <Tabs.Screen
        name="files"
        options={{ title: 'Files', href: shown('files'), tabBarIcon: tabIcon('folder-account-outline') }}
      />
      <Tabs.Screen
        name="location"
        options={{ title: 'Location', href: shown('location'), tabBarIcon: tabIcon('map-marker-outline') }}
      />
    </Tabs>
  );
}
