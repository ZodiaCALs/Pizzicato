import * as Application from 'expo-application';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppIconImage } from '@/components/AppIconImage';
import { Avatar } from '@/components/Avatar';
import { featureText } from '@/lib/account-text';
import { SUPABASE_URL } from '@/lib/config';
import { getDeviceName } from '@/lib/device';
import { setupNotifications } from '@/lib/notify';
import { openScreen } from '@/lib/open-screen';
import { phoneZone } from '@/lib/phone-zone';
import { useProfile, useSession } from '@/lib/session';
import { useAppIcon } from '@/lib/use-app-icon';
import { useLanguage } from '@/lib/use-language';
import { zoneName } from '@/lib/zones';
import { t } from '@/text';
import { confirm, ListRow, ListSection, Screen, Text, toast, useColors } from '@/ui';

export default function SettingsScreen() {
  const c = useColors();
  const profile = useProfile();
  const { signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  const [icon] = useAppIcon();
  const language = useLanguage();
  const isOwner = profile.role === 'owner';
  const zone = phoneZone();
  const server = SUPABASE_URL.replace(/^https?:\/\//, '');

  return (
    <Screen title={t.settings.title}>
      <ListSection>
        <View style={styles.profile}>
          <Avatar name={profile.display_name} size={60} />
          <View style={styles.flex}>
            <Text variant="title3">{profile.display_name}</Text>
            <Text variant="subheadline" color="secondaryLabel">
              {`@${profile.username} · ${isOwner ? t.settings.owner : t.settings.member}`}
            </Text>
          </View>
        </View>
        <ListRow
          title={isOwner ? t.settings.ownerCan : t.settings.memberCan}
          subtitle={isOwner ? t.settings.ownerCanText : featureText(profile)}
          icon={isOwner ? 'ribbon-outline' : 'shield-checkmark-outline'}
          iconColor={isOwner ? c.orange : c.blue}
        />
        {isOwner ? (
          <ListRow
            title={t.settings.yourAccount}
            icon="person-circle-outline"
            iconColor={c.blue}
            accessory="chevron"
            onPress={() => openScreen({ pathname: '/account/[id]', params: { id: profile.id } })}
          />
        ) : null}
        <ListRow
          title={t.settings.lock}
          subtitle={profile.needs_lock === false ? t.settings.lockOff : t.settings.lockOn}
          icon="finger-print"
          iconColor={c.green}
        />
      </ListSection>

      <ListSection header={t.settings.thisPhone} footer={t.settings.thisPhoneText}>
        <ListRow title={t.settings.device} value={getDeviceName()} icon="phone-portrait-outline" iconColor={c.gray} />
        <ListRow
          title={t.appIcon.title}
          value={t.appIcon.designs[icon.design]}
          leading={<AppIconImage icon={icon} size={30} />}
          accessory="chevron"
          onPress={() => openScreen('/app-icon')}
        />
        <ListRow
          title={t.language.title}
          value={language.name}
          icon="globe-outline"
          iconColor={c.blue}
          accessory="chevron"
          onPress={() => openScreen('/language')}
        />
        {Platform.OS !== 'web' ? (
          <ListRow
            title={t.settings.checkNotifications}
            icon="notifications"
            iconColor={c.red}
            accessory="chevron"
            onPress={async () => {
              const allowed = await setupNotifications();
              toast(allowed ? t.settings.notificationsOn : t.settings.notificationsOff);
            }}
          />
        ) : null}
      </ListSection>

      {zone ? (
        <ListSection footer={t.settings.timeZoneText}>
          <ListRow title={t.settings.timeZone} value={zoneName(zone)} icon="time-outline" iconColor={c.indigo} />
        </ListSection>
      ) : null}

      <ListSection header={t.settings.about}>
        <ListRow
          title={t.settings.version}
          value={Application.nativeApplicationVersion ?? '–'}
          icon="information-circle-outline"
          iconColor={c.gray}
        />
        {server ? <ListRow title={t.settings.server} value={server} icon="server-outline" iconColor={c.gray} /> : null}
      </ListSection>

      <ListSection>
        <ListRow
          title={signingOut ? t.settings.signingOut : t.settings.signOut}
          destructive
          centered
          disabled={signingOut}
          onPress={async () => {
            if (!(await confirm(t.settings.signOutQuestion, t.settings.signOutText, t.settings.signOut))) return;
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
