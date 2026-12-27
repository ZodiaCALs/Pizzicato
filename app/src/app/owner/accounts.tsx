import { Avatar } from '@/components/Avatar';
import { HeaderActions } from '@/components/HeaderActions';
import { deviceText, featureText } from '@/lib/account-text';
import { keys, listAccounts } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
import { Empty, HeaderButton, ListRow, ListSection, QueryView, Screen, StatusPill } from '@/ui';

export default function OwnerAccounts() {
  const accounts = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  return (
    <Screen
      largeTitle={t.tabs.people}
      tabs
      shows={[accounts]}
      headerRight={
        <>
          <HeaderButton
            icon="person-add"
            accessibilityLabel={t.accounts.new}
            onPress={() => openScreen('/account/new')}
            prominent
          />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={accounts}>
        {(list) => {
          const members = list.filter((a) => a.role === 'member');
          if (!members.length) {
            return (
              <Empty icon="people-outline" title={t.accounts.none} message={t.accounts.noneText} />
            );
          }
          return (
            <ListSection footer={t.accounts.listText}>
              {members.map((a) => (
                <ListRow
                  key={a.id}
                  title={a.display_name}
                  subtitle={`@${a.username} · ${featureText(a)}\n${deviceText(a)}`}
                  subtitleLines={6}
                  leading={<Avatar name={a.display_name} size={44} dimmed={!a.is_active} />}
                  leadingWidth={44}
                  trailing={a.is_active ? undefined : <StatusPill label={t.accounts.disabledPill} tone="danger" />}
                  accessory="chevron"
                  onPress={() => openScreen({ pathname: '/account/[id]', params: { id: a.id } })}
                />
              ))}
            </ListSection>
          );
        }}
      </QueryView>
    </Screen>
  );
}
