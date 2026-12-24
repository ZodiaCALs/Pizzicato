import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIconImage } from '@/components/AppIconImage';
import { useSession } from '@/lib/session';
import { useAppIcon } from '@/lib/use-app-icon';
import { Button, FieldButton, FieldRow, FormError, ListSection, Notice, Text, useColors } from '@/ui';

export default function SignIn() {
  const c = useColors();
  const { state, signIn } = useSession();
  const [icon] = useAppIcon();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const notice = state.status === 'signed_out' ? state.notice : null;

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
              Sign in with the account you were given.
            </Text>
          </View>
          {notice ? (
            <Notice tone="warning" style={styles.notice}>
              {notice}
            </Notice>
          ) : null}
          <ListSection style={styles.form}>
            <FieldRow
              placeholder="Username"
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
            />
            <FieldRow
              placeholder="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              trailing={
                <FieldButton
                  icon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  onPress={() => setShowPassword(!showPassword)}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                />
              }
            />
          </ListSection>
          <FormError error={error} />
          <Button title="Sign In" onPress={() => void submit()} loading={busy} style={styles.button} />
          <Text variant="footnote" color="secondaryLabel" align="center" style={styles.hint}>
            An account can be signed in on one phone at a time. Signing in here signs it out everywhere else.
          </Text>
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
});
