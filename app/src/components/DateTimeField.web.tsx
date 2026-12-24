import { useState } from 'react';
import { HelperText, TextInput } from 'react-native-paper';

import { parseInputValue, toInputValue } from '@/lib/format';

import type { DateTimeFieldProps } from './DateTimeField';

// Browser version: type the date as YYYY-MM-DD HH:MM.
export function DateTimeField({ label, value, onChange, dateOnly }: DateTimeFieldProps) {
  const [text, setText] = useState(toInputValue(value));
  const [invalid, setInvalid] = useState(false);
  const [lastValue, setLastValue] = useState(value.getTime());

  if (value.getTime() !== lastValue) {
    setLastValue(value.getTime());
    setText(toInputValue(value));
    setInvalid(false);
  }

  const commit = (next: string) => {
    setText(next);
    const parsed = parseInputValue(next);
    setInvalid(!parsed);
    if (parsed && parsed.getTime() !== value.getTime()) {
      setLastValue(parsed.getTime());
      onChange(parsed);
    }
  };

  return (
    <>
      <TextInput
        mode="outlined"
        label={`${label} (${dateOnly ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:MM'})`}
        value={text}
        onChangeText={commit}
        accessibilityLabel={label}
      />
      {invalid ? (
        <HelperText type="error" visible>
          Use the form 2026-12-24 14:30
        </HelperText>
      ) : null}
    </>
  );
}
