import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { showCredentials } from '@/components/CredentialsDialog';
import { nameOf } from '@/lib/account-text';
import { getAccount, keys, resetPassword } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { MAX_PASSWORD, MIN_PASSWORD } from '@/lib/config';
import { AppError } from '@/lib/errors';
import { fromLists, useScreenQuery } from '@/lib/query';
import { randomPassword } from '@/lib/random-password';
import { useProfile, useSession } from '@/lib/session';
import type { Account } from '@/lib/types';
import { t } from '@/text';
import { FieldButton, FieldRow, FormError, HeaderTextButton, ListSection, Screen, toast } from '@/ui';

// A new password: the owner chooses one for a member, or changes the own one.
export default function PasswordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return useProfile().id === id ? <OwnPassword /> : <MemberPassword id={id} />;
}

function checkPassword(password: string): void {
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    throw new AppError('invalid_password', t.accounts.passwordRule(MIN_PASSWORD, MAX_PASSWORD));
  }
}

const typed = { autoCapitalize: 'none', autoCorrect: false } as const;

function MemberPassword({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const account = useScreenQuery<Account | null>({
    queryKey: keys.account(id),
    queryFn: () => getAccount(id),
    ...fromLists<Account>(keys.accounts, id),
  });
  const [password, setPassword] = useState(() => randomPassword());
  const save = useMutation({
    mutationFn: async () => {
      checkPassword(password);
      await resetPassword(id, password);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.accounts });
      void showCredentials({ username: account.data?.username ?? '', password });
    },
    onError: sayError,
  });
  return (
    <Screen
      title={t.password.title}
      modal
      headerRight={
        <HeaderTextButton
          title={t.password.set}
          prominent
          loading={save.isPending}
          disabled={!account.data}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <ListSection header={account.data ? nameOf(account.data) : undefined} footer={t.password.memberText}>
        <FieldRow
          placeholder={t.password.next}
          value={password}
          onChangeText={setPassword}
          keyboardType="visible-password" // the keyboard with a to z
          {...typed}
          trailing={<FieldButton icon="dice-outline" onPress={() => setPassword(randomPassword())} accessibilityLabel={t.accounts.randomPassword} />}
        />
      </ListSection>
      <FormError error={save.error} />
    </Screen>
  );
}

function OwnPassword() {
  const { changePassword } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [shown, setShown] = useState(false);
  const save = useMutation({
    mutationFn: async () => {
      checkPassword(next);
      await changePassword(current, next);
    },
    onSuccess: () => toast(t.password.changed),
    onError: sayError,
  });
  return (
    <Screen
      title={t.password.title}
      modal
      headerRight={
        <HeaderTextButton
          title={t.password.set}
          prominent
          loading={save.isPending}
          disabled={!current || !next}
          onPress={() => save.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <ListSection>
        <FieldRow placeholder={t.password.current} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" {...typed} />
      </ListSection>
      <ListSection footer={`${t.accounts.passwordRule(MIN_PASSWORD, MAX_PASSWORD)} ${t.password.ownText}`}>
        <FieldRow
          placeholder={t.password.next}
          value={next}
          onChangeText={setNext}
          secureTextEntry={!shown}
          autoComplete="new-password"
          {...typed}
          trailing={
            <FieldButton
              icon={shown ? 'eye-off-outline' : 'eye-outline'}
              onPress={() => setShown(!shown)}
              accessibilityLabel={shown ? t.signIn.hidePassword : t.signIn.showPassword}
            />
          }
        />
      </ListSection>
      <FormError error={save.error} />
    </Screen>
  );
}
