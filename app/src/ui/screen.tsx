// The frame of every screen: a navigation bar with round "glass" buttons and a
// centered title, and a scrolling body on the grouped background. Tab screens
// get a large title that hands over to the small one as the page scrolls. The
// body makes room for the keyboard, and pulling it down loads the page again.
import { router, useCanGoBack, useIsFocused } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorMessage } from '@/lib/errors';
import { t } from '@/text';

import { NATIVE_DRIVER, useAnimatedValue } from './anim';
import { PickerGroup } from './date';
import { Notice } from './feedback';
import { Icon, type IconName } from './icon';
import { BAR_HEIGHT, TAB_BAR_SPACE } from './metrics';
import { createPageEnd, PageEndContext } from './pieces';
import { Text } from './text';
import { useColors } from './theme';
import { toast } from './toast';

// Something a page shows that can be loaded again, such as a query.
interface Loaded {
  data: unknown;
  error: unknown;
  refetch: () => Promise<{ error: unknown }>;
}

export interface ScreenProps {
  title?: string;
  largeTitle?: string;
  eyebrow?: string;
  modal?: boolean;
  back?: boolean;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  children?: ReactNode;
  /** What the page shows: pulling it down loads all of it again. */
  shows?: Loaded[];
  tabs?: boolean;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}

export function Screen({
  title,
  largeTitle,
  eyebrow,
  modal,
  back,
  headerLeft,
  headerRight,
  children,
  shows,
  tabs,
  scroll = true,
  contentStyle,
}: ScreenProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const hasHistory = useCanGoBack();
  const focused = useIsFocused();
  const scrollY = useAnimatedValue(0);
  const [pageEnd] = useState(createPageEnd);
  const [sides, setSides] = useState({ left: 0, right: 0 });
  const [pulled, setPulled] = useState(false);

  const reload = async (loaded: Loaded[]) => {
    setPulled(true);
    const results = await Promise.all(loaded.map((l) => l.refetch()));
    setPulled(false);
    const failed = results.find((r) => r.error);
    if (failed) toast(errorMessage(failed.error));
  };
  // Shown from memory, because loading it again did not work.
  const outdated = shows?.find((l) => l.error && l.data !== undefined)?.error;

  // Tab screens are roots: no back button even when the tab history could go back.
  // A screen opened from a link has no history, so Back then goes to the start screen.
  const showBack = back ?? !tabs;
  const goBack = () => (hasHistory ? router.back() : router.replace('/'));
  const left =
    headerLeft ??
    (modal ? (
      <HeaderTextButton title={t.kit.cancel} onPress={goBack} />
    ) : showBack ? (
      <HeaderButton icon="chevron-back" accessibilityLabel={t.kit.back} onPress={goBack} />
    ) : null);

  const smallTitle = title ?? largeTitle;
  const titleOpacity = largeTitle
    ? scrollY.interpolate({ inputRange: [30, 50], outputRange: [0, 1], extrapolate: 'clamp' })
    : 1;
  const edgeOpacity = scrollY.interpolate({
    inputRange: largeTitle ? [40, 56] : [0, 10],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const measure = (key: 'left' | 'right') => (e: LayoutChangeEvent) => {
    const w = Math.ceil(e.nativeEvent.layout.width);
    setSides((s) => (s[key] === w ? s : { ...s, [key]: w }));
  };

  const header = (
    <View style={{ paddingTop: insets.top, backgroundColor: c.background, zIndex: 1 }}>
      <View style={styles.bar}>
        {smallTitle ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.titleWrap,
              { paddingLeft: sides.left + 20, paddingRight: sides.right + 20, opacity: titleOpacity },
            ]}
          >
            {/* These keep the title in the middle of the bar. They give way to one that is too long for that. */}
            <View style={[styles.balance, { width: Math.max(0, sides.right - sides.left) }]} />
            {/* Next to Cancel, only a title of normal size has room. */}
            <Text
              variant="headline"
              numberOfLines={1}
              maxFontSizeMultiplier={modal ? 1 : 1.6}
              accessibilityRole="header"
              style={styles.title}
            >
              {smallTitle}
            </Text>
            <View style={[styles.balance, { width: Math.max(0, sides.left - sides.right) }]} />
          </Animated.View>
        ) : null}
        <View style={styles.side} onLayout={measure('left')}>
          {left}
        </View>
        <View style={styles.flex} />
        <View style={styles.side} onLayout={measure('right')}>
          {headerRight}
        </View>
      </View>
      <Animated.View style={[styles.edge, { backgroundColor: c.separator, opacity: edgeOpacity }]} />
    </View>
  );

  const bottom = tabs ? TAB_BAR_SPACE + insets.bottom : insets.bottom + 36;

  return (
    <PickerGroup>
      <KeyboardAvoidingView
        behavior="padding"
        enabled={focused}
        style={[styles.flex, { backgroundColor: c.background }]}
      >
        {header}
        {scroll ? (
          <Animated.ScrollView
            style={styles.flex}
            contentContainerStyle={[{ paddingBottom: bottom }, styles.grow, contentStyle]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            scrollEventThrottle={16}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
              useNativeDriver: NATIVE_DRIVER,
              listener: pageEnd.onScroll,
            })}
            onLayout={pageEnd.onLayout}
            onContentSizeChange={pageEnd.onContentSizeChange}
            refreshControl={
              shows ? (
                <RefreshControl
                  refreshing={pulled}
                  onRefresh={() => void reload(shows)}
                  colors={[c.tint]}
                  tintColor={c.secondaryLabel}
                  progressBackgroundColor={c.cell}
                />
              ) : undefined
            }
          >
            {largeTitle ? (
              <View style={styles.large}>
                {eyebrow ? (
                  <Text variant="footnote" weight="semibold" color="secondaryLabel">
                    {eyebrow.toUpperCase()}
                  </Text>
                ) : null}
                <Text variant="largeTitle" numberOfLines={2}>
                  {largeTitle}
                </Text>
              </View>
            ) : null}
            {outdated ? (
              <Notice tone="neutral" icon="cloud-offline-outline" style={styles.outdated}>
                {t.kit.outdated(errorMessage(outdated))}
              </Notice>
            ) : null}
            <PageEndContext value={pageEnd}>{children}</PageEndContext>
          </Animated.ScrollView>
        ) : (
          <View style={[styles.flex, { paddingBottom: bottom }, contentStyle]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </PickerGroup>
  );
}

// A round button in the navigation bar.
export function HeaderButton({
  icon,
  onPress,
  accessibilityLabel,
  badge,
  prominent,
}: {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  badge?: number;
  prominent?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={({ pressed }) => [
        styles.round,
        prominent
          ? { backgroundColor: c.tintFill, borderColor: 'transparent' }
          : { backgroundColor: c.glass, borderColor: c.glassBorder },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Icon name={icon} size={icon === 'chevron-back' ? 24 : 21} color={prominent ? c.onTint : c.label} />
      {badge ? <Badge count={badge} style={styles.buttonBadge} /> : null}
    </Pressable>
  );
}

// Several icon buttons sharing one capsule, as iOS groups bar buttons.
export function HeaderButtonGroup({
  buttons,
}: {
  buttons: { icon: IconName; onPress: () => void; accessibilityLabel: string; badge?: number }[];
}) {
  const c = useColors();
  return (
    <View style={[styles.group, { backgroundColor: c.glass, borderColor: c.glassBorder }]}>
      {buttons.map((b, i) => (
        <Pressable
          key={i} // labels change with the unread count; the buttons themselves never move
          onPress={b.onPress}
          accessibilityRole="button"
          accessibilityLabel={b.accessibilityLabel}
          style={({ pressed }) => [styles.groupButton, { opacity: pressed ? 0.5 : 1 }]}
        >
          <Icon name={b.icon} size={21} color={c.label} />
          {b.badge ? <Badge count={b.badge} style={styles.buttonBadge} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

// A text button in a capsule: Cancel, or a tinted Save / Send.
export function HeaderTextButton({
  title,
  onPress,
  prominent,
  disabled,
  loading,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  prominent?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: Boolean(off), busy: Boolean(loading) }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.textButton,
        prominent && !off
          ? { backgroundColor: c.tintFill, borderColor: 'transparent' }
          : { backgroundColor: c.glass, borderColor: c.glassBorder },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Text
        variant="body"
        weight={prominent ? 'semibold' : 'medium'}
        color={off ? c.tertiaryLabel : prominent ? c.onTint : c.label}
        numberOfLines={1}
        maxFontSizeMultiplier={1.1}
      >
        {loading ? `${title}…` : title}
      </Text>
    </Pressable>
  );
}

export function Badge({ count, style }: { count: number; style: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={[styles.badge, { backgroundColor: c.red, borderColor: c.background }, style]}>
      <Text variant="caption2" weight="bold" color="#FFFFFF" tabular maxFontSizeMultiplier={1}>
        {count > 99 ? '99+' : String(count)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  bar: { height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center' },
  balance: { flexShrink: 1 },
  title: { flexGrow: 1, flexShrink: 0, maxWidth: '100%', textAlign: 'center' },
  edge: { height: StyleSheet.hairlineWidth },
  large: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 4 },
  outdated: { marginHorizontal: 16, marginTop: 12 },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
  },
  group: {
    height: 42,
    borderRadius: 21,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 3,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
  },
  groupButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  textButton: {
    height: 42,
    borderRadius: 21,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
  },
  buttonBadge: { top: 3, right: 3 },
  badge: {
    position: 'absolute',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
});
