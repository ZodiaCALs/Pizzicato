import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Linking, StyleSheet } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { deleteMessage, getMessage, keys } from '@/lib/api';
import { attempt } from '@/lib/attempt';
import { fmtDateTime } from '@/lib/format';
import { findLink } from '@/lib/meetings';
import { fromLists, useScreenQuery } from '@/lib/query';
import { useProfile } from '@/lib/session';
import type { Message } from '@/lib/types';
import { t } from '@/text';
import { confirm, Empty, Icon, ListRow, ListSection, QueryView, Screen, Text, toast, useColors } from '@/ui';

export default function MessageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const message = useScreenQuery<Message | null>({
    queryKey: keys.message(id),
    queryFn: () => getMessage(id),
    ...fromLists<Message>(keys.messages, id),
  });
  return (
    <Screen title={t.messages.message} shows={[message]}>
      <QueryView query={message}>
        {(m) => (m ? <Details message={m} /> : <Empty icon="help-circle-outline" title={t.messages.notFound} />)}
      </QueryView>
    </Screen>
  );
}

function Details({ message }: { message: Message }) {
  const c = useColors();
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const isOwner = useProfile().role === 'owner';
  const link = findLink(message.body);
  const [waiting, done] = [message.recipients.filter((r) => !r.confirmed_at), message.recipients.filter((r) => r.confirmed_at)];

  const remove = async () => {
    if (!(await confirm(t.messages.deleteQuestion, t.messages.deleteText, t.rooms.deleteConfirm, true))) return;
    if (!(await attempt(() => deleteMessage(message.id), t.messages.deleted))) return;
    void queryClient.invalidateQueries({ queryKey: keys.messages });
    if (navigation.isFocused()) router.back();
  };

  return (
    <>
      <ListSection header={fmtDateTime(message.created_at)}>
        <ListRow
          title={
            <Text variant="body" selectable style={styles.body}>
              {message.body}
            </Text>
          }
        />
        {link ? (
          <ListRow
            title={t.request.openLink}
            icon="open-outline"
            tint
            onPress={() => void Linking.openURL(link).catch(() => toast(t.request.cannotOpen))}
          />
        ) : null}
      </ListSection>
      {isOwner ? (
        <>
          {waiting.length ? (
            <ListSection header={t.messages.notYet(waiting.length)}>
              {waiting.map((r) => (
                <ListRow
                  key={r.user_id}
                  title={r.user?.display_name ?? t.share.someone}
                  leading={<Avatar name={r.user?.display_name ?? '?'} size={36} />}
                  leadingWidth={36}
                  trailing={<Icon name="hourglass-outline" size={20} color={c.orangeText} />}
                />
              ))}
            </ListSection>
          ) : null}
          {done.length ? (
            <ListSection header={t.messages.confirmed(done.length)}>
              {done.map((r) => (
                <ListRow
                  key={r.user_id}
                  title={r.user?.display_name ?? t.share.someone}
                  subtitle={fmtDateTime(r.confirmed_at!)}
                  leading={<Avatar name={r.user?.display_name ?? '?'} size={36} />}
                  leadingWidth={36}
                  trailing={<Icon name="checkmark-circle" size={22} color={c.green} />}
                />
              ))}
            </ListSection>
          ) : null}
          <ListSection footer={t.messages.deleteFooter}>
            <ListRow title={t.messages.delete} destructive centered onPress={() => void remove()} />
          </ListSection>
        </>
      ) : done.length ? (
        <ListSection>
          <ListRow title={t.messages.youConfirmed} value={fmtDateTime(done[0].confirmed_at!)} />
        </ListSection>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingVertical: 4 },
});
