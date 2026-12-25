// Picking a date and a time the iOS way: a row with a date and a time button;
// tapping one opens a calendar or time wheels below the row.
import { createContext, use, useDeferredValue, useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

import { dayKey, fmtDay, fmtTime, sameDay, startOfDay } from '@/lib/format';

import { Icon } from './icon';
import { MARGIN, ROW_HEIGHT, RowSeparator } from './list';
import { NATIVE_DRIVER, useAnimatedValue } from './anim';
import { Text } from './text';
import { useColors } from './theme';

// Only one picker is open at a time on a screen.
const OpenPicker = createContext<[string | null, (key: string | null) => void]>([null, () => undefined]);

export function PickerGroup({ children }: { children: ReactNode }) {
  const state = useState<string | null>(null);
  return <OpenPicker value={state}>{children}</OpenPicker>;
}

export interface DateTimeRowProps {
  label: string;
  value: Date;
  onChange: (value: Date) => void;
  minimumDate?: Date;
  dateOnly?: boolean;
  timeOnly?: boolean;
}

export function DateTimeRow({ label, value, onChange, minimumDate, dateOnly, timeOnly }: DateTimeRowProps) {
  const c = useColors();
  const id = useId();
  const [open, setOpen] = use(OpenPicker);
  const dateOpen = open === `${id}:date`;
  const timeOpen = open === `${id}:time`;

  return (
    <View>
      <RowSeparator />
      <View style={styles.row}>
        <Text variant="body" style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <View style={styles.chips}>
          {timeOnly ? null : (
            <Chip
              text={fmtDay(value)}
              active={dateOpen}
              onPress={() => setOpen(dateOpen ? null : `${id}:date`)}
              accessibilityLabel={`${label} date`}
            />
          )}
          {dateOnly ? null : (
            <Chip
              text={fmtTime(value)}
              active={timeOpen}
              onPress={() => setOpen(timeOpen ? null : `${id}:time`)}
              accessibilityLabel={`${label} time`}
            />
          )}
        </View>
      </View>
      {dateOpen ? (
        <View style={[styles.expanded, { borderTopColor: c.separator }]}>
          <Calendar
            value={value}
            minimumDate={minimumDate}
            onChange={(day) => {
              const next = new Date(value.getTime());
              next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
              onChange(next);
            }}
          />
        </View>
      ) : null}
      {timeOpen ? (
        <View style={[styles.expanded, { borderTopColor: c.separator }]}>
          <TimeWheels value={value} onChange={onChange} label={label} />
        </View>
      ) : null}
    </View>
  );
}

const CHIP_SLOP = { top: 6, bottom: 6, left: 4, right: 4 };

function Chip({
  text,
  active,
  onPress,
  accessibilityLabel,
}: {
  text: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text }}
      accessibilityState={{ expanded: active }}
      hitSlop={CHIP_SLOP}
      style={({ pressed }) => [styles.chip, { backgroundColor: c.tertiaryFill, opacity: pressed ? 0.6 : 1 }]}
    >
      <Text variant="body" color={active ? 'tint' : 'label'} tabular numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
}

// --- Calendar ------------------------------------------------------------------

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function Calendar({
  value,
  onChange,
  minimumDate,
  maximumDate,
  only,
}: {
  value: Date;
  onChange: (day: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  /** The days that can be chosen, such as "2026-12-25". All of them, if not given. */
  only?: { has(day: string): boolean };
}) {
  const c = useColors();
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const today = new Date();
  const min = minimumDate ? startOfDay(minimumDate) : null;
  const max = maximumDate ? startOfDay(maximumDate) : null;
  const year = month.getFullYear();
  const m = month.getMonth();
  const days = new Date(year, m + 1, 0).getDate();
  const lead = (month.getDay() + 6) % 7; // Monday first
  const canGoBack = !min || new Date(year, m, 1) > min;
  const canGoOn = !max || new Date(year, m + 1, 1) <= max;

  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  return (
    <View style={styles.calendar}>
      <View style={styles.calendarHeader}>
        <Text variant="headline" style={styles.flex} accessibilityRole="header">
          {`${MONTHS[m]} ${year}`}
        </Text>
        <Pressable
          onPress={() => setMonth(new Date(year, m - 1, 1))}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          hitSlop={8}
          style={styles.monthButton}
        >
          <Icon name="chevron-back" size={24} color={canGoBack ? c.tint : c.tertiaryLabel} />
        </Pressable>
        <Pressable
          onPress={() => setMonth(new Date(year, m + 1, 1))}
          disabled={!canGoOn}
          accessibilityRole="button"
          accessibilityLabel="Next month"
          hitSlop={8}
          style={styles.monthButton}
        >
          <Icon name="chevron-forward" size={24} color={canGoOn ? c.tint : c.tertiaryLabel} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Text
            key={d}
            variant="caption1"
            weight="semibold"
            color="tertiaryLabel"
            align="center"
            maxFontSizeMultiplier={1.2}
            style={styles.weekday}
          >
            {d}
          </Text>
        ))}
      </View>
      <View style={styles.days}>
        {cells.map((day, i) => {
          if (day === null) return <View key={`e${i}`} style={styles.cell} />;
          const date = new Date(year, m, day);
          const selected = sameDay(date, value);
          const isToday = sameDay(date, today);
          const disabled = (min !== null && date < min) || (max !== null && date > max) || only?.has(dayKey(date)) === false;
          return (
            <Pressable
              key={day}
              onPress={() => onChange(date)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`${day} ${MONTHS[m]} ${year}`}
              accessibilityState={{ selected, disabled }}
              style={styles.cell}
            >
              <View
                style={[
                  styles.dayCircle,
                  selected ? { backgroundColor: isToday ? c.tintFill : c.tertiaryFill } : null,
                ]}
              >
                <Text
                  variant="title3"
                  weight={selected || isToday ? 'semibold' : 'regular'}
                  tabular
                  maxFontSizeMultiplier={1.3}
                  color={
                    disabled
                      ? c.tertiaryLabel
                      : selected && isToday
                        ? c.onTint
                        : selected || isToday
                          ? c.tint
                          : c.label
                  }
                >
                  {day}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// --- Wheels --------------------------------------------------------------------

const ITEM = 36;
const VISIBLE = 5;
const WEB_SNAP = Platform.select<object>({ web: { scrollSnapType: 'y mandatory' }, default: {} });
const WEB_SNAP_ITEM = Platform.select<object>({ web: { scrollSnapAlign: 'center' }, default: {} });

// Moves `position` with a list, on the native thread, and says where the list
// comes to rest. The event is made once, so drawing the wheel again does not
// attach it again.
function useScrollRest(position: Animated.Value, onRest: (y: number) => void) {
  const latest = useRef(onRest);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turning = useRef<number | null>(null);
  useEffect(() => {
    latest.current = onRest;
  });
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      // Closed before it came to rest: what it shows counts all the same.
      if (turning.current !== null) latest.current(turning.current);
    },
    [],
  );
  // The listener reads the refs on scroll events, not while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [onScroll] = useState(() =>
    Animated.event([{ nativeEvent: { contentOffset: { y: position } } }], {
      useNativeDriver: NATIVE_DRIVER,
      listener: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        const { y } = e.nativeEvent.contentOffset;
        turning.current = y;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          turning.current = null;
          latest.current(y);
        }, 160);
      },
    }),
  );
  return onScroll;
}

// One row, which tilts and fades as it moves away from the middle.
function WheelItem({ label, index, position, onPress }: {
  label: string;
  index: number;
  position: Animated.Value;
  onPress: () => void;
}) {
  const inputRange = [-2, -1, 0, 1, 2].map((rows) => (index + rows) * ITEM);
  const opacity = position.interpolate({ inputRange, outputRange: [0.25, 0.5, 1, 0.5, 0.25], extrapolate: 'clamp' });
  const rotateX = position.interpolate({
    inputRange,
    outputRange: ['-48deg', '-24deg', '0deg', '24deg', '48deg'],
    extrapolate: 'clamp',
  });
  return (
    <Pressable onPress={onPress} style={[styles.wheelItem, WEB_SNAP_ITEM as ViewStyle]} accessible={false}>
      <Animated.View style={{ opacity, transform: [{ perspective: 400 }, { rotateX }] }}>
        <Text variant="title3" weight="regular" tabular align="center" maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function Wheel<T extends string | number>({
  items,
  value,
  onChange,
  width = 72,
  accessibilityLabel,
}: {
  items: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  width?: number;
  accessibilityLabel: string;
}) {
  const index = Math.max(0, items.findIndex((i) => i.value === value));
  const scrollY = useAnimatedValue(index * ITEM);
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const current = useRef(index);
  // The row that the wheel is turning to by itself, until it gets there or a finger turns it.
  const heading = useRef<number | null>(null);
  const placed = useRef(false);
  // Opens with the rows in view; the others follow right after.
  const all = useDeferredValue(true, false);

  useEffect(() => {
    if (index !== current.current) {
      current.current = index;
      heading.current = index;
      ref.current?.scrollTo({ y: index * ITEM, animated: true });
    }
  }, [index]);

  const select = (i: number) => {
    const next = Math.min(items.length - 1, Math.max(0, i));
    if (next !== current.current) {
      current.current = next;
      onChange(items[next].value);
    }
    return next;
  };

  const turnTo = (i: number) => {
    const next = Math.min(items.length - 1, Math.max(0, i));
    if (next !== current.current) heading.current = next;
    select(next);
    ref.current?.scrollTo({ y: next * ITEM, animated: true });
  };

  const onScroll = useScrollRest(scrollY, (y) => {
    // A busy phone can pause on the way to a row. The wheel has not come to rest then, and goes there at once.
    const i = heading.current ?? select(Math.round(y / ITEM));
    if (Math.abs(y - i * ITEM) > 1) ref.current?.scrollTo({ y: i * ITEM, animated: heading.current === null });
    else heading.current = null;
  });

  return (
    <View
      style={{ width, height: ITEM * VISIBLE }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: items[index]?.label }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => turnTo(index + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
    >
      <Animated.ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM}
        decelerationRate="fast"
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          heading.current = null;
        }}
        scrollEventThrottle={16}
        onLayout={() => {
          if (placed.current) return;
          placed.current = true;
          ref.current?.scrollTo({ y: current.current * ITEM, animated: false });
        }}
        contentContainerStyle={{ paddingVertical: ITEM * 2 }}
        style={WEB_SNAP as ViewStyle}
      >
        {items.map((item, i) =>
          all || Math.abs(i - index) < VISIBLE ? (
            <WheelItem
              key={item.value}
              label={item.label}
              index={i}
              position={scrollY}
              onPress={() => turnTo(i)}
            />
          ) : (
            <View key={item.value} style={styles.wheelItem} />
          ),
        )}
      </Animated.ScrollView>
    </View>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: String(h).padStart(2, '0') }));
const MINUTES = Array.from({ length: 60 }, (_, m) => ({ value: m, label: String(m).padStart(2, '0') }));

export function TimeWheels({ value, onChange, label }: { value: Date; onChange: (value: Date) => void; label: string }) {
  const c = useColors();
  const set = (hours: number, minutes: number) => {
    const next = new Date(value.getTime());
    next.setHours(hours, minutes, 0, 0);
    onChange(next);
  };
  return (
    <View style={styles.wheels}>
      <View pointerEvents="none" style={[styles.band, { backgroundColor: c.tertiaryFill }]} />
      <Wheel
        items={HOURS}
        value={value.getHours()}
        onChange={(h) => set(h, value.getMinutes())}
        accessibilityLabel={`${label} hour`}
      />
      <Text variant="title3" style={styles.colon} maxFontSizeMultiplier={1.3}>
        :
      </Text>
      <Wheel
        items={MINUTES}
        value={value.getMinutes()}
        onChange={(m) => set(value.getHours(), m)}
        accessibilityLabel={`${label} minute`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // The buttons go under the label if they don't fit next to it. For that both must be able to shrink:
  // React Native takes a single flexible child for 0 wide, so the row would never look full.
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    minHeight: ROW_HEIGHT,
    paddingHorizontal: MARGIN,
    paddingVertical: 8,
    columnGap: 8,
    rowGap: 6,
  },
  label: { flexGrow: 1, flexShrink: 1 },
  chips: { flexDirection: 'row', flexShrink: 1, gap: 8 },
  chip: { minHeight: 36, borderRadius: 22, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  expanded: { borderTopWidth: StyleSheet.hairlineWidth, marginLeft: MARGIN },
  calendar: { paddingRight: MARGIN, paddingTop: 10, paddingBottom: 8 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: 6 },
  monthButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', marginTop: 4, marginBottom: 2 },
  days: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 46, alignItems: 'center', justifyContent: 'center' },
  weekday: { width: `${100 / 7}%`, paddingTop: 2, paddingBottom: 4 },
  dayCircle: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  wheels: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 8, marginLeft: -MARGIN },
  band: { position: 'absolute', left: MARGIN, right: MARGIN, height: ITEM, borderRadius: 10 },
  colon: { marginHorizontal: 6 },
  wheelItem: { height: ITEM, alignItems: 'center', justifyContent: 'center' },
});
