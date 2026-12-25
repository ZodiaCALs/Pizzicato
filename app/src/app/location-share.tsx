import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { DurationPicker, MemberRows } from '@/components/pickers';
import { grantLocationAccess, keys, listAccounts } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { useScreenQuery } from '@/lib/query';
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
      toast('Location shared');
    },
    onError: sayError,
  });

  return (
    <Screen
      title="Share Location"
      modal
      headerRight={
        <HeaderTextButton
          title="Share"
          prominent
          disabled={!selected.length}
          loading={grant.isPending}
          onPress={() => grant.mutate(undefined, { onSuccess: () => router.back() })} // unless closed meanwhile
        />
      }
    >
      <QueryView query={members}>
        {(list) => (
          <ListSection header="With" footer="They are notified and can see the place you share until the time is up.">
            <MemberRows
              members={list.filter((m) => m.role === 'member')}
              selected={selected}
              onChange={setSelected}
              feature="location"
            />
          </ListSection>
        )}
      </QueryView>
      <ListSection header="For How Long">
        <DurationPicker label="Duration" value={minutes} onChange={setMinutes} />
      </ListSection>
      <ListSection header="Message">
        <FieldRow placeholder="Message (optional)" value={message} onChangeText={setMessage} multiline maxLength={2000} />
      </ListSection>
      <FormError error={grant.error} />
    </Screen>
  );
}
