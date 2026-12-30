import { confirmedText } from '@/lib/account-text';
import { keys, listMessages } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { isConfirmed } from '@/lib/messages';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import { t } from '@/text';
import { Empty, HeaderButton, ListRow, ListSection, QueryView, Screen, useColors } from '@/ui';

// The owner's messages with how many have confirmed them, or those that a member has got.
export default function MessagesScreen() {
  const c = useColors();
  const isOwner = useProfile().role === 'owner';
  const messages = useScreenQuery({ queryKey: keys.messages, queryFn: listMessages });
  return (
    <Screen
      title={t.messages.title}
      shows={[messages]}
      headerRight={
        isOwner ? (
          <HeaderButton icon="add" prominent accessibilityLabel={t.messages.new} onPress={() => openScreen('/message/new')} />
        ) : undefined
      }
    >
      <QueryView query={messages}>
        {(list) =>
          list.length ? (
            <ListSection footer={isOwner ? t.messages.listText : undefined}>
              {list.map((message) => {
                const isDone = isOwner ? message.recipients.every((r) => r.confirmed_at) : isConfirmed(message.id);
                return (
                  <ListRow
                    key={message.id}
                    title={message.body}
                    subtitle={`${fmtDateTime(message.created_at)}${isOwner ? ` · ${confirmedText(message)}` : ''}`}
                    icon={isDone ? 'checkmark-done' : 'hourglass'}
                    iconColor={isDone ? c.green : c.orange}
                    accessory="chevron"
                    onPress={() => openScreen({ pathname: '/message/[id]', params: { id: message.id } })}
                  />
                );
              })}
            </ListSection>
          ) : (
            <Empty
              icon="megaphone-outline"
              title={t.messages.none}
              message={isOwner ? t.messages.noneOwnerText : t.messages.noneText}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
