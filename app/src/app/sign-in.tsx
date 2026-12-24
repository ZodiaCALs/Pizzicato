import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '@/lib/session';
import { Button, FieldButton, FieldRow, FormError, Icon, ListSection, Notice, Text, useColors } from '@/ui';

export default function SignIn() {
  const c = useColors();
  const { state, signIn } = useSession();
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
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={[styles.appIcon, { backgroundColor: c.tintFill }]}>
              <Icon name="musical-notes" size={50} color="#FFFFFF" />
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
  appIcon: {
    width: 96,
    height: 96,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    boxShadow: '0 10px 24px rgba(88,86,214,0.35)',
    backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 100%)',
  },
  notice: { marginHorizontal: 16, marginTop: 20 },
  form: { marginTop: 22 },
  button: { marginHorizontal: 16, marginTop: 22 },
  hint: { marginTop: 18, paddingHorizontal: 32 },
});
