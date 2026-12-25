import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { showCredentials } from '@/components/CredentialsDialog';
import { RequestRow } from '@/components/RequestCard';
import { FEATURE_SYMBOL, featureColor } from '@/components/symbols';
import { deviceText } from '@/lib/account-text';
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
import { attempt } from '@/lib/attempt';
import { fromLists, useScreenQuery } from '@/lib/query';
import { randomPassword } from '@/lib/random-password';
import { FEATURES, type Account, type Feature } from '@/lib/types';
import { zoneName } from '@/lib/zones';
import {
  Button,
  confirm,
  Empty,
  FieldRow,
  FormError,
  ListRow,
  ListSection,
  QueryView,
  Screen,
  StatusPill,
  SwitchRow,
  Text,
  toast,
  useColors,
} from '@/ui';

export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useScreenQuery<Account | null>({
    queryKey: keys.account(id),
    queryFn: () => getAccount(id),
    ...fromLists<Account>(keys.accounts, id),
  });
  if (query.data) return <AccountForm key={id} account={query.data} query={query} />;
  return (
    <Screen title="Account" scroll={false}>
      <QueryView query={query}>{() => <Empty icon="help-circle-outline" title="Account Not Found" />}</QueryView>
    </Screen>
  );
}

const sameFeatures = (a: Feature[], b: Feature[]) => [...a].sort().join() === [...b].sort().join();

function AccountForm({ account, query }: { account: Account; query: UseQueryResult<Account | null> }) {
  const c = useColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(account.display_name);
  const [features, setFeatures] = useState<Feature[]>(account.features);
  // Newer values from the server replace those that were not changed here.
  const [base, setBase] = useState(account);
  if (base !== account) {
    setBase(account);
    if (displayName === base.display_name) setDisplayName(account.display_name);
    if (sameFeatures(features, base.features)) setFeatures(account.features);
  }
  const requests = useScreenQuery({ queryKey: keys.memberRequests(account.id), queryFn: () => listMemberRequests(account.id) });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.accounts });
  };

  const act = async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    refresh();
  };

  const save = useMutation({
    mutationFn: () => updateAccount(account.id, displayName.trim(), features),
    onSuccess: () => {
      toast('Saved. Their app updates within a minute.');
      refresh();
    },
  });

  const changed = displayName.trim() !== account.display_name || !sameFeatures(features, account.features);

  return (
    <Screen title={account.display_name} shows={[query, requests]}>
      <View style={styles.header}>
        <Avatar name={account.display_name} size={84} dimmed={!account.is_active} />
        <Text variant="title2" align="center">
          {account.display_name}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center">
          {`@${account.username} · ${deviceText(account)}`}
        </Text>
        {!account.is_active ? <StatusPill label="Disabled: cannot sign in" tone="danger" /> : null}
      </View>

      <ListSection header="Profile">
        <FieldRow
          label="Name"
          placeholder="Shown in the app"
          accessibilityLabel="Name shown in the app"
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
        />
        {account.timezone ? <ListRow title="Time zone" value={zoneName(account.timezone)} /> : null}
      </ListSection>
      <ListSection header="What They Can Use">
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
      <FormError error={save.error} />
      <Button
        title="Save Changes"
        disabled={!changed}
        loading={save.isPending}
        onPress={() => save.mutate()}
        style={styles.button}
      />

      <ListSection header="Sign-In">
        {account.device ? (
          <ListRow
            title="Sign Out of Their Phone"
            icon="log-out-outline"
            tint
            onPress={async () => {
              if (await confirm('Sign Out This Phone?', `${account.display_name} must sign in again.`, 'Sign Out')) {
                await act(() => signOutAccount(account.id), 'Signed out');
              }
            }}
          />
        ) : null}
        <ListRow
          title="Set a New Password"
          icon="key-outline"
          tint
          onPress={async () => {
            if (!(await confirm('Set a New Password?', 'They will be signed out and need the new password.', 'Continue'))) return;
            const password = randomPassword();
            if (!(await attempt(() => resetPassword(account.id, password)))) return;
            refresh();
            await showCredentials({ username: account.username, password });
          }}
        />
        <SwitchRow
          title="Account enabled"
          value={account.is_active}
          onValueChange={async (active) => {
            if (
              !active &&
              !(await confirm('Disable This Account?', 'They are signed out and cannot sign in until you enable it again.', 'Disable', true))
            ) {
              return;
            }
            await act(() => setAccountActive(account.id, active), active ? 'Account enabled' : 'Account disabled');
          }}
        />
      </ListSection>

      <QueryView query={requests}>
        {(list) => (
          <ListSection header="Recent Requests">
            {list.length ? list.map((r) => <RequestRow key={r.id} request={r} />) : <ListRow title="No requests yet." disabled />}
          </ListSection>
        )}
      </QueryView>

      <ListSection footer="Deletes the account and all its requests. This cannot be undone.">
        <ListRow
          title="Delete Account"
          destructive
          centered
          onPress={async () => {
            if (
              !(await confirm(
                'Delete This Account?',
                `${account.display_name} and all their requests are deleted. This cannot be undone.`,
                'Delete',
                true,
              ))
            ) {
              return;
            }
            if (!(await attempt(() => deleteAccount(account.id), 'Account deleted'))) return;
            refresh();
            if (navigation.isFocused()) router.back();
          }}
        />
      </ListSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 4, paddingHorizontal: 24, paddingTop: 4 },
  button: { marginHorizontal: 16, marginTop: 16 },
});
