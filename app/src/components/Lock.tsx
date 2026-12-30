// Covers the app until you confirm that it is you. Android asks at once, and again each time you come back to it.
import { useEffect, useState } from 'react';
import { Animated, AppState, BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { askPerson, mayAsk } from '@/lib/lock';
import { needsRestart } from '@/lib/needs-restart';
import { setUpScreenLock, type PhoneAnswer } from '@/lib/phone-check';
import { useSession } from '@/lib/session';
import { t } from '@/text';
import { Button, Empty, NORMAL, useColors, usePresence } from '@/ui';

// What the page says instead when the last answer was not a good one.
function problemOf(answer: PhoneAnswer | null): string | null {
  if (answer === 'tooManyAttempts') return t.lock.tooManyAttempts;
  return answer === 'failed' ? t.lock.failed : null;
}

// It is there at once, so that nobody sees what is under it. When it opens, it comes towards you and fades.
export function Lock({ locked }: { locked: boolean }) {
  const c = useColors();
  const { shown, progress } = usePresence(locked ? true : null, { enter: 0, leave: NORMAL });
  if (!shown) return null;
  return (
    <Animated.View
      testID="lock"
      pointerEvents={locked ? 'auto' : 'none'}
      importantForAccessibility={locked ? 'auto' : 'no-hide-descendants'}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: c.background,
          opacity: progress,
          transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }) }],
        },
      ]}
    >
      <LockPage active={locked} />
    </Animated.View>
  );
}

function LockPage({ active }: { active: boolean }) {
  const { signOut } = useSession();
  const [answer, setAnswer] = useState<PhoneAnswer | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const ask = async () => setAnswer(await askPerson());

  useEffect(() => {
    if (!active) return;
    const askByItself = async () => {
      if (mayAsk() && !needsRestart()) setAnswer(await askPerson());
    };
    const frame = requestAnimationFrame(askByItself);
    const subscription = AppState.addEventListener('change', askByItself);
    return () => {
      cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    Keyboard.dismiss();
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, [active]);

  const noScreenLock = answer === 'noScreenLock';
  return (
    <SafeAreaView style={styles.page}>
      <Empty
        icon="lock-closed-outline"
        title={noScreenLock ? t.lock.noScreenLock : t.lock.title}
        message={noScreenLock ? t.lock.noScreenLockText : (problemOf(answer) ?? t.lock.text)}
        action={
          <View style={styles.actions}>
            <Button
              title={noScreenLock ? t.lock.openSettings : t.lock.unlock}
              onPress={noScreenLock ? setUpScreenLock : ask}
              disabled={signingOut}
            />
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

const styles = StyleSheet.create({
  page: { flex: 1 },
  actions: { gap: 6, alignItems: 'center' },
});
