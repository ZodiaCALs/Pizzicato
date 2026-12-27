import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { ItemPhoto } from '@/components/ItemPhoto';
import { keys, listItems } from '@/lib/api';
import { openScreen } from '@/lib/open-screen';
import { useScreenQuery } from '@/lib/query';
import type { Item } from '@/lib/types';
import { t } from '@/text';
import { Empty, font, Icon, ListRow, ListSection, MAX_GROWTH, QueryView, Screen, Text, useColors, WEB_INPUT } from '@/ui';

function matchesSearch(item: Item, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.category, item.description].some((text) => text?.toLowerCase().includes(q));
}

export default function MemberItems() {
  const c = useColors();
  const [search, setSearch] = useState('');
  const items = useScreenQuery({ queryKey: keys.items, queryFn: () => listItems(false) });
  return (
    <Screen largeTitle={t.tabs.rent} tabs headerRight={<HeaderActions />} shows={[items]}>
      <View style={[styles.search, { backgroundColor: c.tertiaryFill }]}>
        <Icon name="search" size={19} color={c.secondaryLabel} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t.items.search}
          placeholderTextColor={c.secondaryLabel}
          accessibilityLabel={t.items.search}
          autoCorrect={false}
          returnKeyType="search"
          selectionColor={c.tint}
          cursorColor={c.tint}
          maxFontSizeMultiplier={MAX_GROWTH}
          style={[font('body'), styles.searchInput, { color: c.label }, WEB_INPUT]}
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel={t.items.clearSearch} hitSlop={10}>
            <Icon name="close-circle" size={18} color={c.tertiaryLabel} />
          </Pressable>
        ) : null}
      </View>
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
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    marginHorizontal: 16,
    marginTop: 10,
  },
  searchInput: { flex: 1, paddingVertical: 0, includeFontPadding: false },
  list: { marginTop: 16 },
});
