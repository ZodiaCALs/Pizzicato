import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Card, FAB, Text, useTheme } from 'react-native-paper';

import { ItemPhoto } from '@/components/ItemPhoto';
import { RequestCard } from '@/components/RequestCard';
import { Empty, QueryView, Screen, Section, StatusChip, styles } from '@/components/ui';
import { keys, listActive, listItems } from '@/lib/api';

export default function OwnerItems() {
  const theme = useTheme();
  const items = useQuery({ queryKey: keys.items, queryFn: () => listItems(true) });
  const rentals = useQuery({ queryKey: keys.active('rental'), queryFn: () => listActive('rental') });
  const refresh = () => {
    void items.refetch();
    void rentals.refetch();
  };
  return (
    <View style={styles.flex}>
      <Screen refreshing={items.isRefetching || rentals.isRefetching} onRefresh={refresh}>
        <Section title="Lent out and to pick up">
          <QueryView query={rentals}>
            {(list) =>
              list.length ? (
                list.map((r) => <RequestCard key={r.id} request={r} showRequester />)
              ) : (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>Nothing is lent out.</Text>
              )
            }
          </QueryView>
        </Section>
        <Section title="Catalog">
          <QueryView query={items}>
            {(list) =>
              list.length ? (
                list.map((item) => (
                  <Card
                    key={item.id}
                    mode="outlined"
                    style={styles.card}
                    onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                  >
                    <Card.Content style={local.row}>
                      <ItemPhoto item={item} size={56} />
                      <View style={local.body}>
                        <Text variant="titleMedium">{item.name}</Text>
                        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                          {[item.category, `${item.available_now} of ${item.quantity} free now`].filter(Boolean).join(' · ')}
                        </Text>
                        {item.is_visible ? null : <StatusChip label="Hidden from members" tone="neutral" />}
                      </View>
                    </Card.Content>
                  </Card>
                ))
              ) : (
                <Empty icon="package-variant" title="No items yet" message="Add the things members can borrow." />
              )
            }
          </QueryView>
        </Section>
      </Screen>
      <FAB icon="plus" label="Add item" style={styles.fab} onPress={() => router.push('/item-edit')} />
    </View>
  );
}

const local = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  body: { flex: 1, gap: 4 },
});
