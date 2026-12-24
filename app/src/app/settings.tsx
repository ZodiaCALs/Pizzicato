import { useQuery } from '@tanstack/react-query';
import * as Application from 'expo-application';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppIconImage } from '@/components/AppIconImage';
import { Avatar } from '@/components/Avatar';
import { featureText } from '@/lib/account-text';
import { getAppSettings, keys } from '@/lib/api';
import { DESIGNS } from '@/lib/app-icons';
import { SUPABASE_URL } from '@/lib/config';
import { getDeviceName } from '@/lib/device';
import { setupNotifications } from '@/lib/notify';
import { openScreen } from '@/lib/open-screen';
import { useProfile, useSession } from '@/lib/session';
import { useAppIcon } from '@/lib/use-app-icon';
import { confirm, ListRow, ListSection, Screen, Text, toast, useColors } from '@/ui';

export default function SettingsScreen() {
  const c = useColors();
  const profile = useProfile();
  const { signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [icon] = useAppIcon();
  const isOwner = profile.role === 'owner';
  const settings = useQuery({ queryKey: keys.settings, queryFn: getAppSettings, enabled: isOwner });
  const server = SUPABASE_URL.replace(/^https?:\/\//, '');

  return (
    <Screen title="Settings">
      <ListSection>
        <View style={styles.profile}>
          <Avatar name={profile.display_name} size={60} />
          <View style={styles.flex}>
            <Text variant="title3">{profile.display_name}</Text>
            <Text variant="subheadline" color="secondaryLabel">
              {`@${profile.username} · ${isOwner ? 'Owner' : 'Member'}`}
            </Text>
          </View>
        </View>
        <ListRow
          title={isOwner ? 'You manage everything' : 'You can use'}
          subtitle={isOwner ? 'Accounts, rooms, items, files and your location.' : featureText(profile)}
          icon={isOwner ? 'ribbon-outline' : 'shield-checkmark-outline'}
          iconColor={isOwner ? c.orange : c.blue}
        />
      </ListSection>

      <ListSection
        header="This Phone"
        footer="Your account is signed in on this phone only. Signing in on another phone signs you out here."
      >
        <ListRow title="Device" value={getDeviceName()} icon="phone-portrait-outline" iconColor={c.gray} />
        <ListRow
          title="App Icon"
          value={DESIGNS.find((d) => d.value === icon.design)?.label}
          leading={<AppIconImage icon={icon} size={30} />}
          accessory="chevron"
          onPress={() => openScreen('/app-icon')}
        />
        {Platform.OS !== 'web' ? (
          <ListRow
            title="Check Notifications"
            icon="notifications"
            iconColor={c.red}
            accessory="chevron"
            onPress={async () => {
              const allowed = await setupNotifications();
              toast(allowed ? 'Notifications are on.' : 'Notifications are off. Turn them on in the phone settings for Pizzicato.');
            }}
          />
        ) : null}
      </ListSection>

      {isOwner ? (
        <ListSection footer="Times in notification texts use this time zone, taken from this phone when you sign in.">
          <ListRow title="Time Zone" value={settings.data?.timezone ?? '…'} icon="time-outline" iconColor={c.indigo} />
        </ListSection>
      ) : null}

      <ListSection header="About">
        <ListRow title="Version" value={Application.nativeApplicationVersion ?? '1.0.0'} icon="information-circle-outline" iconColor={c.gray} />
        {server ? <ListRow title="Server" value={server} icon="server-outline" iconColor={c.gray} /> : null}
      </ListSection>

      <ListSection>
        <ListRow
          title={signingOut ? 'Signing Out…' : 'Sign Out'}
          destructive
          centered
          disabled={signingOut}
          onPress={async () => {
            if (!(await confirm('Sign Out?', 'You can sign in again with your username and password.', 'Sign Out'))) return;
            setSigningOut(true);
            await signOut();
          }}
        />
      </ListSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
});
