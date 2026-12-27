import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';

import { t } from '@/text';
import { toast } from '@/ui';

import home from '../../modules/app-icon';

import { iconOf, nameOf, type AppIcon } from './app-icons';

// The name of the icon this phone shows. If Android does not say, the app's own.
function read(): string | null {
  try {
    return home?.getIcon() ?? null;
  } catch {
    return null;
  }
}

function write(icon: AppIcon) {
  try {
    if (!home) throw new Error('This phone has no icons to choose from.');
    home.setIcon(nameOf(icon));
  } catch {
    toast(t.appIcon.failed);
  }
}

// The icon this phone shows for the app, and a way to choose another. The phone
// itself keeps the choice, so it is read again whenever the screen or the app
// comes back: Android changes the icon in between, and could refuse to.
export function useAppIcon() {
  const [name, setName] = useState(read);
  useFocusEffect(
    useCallback(() => {
      setName(read());
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') setName(read());
      });
      return () => subscription.remove();
    }, []),
  );

  const choose = (icon: AppIcon) => {
    write(icon);
    setName(read());
  };
  return [iconOf(name), choose] as const;
}
