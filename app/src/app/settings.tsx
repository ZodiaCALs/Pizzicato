import { useQuery } from '@tanstack/react-query';
import * as Application from 'expo-application';
import { useState } from 'react';
import { Platform } from 'react-native';
import { Button, List, Text, useTheme } from 'react-native-paper';

import { useToast } from '@/components/toast';
import { Screen, Section } from '@/components/ui';
import { getAppSettings, keys } from '@/lib/api';
import { SUPABASE_URL } from '@/lib/config';
import { confirm } from '@/lib/confirm';
import { getDeviceName } from '@/lib/device';
import { setupNotifications } from '@/lib/notify';
import { useProfile, useSession } from '@/lib/session';
import { featureText } from '@/lib/account-text';

export default function SettingsScreen() {
  const theme = useTheme();
  const toast = useToast();
  const profile = useProfile();
  const { signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const isOwner = profile.role === 'owner';
  const settings = useQuery({ queryKey: keys.settings, queryFn: getAppSettings, enabled: isOwner });
  const server = SUPABASE_URL.replace(/^https?:\/\//, '');

  return (
    <Screen>
      <Section title="Account">
        <List.Item title={profile.display_name} description={`@${profile.username}`} left={(p) => <List.Icon {...p} icon="account-circle-outline" />} />
        <List.Item
          title={isOwner ? 'Owner' : 'Member'}
          description={isOwner ? 'You manage accounts, rooms, items, files and your location.' : featureText(profile)}
          descriptionNumberOfLines={3}
          left={(p) => <List.Icon {...p} icon={isOwner ? 'crown-outline' : 'badge-account-outline'} />}
        />
      </Section>
      <Section title="This phone">
        <List.Item
          title={getDeviceName()}
          description="Your account is signed in on this phone only. Signing in on another phone signs you out here."
          descriptionNumberOfLines={3}
          left={(p) => <List.Icon {...p} icon="cellphone-check" />}
        />
        {Platform.OS !== 'web' ? (
          <Button
            mode="outlined"
            icon="bell-cog-outline"
            onPress={async () => {
              const allowed = await setupNotifications();
              toast(allowed ? 'Notifications are on.' : 'Notifications are off. Turn them on in the phone settings for Pizzicato.');
            }}
          >
            Check notifications
          </Button>
        ) : null}
      </Section>
      {isOwner ? (
        <Section title="Times in notifications">
          <Text variant="bodyMedium">
            {`Times in notification texts use ${settings.data?.timezone ?? '…'}, taken from this phone when you sign in.`}
          </Text>
        </Section>
      ) : null}
      <Section title="About">
        <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {`Pizzicato ${Application.nativeApplicationVersion ?? ''}${server ? ` · ${server}` : ''}`}
        </Text>
      </Section>
      <Button
        mode="contained-tonal"
        icon="logout"
        loading={signingOut}
        disabled={signingOut}
        onPress={async () => {
          if (!(await confirm('Sign out?', 'You can sign in again with your username and password.', 'Sign out'))) return;
          setSigningOut(true);
          await signOut();
        }}
      >
        Sign out
      </Button>
    </Screen>
  );
}
