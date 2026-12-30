import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { RequestRow } from '@/components/RequestCard';
import { FEATURE_SYMBOL, featureColor } from '@/components/symbols';
import { deviceText } from '@/lib/account-text';
import {
  changeUsername,
  deleteAccount,
  getAccount,
  keys,
  listMemberRequests,
  setAccountActive,
  setAccountLock,
  signOutAccount,
  updateAccount,
} from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { normalizeUsername, USERNAME_PATTERN } from '@/lib/config';
import { AppError } from '@/lib/errors';
import { openScreen } from '@/lib/open-screen';
import { fromLists, useScreenQuery } from '@/lib/query';
import { useSession } from '@/lib/session';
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
  const { checkNow } = useSession();
  const isOwn = account.role === 'owner';
  const [displayName, setDisplayName] = useState(account.display_name);
  const [username, setUsername] = useState(account.username);
  const [features, setFeatures] = useState<Feature[]>(account.features);
  // Newer values from the server replace those that were not changed here.
  const [base, setBase] = useState(account);
  if (base !== account) {
    setBase(account);
    if (displayName === base.display_name) setDisplayName(account.display_name);
    if (username === base.username) setUsername(account.username);
    if (sameFeatures(features, base.features)) setFeatures(account.features);
  }
  const requests = useScreenQuery({
    queryKey: keys.memberRequests(account.id),
    queryFn: () => listMemberRequests(account.id),
    enabled: !isOwn,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.accounts });
    if (isOwn) checkNow(); // this phone goes by it, too
  };

  const act = async (work: () => Promise<unknown>, done: string) => {
    await attempt(work, done);
    refresh();
  };

  const newUsername = normalizeUsername(username);
  const renamed = newUsername !== account.username;
  const usernameInvalid = !USERNAME_PATTERN.test(newUsername);
  const edited = displayName.trim() !== account.display_name || !sameFeatures(features, account.features);

  const save = useMutation({
    mutationFn: async () => {
      if (usernameInvalid) throw new AppError('invalid_username', t.accounts.usernameRule);
      if (renamed) await changeUsername(account.id, newUsername);
      if (edited) await updateAccount(account.id, displayName.trim(), isOwn ? null : features);
    },
    onSuccess: () => toast(renamed ? t.accounts.usernameChanged(newUsername) : isOwn ? t.accounts.savedOwn : t.accounts.saved),
    onSettled: refresh, // one of the two may have worked
  });

  return (
    <Screen title={account.display_name} shows={isOwn ? [query] : [query, requests]}>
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

      <ListSection
        header={t.accounts.profile}
        footer={
          usernameInvalid ? (
            <Text variant="footnote" color="redText">
              {t.accounts.usernameRule}
            </Text>
          ) : renamed ? (
            isOwn ? t.accounts.ownUsernameText : t.accounts.usernameText
          ) : undefined
        }
      >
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
        <FieldRow
          label={t.signIn.username}
          placeholder={account.username}
          accessibilityLabel={t.signIn.username}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="visible-password" // the keyboard with a to z, as on the sign-in page
          maxLength={32}
          invalid={usernameInvalid}
        />
        {account.timezone ? <ListRow title={t.accounts.timeZone} value={zoneName(account.timezone)} /> : null}
      </ListSection>
      {isOwn ? null : (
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
      )}
      <FormError error={save.error} />
      <Button
        title={t.accounts.saveChanges}
        disabled={!edited && !renamed}
        loading={save.isPending}
        onPress={() => save.mutate()}
        style={styles.button}
      />

      {isOwn ? null : (
        <ListSection header={t.accounts.contact}>
          <ListRow
            title={t.accounts.sendMessage}
            icon="megaphone-outline"
            tint
            disabled={!account.is_active}
            onPress={() => openScreen({ pathname: '/message/new', params: { to: account.id } })}
          />
          {account.features.includes('location') ? (
            <ListRow
              title={t.accounts.askLocation}
              icon="location-outline"
              tint
              disabled={!account.is_active}
              onPress={() => openScreen({ pathname: '/location-ask', params: { to: account.id } })}
            />
          ) : null}
        </ListSection>
      )}

      <ListSection header={t.accounts.signIn} footer={isOwn ? t.accounts.ownLockText : t.accounts.lockText}>
        {account.device && !isOwn ? (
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
          title={isOwn ? t.accounts.changePassword : t.accounts.newPassword}
          icon="key-outline"
          tint
          onPress={() => openScreen({ pathname: '/account/password', params: { id: account.id } })}
        />
        {isOwn ? null : (
          <SwitchRow
            title={t.accounts.enabled}
            value={account.is_active}
            onValueChange={async (active) => {
              const { disableQuestion, disableText, disable, nowEnabled, nowDisabled } = t.accounts;
              if (!active && !(await confirm(disableQuestion, disableText, disable, true))) return;
              await act(() => setAccountActive(account.id, active), active ? nowEnabled : nowDisabled);
            }}
          />
        )}
        <SwitchRow
          title={t.accounts.lock}
          value={account.needs_lock !== false}
          onValueChange={(on) => act(() => setAccountLock(account.id, on), on ? t.accounts.lockOn : t.accounts.lockOff)}
        />
      </ListSection>

      {isOwn ? null : (
        <>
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
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', gap: 4, paddingHorizontal: 24, paddingTop: 4 },
  button: { marginHorizontal: 16, marginTop: 16 },
});
