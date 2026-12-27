import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIconImage } from '@/components/AppIconImage';
import { useSession } from '@/lib/session';
import { useAppIcon } from '@/lib/use-app-icon';
import { useLanguage } from '@/lib/use-language';
import { LANGUAGES, t } from '@/text';
import { Button, FieldButton, FieldRow, FormError, ListSection, Notice, showActions, Text, useColors } from '@/ui';

export default function SignIn() {
  const c = useColors();
  const { state, signIn } = useSession();
  const [icon] = useAppIcon();
  const language = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isShown, setIsShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const notice = state.status === 'signed_out' ? state.notice : null;

  // React Native loses a new kind of keyboard if it has to show the password in the same step.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setIsShown(showPassword));
    return () => cancelAnimationFrame(frame);
  }, [showPassword]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(username, password);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={styles.appIcon}>
              <AppIconImage icon={icon} size={96} />
            </View>
            <Text variant="largeTitle" align="center">
              Pizzicato
            </Text>
            <Text variant="body" color="secondaryLabel" align="center">
              {t.signIn.intro}
            </Text>
          </View>
          {notice ? (
            <Notice tone="warning" style={styles.notice}>
              {notice}
            </Notice>
          ) : null}
          <ListSection style={styles.form}>
            <FieldRow
              placeholder={t.signIn.username}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              keyboardType="visible-password" // the keyboard with a to z, also in Japanese, Korean and Chinese
              returnKeyType="next"
            />
            <FieldRow
              placeholder={t.signIn.password}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              keyboardType={showPassword && isShown ? 'visible-password' : 'default'}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              trailing={
                <FieldButton
                  icon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  onPress={() => setShowPassword(!showPassword)}
                  accessibilityLabel={showPassword ? t.signIn.hidePassword : t.signIn.showPassword}
                />
              }
            />
          </ListSection>
          <FormError error={error} />
          <Button title={t.signIn.title} onPress={() => void submit()} loading={busy} style={styles.button} />
          <Text variant="footnote" color="secondaryLabel" align="center" style={styles.hint}>
            {t.signIn.onePhone}
          </Text>
          <Button
            title={language.name}
            accessibilityLabel={`${t.language.title}, ${language.name}`}
            icon="globe-outline"
            variant="plain"
            size="medium"
            onPress={() =>
              void showActions({
                title: t.language.title,
                actions: [{ value: null, label: t.language.likePhone }, ...LANGUAGES].map(({ value, label }) => ({
                  label,
                  selected: value === language.chosen,
                  onPress: () => language.choose(value),
                })),
              })
            }
            style={styles.language}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', paddingVertical: 32, maxWidth: 520, width: '100%', alignSelf: 'center' },
  brand: { alignItems: 'center', gap: 8, paddingHorizontal: 32, marginBottom: 8 },
  appIcon: { borderRadius: 22, marginBottom: 14, boxShadow: '0 10px 24px rgba(0,0,0,0.22)' },
  notice: { marginHorizontal: 16, marginTop: 20 },
  form: { marginTop: 22 },
  button: { marginHorizontal: 16, marginTop: 22 },
  hint: { marginTop: 18, paddingHorizontal: 32 },
  language: { marginTop: 14, alignSelf: 'center' },
});
