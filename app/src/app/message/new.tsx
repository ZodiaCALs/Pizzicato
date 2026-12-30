import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { MemberRows } from '@/components/pickers';
import { keys, listAccounts, sendMessage } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
import { Button, FieldRow, FormError, HeaderTextButton, ListSection, QueryView, Screen, toast } from '@/ui';

// The owner writes to some members, or to all of them.
export default function NewMessageScreen() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  const queryClient = useQueryClient();
  const accounts = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const [selected, setSelected] = useState<string[]>(to ? [to] : []);
  const [body, setBody] = useState('');

  const send = useMutation({
    mutationFn: () => sendMessage(selected, body.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.messages });
      toast(t.messages.sent);
    },
    onError: sayError,
  });

  return (
    <Screen
      title={t.messages.newTitle}
      modal
      headerRight={
        <HeaderTextButton
          title={t.messages.send}
          prominent
          disabled={!selected.length || !body.trim()}
          loading={send.isPending}
          onPress={() => send.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <ListSection header={t.messages.message} footer={t.messages.sendText}>
        <FieldRow placeholder={t.messages.write} value={body} onChangeText={setBody} multiline maxLength={4000} />
      </ListSection>
      <QueryView query={accounts}>
        {(list) => {
          const members = list.filter((m) => m.role === 'member');
          const all = members.filter((m) => m.is_active).map((m) => m.id);
          const everybody = all.length > 0 && all.every((id) => selected.includes(id));
          return (
            <ListSection
              header={t.messages.to}
              headerRight={
                all.length > 1 ? (
                  <Button
                    title={everybody ? t.messages.nobody : t.messages.everybody}
                    variant="plain"
                    size="small"
                    onPress={() => setSelected(everybody ? [] : all)}
                  />
                ) : undefined
              }
            >
              <MemberRows members={members} selected={selected} onChange={setSelected} />
            </ListSection>
          );
        }}
      </QueryView>
      <FormError error={send.error} />
    </Screen>
  );
}
