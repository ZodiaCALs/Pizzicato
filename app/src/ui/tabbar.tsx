// The tab bar as a floating capsule over the content, with the chosen tab on a
// lighter pill in the tint color, as in current iPhone apps.
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type ColorValue } from 'react-native';

import { Icon, type IconName } from './icon';
import { Badge } from './screen';
import { Text, TYPE } from './text';
import { useColors } from './theme';

const MARGIN = 14;
const PADDING = 5;
const MAX_WIDTH = 560;
const LETTERS = TYPE.caption2.size;
const LONGEST = 4.8 * LETTERS; // room for "Meetings" and "Requests"

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const c = useColors();
  const routes = state.routes.filter((route) => {
    const style = StyleSheet.flatten(descriptors[route.key].options.tabBarItemStyle);
    return style?.display !== 'none';
  });
  // The names grow with Android's text size, but only as far as every word fits.
  const { width } = useWindowDimensions();
  const itemWidth = (Math.min(width - 2 * MARGIN, MAX_WIDTH) - 2 * PADDING) / routes.length;
  const fits = itemWidth / LONGEST;
  const item = [styles.item, { borderRadius: Math.max(17, Math.min(itemWidth - 34, 28)) }]; // round where a word leaves room

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) + 4 }]}>
      <View
        role="tablist"
        style={[styles.bar, { backgroundColor: c.glass, borderColor: c.glassBorder }]}
      >
        {routes.map((route) => {
          const focused = state.routes[state.index]?.key === route.key;
          const { options } = descriptors[route.key];
          const title = options.title ?? route.name;
          const badge = typeof options.tabBarBadge === 'number' ? options.tabBarBadge : undefined;
          const color = focused ? c.tint : c.label;
          return (
            <Pressable
              key={route.key}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={badge ? `${title}, ${badge} new` : title}
              style={({ pressed }) => [
                item,
                focused ? { backgroundColor: c.glassSelected } : null,
                { opacity: pressed && !focused ? 0.6 : 1 },
              ]}
            >
              <View>
                {(options.tabBarIcon?.({ focused, color, size: 24 }) as ReactNode) ?? null}
                {badge ? <Badge count={badge} style={styles.badge} /> : null}
              </View>
              <Text
                variant="caption2"
                weight={focused ? 'semibold' : 'medium'}
                color={color}
                numberOfLines={1}
                maxFontSizeMultiplier={Math.max(1, Math.min(fits, 1.2))}
                style={fits < 1 ? { fontSize: LETTERS * fits } : null}
              >
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Filled when chosen, outlined otherwise, like the symbols in iOS tab bars.
export function tabIcon(name: IconName) {
  const outline = `${name}-outline` as IconName;
  function TabIcon({ focused, color }: { focused: boolean; color: ColorValue }) {
    return <Icon name={focused ? name : outline} size={24} color={String(color)} />;
  }
  return TabIcon;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: MARGIN },
  bar: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MAX_WIDTH,
    height: 66,
    borderRadius: 33,
    padding: PADDING,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 10px 30px rgba(0,0,0,0.14), 0 1px 3px rgba(0,0,0,0.06)',
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1 },
  badge: { top: -5, left: 13 },
});
