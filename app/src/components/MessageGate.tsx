// A message from the owner. It covers the whole app until the member has confirmed it. The oldest comes first.
import { useEffect, useRef } from 'react';
import { Animated, BackHandler, Keyboard, Linking, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fmtDateTime } from '@/lib/format';
import { findLink } from '@/lib/meetings';
import { confirmHere } from '@/lib/messages';
import type { Message } from '@/lib/types';
import { t } from '@/text';
import { Appear, Button, IconTile, SLOW, Text, toast, useColors, usePresence } from '@/ui';

const TOO_SOON = 800;

export function MessageGate({ messages, owner }: { messages: Message[]; owner: string | null }) {
  const c = useColors();
  const { height } = useWindowDimensions();
  const waiting = messages[0] ?? null;
  const { shown, progress } = usePresence(waiting, { enter: SLOW, leave: SLOW });
  const isThere = waiting !== null;

  // A tap right after it has come was not for it: the finger may have tapped twice on the message before.
  const cameAt = useRef(0);
  useEffect(() => {
    cameAt.current = Date.now();
  }, [waiting?.id]);
  const confirm = (id: string) => {
    if (Date.now() - cameAt.current > TOO_SOON) confirmHere(id);
  };

  // Back leaves the app: there is nothing to go back to before this is confirmed.
  useEffect(() => {
    if (!isThere) return;
    Keyboard.dismiss();
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, [isThere]);

  if (!shown) return null;
  const link = findLink(shown.body);
  return (
    <Animated.View
      testID="message"
      pointerEvents={isThere ? 'auto' : 'none'}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: c.background,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }],
        },
      ]}
    >
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Appear key={shown.id} style={styles.message}>
            <IconTile name="megaphone" color={c.tintFill} size={64} />
            <View style={styles.head}>
              <Text variant="title1" align="center" accessibilityRole="header">
                {t.messages.from(owner)}
              </Text>
              <Text variant="subheadline" color="secondaryLabel" align="center">
                {fmtDateTime(shown.created_at)}
              </Text>
            </View>
            <View style={[styles.card, { backgroundColor: c.cell }]}>
              <Text variant="title3" weight="regular" selectable>
                {shown.body}
              </Text>
            </View>
            {link ? (
              <Button
                title={t.request.openLink}
                icon="open-outline"
                variant="tinted"
                size="medium"
                onPress={() => void Linking.openURL(link).catch(() => toast(t.request.cannotOpen))}
              />
            ) : null}
          </Appear>
        </ScrollView>
        <View style={styles.foot}>
          <Text variant="footnote" color="secondaryLabel" align="center">
            {messages.length > 1 ? t.messages.more(messages.length - 1) : t.messages.confirmFirst}
          </Text>
          <Button title={t.messages.confirm} icon="checkmark" onPress={() => confirm(shown.id)} />
        </View>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  body: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 28 },
  message: { alignItems: 'center', gap: 18 },
  head: { gap: 4 },
  card: { alignSelf: 'stretch', borderRadius: 22, padding: 20 },
  foot: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, gap: 12 },
});
