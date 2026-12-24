import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, Switch, Text, TextInput, useTheme } from 'react-native-paper';

import { CredentialsDialog } from '@/components/CredentialsDialog';
import { RequestCard } from '@/components/RequestCard';
import { useToast } from '@/components/toast';
import { Empty, FormError, Loading, Notice, QueryView, Row, Screen, Section } from '@/components/ui';
import {
  deleteAccount,
  getAccount,
  keys,
  listMemberRequests,
  resetPassword,
  setAccountActive,
  signOutAccount,
  updateAccount,
} from '@/lib/api';
import { deviceText } from '@/lib/account-text';
import { confirm } from '@/lib/confirm';
import { errorMessage } from '@/lib/errors';
import { randomPassword } from '@/lib/random-password';
import { FEATURES, type Account, type Feature } from '@/lib/types';

export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const account = useQuery({ queryKey: keys.account(id), queryFn: () => getAccount(id) });
  if (account.isPending) return <Loading />;
  if (!account.data) {
    return (
      <QueryView query={account}>
        {() => <Empty icon="account-question-outline" title="This account does not exist" />}
      </QueryView>
    );
  }
  return <AccountForm key={account.data.id} account={account.data} />;
}

function AccountForm({ account }: { account: Account }) {
  const theme = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(account.display_name);
  const [features, setFeatures] = useState<Feature[]>(account.features);
  const [credentials, setCredentials] = useState<{ username: string; password: string } | null>(null);
  const requests = useQuery({ queryKey: keys.memberRequests(account.id), queryFn: () => listMemberRequests(account.id) });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.accounts });
  };

  const act = async (work: () => Promise<unknown>, done: string) => {
    try {
      await work();
      toast(done);
    } catch (e) {
      toast(errorMessage(e));
    } finally {
      refresh();
    }
  };

  const save = useMutation({
    mutationFn: () => updateAccount(account.id, displayName.trim(), features),
    onSuccess: () => {
      toast('Saved. Their app updates within a minute.');
      refresh();
    },
  });

  const changed =
    displayName.trim() !== account.display_name ||
    [...features].sort().join() !== [...account.features].sort().join();

  return (
    <Screen>
      <Stack.Screen options={{ title: account.display_name }} />
      <Text variant="bodyLarge">@{account.username}</Text>
      <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 16 }}>
        {deviceText(account)}
      </Text>
      {!account.is_active ? (
        <Notice tone="danger" icon="account-off-outline">
          This account is disabled. It cannot sign in.
        </Notice>
      ) : null}

      <Section title="Profile and functions" style={{ marginTop: 12 }}>
        <TextInput mode="outlined" label="Name shown in the app" value={displayName} onChangeText={setDisplayName} maxLength={80} />
        {FEATURES.map((f) => {
          const on = features.includes(f.key);
          return (
            <Row key={f.key} style={{ justifyContent: 'space-between' }}>
              <Text variant="bodyLarge" style={{ flex: 1 }}>
                {f.label}
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{`  ${f.description}`}</Text>
              </Text>
              <Switch
                value={on}
                onValueChange={() => setFeatures(on ? features.filter((x) => x !== f.key) : [...features, f.key])}
                accessibilityLabel={f.label}
              />
            </Row>
          );
        })}
        <FormError error={save.error} />
        <Button mode="contained" disabled={!changed || save.isPending} loading={save.isPending} onPress={() => save.mutate()}>
          Save changes
        </Button>
      </Section>

      <Section title="Sign-in">
        {account.device ? (
          <Button
            mode="outlined"
            icon="cellphone-remove"
            onPress={async () => {
              if (await confirm('Sign out this phone?', `${account.display_name} must sign in again.`, 'Sign out')) {
                await act(() => signOutAccount(account.id), 'Signed out');
              }
            }}
          >
            Sign out of their phone
          </Button>
        ) : null}
        <Button
          mode="outlined"
          icon="lock-reset"
          onPress={async () => {
            if (!(await confirm('Set a new password?', 'They will be signed out and need the new password.', 'Continue'))) return;
            const password = randomPassword();
            try {
              await resetPassword(account.id, password);
              setCredentials({ username: account.username, password });
            } catch (e) {
              toast(errorMessage(e));
            } finally {
              refresh();
            }
          }}
        >
          Set a new password
        </Button>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="bodyLarge">Account enabled</Text>
          <Switch
            accessibilityLabel="Account enabled"
            value={account.is_active}
            onValueChange={async (active) => {
              if (!active && !(await confirm('Disable this account?', 'They are signed out and cannot sign in until you enable it again.', 'Disable', true))) {
                return;
              }
              await act(() => setAccountActive(account.id, active), active ? 'Account enabled' : 'Account disabled');
            }}
          />
        </Row>
      </Section>

      <Section title="Recent requests">
        <QueryView query={requests}>
          {(list) =>
            list.length ? (
              list.map((r) => <RequestCard key={r.id} request={r} />)
            ) : (
              <Text style={{ color: theme.colors.onSurfaceVariant }}>No requests yet.</Text>
            )
          }
        </QueryView>
      </Section>

      <Button
        icon="delete-outline"
        textColor={theme.colors.error}
        onPress={async () => {
          if (
            !(await confirm(
              'Delete this account?',
              `${account.display_name} and all their requests are deleted. This cannot be undone.`,
              'Delete',
              true,
            ))
          ) {
            return;
          }
          try {
            await deleteAccount(account.id);
            toast('Account deleted');
            refresh();
            router.back();
          } catch (e) {
            toast(errorMessage(e));
          }
        }}
      >
        Delete account
      </Button>
      <CredentialsDialog credentials={credentials} onDismiss={() => setCredentials(null)} />
    </Screen>
  );
}
