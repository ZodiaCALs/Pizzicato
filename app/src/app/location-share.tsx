import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { DurationPicker, MemberRows } from '@/components/pickers';
import { grantLocationAccess, keys, listAccounts } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
import { FieldRow, FormError, HeaderTextButton, ListSection, QueryView, Screen, toast } from '@/ui';

// Lets members see the owner's location without asking first.
export default function LocationShareScreen() {
  const queryClient = useQueryClient();
  const members = useScreenQuery({ queryKey: keys.accounts, queryFn: listAccounts });
  const [selected, setSelected] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(60);
  const [message, setMessage] = useState('');

  const grant = useMutation({
    mutationFn: async () => {
      for (const id of selected) await grantLocationAccess(id, minutes, message);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.requests });
      void queryClient.invalidateQueries({ queryKey: keys.location });
      toast(t.shareLocation.shared);
    },
    onError: sayError,
  });

  return (
    <Screen
      title={t.shareLocation.title}
      modal
      headerRight={
        <HeaderTextButton
          title={t.shareLocation.share}
          prominent
          disabled={!selected.length}
          loading={grant.isPending}
          onPress={() => grant.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <QueryView query={members}>
        {(list) => (
          <ListSection header={t.shareLocation.with} footer={t.shareLocation.withText}>
            <MemberRows
              members={list.filter((m) => m.role === 'member')}
              selected={selected}
              onChange={setSelected}
              feature="location"
            />
          </ListSection>
        )}
      </QueryView>
      <ListSection header={t.shareLocation.howLong}>
        <DurationPicker label={t.shareLocation.duration} value={minutes} onChange={setMinutes} />
      </ListSection>
      <ListSection header={t.shareLocation.message}>
        <FieldRow placeholder={t.shareLocation.messageField} value={message} onChangeText={setMessage} multiline maxLength={2000} />
      </ListSection>
      <FormError error={grant.error} />
    </Screen>
  );
}
