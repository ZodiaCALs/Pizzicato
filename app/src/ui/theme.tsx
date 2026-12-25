// Colors in the style of iOS: the system colors, grouped backgrounds, labels and
// fills, in light and dark. The tint is systemIndigo.
import { DarkTheme, DefaultTheme, type Theme as NavigationTheme } from 'expo-router';
import { createContext, use, type ReactNode } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';

export interface Colors {
  dark: boolean;
  background: string; // grouped background, behind lists
  cell: string; // rows and cards on the grouped background
  cellPressed: string;
  elevated: string; // alerts, sheets and menus
  label: string;
  secondaryLabel: string;
  tertiaryLabel: string;
  quaternaryLabel: string;
  separator: string;
  fill: string;
  secondaryFill: string;
  tertiaryFill: string;
  quaternaryFill: string;
  tint: string; // text and icons in the tint color
  tintFill: string; // backgrounds of filled buttons
  onTint: string;
  bar: string; // a navigation bar over scrolled content
  glass: string; // floating controls: tab bar, bar buttons, toasts
  glassBorder: string;
  glassSelected: string;
  scrim: string;
  switchOff: string;
  segmentThumb: string;
  // System colors
  blue: string;
  green: string;
  indigo: string;
  orange: string;
  pink: string;
  purple: string;
  red: string;
  teal: string;
  yellow: string;
  gray: string;
  brown: string;
  // Text versions of the colors that are readable on light backgrounds
  greenText: string;
  orangeText: string;
  redText: string;
}

export const light: Colors = {
  dark: false,
  background: '#F2F2F7',
  cell: '#FFFFFF',
  cellPressed: '#E5E5EA',
  elevated: '#FFFFFF',
  label: '#000000',
  secondaryLabel: 'rgba(60,60,67,0.6)',
  tertiaryLabel: 'rgba(60,60,67,0.3)',
  quaternaryLabel: 'rgba(60,60,67,0.18)',
  separator: 'rgba(60,60,67,0.29)',
  fill: 'rgba(120,120,128,0.2)',
  secondaryFill: 'rgba(120,120,128,0.16)',
  tertiaryFill: 'rgba(118,118,128,0.12)',
  quaternaryFill: 'rgba(116,116,128,0.08)',
  tint: '#5856D6',
  tintFill: '#5856D6',
  onTint: '#FFFFFF',
  bar: 'rgba(242,242,247,0.96)',
  glass: 'rgba(255,255,255,0.92)',
  glassBorder: 'rgba(0,0,0,0.07)',
  glassSelected: 'rgba(118,118,128,0.14)',
  scrim: 'rgba(0,0,0,0.25)',
  switchOff: '#E9E9EA',
  segmentThumb: '#FFFFFF',
  blue: '#007AFF',
  green: '#34C759',
  indigo: '#5856D6',
  orange: '#FF9500',
  pink: '#FF2D55',
  purple: '#AF52DE',
  red: '#FF3B30',
  teal: '#30B0C7',
  yellow: '#FFCC00',
  gray: '#8E8E93',
  brown: '#A2845E',
  greenText: '#248A3D',
  orangeText: '#C93400',
  redText: '#D70015',
};

export const dark: Colors = {
  dark: true,
  background: '#000000',
  cell: '#1C1C1E',
  cellPressed: '#3A3A3C',
  elevated: '#2C2C2E',
  label: '#FFFFFF',
  secondaryLabel: 'rgba(235,235,245,0.6)',
  tertiaryLabel: 'rgba(235,235,245,0.3)',
  quaternaryLabel: 'rgba(235,235,245,0.16)',
  separator: 'rgba(84,84,88,0.6)',
  fill: 'rgba(120,120,128,0.36)',
  secondaryFill: 'rgba(120,120,128,0.32)',
  tertiaryFill: 'rgba(118,118,128,0.24)',
  quaternaryFill: 'rgba(118,118,128,0.18)',
  tint: '#7D7AFF',
  tintFill: '#5E5CE6',
  onTint: '#FFFFFF',
  bar: 'rgba(12,12,12,0.94)',
  glass: 'rgba(44,44,46,0.92)',
  glassBorder: 'rgba(255,255,255,0.1)',
  glassSelected: 'rgba(120,120,128,0.32)',
  scrim: 'rgba(0,0,0,0.5)',
  switchOff: '#39393D',
  segmentThumb: '#636366',
  blue: '#0A84FF',
  green: '#30D158',
  indigo: '#5E5CE6',
  orange: '#FF9F0A',
  pink: '#FF375F',
  purple: '#BF5AF2',
  red: '#FF453A',
  teal: '#40C8E0',
  yellow: '#FFD60A',
  gray: '#8E8E93',
  brown: '#AC8E68',
  greenText: '#30D158',
  orangeText: '#FF9F0A',
  redText: '#FF6961',
};

const ColorsContext = createContext<Colors>(light);
const TextSizeContext = createContext(1);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const { fontScale } = useWindowDimensions();
  return (
    <ColorsContext value={scheme === 'dark' ? dark : light}>
      <TextSizeContext value={fontScale}>{children}</TextSizeContext>
    </ColorsContext>
  );
}

// The text size chosen in Android's settings: 1 is normal, 2 is twice as large.
export function useTextSize(): number {
  return use(TextSizeContext);
}

export function useColors(): Colors {
  return use(ColorsContext);
}

// Keeps the navigator's own backgrounds (seen during transitions) in step.
export function navigationTheme(c: Colors): NavigationTheme {
  const base = c.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.tint,
      background: c.background,
      card: c.background,
      text: c.label,
      border: c.separator,
      notification: c.red,
    },
  };
}

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

// Text and background colors for status pills and notices.
export function toneColors(c: Colors, tone: Tone): { text: string; background: string; solid: string } {
  switch (tone) {
    case 'info':
      return { text: c.tint, background: withAlpha(c.tintFill, c.dark ? 0.26 : 0.12), solid: c.tintFill };
    case 'success':
      return { text: c.greenText, background: withAlpha(c.green, c.dark ? 0.22 : 0.15), solid: c.green };
    case 'warning':
      return { text: c.orangeText, background: withAlpha(c.orange, c.dark ? 0.22 : 0.15), solid: c.orange };
    case 'danger':
      return { text: c.redText, background: withAlpha(c.red, c.dark ? 0.22 : 0.12), solid: c.red };
    default:
      return { text: c.secondaryLabel, background: c.tertiaryFill, solid: c.gray };
  }
}

// '#RRGGBB' with an alpha, as rgba().
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
