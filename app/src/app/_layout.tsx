import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack, ThemeProvider as NavigationThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Lock } from '@/components/Lock';
import { MessageGate } from '@/components/MessageGate';
import { keys, listActive } from '@/lib/api';
import { startBackgroundChecks } from '@/lib/background';
import { IS_CONFIGURED } from '@/lib/config';
import { useFontsReady } from '@/lib/fonts';
import { useLiveUpdates } from '@/lib/live';
import { useLocked, windowClosed } from '@/lib/lock';
import { useMessagesToConfirm } from '@/lib/messages';
import { setupNotifications, useNotificationTaps } from '@/lib/notify';
import { usePhoneWatch } from '@/lib/phone-watch';
import { queryClient } from '@/lib/query';
import { useLeadChoices } from '@/lib/reminder-choices';
import { planReminders } from '@/lib/reminders';
import { SessionProvider, useSession } from '@/lib/session';
import type { Role } from '@/lib/types';
import { lookByItself } from '@/lib/update';
import { t } from '@/text';
import { Button, Empty, Loading, navigationTheme, OverlayHost, ThemeProvider, toast, ToastHost, useColors } from '@/ui';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 200, fade: true });

export default function RootLayout() {
  useEffect(() => windowClosed, []);
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Themed>
          <QueryClientProvider client={queryClient}>
            <SessionProvider>
              <App />
              <PhoneWatch />
              <UpdateWatch />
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

// Only a sign-in is locked: without one, there is nothing to protect. The owner decides for which accounts.
function useIsLocked(): boolean {
  const { state } = useSession();
  return useLocked() && state.status === 'signed_in' && state.profile.needs_lock !== false;
}

// Under the lock and under a message that has to be confirmed, everything goes on, but nobody can see it, touch it or
// have it read to them.
function App() {
  const fontsReady = useFontsReady();
  const { state } = useSession();
  const profile = state.status === 'signed_in' ? state.profile : null;
  const messages = useMessagesToConfirm(profile);
  const locked = useIsLocked();
  const covered = locked || messages.length > 0;

  return (
    <>
      <View style={styles.flex} collapsable={false} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        {fontsReady ? <AppNavigator /> : null}
        <OverlayHost />
        {covered ? null : <ToastHost />}
      </View>
      {fontsReady ? (
        <>
          <View
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
            importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
          >
            <MessageGate messages={messages} owner={profile?.owner_name ?? null} />
          </View>
          <Lock locked={locked} />
        </>
      ) : null}
    </>
  );
}

// Forms slide up from the bottom, like sheets; everything else slides in from the right.
const FORM = { animation: 'slide_from_bottom', gestureDirection: 'vertical' } as const;

function AppNavigator() {
  const { state } = useSession();
  const locked = useIsLocked();
  const noScreens = !IS_CONFIGURED || state.status === 'offline';
  const waiting = state.status === 'signed_in' && !state.checked && !locked;

  useEffect(() => {
    if (noScreens) SplashScreen.hide();
  }, [noScreens]);

  // The app opened with what it showed last. Say so if the server does not answer.
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => toast(t.start.stillWaiting), 5000);
    return () => clearTimeout(timer);
  }, [waiting]);

  if (!IS_CONFIGURED) {
    return (
      <SafeAreaView style={styles.flex}>
        <Empty icon="construct-outline" title={t.start.notSetUp} message={t.start.notSetUpText} />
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
      {signedIn ? <Reminders role={state.profile.role} /> : null}
      <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right' }}>
        {/* The start page is never shown. The first screen takes its place before anything is drawn, so
            the splash screen gives way to a finished page, not to one that still fades in. */}
        <Stack.Protected guard={false} redirectTo={home}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo={home}>
          <Stack.Screen name="sign-in" options={{ title: t.signIn.title, animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={isOwner} redirectTo={home}>
          <Stack.Screen name="owner" options={{ title: t.tabs.home, animation: 'fade' }} />
          <Stack.Screen name="room-edit" options={{ title: t.rooms.room, ...FORM }} />
          <Stack.Screen name="meetings" options={{ title: t.meetings.title }} />
          <Stack.Screen name="meeting-hours" options={{ title: t.meetingHours.title, ...FORM }} />
          <Stack.Screen name="item-edit" options={{ title: t.items.item, ...FORM }} />
          <Stack.Screen name="share" options={{ title: t.share.share }} />
          <Stack.Screen name="downloads" options={{ title: t.downloads.title }} />
          <Stack.Screen name="set-location" options={{ title: t.setLocation.title, ...FORM }} />
          <Stack.Screen name="location-share" options={{ title: t.shareLocation.title, ...FORM }} />
          <Stack.Screen name="location-ask" options={{ title: t.askLocation.title, ...FORM }} />
          <Stack.Screen name="account/new" options={{ title: t.accounts.newTitle, ...FORM }} />
          <Stack.Screen name="account/password" options={{ title: t.password.title, ...FORM }} />
          <Stack.Screen name="account/[id]" options={{ title: t.accounts.account }} />
          <Stack.Screen name="message/new" options={{ title: t.messages.newTitle, ...FORM }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !isOwner} redirectTo={home}>
          <Stack.Screen name="member" options={{ title: t.tabs.home, animation: 'fade' }} />
          <Stack.Screen name="room-request" options={{ title: t.visit.title, ...FORM }} />
          <Stack.Screen name="meeting-request" options={{ title: t.meetings.book, ...FORM }} />
          <Stack.Screen name="meeting-time" options={{ title: t.meetingTime.title, ...FORM }} />
          <Stack.Screen name="send-location" options={{ title: t.sendLocation.title, ...FORM }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn} redirectTo={home}>
          <Stack.Screen name="request/[id]" options={{ title: t.request.title }} />
          <Stack.Screen name="item/[id]" options={{ title: t.items.item }} />
          <Stack.Screen name="folder/[id]" options={{ title: t.files.folder }} />
          <Stack.Screen name="place" options={{ title: t.location.place }} />
          <Stack.Screen name="pick-place" options={{ title: t.pickPlace.title, ...FORM }} />
          <Stack.Screen name="messages" options={{ title: t.messages.title }} />
          <Stack.Screen name="message/[id]" options={{ title: t.messages.message }} />
          <Stack.Screen name="notifications" options={{ title: t.notifications.title }} />
          <Stack.Screen name="settings" options={{ title: t.settings.title }} />
          <Stack.Screen name="app-icon" options={{ title: t.appIcon.title }} />
          <Stack.Screen name="language" options={{ title: t.language.title }} />
          <Stack.Screen name="reminders" options={{ title: t.reminders.usual }} />
          <Stack.Screen name="update" options={{ title: t.update.title }} />
        </Stack.Protected>
      </Stack>
      {signedIn ? <NotificationTaps who={state.profile.role} /> : null}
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
        title={t.start.cannotConnect}
        message={message}
        action={
          <View style={styles.actions}>
            <Button title={t.kit.tryAgain} onPress={retry} disabled={signingOut} />
            <Button
              title={t.settings.signOut}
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
function NotificationTaps({ who }: { who: Role }) {
  useNotificationTaps(useHasStarted(), who);
  return null;
}

function PhoneWatch() {
  usePhoneWatch();
  return null;
}

function Updates({ userId }: { userId: string }) {
  const locked = useIsLocked();
  const isSetUp = useRef(false);
  useLiveUpdates(userId);
  // Android may ask whether the app can send notifications. That waits for its other question.
  useEffect(() => {
    if (locked || isSetUp.current) return;
    isSetUp.current = true;
    void setupNotifications().then((allowed) => {
      if (allowed) void startBackgroundChecks();
    });
  }, [locked]);
  return null;
}

// Keeps the phone's reminders in step with the meetings that are booked. It stays on whatever page is in front, and works
// with the saved meetings when there is no connection.
function Reminders({ role }: { role: Role }) {
  const { data, dataUpdatedAt } = useQuery({ queryKey: keys.active('meeting'), queryFn: () => listActive('meeting') });
  const choices = useLeadChoices();
  // Also when the same meetings have come again: a reminder is planned in another way when its time comes near.
  useEffect(() => {
    if (data) void planReminders(data, role);
  }, [data, dataUpdatedAt, role, choices]);
  return null;
}

// Looks for a new version of the app, if that is wanted.
function UpdateWatch() {
  useEffect(() => {
    void lookByItself();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void lookByItself();
    });
    return () => subscription.remove();
  }, []);
  return null;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { gap: 6, alignItems: 'center' },
});
