// iOS controls drawn in React Native, so they look the same on Android: the
// switch, the segmented control, the stepper and text fields in list rows.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { t } from '@/text';

import { Icon, type IconName } from './icon';
import { ListRow, MARGIN, ROW_HEIGHT, RowSeparator, type ListRowProps } from './list';
import { showActions } from './overlay';
import { NATIVE_DRIVER, useAnimatedValue } from './anim';
import { font, MAX_GROWTH, Text, TYPE, WEB_INPUT } from './text';
import { useColors, useTextSize } from './theme';

// --- Switch ------------------------------------------------------------------

export function Switch({
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const position = useAnimatedValue(value ? 1 : 0);
  const green = position.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const shown = useRef(value);

  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    Animated.spring(position, {
      toValue: value ? 1 : 0,
      useNativeDriver: NATIVE_DRIVER,
      speed: 24,
      bounciness: 4,
    }).start();
  }, [position, value]);

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      hitSlop={8}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <View style={[switchStyles.track, { backgroundColor: c.switchOff }]}>
        {/* Green fades in over gray: unlike a changing color, Android animates that without JavaScript. */}
        <Animated.View style={[switchStyles.on, { backgroundColor: c.green, opacity: green }]} />
        <Animated.View
          style={[
            switchStyles.thumb,
            { transform: [{ translateX: position.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] },
          ]}
        />
      </View>
    </Pressable>
  );
}

const switchStyles = StyleSheet.create({
  track: { width: 51, height: 31, borderRadius: 16, padding: 2 },
  on: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 16 },
  thumb: {
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    boxShadow: '0 3px 8px rgba(0,0,0,0.15), 0 1px 1px rgba(0,0,0,0.16)',
  },
});

// A row with a switch at its end.
export function SwitchRow({
  value,
  onValueChange,
  disabled,
  ...row
}: Omit<ListRowProps, 'trailing' | 'onPress'> & {
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const label = row.accessibilityLabel ?? (typeof row.title === 'string' ? row.title : undefined);
  return (
    <ListRow
      {...row}
      accessibilityLabel={undefined}
      trailing={<Switch value={value} onValueChange={onValueChange} disabled={disabled} accessibilityLabel={label} />}
    />
  );
}

// --- Selection rows ----------------------------------------------------------

// A row that is chosen or not, with a round check at its start (several can be
// chosen) or a checkmark at its end (one is chosen).
export function CheckRow({
  checked,
  onPress,
  multiple = true,
  disabled,
  title,
  subtitle,
  accessibilityLabel,
}: {
  checked: boolean;
  onPress: () => void;
  multiple?: boolean;
  disabled?: boolean;
  title: string;
  subtitle?: string;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole={multiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked }}
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      leading={
        multiple ? (
          <Icon
            name={checked ? 'checkmark-circle' : 'ellipse-outline'}
            size={26}
            color={disabled ? c.quaternaryLabel : checked ? c.tint : c.tertiaryLabel}
          />
        ) : undefined
      }
      leadingWidth={multiple ? 26 : undefined}
      accessory={!multiple && checked ? 'check' : 'none'}
    />
  );
}

// --- Segmented control -------------------------------------------------------

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  style,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const position = useAnimatedValue(index);
  const segment = width ? (width - 4) / options.length : 0;

  useEffect(() => {
    Animated.spring(position, { toValue: index, useNativeDriver: NATIVE_DRIVER, speed: 20, bounciness: 2 }).start();
  }, [index, position]);

  return (
    <View
      style={[segStyles.track, { backgroundColor: c.tertiaryFill }, style]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="tablist"
    >
      {segment ? (
        <Animated.View
          style={[
            segStyles.thumb,
            {
              width: segment,
              backgroundColor: c.segmentThumb,
              transform: [{ translateX: Animated.multiply(position, segment) }],
            },
          ]}
        />
      ) : null}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={segStyles.option}
          >
            <Text variant="footnote" weight={selected ? 'semibold' : 'medium'} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const segStyles = StyleSheet.create({
  track: { flexDirection: 'row', height: 36, borderRadius: 18, padding: 2 },
  thumb: {
    position: 'absolute',
    top: 2,
    left: 2,
    bottom: 2,
    borderRadius: 16,
    boxShadow: '0 3px 8px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)',
  },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});

// --- Stepper -----------------------------------------------------------------

export function StepperRow({
  label,
  value,
  onChange,
  min = 1,
  max = 10000,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const c = useColors();
  // Room for the label in two lines. Where there is less, the stepper goes under it.
  const labelWidth = 5 * TYPE.body.size * Math.min(useTextSize(), MAX_GROWTH);
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(String(value));
  }
  return (
    <ListRow
      title={
        <View style={stepStyles.row}>
          <Text style={[stepStyles.label, { flexBasis: labelWidth }]}>{label}</Text>
          <View style={stepStyles.end}>
            <TextInput
              value={text}
              onChangeText={(typed) => {
                const digits = typed.replace(/\D/g, '');
                setText(digits);
                const n = parseInt(digits, 10);
                if (Number.isFinite(n)) onChange(clamp(n));
              }}
              onBlur={() => setText(String(value))}
              keyboardType="number-pad"
              accessibilityLabel={label}
              selectionColor={c.tint}
              cursorColor={c.tint}
              maxLength={6}
              maxFontSizeMultiplier={MAX_GROWTH}
              style={[font('body'), stepStyles.number, { color: c.label }, WEB_INPUT]}
            />
            <View style={[stepStyles.stepper, { backgroundColor: c.tertiaryFill }]}>
              <Pressable
                onPress={() => onChange(clamp(value - 1))}
                disabled={value <= min}
                accessibilityRole="button"
                accessibilityLabel={t.kit.fewer(label)}
                style={({ pressed }) => [stepStyles.half, pressed ? { backgroundColor: c.fill } : null]}
              >
                <Icon name="remove" size={22} color={value <= min ? c.tertiaryLabel : c.label} />
              </Pressable>
              <View style={[stepStyles.divider, { backgroundColor: c.separator }]} />
              <Pressable
                onPress={() => onChange(clamp(value + 1))}
                disabled={value >= max}
                accessibilityRole="button"
                accessibilityLabel={t.kit.more(label)}
                style={({ pressed }) => [stepStyles.half, pressed ? { backgroundColor: c.fill } : null]}
              >
                <Icon name="add" size={22} color={value >= max ? c.tertiaryLabel : c.label} />
              </Pressable>
            </View>
          </View>
        </View>
      }
    />
  );
}

const stepStyles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 14, rowGap: 8 },
  label: { flexGrow: 1, flexShrink: 1 },
  end: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }, // Android wraps a row only if both parts may shrink
  number: { width: 64, textAlign: 'right', paddingVertical: 4, includeFontPadding: false },
  stepper: { flexDirection: 'row', alignItems: 'center', height: 34, borderRadius: 17, overflow: 'hidden' },
  half: { width: 48, height: 34, alignItems: 'center', justifyContent: 'center' },
  divider: { width: StyleSheet.hairlineWidth, height: 18 },
});

// --- Text fields ---------------------------------------------------------------

export interface FieldRowProps extends Omit<TextInputProps, 'style'> {
  placeholder: string;
  label?: string; // shown at the start of the row, as in Settings
  accessibilityLabel?: string;
  trailing?: ReactNode;
  keyboardType?: KeyboardTypeOptions;
  invalid?: boolean;
}

// A text field filling a list row. Without a label, the placeholder says what
// goes in it.
export function FieldRow({ placeholder, label, accessibilityLabel, trailing, multiline, invalid, ...input }: FieldRowProps) {
  const c = useColors();
  return (
    <View style={[fieldStyles.row, multiline ? fieldStyles.multiline : null]}>
      <RowSeparator inset={MARGIN} />
      {label ? (
        <Text variant="body" style={fieldStyles.label} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholder={placeholder}
        placeholderTextColor={c.tertiaryLabel}
        accessibilityLabel={accessibilityLabel ?? label ?? placeholder}
        multiline={multiline}
        selectionColor={c.tint}
        cursorColor={c.tint}
        underlineColorAndroid="transparent"
        textAlignVertical={multiline ? 'top' : 'center'}
        maxFontSizeMultiplier={MAX_GROWTH}
        {...input}
        style={[
          font('body'),
          fieldStyles.input,
          { color: invalid ? c.redText : c.label },
          label ? fieldStyles.inputWithLabel : null,
          multiline ? fieldStyles.inputMultiline : null,
          WEB_INPUT,
        ]}
      />
      {trailing}
    </View>
  );
}

const fieldStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: ROW_HEIGHT, paddingHorizontal: MARGIN, gap: 10 },
  multiline: { alignItems: 'flex-start' },
  label: { minWidth: 112, flexShrink: 0 },
  input: { flex: 1, minWidth: 0, paddingVertical: 13, paddingHorizontal: 0, includeFontPadding: false },
  inputWithLabel: { textAlign: 'right' },
  inputMultiline: { minHeight: 96, paddingTop: 14 },
});

// A small round button for the end of a field, e.g. show the password.
export function FieldButton({
  icon,
  onPress,
  accessibilityLabel,
}: {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={10}
      style={({ pressed }) => [buttonStyle.button, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Icon name={icon} size={22} color={c.secondaryLabel} />
    </Pressable>
  );
}

const buttonStyle = StyleSheet.create({
  button: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});

// A rounded field with a magnifying glass, and a button that empties it.
export function SearchField({
  value,
  onChangeText,
  placeholder,
  style,
  ...input
}: Omit<TextInputProps, 'style'> & { value: string; onChangeText: (text: string) => void; placeholder: string; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[searchStyles.field, { backgroundColor: c.tertiaryFill }, style]}>
      <Icon name="search" size={19} color={c.secondaryLabel} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.secondaryLabel}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        returnKeyType="search"
        selectionColor={c.tint}
        cursorColor={c.tint}
        maxFontSizeMultiplier={MAX_GROWTH}
        {...input}
        style={[font('body'), searchStyles.input, { color: c.label }, WEB_INPUT]}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} accessibilityRole="button" accessibilityLabel={t.kit.clearSearch} hitSlop={10}>
          <Icon name="close-circle" size={18} color={c.tertiaryLabel} />
        </Pressable>
      ) : null}
    </View>
  );
}

const searchStyles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 14 },
  input: { flex: 1, paddingVertical: 0, includeFontPadding: false },
});

// --- Pickers -----------------------------------------------------------------

// A row showing the chosen option; tapping it lists the options in a sheet.
export function PickerRow<T extends string | number>({
  label,
  value,
  options,
  onChange,
  icon,
  iconColor,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  icon?: IconName;
  iconColor?: string;
}) {
  const c = useColors();
  const chosen = options.find((o) => o.value === value);
  return (
    <ListRow
      title={label}
      icon={icon}
      iconColor={iconColor}
      accessibilityLabel={`${label}: ${chosen?.label ?? ''}`}
      onPress={async () => {
        const index = await showActions({
          title: label,
          actions: options.map((o) => ({ label: o.label, selected: o.value === value })),
        });
        if (index !== null) onChange(options[index].value);
      }}
      trailing={
        <View style={pickerStyles.value}>
          <Text variant="body" color="secondaryLabel" numberOfLines={1}>
            {chosen?.label ?? ''}
          </Text>
          <Icon name="chevron-expand" size={17} color={c.tertiaryLabel} />
        </View>
      }
    />
  );
}

const pickerStyles = StyleSheet.create({
  value: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '60%' },
});
