import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Checkbox, HelperText, TextInput } from 'react-native-paper';

import { CredentialsDialog } from '@/components/CredentialsDialog';
import { FormError, Screen, Section } from '@/components/ui';
import { createAccount, keys } from '@/lib/api';
import { MAX_PASSWORD, MIN_PASSWORD, normalizeUsername, USERNAME_PATTERN } from '@/lib/config';
import { AppError } from '@/lib/errors';
import { randomPassword } from '@/lib/random-password';
import { FEATURES, type Feature } from '@/lib/types';

export default function NewAccountScreen() {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(() => randomPassword());
  const [features, setFeatures] = useState<Feature[]>(FEATURES.map((f) => f.key));
  const [created, setCreated] = useState<{ id: string; username: string; password: string } | null>(null);

  const name = normalizeUsername(username);
  const usernameInvalid = name.length > 0 && !USERNAME_PATTERN.test(name);

  const create = useMutation({
    mutationFn: () => {
      if (!USERNAME_PATTERN.test(name)) {
        throw new AppError('invalid_username', 'Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore.');
      }
      if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
        throw new AppError('invalid_password', `Passwords are ${MIN_PASSWORD}-${MAX_PASSWORD} characters.`);
      }
      return createAccount({ username: name, password, display_name: displayName.trim() || name, features });
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: keys.accounts });
      setCreated({ id: result.user_id, username: result.username, password });
    },
  });

  return (
    <Screen>
      <Section title="Sign-in details">
        <TextInput
          mode="outlined"
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={32}
        />
        <HelperText type={usernameInvalid ? 'error' : 'info'} visible>
          3-32 characters: a-z, 0-9, dot, dash or underscore.
        </HelperText>
        <TextInput
          mode="outlined"
          label="Password"
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoCorrect={false}
          right={<TextInput.Icon icon="dice-multiple-outline" onPress={() => setPassword(randomPassword())} accessibilityLabel="New random password" />}
        />
        <TextInput mode="outlined" label="Name shown in the app" value={displayName} onChangeText={setDisplayName} maxLength={80} placeholder={name || undefined} />
      </Section>
      <Section title="What they can use">
        {FEATURES.map((f) => {
          const on = features.includes(f.key);
          return (
            <Checkbox.Item
              key={f.key}
              label={`${f.label}: ${f.description}`}
              status={on ? 'checked' : 'unchecked'}
              onPress={() => setFeatures(on ? features.filter((x) => x !== f.key) : [...features, f.key])}
              mode="android"
              position="leading"
              labelStyle={{ textAlign: 'left' }}
            />
          );
        })}
      </Section>
      <FormError error={create.error} />
      <Button mode="contained" icon="account-plus-outline" onPress={() => create.mutate()} loading={create.isPending} disabled={create.isPending}>
        Create account
      </Button>
      <CredentialsDialog
        credentials={created}
        onDismiss={() => {
          const id = created?.id;
          setCreated(null);
          if (id) router.replace({ pathname: '/account/[id]', params: { id } });
        }}
      />
    </Screen>
  );
}
