import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { showCredentials } from '@/components/CredentialsDialog';
import { FEATURE_SYMBOL, featureColor } from '@/components/symbols';
import { createAccount, keys } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { MAX_PASSWORD, MIN_PASSWORD, normalizeUsername, USERNAME_PATTERN } from '@/lib/config';
import { AppError } from '@/lib/errors';
import { randomPassword } from '@/lib/random-password';
import { FEATURES, type Feature } from '@/lib/types';
import { FieldButton, FieldRow, FormError, HeaderTextButton, ListSection, Screen, SwitchRow, Text, useColors } from '@/ui';

export default function NewAccountScreen() {
  const c = useColors();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(() => randomPassword());
  const [features, setFeatures] = useState<Feature[]>(FEATURES.map((f) => f.key));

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
      return showCredentials({ username: result.username, password });
    },
    onError: sayError,
  });

  return (
    <Screen
      title="New Account"
      modal
      headerRight={
        <HeaderTextButton
          title="Create"
          accessibilityLabel="Create account"
          prominent
          loading={create.isPending}
          onPress={() =>
            create.mutate(undefined, {
              // Not if the form was closed meanwhile.
              onSuccess: (result) => router.replace({ pathname: '/account/[id]', params: { id: result.user_id } }),
            })
          }
        />
      }
    >
      <ListSection
        header="Sign-In Details"
        footer={
          <Text variant="footnote" color={usernameInvalid ? 'redText' : 'secondaryLabel'}>
            Usernames are 3-32 characters: a-z, 0-9, dot, dash or underscore.
          </Text>
        }
      >
        <FieldRow
          label="Username"
          placeholder="alice"
          accessibilityLabel="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={32}
          invalid={usernameInvalid}
        />
        <FieldRow
          label="Password"
          placeholder="Password"
          accessibilityLabel="Password"
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoCorrect={false}
          trailing={
            <FieldButton icon="dice-outline" onPress={() => setPassword(randomPassword())} accessibilityLabel="New random password" />
          }
        />
        <FieldRow
          label="Name"
          placeholder={name || 'Shown in the app'}
          accessibilityLabel="Name shown in the app"
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
        />
      </ListSection>
      <ListSection header="What They Can Use" footer="You can change this later.">
        {FEATURES.map((f) => {
          const on = features.includes(f.key);
          return (
            <SwitchRow
              key={f.key}
              title={f.label}
              subtitle={f.description}
              icon={FEATURE_SYMBOL[f.key]}
              iconColor={featureColor(c, f.key)}
              value={on}
              onValueChange={() => setFeatures(on ? features.filter((x) => x !== f.key) : [...features, f.key])}
            />
          );
        })}
      </ListSection>
      <FormError error={create.error} />
    </Screen>
  );
}
