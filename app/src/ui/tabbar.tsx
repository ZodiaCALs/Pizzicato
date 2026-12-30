// The tab bar as a floating capsule over the content, with the chosen tab on a
// lighter pill in the tint color, as in current iPhone apps. The pill glides to
// another tab, and the pages move the same way.
import type { BottomTabBarProps, BottomTabNavigationOptions } from 'expo-router/js-tabs';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View, type ColorValue } from 'react-native';

import { t } from '@/text';

import { useAnimatedValue } from './anim';
import { Icon, type IconName } from './icon';
import { bounce, GLIDE, NORMAL } from './motion';
import { Badge } from './screen';
import { Text, TYPE } from './text';
import { useColors } from './theme';

const MARGIN = 14;
const PADDING = 5;
const MAX_WIDTH = 560;
const LETTERS = TYPE.caption2.size;

/** How one tab's page gives way to another: it fades, and both move a little in the direction of the tab. */
export const TAB_MOTION: BottomTabNavigationOptions = {
  headerShown: false,
  animation: 'shift',
  transitionSpec: { animation: 'timing', config: { duration: NORMAL, easing: GLIDE } },
  sceneStyleInterpolator: ({ current: { progress } }) => ({
    sceneStyle: {
      opacity: progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
      transform: [{ translateX: progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-40, 0, 40] }) }],
    },
  }),
};

// Moves to the chosen tab. The first time, it is simply there.
function Pill({ index, width, radius }: { index: number; width: number; radius: number }) {
  const c = useColors();
  const position = useAnimatedValue(index);
  const shown = useRef(index);
  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    bounce(position, index).start();
  }, [index, position]);
  return (
    <Animated.View
      style={[
        styles.pill,
        { width, borderRadius: radius, backgroundColor: c.glassSelected, transform: [{ translateX: Animated.multiply(position, width) }] },
      ]}
    />
  );
}

// The symbol of a tab that was just chosen jumps up to its size.
function Jump({ on, children }: { on: boolean; children: ReactNode }) {
  const scale = useAnimatedValue(1);
  const was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (!on) return;
    scale.setValue(0.8);
    bounce(scale, 1).start();
  }, [on, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const c = useColors();
  const routes = state.routes.filter((route) => {
    const style = StyleSheet.flatten(descriptors[route.key].options.tabBarItemStyle);
    return style?.display !== 'none';
  });
  // The names grow with Android's text size, but only as far as every word fits.
  const { width } = useWindowDimensions();
  const itemWidth = (Math.min(width - 2 * MARGIN, MAX_WIDTH) - 2 * PADDING) / routes.length;
  const fits = itemWidth / (t.tabs.widest * LETTERS);
  const radius = Math.max(17, Math.min(itemWidth - 34, 28)); // round where a word leaves room
  const chosen = routes.findIndex((route) => route.key === state.routes[state.index]?.key);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) + 4 }]}>
      <View
        role="tablist"
        style={[styles.bar, { backgroundColor: c.glass, borderColor: c.glassBorder }]}
      >
        {chosen < 0 ? null : <Pill index={chosen} width={itemWidth} radius={radius} />}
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
              accessibilityLabel={badge ? t.kit.newOnTab(title, badge) : title}
              style={({ pressed }) => [styles.item, { opacity: pressed && !focused ? 0.6 : 1 }]}
            >
              <Jump on={focused}>
                {(options.tabBarIcon?.({ focused, color, size: 24 }) as ReactNode) ?? null}
                {badge ? <Badge count={badge} style={styles.badge} /> : null}
              </Jump>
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
  pill: { position: 'absolute', top: PADDING, bottom: PADDING, left: PADDING },
  badge: { top: -5, left: 13 },
});
