// The icons people can choose for the app: six designs, each in two color
// versions. plugins/withAppIcons.js puts the same list into the Android app.
import list from './app-icons.json' with { type: 'json' };

export type IconDesign = keyof typeof list.designs;
export type IconColors = keyof typeof list.colors;

export interface AppIcon {
  design: IconDesign;
  colors: IconColors;
}

const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

export const DESIGNS = options(list.designs);
export const COLORS = options(list.colors);
export const DEFAULT_ICON = list.default as AppIcon;

// Android knows the app's own icon as `main` and the others by design and
// colors, such as `face_black_on_gold`.
export function nameOf({ design, colors }: AppIcon): string {
  if (design === DEFAULT_ICON.design && colors === DEFAULT_ICON.colors) return 'main';
  return `${design}_${colors}`;
}

export function iconOf(name: string | null): AppIcon {
  for (const { value: design } of DESIGNS) {
    for (const { value: colors } of COLORS) {
      if (name === `${design}_${colors}`) return { design, colors };
    }
  }
  return DEFAULT_ICON;
}
