// The icons people can choose for the app: six designs, each in two color
// versions. plugins/withAppIcons.js puts the same list into the Android app.
// Their names for people are in the texts of the app (t.appIcon).
import type { Texts } from '../text/index.ts';
import list from './app-icons.json' with { type: 'json' };

export type IconDesign = keyof Texts['appIcon']['designs'];
export type IconColors = keyof Texts['appIcon']['colors'];

export interface AppIcon {
  design: IconDesign;
  colors: IconColors;
}

export const DESIGNS = list.designs as IconDesign[];
export const COLORS = list.colors as IconColors[];
export const DEFAULT_ICON = list.default as AppIcon;

// Android knows the app's own icon as `main` and the others by design and
// colors, such as `face_black_on_gold`.
export function nameOf({ design, colors }: AppIcon): string {
  if (design === DEFAULT_ICON.design && colors === DEFAULT_ICON.colors) return 'main';
  return `${design}_${colors}`;
}

export function iconOf(name: string | null): AppIcon {
  for (const design of DESIGNS) {
    for (const colors of COLORS) {
      if (name === `${design}_${colors}`) return { design, colors };
    }
  }
  return DEFAULT_ICON;
}
