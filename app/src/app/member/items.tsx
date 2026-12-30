import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { ItemPhoto } from '@/components/ItemPhoto';
import { keys, listItems } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import type { Item } from '@/lib/types';
import { t } from '@/text';
import { Empty, ListRow, ListSection, QueryView, Screen, SearchField, Text } from '@/ui';

function matchesSearch(item: Item, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.category, item.description].some((text) => text?.toLowerCase().includes(q));
}

export default function MemberItems() {
  const [search, setSearch] = useState('');
  const items = useScreenQuery({ queryKey: keys.items, queryFn: () => listItems(false) });
  return (
    <Screen largeTitle={t.tabs.rent} tabs headerRight={<HeaderActions />} shows={[items]}>
      <SearchField value={search} onChangeText={setSearch} placeholder={t.items.search} style={styles.search} />
      <QueryView query={items}>
        {(list) => {
          const shown = list.filter((i) => matchesSearch(i, search));
          if (!shown.length) {
            return (
              <Empty
                icon={list.length ? 'search-outline' : 'cube-outline'}
                title={list.length ? t.items.noResults : t.items.nothingToRent}
                message={list.length ? t.items.noResultsText(search.trim()) : t.items.nothingToRentText}
              />
            );
          }
          return (
            <ListSection style={styles.list}>
              {shown.map((item) => (
                <ListRow
                  key={item.id}
                  title={item.name}
                  leading={<ItemPhoto item={item} size={56} />}
                  leadingWidth={56}
                  accessory="chevron"
                  onPress={() => openScreen({ pathname: '/item/[id]', params: { id: item.id } })}
                >
                  {item.category ? (
                    <Text variant="subheadline" color="secondaryLabel" numberOfLines={1}>
                      {item.category}
                    </Text>
                  ) : null}
                  <Text variant="subheadline" weight="medium" color={item.available_now > 0 ? 'greenText' : 'redText'}>
                    {item.available_now > 0 ? t.items.available(item.available_now, item.quantity) : t.items.allLent}
                  </Text>
                </ListRow>
              ))}
            </ListSection>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { marginHorizontal: 16, marginTop: 10 },
  list: { marginTop: 16 },
});
