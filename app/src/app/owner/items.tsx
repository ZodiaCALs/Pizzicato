import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { HeaderActions } from '@/components/HeaderActions';
import { ItemPhoto } from '@/components/ItemPhoto';
import { RequestRow } from '@/components/RequestCard';
import { keys, listActive, listItems } from '@/lib/api';
import { Empty, HeaderButton, ListRow, ListSection, QueryView, Screen, StatusPill } from '@/ui';

export default function OwnerItems() {
  const items = useQuery({ queryKey: keys.items, queryFn: () => listItems(true) });
  const rentals = useQuery({ queryKey: keys.active('rental'), queryFn: () => listActive('rental') });
  const refresh = () => {
    void items.refetch();
    void rentals.refetch();
  };
  return (
    <Screen
      largeTitle="Items"
      tabs
      refreshing={items.isRefetching || rentals.isRefetching}
      onRefresh={refresh}
      headerRight={
        <>
          <HeaderButton icon="add" accessibilityLabel="Add item" onPress={() => router.push('/item-edit')} prominent />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={rentals}>
        {(list) =>
          list.length || items.data?.length ? (
            <ListSection header="Lent Out and to Pick Up" prominent>
              {list.length ? (
                list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
              ) : (
                <ListRow title="Nothing is lent out." disabled />
              )}
            </ListSection>
          ) : null
        }
      </QueryView>
      <QueryView query={items}>
        {(list) =>
          list.length ? (
            <ListSection header="Catalog" prominent>
              {list.map((item) => (
                <ListRow
                  key={item.id}
                  title={item.name}
                  subtitle={[item.category, `${item.available_now} of ${item.quantity} free now`].filter(Boolean).join(' · ')}
                  leading={<ItemPhoto item={item} size={46} />}
                  leadingWidth={46}
                  trailing={item.is_visible ? undefined : <StatusPill label="Hidden" tone="neutral" />}
                  accessory="chevron"
                  onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
                />
              ))}
            </ListSection>
          ) : (
            <Empty icon="cube-outline" title="No Items Yet" message="Add the things members can borrow with the + button." />
          )
        }
      </QueryView>
    </Screen>
  );
}
