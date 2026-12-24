import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Card, Searchbar, Text, useTheme } from 'react-native-paper';

import { ItemPhoto } from '@/components/ItemPhoto';
import { Empty, QueryView, Screen } from '@/components/ui';
import { keys, listItems } from '@/lib/api';
import type { Item } from '@/lib/types';

function matchesSearch(item: Item, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.category, item.description].some((t) => t?.toLowerCase().includes(q));
}

export default function MemberItems() {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const items = useQuery({ queryKey: keys.items, queryFn: () => listItems(false) });
  return (
    <Screen refreshing={items.isRefetching} onRefresh={() => void items.refetch()}>
      <Searchbar placeholder="Search items" value={search} onChangeText={setSearch} style={styles.search} />
      <QueryView query={items}>
        {(list) => {
          const shown = list.filter((i) => matchesSearch(i, search));
          if (!shown.length) {
            return (
              <Empty
                icon="package-variant"
                title={list.length ? 'No matching items' : 'Nothing to rent yet'}
                message={list.length ? undefined : 'The owner has not listed any items.'}
              />
            );
          }
          return shown.map((item) => (
            <Card
              key={item.id}
              mode="outlined"
              style={styles.card}
              onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
            >
              <Card.Content style={styles.row}>
                <ItemPhoto item={item} size={64} />
                <View style={styles.body}>
                  <Text variant="titleMedium">{item.name}</Text>
                  {item.category ? (
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {item.category}
                    </Text>
                  ) : null}
                  <Text
                    variant="bodyMedium"
                    style={{ color: item.available_now > 0 ? theme.colors.primary : theme.colors.error }}
                  >
                    {item.available_now > 0 ? `${item.available_now} of ${item.quantity} available now` : 'All lent out right now'}
                  </Text>
                </View>
              </Card.Content>
            </Card>
          ));
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { marginBottom: 12 },
  card: { marginBottom: 10 },
  row: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  body: { flex: 1, gap: 2 },
});
