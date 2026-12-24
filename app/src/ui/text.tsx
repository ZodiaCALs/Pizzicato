// Text in the iOS type scale. Inter stands in for SF Pro, which may not be used
// on Android; its spacing follows Inter's size-dependent tracking.
import { Platform, Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { useColors, type Colors } from './theme';

export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export type Weight = keyof typeof FONTS;

export const TYPE = {
  largeTitle: { size: 34, lineHeight: 41, weight: 'bold' },
  title1: { size: 28, lineHeight: 34, weight: 'bold' },
  title2: { size: 22, lineHeight: 28, weight: 'bold' },
  title3: { size: 20, lineHeight: 25, weight: 'semibold' },
  headline: { size: 17, lineHeight: 22, weight: 'semibold' },
  body: { size: 17, lineHeight: 22, weight: 'regular' },
  callout: { size: 16, lineHeight: 21, weight: 'regular' },
  subheadline: { size: 15, lineHeight: 20, weight: 'regular' },
  footnote: { size: 13, lineHeight: 18, weight: 'regular' },
  caption1: { size: 12, lineHeight: 16, weight: 'regular' },
  caption2: { size: 11, lineHeight: 13, weight: 'regular' },
} as const satisfies Record<string, { size: number; lineHeight: number; weight: Weight }>;

export type Variant = keyof typeof TYPE;

// Inter's recommended tracking for a size, in pixels.
export function tracking(size: number): number {
  return Math.round(size * (-0.0223 + 0.185 * Math.exp(-0.1745 * size)) * 1000) / 1000;
}

// Made once: every text on the screen asks for one of these.
const STYLES = Object.fromEntries(
  Object.entries(TYPE).map(([variant, { size, lineHeight }]) => [
    variant,
    Object.fromEntries(
      Object.entries(FONTS).map(([weight, fontFamily]) => [
        weight,
        { fontFamily, fontSize: size, lineHeight, letterSpacing: tracking(size) },
      ]),
    ),
  ]),
) as Record<Variant, Record<Weight, TextStyle>>;

export function font(variant: Variant, weight: Weight = TYPE[variant].weight): TextStyle {
  return STYLES[variant][weight];
}

// Browsers draw a focus ring around text fields; iOS does not.
export const WEB_INPUT = Platform.select<object>({ web: { outlineStyle: 'none' }, default: {} });

export type ColorName =
  | 'label'
  | 'secondaryLabel'
  | 'tertiaryLabel'
  | 'tint'
  | 'onTint'
  | 'red'
  | 'redText'
  | 'green'
  | 'greenText'
  | 'orangeText';

export function colorOf(c: Colors, color: ColorName | (string & {}) | undefined): string {
  if (!color) return c.label;
  return color in c ? String(c[color as keyof Colors]) : color;
}

export interface Props extends TextProps {
  variant?: Variant;
  weight?: Weight;
  color?: ColorName | (string & {});
  align?: TextStyle['textAlign'];
  tabular?: boolean;
}

export function Text({ variant = 'body', weight, color, align, tabular, style, ...rest }: Props) {
  const c = useColors();
  return (
    <RNText
      maxFontSizeMultiplier={variant === 'largeTitle' ? 1.3 : 1.6}
      {...rest}
      style={[
        font(variant, weight),
        { color: colorOf(c, color) },
        align ? { textAlign: align } : null,
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}
