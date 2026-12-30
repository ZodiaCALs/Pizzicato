import { StyleSheet, View } from 'react-native';

import { initials } from '@/components/Avatar';
import { Icon, Text, useColors } from '@/ui';

// A pin whose lower end points at a place: red with a dot, or with the initials of a person.
export function MapPin({ name, color }: { name?: string; color?: string }) {
  const c = useColors();
  const fill = color ?? c.red;
  return (
    <View style={styles.pin}>
      <View style={[styles.tail, { backgroundColor: fill }]} />
      <View style={[styles.head, { backgroundColor: fill }]}>
        {name ? (
          <Text variant="subheadline" weight="bold" color="#FFFFFF" maxFontSizeMultiplier={1}>
            {initials(name)}
          </Text>
        ) : (
          <Icon name="location" size={20} color="#FFFFFF" />
        )}
      </View>
    </View>
  );
}

const HEAD = 40;

const styles = StyleSheet.create({
  pin: { width: HEAD, height: HEAD + 9, alignItems: 'center' },
  head: {
    width: HEAD,
    height: HEAD,
    borderRadius: HEAD / 2,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 3px 8px rgba(0,0,0,0.28)',
  },
  // A square on its corner, half under the head.
  tail: {
    position: 'absolute',
    bottom: 3,
    width: 14,
    height: 14,
    borderRadius: 2.5,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    transform: [{ rotate: '45deg' }],
  },
});
