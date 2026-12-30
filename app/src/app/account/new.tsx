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
import { t } from '@/text';
import { FieldButton, FieldRow, FormError, HeaderTextButton, ListSection, Screen, SwitchRow, Text, useColors } from '@/ui';

export default function NewAccountScreen() {
  const c = useColors();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(() => randomPassword());
  const [features, setFeatures] = useState<Feature[]>(FEATURES);
  const [needsLock, setNeedsLock] = useState(true);

  const name = normalizeUsername(username);
  const usernameInvalid = name.length > 0 && !USERNAME_PATTERN.test(name);

  const create = useMutation({
    mutationFn: () => {
      if (!USERNAME_PATTERN.test(name)) {
        throw new AppError('invalid_username', t.accounts.usernameRule);
      }
      if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
        throw new AppError('invalid_password', t.accounts.passwordRule(MIN_PASSWORD, MAX_PASSWORD));
      }
      return createAccount({ username: name, password, display_name: displayName.trim() || name, features, needs_lock: needsLock });
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: keys.accounts });
      return showCredentials({ username: result.username, password });
    },
    onError: sayError,
  });

  return (
    <Screen
      title={t.accounts.newTitle}
      modal
      headerRight={
        <HeaderTextButton
          title={t.accounts.create}
          accessibilityLabel={t.accounts.createLabel}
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
        header={t.accounts.signInDetails}
        footer={
          <Text variant="footnote" color={usernameInvalid ? 'redText' : 'secondaryLabel'}>
            {t.accounts.usernameRule}
          </Text>
        }
      >
        <FieldRow
          label={t.signIn.username}
          placeholder="alice"
          accessibilityLabel={t.signIn.username}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="visible-password" // the keyboard with a to z, as on the sign-in page
          maxLength={32}
          invalid={usernameInvalid}
        />
        <FieldRow
          label={t.signIn.password}
          placeholder={t.signIn.password}
          accessibilityLabel={t.signIn.password}
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="visible-password"
          trailing={
            <FieldButton icon="dice-outline" onPress={() => setPassword(randomPassword())} accessibilityLabel={t.accounts.randomPassword} />
          }
        />
        <FieldRow
          label={t.accounts.name}
          placeholder={name || t.accounts.nameHint}
          accessibilityLabel={t.accounts.nameLabel}
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
        />
      </ListSection>
      <ListSection header={t.accounts.canUse} footer={t.accounts.canUseText}>
        {FEATURES.map((feature) => {
          const on = features.includes(feature);
          return (
            <SwitchRow
              key={feature}
              title={t.features[feature].label}
              subtitle={t.features[feature].description}
              icon={FEATURE_SYMBOL[feature]}
              iconColor={featureColor(c, feature)}
              value={on}
              onValueChange={() => setFeatures(on ? features.filter((other) => other !== feature) : [...features, feature])}
            />
          );
        })}
      </ListSection>
      <ListSection footer={t.accounts.lockText}>
        <SwitchRow title={t.accounts.lock} value={needsLock} onValueChange={setNeedsLock} />
      </ListSection>
      <FormError error={create.error} />
    </Screen>
  );
}
