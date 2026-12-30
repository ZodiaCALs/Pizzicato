import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { keys } from '@/lib/api';
import { ListRow, Text } from '@/ui';

// Loads again what a decision changes. A button that waits for it stays busy
// until the page shows the result.
export function useRefreshAfterChange() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: keys.items });
    void queryClient.invalidateQueries({ queryKey: keys.rooms });
    void queryClient.invalidateQueries({ queryKey: keys.location });
    void queryClient.invalidateQueries({ queryKey: keys.notifications });
    return queryClient.invalidateQueries({ queryKey: keys.requests });
  };
}

// For rows that do something at once. They are off until it is done, so that nobody does it twice.
export function useWork() {
  const [isBusy, setBusy] = useState(false);
  const work = (does: () => Promise<unknown>) => {
    setBusy(true);
    void does().finally(() => setBusy(false));
  };
  return [isBusy, work] as const;
}

// A label above its value, for details that can be long.
export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <ListRow
      title={
        <Text variant="footnote" color="secondaryLabel">
          {label}
        </Text>
      }
      subtitle={
        <Text variant="body" selectable>
          {value}
        </Text>
      }
    />
  );
}

export const styles = StyleSheet.create({
  notice: { marginHorizontal: 16, marginTop: 14 },
  segments: { marginHorizontal: 16 },
  button: { marginHorizontal: 16, marginTop: 20 },
  nextButton: { marginHorizontal: 16, marginTop: 10 },
});
