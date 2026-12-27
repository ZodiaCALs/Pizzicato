// Covers the app until you confirm that it is you. Android asks at once, and again each time you come back to it.
import { useEffect, useState } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { askPerson, mayAsk } from '@/lib/lock';
import { needsRestart } from '@/lib/needs-restart';
import { setUpScreenLock, type PhoneAnswer } from '@/lib/phone-check';
import { useSession } from '@/lib/session';
import { t } from '@/text';
import { Button, Empty, useColors } from '@/ui';

// What the page says instead when the last answer was not a good one.
function problemOf(answer: PhoneAnswer | null): string | null {
  if (answer === 'tooManyAttempts') return t.lock.tooManyAttempts;
  return answer === 'failed' ? t.lock.failed : null;
}

export function Lock() {
  const c = useColors();
  const { signOut } = useSession();
  const [answer, setAnswer] = useState<PhoneAnswer | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const ask = async () => setAnswer(await askPerson());

  useEffect(() => {
    const askByItself = async () => {
      if (mayAsk() && !needsRestart()) setAnswer(await askPerson());
    };
    const frame = requestAnimationFrame(askByItself);
    const subscription = AppState.addEventListener('change', askByItself);
    return () => {
      cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    Keyboard.dismiss();
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const noScreenLock = answer === 'noScreenLock';
  return (
    <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]}>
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
  actions: { gap: 6, alignItems: 'center' },
});
