import { QueryClientProvider } from '@tanstack/react-query';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack, ThemeProvider as NavigationThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { startBackgroundChecks } from '@/lib/background';
import { IS_CONFIGURED } from '@/lib/config';
import { useFontsReady } from '@/lib/fonts';
import { useLiveUpdates } from '@/lib/live';
import { setupNotifications, useNotificationTaps } from '@/lib/notify';
import { queryClient } from '@/lib/query';
import { SessionProvider, useSession } from '@/lib/session';
import { useZoneWatch } from '@/lib/zone-watch';
import { Button, Empty, Loading, navigationTheme, OverlayHost, ThemeProvider, toast, ToastHost, useColors } from '@/ui';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 200, fade: true });

export default function RootLayout() {
  const fontsReady = useFontsReady();
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Themed>
          <QueryClientProvider client={queryClient}>
            <SessionProvider>
              {fontsReady ? <AppNavigator /> : null}
              <OverlayHost />
              <ToastHost />
              <ZoneWatch />
            </SessionProvider>
          </QueryClientProvider>
        </Themed>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Themed({ children }: { children: ReactNode }) {
  const c = useColors();
  // The window behind the screens follows light and dark mode, so screen
  // transitions and the keyboard never flash the other color.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.background);
  }, [c.background]);
  return (
    <NavigationThemeProvider value={navigationTheme(c)}>
      <View style={[styles.flex, { backgroundColor: c.background }]}>{children}</View>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <NavigationBar style={c.dark ? 'light' : 'dark'} />
    </NavigationThemeProvider>
  );
}

// Forms slide up from the bottom, like sheets; everything else slides in from the right.
const FORM = { animation: 'slide_from_bottom', gestureDirection: 'vertical' } as const;

function AppNavigator() {
  const { state } = useSession();
  const noScreens = !IS_CONFIGURED || state.status === 'offline';
  const waiting = state.status === 'signed_in' && !state.checked;

  useEffect(() => {
    if (noScreens) SplashScreen.hide();
  }, [noScreens]);

  // The app opened with what it showed last. Say so if the server does not answer.
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => toast('Still waiting for the server. This is what was saved on this phone.'), 5000);
    return () => clearTimeout(timer);
  }, [waiting]);

  if (!IS_CONFIGURED) {
    return (
      <SafeAreaView style={styles.flex}>
        <Empty
          icon="construct-outline"
          title="Pizzicato Is Not Set Up Yet"
          message="This copy of the app is not connected to a server. Steps 1 to 6 in the README show how to set one up and build the app again."
        />
      </SafeAreaView>
    );
  }
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'offline') return <CannotConnect message={state.message} />;

  const signedIn = state.status === 'signed_in';
  const isOwner = signedIn && state.profile.role === 'owner';
  // Where a screen that is no longer allowed goes, in the same render.
  const home = !signedIn ? 'sign-in' : isOwner ? 'owner' : 'member';

  return (
    <>
      <SplashEnd />
      {signedIn && state.checked ? <Updates userId={state.profile.id} /> : null}
      <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right' }}>
        {/* The start page is never shown. The first screen takes its place before anything is drawn, so
            the splash screen gives way to a finished page, not to one that still fades in. */}
        <Stack.Protected guard={false} redirectTo={home}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo={home}>
          <Stack.Screen name="sign-in" options={{ title: 'Sign In', animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={isOwner} redirectTo={home}>
          <Stack.Screen name="owner" options={{ title: 'Home', animation: 'fade' }} />
          <Stack.Screen name="room-edit" options={{ title: 'Room', ...FORM }} />
          <Stack.Screen name="meetings" options={{ title: 'Meetings' }} />
          <Stack.Screen name="meeting-hours" options={{ title: 'Meeting Hours', ...FORM }} />
          <Stack.Screen name="item-edit" options={{ title: 'Item', ...FORM }} />
          <Stack.Screen name="share" options={{ title: 'Share' }} />
          <Stack.Screen name="set-location" options={{ title: 'Your Location', ...FORM }} />
          <Stack.Screen name="location-share" options={{ title: 'Share Location', ...FORM }} />
          <Stack.Screen name="account/new" options={{ title: 'New Account', ...FORM }} />
          <Stack.Screen name="account/[id]" options={{ title: 'Account' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !isOwner} redirectTo={home}>
          <Stack.Screen name="member" options={{ title: 'Home', animation: 'fade' }} />
          <Stack.Screen name="room-request" options={{ title: 'Request a Room', ...FORM }} />
          <Stack.Screen name="meeting-request" options={{ title: 'Book a Meeting', ...FORM }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn} redirectTo={home}>
          <Stack.Screen name="request/[id]" options={{ title: 'Request' }} />
          <Stack.Screen name="item/[id]" options={{ title: 'Item' }} />
          <Stack.Screen name="folder/[id]" options={{ title: 'Folder' }} />
          <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="app-icon" options={{ title: 'App Icon' }} />
        </Stack.Protected>
      </Stack>
      {signedIn ? <NotificationTaps /> : null}
    </>
  );
}

function CannotConnect({ message }: { message: string }) {
  const { retry, signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);
  return (
    <SafeAreaView style={styles.flex}>
      <Empty
        icon="cloud-offline-outline"
        title="Cannot Connect"
        message={message}
        action={
          <View style={styles.actions}>
            <Button title="Try Again" onPress={retry} disabled={signingOut} />
            <Button
              title="Sign Out"
              variant="plain"
              loading={signingOut}
              onPress={() => {
                setSigningOut(true);
                void signOut();
              }}
            />
          </View>
        }
      />
    </SafeAreaView>
  );
}

// The app starts at "/", until the first screen has taken the place of the start page.
function useHasStarted(): boolean {
  return usePathname() !== '/';
}

// Takes the splash screen away once a screen is drawn under it.
function SplashEnd() {
  const started = useHasStarted();
  useEffect(() => {
    if (!started) return;
    const frame = requestAnimationFrame(() => SplashScreen.hide());
    return () => cancelAnimationFrame(frame);
  }, [started]);
  return null;
}

// Opens what was tapped on top of the first screen, once that is there, so that Back leads to it.
function NotificationTaps() {
  useNotificationTaps(useHasStarted());
  return null;
}

function ZoneWatch() {
  useZoneWatch(useSession().keep);
  return null;
}

function Updates({ userId }: { userId: string }) {
  useLiveUpdates(userId);
  useEffect(() => {
    void setupNotifications().then((allowed) => {
      if (allowed) void startBackgroundChecks();
    });
  }, []);
  return null;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { gap: 6, alignItems: 'center' },
});
