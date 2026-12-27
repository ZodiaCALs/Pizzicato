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
import { t } from '@/text';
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
    <Screen title={t.accounts.account} scroll={false}>
      <QueryView query={query}>{() => <Empty icon="help-circle-outline" title={t.accounts.notFound} />}</QueryView>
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
      toast(t.accounts.saved);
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
        {!account.is_active ? <StatusPill label={t.accounts.cannotSignIn} tone="danger" /> : null}
      </View>

      <ListSection header={t.accounts.profile}>
        <FieldRow
          label={t.accounts.name}
          placeholder={t.accounts.nameHint}
          accessibilityLabel={t.accounts.nameLabel}
          value={displayName}
          onChangeText={setDisplayName}
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={80}
        />
        {account.timezone ? <ListRow title={t.accounts.timeZone} value={zoneName(account.timezone)} /> : null}
      </ListSection>
      <ListSection header={t.accounts.canUse}>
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
      <FormError error={save.error} />
      <Button
        title={t.accounts.saveChanges}
        disabled={!changed}
        loading={save.isPending}
        onPress={() => save.mutate()}
        style={styles.button}
      />

      <ListSection header={t.accounts.signIn}>
        {account.device ? (
          <ListRow
            title={t.accounts.signOut}
            icon="log-out-outline"
            tint
            onPress={async () => {
              if (await confirm(t.accounts.signOutQuestion, t.accounts.signOutText(account.display_name), t.accounts.signOutConfirm)) {
                await act(() => signOutAccount(account.id), t.accounts.signedOut);
              }
            }}
          />
        ) : null}
        <ListRow
          title={t.accounts.newPassword}
          icon="key-outline"
          tint
          onPress={async () => {
            if (!(await confirm(t.accounts.newPasswordQuestion, t.accounts.newPasswordText, t.accounts.continue))) return;
            const password = randomPassword();
            if (!(await attempt(() => resetPassword(account.id, password)))) return;
            refresh();
            await showCredentials({ username: account.username, password });
          }}
        />
        <SwitchRow
          title={t.accounts.enabled}
          value={account.is_active}
          onValueChange={async (active) => {
            const { disableQuestion, disableText, disable, nowEnabled, nowDisabled } = t.accounts;
            if (!active && !(await confirm(disableQuestion, disableText, disable, true))) return;
            await act(() => setAccountActive(account.id, active), active ? nowEnabled : nowDisabled);
          }}
        />
      </ListSection>

      <QueryView query={requests}>
        {(list) => (
          <ListSection header={t.accounts.recentRequests}>
            {list.length ? list.map((r) => <RequestRow key={r.id} request={r} />) : <ListRow title={t.accounts.noRequests} disabled />}
          </ListSection>
        )}
      </QueryView>

      <ListSection footer={t.accounts.deleteText}>
        <ListRow
          title={t.accounts.delete}
          destructive
          centered
          onPress={async () => {
            const { deleteQuestion, deleteQuestionText, deleteConfirm, deleted } = t.accounts;
            if (!(await confirm(deleteQuestion, deleteQuestionText(account.display_name), deleteConfirm, true))) return;
            if (!(await attempt(() => deleteAccount(account.id), deleted))) return;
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
