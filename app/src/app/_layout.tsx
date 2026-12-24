import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { startBackgroundChecks } from '@/lib/background';
import { IS_CONFIGURED } from '@/lib/config';
import { useLiveUpdates } from '@/lib/live';
import { setupNotifications, useNotificationTaps } from '@/lib/notify';
import { queryClient } from '@/lib/query';
import { SessionProvider, useSession } from '@/lib/session';
import { Button, Empty, Loading, navigationTheme, OverlayHost, ThemeProvider, ToastHost, useColors } from '@/ui';

void SplashScreen.preventAutoHideAsync();

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    ...Ionicons.font,
  });
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Themed>
          <QueryClientProvider client={queryClient}>
            <SessionProvider>
              {fontsLoaded || fontError ? <AppNavigator /> : null}
              <OverlayHost />
              <ToastHost />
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
    </NavigationThemeProvider>
  );
}

// Forms slide up from the bottom, like sheets; everything else slides in from the right.
const FORM = { animation: 'slide_from_bottom', gestureDirection: 'vertical' } as const;

function AppNavigator() {
  const { state, retry, signOut } = useSession();

  useEffect(() => {
    if (state.status !== 'loading') void SplashScreen.hideAsync();
  }, [state.status]);

  if (!IS_CONFIGURED) {
    return (
      <SafeAreaView style={styles.flex}>
        <Empty
          icon="construct-outline"
          title="Pizzicato Is Not Set Up Yet"
          message="This copy of the app was built without the server address. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY in app/.env and build it again (see README)."
        />
      </SafeAreaView>
    );
  }
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'offline') {
    return (
      <SafeAreaView style={styles.flex}>
        <Empty
          icon="cloud-offline-outline"
          title="No Connection"
          message={state.message}
          action={
            <View style={styles.actions}>
              <Button title="Try Again" onPress={retry} />
              <Button title="Sign Out" variant="plain" onPress={() => void signOut()} />
            </View>
          }
        />
      </SafeAreaView>
    );
  }

  const signedIn = state.status === 'signed_in';
  const isOwner = signedIn && state.profile.role === 'owner';
  // Where a screen that is no longer allowed goes, in the same render.
  const home = !signedIn ? 'sign-in' : isOwner ? 'owner' : 'member';

  return (
    <>
      {signedIn ? <SignedInEffects userId={state.profile.id} /> : null}
      <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right' }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!signedIn} redirectTo={home}>
          <Stack.Screen name="sign-in" options={{ title: 'Sign In', animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={isOwner} redirectTo={home}>
          <Stack.Screen name="owner" options={{ title: 'Home', animation: 'fade' }} />
          <Stack.Screen name="room-edit" options={{ title: 'Room', ...FORM }} />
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
        </Stack.Protected>
        <Stack.Protected guard={signedIn} redirectTo={home}>
          <Stack.Screen name="request/[id]" options={{ title: 'Request' }} />
          <Stack.Screen name="item/[id]" options={{ title: 'Item' }} />
          <Stack.Screen name="folder/[id]" options={{ title: 'Folder' }} />
          <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

function SignedInEffects({ userId }: { userId: string }) {
  useLiveUpdates(userId);
  useNotificationTaps(true);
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
