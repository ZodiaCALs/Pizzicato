// Capsule buttons in the iOS styles: filled, tinted, gray and plain.
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from './icon';
import { useSquish } from './motion';
import { Spinner } from './spinner';
import { Text, type Variant } from './text';
import { useColors, withAlpha } from './theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type ButtonVariant = 'filled' | 'tinted' | 'gray' | 'plain';
export type ButtonSize = 'large' | 'medium' | 'small';

const SIZES: Record<ButtonSize, { height: number; padding: number; text: Variant; icon: number }> = {
  large: { height: 52, padding: 22, text: 'headline', icon: 20 },
  medium: { height: 38, padding: 16, text: 'subheadline', icon: 17 },
  small: { height: 30, padding: 12, text: 'footnote', icon: 15 },
};

export interface ButtonProps {
  /** Without one, the button is only its icon, and needs a label. */
  title?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  destructive?: boolean;
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  onPress,
  variant = 'filled',
  size = 'large',
  icon,
  destructive,
  loading,
  disabled,
  accessibilityLabel,
  style,
}: ButtonProps) {
  const c = useColors();
  const s = SIZES[size];
  const squish = useSquish();
  const off = disabled || loading;
  const accent = destructive ? c.red : c.tintFill;
  const accentText = destructive ? c.redText : c.tint;

  let background = 'transparent';
  let foreground = accentText;
  if (variant === 'filled') {
    background = off && !loading ? c.tertiaryFill : accent;
    foreground = off && !loading ? c.tertiaryLabel : c.onTint;
  } else if (variant === 'tinted') {
    background = withAlpha(accent, c.dark ? 0.26 : 0.13);
  } else if (variant === 'gray') {
    background = c.tertiaryFill;
  }
  if (off && variant !== 'filled') foreground = c.tertiaryLabel;

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={squish.onPressIn}
      onPressOut={squish.onPressOut}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: Boolean(off), busy: Boolean(loading) }}
      hitSlop={Math.max(0, (48 - s.height) / 2)}
      style={[
        styles.base,
        {
          minHeight: s.height,
          borderRadius: s.height / 2,
          paddingHorizontal: variant === 'plain' ? 4 : s.padding,
          backgroundColor: background,
        },
        style,
        squish.style,
      ]}
    >
      {loading ? (
        <Spinner size={s.icon + 2} color={foreground} />
      ) : (
        <View style={styles.content}>
          {icon ? <Icon name={icon} size={s.icon} color={foreground} /> : null}
          {title ? (
            <Text variant={s.text} weight="semibold" color={foreground} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
