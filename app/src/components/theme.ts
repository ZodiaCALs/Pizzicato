import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';
import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';

import type { Tone } from '@/lib/status';

export const lightTheme: MD3Theme = MD3LightTheme;
export const darkTheme: MD3Theme = MD3DarkTheme;

export function navigationTheme(paper: MD3Theme): Theme {
  const base = paper.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: paper.colors.primary,
      background: paper.colors.background,
      card: paper.colors.surface,
      text: paper.colors.onSurface,
      border: paper.colors.outlineVariant,
      notification: paper.colors.error,
    },
  };
}

export function toneColors(theme: MD3Theme, tone: Tone): { background: string; text: string } {
  const dark = theme.dark;
  switch (tone) {
    case 'info':
      return { background: theme.colors.primaryContainer, text: theme.colors.onPrimaryContainer };
    case 'success':
      return dark ? { background: '#1E4D2B', text: '#B6F2C3' } : { background: '#D4F3DB', text: '#0B5D1E' };
    case 'warning':
      return dark ? { background: '#5A3E00', text: '#FFDDA6' } : { background: '#FFE7BF', text: '#6B4400' };
    case 'danger':
      return { background: theme.colors.errorContainer, text: theme.colors.onErrorContainer };
    default:
      return { background: theme.colors.surfaceVariant, text: theme.colors.onSurfaceVariant };
  }
}
