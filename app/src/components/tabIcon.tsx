import type { ColorValue } from 'react-native';
import { Icon } from 'react-native-paper';

export function tabIcon(name: string) {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon source={name} color={typeof color === 'string' ? color : undefined} size={size} />;
  }
  return TabIcon;
}
