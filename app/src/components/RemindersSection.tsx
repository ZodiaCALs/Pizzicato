import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { mayNotify } from '@/lib/notify';
import { LEADS, leadText, toggled } from '@/lib/reminders-core';
import { t } from '@/text';
import { ListSection, Text, useColors } from '@/ui';

// How long before a meeting the phone reminds you. Several can be on.
export function RemindersSection({
  header,
  footer,
  value,
  onChange,
  minutesLeft = Infinity,
}: {
  header?: string;
  footer: string;
  value: number[];
  onChange: (leads: number[]) => void;
  /** Until the meeting. It is too late for a reminder that comes earlier. */
  minutesLeft?: number;
}) {
  const c = useColors();
  const allowed = useMayNotify();
  return (
    <ListSection
      header={header}
      footer={
        allowed ? (
          footer
        ) : (
          <Text variant="footnote" color="redText">
            {t.settings.notificationsOff}
          </Text>
        )
      }
    >
      <View style={styles.chips}>
        {LEADS.map((minutes) => {
          const isLate = minutes >= minutesLeft;
          const on = value.includes(minutes) && !isLate;
          return (
            <Pressable
              key={minutes}
              onPress={() => onChange(toggled(value, minutes))}
              disabled={isLate}
              accessibilityRole="checkbox"
              aria-checked={on}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: on ? c.tintFill : c.tertiaryFill, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text variant="subheadline" weight="semibold" color={on ? c.onTint : isLate ? c.tertiaryLabel : c.label}>
                {leadText(minutes)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ListSection>
  );
}

// Whether the phone lets the app remind at all. Looks again when somebody comes back from the phone's settings.
function useMayNotify(): boolean {
  const [allowed, setAllowed] = useState(true);
  useFocusEffect(
    useCallback(() => {
      const look = () => void mayNotify().then(setAllowed);
      look();
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') look();
      });
      return () => subscription.remove();
    }, []),
  );
  return allowed;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 14 },
  chip: { minHeight: 36, borderRadius: 20, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
});
