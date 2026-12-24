import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { StyleSheet, View } from 'react-native';
import { Button, Text, useTheme } from 'react-native-paper';

import { fmtDay, fmtTime } from '@/lib/format';

export interface DateTimeFieldProps {
  label: string;
  value: Date;
  onChange: (value: Date) => void;
  minimumDate?: Date;
  dateOnly?: boolean;
}

// A date and a time button that open the phone's pickers.
export function DateTimeField({ label, value, onChange, minimumDate, dateOnly }: DateTimeFieldProps) {
  const theme = useTheme();

  const pickDate = () =>
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      minimumDate,
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        const next = new Date(value.getTime());
        next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
        onChange(next);
      },
    });

  const pickTime = () =>
    DateTimePickerAndroid.open({
      value,
      mode: 'time',
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        const next = new Date(value.getTime());
        next.setHours(date.getHours(), date.getMinutes(), 0, 0);
        onChange(next);
      },
    });

  return (
    <View style={styles.field}>
      <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
        {label}
      </Text>
      <View style={styles.buttons}>
        <Button mode="outlined" icon="calendar" onPress={pickDate} style={styles.date} accessibilityLabel={`${label} date`}>
          {fmtDay(value)}
        </Button>
        {dateOnly ? null : (
          <Button mode="outlined" icon="clock-outline" onPress={pickTime} accessibilityLabel={`${label} time`}>
            {fmtTime(value)}
          </Button>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  buttons: { flexDirection: 'row', gap: 8 },
  date: { flex: 1 },
});
