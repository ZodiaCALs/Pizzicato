import { HeaderActions } from '@/components/HeaderActions';
import { ItemPhoto } from '@/components/ItemPhoto';
import { RequestRow } from '@/components/RequestCard';
import { keys, listActive, listItems } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import { t } from '@/text';
import { Empty, HeaderButton, ListRow, ListSection, QueryView, Screen, StatusPill } from '@/ui';

export default function OwnerItems() {
  const items = useScreenQuery({ queryKey: keys.items, queryFn: () => listItems(true) });
  const rentals = useScreenQuery({ queryKey: keys.active('rental'), queryFn: () => listActive('rental') });
  return (
    <Screen
      largeTitle={t.tabs.items}
      tabs
      shows={[rentals, items]}
      headerRight={
        <>
          <HeaderButton icon="add" accessibilityLabel={t.items.add} onPress={() => openScreen('/item-edit')} prominent />
          <HeaderActions />
        </>
      }
    >
      <QueryView query={rentals}>
        {(list) =>
          list.length || items.data?.length ? (
            <ListSection header={t.items.lentOut} prominent>
              {list.length ? (
                list.map((r) => <RequestRow key={r.id} request={r} showRequester />)
              ) : (
                <ListRow title={t.items.nothingLent} disabled />
              )}
            </ListSection>
          ) : null
        }
      </QueryView>
      <QueryView query={items}>
        {(list) =>
          list.length ? (
            <ListSection header={t.items.catalog} prominent>
              {list.map((item) => (
                <ListRow
                  key={item.id}
                  title={item.name}
                  subtitle={[item.category, t.items.freeNow(item.available_now, item.quantity)].filter(Boolean).join(' · ')}
                  leading={<ItemPhoto item={item} size={46} />}
                  leadingWidth={46}
                  trailing={item.is_visible ? undefined : <StatusPill label={t.rooms.hidden} tone="neutral" />}
                  accessory="chevron"
                  onPress={() => openScreen({ pathname: '/item/[id]', params: { id: item.id } })}
                />
              ))}
            </ListSection>
          ) : (
            <Empty icon="cube-outline" title={t.items.none} message={t.items.noneText} />
          )
        }
      </QueryView>
    </Screen>
  );
}
