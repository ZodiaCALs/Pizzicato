import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { MemberRows } from '@/components/pickers';
import { askForLocation, keys, listAccounts } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
import { FieldRow, FormError, HeaderTextButton, ListSection, QueryView, Screen, toast } from '@/ui';

// The owner asks members where they are. They choose a place to share, or say no.
export default function LocationAskScreen() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  const queryClient = useQueryClient();
  const accounts = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const [selected, setSelected] = useState<string[]>(to ? [to] : []);
  const [message, setMessage] = useState('');

  const ask = useMutation({
    mutationFn: () => askForLocation(selected, message),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.location });
      toast(t.askLocation.asked);
    },
    onError: sayError,
  });

  return (
    <Screen
      title={t.askLocation.title}
      modal
      headerRight={
        <HeaderTextButton
          title={t.askLocation.ask}
          prominent
          disabled={!selected.length}
          loading={ask.isPending}
          onPress={() => ask.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <QueryView query={accounts}>
        {(list) => (
          <ListSection header={t.askLocation.who} footer={t.askLocation.whoText}>
            <MemberRows members={list.filter((m) => m.role === 'member')} selected={selected} onChange={setSelected} feature="location" />
          </ListSection>
        )}
      </QueryView>
      <ListSection header={t.shareLocation.message}>
        <FieldRow placeholder={t.shareLocation.messageField} value={message} onChangeText={setMessage} multiline maxLength={500} />
      </ListSection>
      <FormError error={ask.error} />
    </Screen>
  );
}
