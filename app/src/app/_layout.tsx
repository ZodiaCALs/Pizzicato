import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { Button, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { darkTheme, lightTheme, navigationTheme } from '@/components/theme';
import { ToastProvider } from '@/components/toast';
import { Empty, Loading, styles } from '@/components/ui';
import { startBackgroundChecks } from '@/lib/background';
import { IS_CONFIGURED } from '@/lib/config';
import { useLiveUpdates } from '@/lib/live';
import { setupNotifications, useNotificationTaps } from '@/lib/notify';
import { queryClient } from '@/lib/query';
import { SessionProvider, useSession } from '@/lib/session';

void SplashScreen.preventAutoHideAsync();

export const unstable_settings = { anchor: 'index' };

export default function RootLayout() {
  const scheme = useColorScheme();
  const paper = scheme === 'dark' ? darkTheme : lightTheme;
  return (
    <SafeAreaProvider>
      <PaperProvider theme={paper}>
        <ThemeProvider value={navigationTheme(paper)}>
          <QueryClientProvider client={queryClient}>
            <SessionProvider>
              <ToastProvider>
                <AppNavigator />
              </ToastProvider>
            </SessionProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </PaperProvider>
      <StatusBar style="auto" />
    </SafeAreaProvider>
  );
}

function AppNavigator() {
  const { state, retry, signOut } = useSession();

  useEffect(() => {
    if (state.status !== 'loading') void SplashScreen.hideAsync();
  }, [state.status]);

  if (!IS_CONFIGURED) {
    return (
      <SafeAreaView style={styles.flex}>
        <Empty
          icon="cog-off-outline"
          title="Pizzicato is not set up yet"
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
          icon="wifi-off"
          title="No connection"
          message={state.message}
          action={
            <>
              <Button mode="contained" onPress={retry}>
                Try again
              </Button>
              <Button onPress={() => void signOut()}>Sign out</Button>
            </>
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
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Protected guard={!signedIn} redirectTo={home}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={isOwner} redirectTo={home}>
          <Stack.Screen name="owner" options={{ headerShown: false, title: 'Home' }} />
          <Stack.Screen name="room-edit" options={{ title: 'Room' }} />
          <Stack.Screen name="item-edit" options={{ title: 'Item' }} />
          <Stack.Screen name="share" options={{ title: 'Share' }} />
          <Stack.Screen name="set-location" options={{ title: 'Your location' }} />
          <Stack.Screen name="account/new" options={{ title: 'New account' }} />
          <Stack.Screen name="account/[id]" options={{ title: 'Account' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !isOwner} redirectTo={home}>
          <Stack.Screen name="member" options={{ headerShown: false, title: 'Home' }} />
          <Stack.Screen name="room-request" options={{ title: 'Request a room' }} />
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
