// Inset grouped lists: rounded sections of rows with separators, a header in
// small capitals and a footer, as in Settings and in iOS forms.
import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  use,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Icon, IconTile, type IconName } from './icon';
import { useFadeIn } from './motion';
import { useRowsToDraw } from './pieces';
import { Text } from './text';
import { useColors } from './theme';

export const RADIUS = 22;
export const ROW_HEIGHT = 50;
export const MARGIN = 16;

const RowIndex = createContext(0);

// Fragments and arrays count as their rows, so separators go between rows.
function flatten(children: ReactNode): ReactElement[] {
  const out: ReactElement[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) out.push(...flatten((child.props as { children?: ReactNode }).children));
    else out.push(child);
  });
  return out;
}

export function ListSection({
  header,
  footer,
  prominent,
  headerRight,
  children,
  plain,
  style,
}: {
  header?: string;
  footer?: ReactNode;
  prominent?: boolean;
  headerRight?: ReactNode;
  children?: ReactNode;
  plain?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const all = flatten(children);
  const rows = all.slice(0, useRowsToDraw(all.length));
  const fade = useFadeIn();
  return (
    <Animated.View style={[styles.section, style, fade]}>
      {header || headerRight ? (
        <View style={[styles.header, prominent ? styles.headerProminent : null]}>
          {header ? (
            prominent ? (
              <Text variant="title3" weight="bold" style={styles.flex} accessibilityRole="header">
                {header}
              </Text>
            ) : (
              <Text variant="footnote" color="secondaryLabel" style={[styles.flex, styles.caps]} accessibilityRole="header">
                {header.toUpperCase()}
              </Text>
            )
          ) : (
            <View style={styles.flex} />
          )}
          {headerRight}
        </View>
      ) : null}
      {rows.length ? (
        plain ? (
          <View style={styles.plain}>{rows}</View>
        ) : (
          <View style={[styles.card, { backgroundColor: c.cell }]}>
            {rows.map((row, i) => (
              <RowIndex key={row.key ?? i} value={i}>
                {row}
              </RowIndex>
            ))}
          </View>
        )
      ) : null}
      {footer ? (
        typeof footer === 'string' ? (
          <Text variant="footnote" color="secondaryLabel" style={styles.footer}>
            {footer}
          </Text>
        ) : (
          <View style={styles.footer}>{footer}</View>
        )
      ) : null}
    </Animated.View>
  );
}

// Rows that a component draws inside a section: numbered after the rows before
// them, so separators still fall between every row.
export function RowGroup({ children }: { children?: ReactNode }) {
  const start = use(RowIndex);
  return flatten(children).map((row, i) => (
    <RowIndex key={row.key ?? i} value={start + i}>
      {row}
    </RowIndex>
  ));
}

// The hairline above every row but the first in its section.
export function RowSeparator({ inset = MARGIN }: { inset?: number }) {
  const c = useColors();
  const index = use(RowIndex);
  if (index === 0) return null;
  return <View pointerEvents="none" style={[styles.separator, { left: inset, backgroundColor: c.separator }]} />;
}

export type Accessory = 'chevron' | 'check' | 'none';

export interface ListRowProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  subtitleLines?: number;
  titleLines?: number;
  value?: ReactNode;
  icon?: IconName;
  iconColor?: string;
  leading?: ReactNode;
  leadingWidth?: number;
  trailing?: ReactNode;
  /** A button at the end that does its own thing, kept out of the row's tap area. */
  action?: ReactNode;
  accessory?: Accessory;
  children?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  destructive?: boolean;
  tint?: boolean;
  bold?: boolean;
  centered?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  style?: StyleProp<ViewStyle>;
}

export function ListRow({
  title,
  subtitle,
  subtitleLines = 3,
  titleLines = 2,
  value,
  icon,
  iconColor,
  leading,
  leadingWidth,
  trailing,
  action,
  accessory = 'none',
  children,
  onPress,
  onLongPress,
  destructive,
  tint,
  bold,
  centered,
  disabled,
  accessibilityLabel,
  accessibilityRole,
  accessibilityState,
  style,
}: ListRowProps) {
  const c = useColors();
  const [pressed, setPressed] = useState(false);
  const titleColor = disabled ? c.tertiaryLabel : destructive ? c.redText : tint ? c.tint : c.label;
  const lead =
    leading ??
    (icon ? (
      iconColor ? (
        <IconTile name={icon} color={iconColor} />
      ) : (
        <Icon name={icon} size={23} color={destructive ? c.redText : disabled ? c.tertiaryLabel : c.tint} />
      )
    ) : null);
  const inset = lead ? MARGIN + (leadingWidth ?? 30) + 14 : MARGIN;
  const valueIsText = typeof value === 'string' || typeof value === 'number';
  const wraps = valueIsText && !subtitle && !children; // a long value goes under the title

  const main = (
    <>
      <View style={[wraps ? styles.bodyWraps : styles.body, centered ? styles.centered : null]}>
        {title !== undefined && title !== null ? (
          typeof title === 'string' ? (
            <Text
              variant="body"
              weight={bold ? 'semibold' : undefined}
              color={titleColor}
              numberOfLines={titleLines}
              align={centered ? 'center' : undefined}
            >
              {title}
            </Text>
          ) : (
            title
          )
        ) : null}
        {subtitle ? (
          typeof subtitle === 'string' ? (
            <Text variant="subheadline" color="secondaryLabel" numberOfLines={subtitleLines}>
              {subtitle}
            </Text>
          ) : (
            subtitle
          )
        ) : null}
        {children}
      </View>
      {valueIsText ? (
        <Text
          variant="body"
          color="secondaryLabel"
          numberOfLines={wraps ? 3 : 1}
          style={wraps ? styles.valueWraps : styles.value}
        >
          {value}
        </Text>
      ) : (
        value
      )}
    </>
  );
  const content = (
    <>
      {lead ? <View style={[styles.leading, { width: leadingWidth ?? 30 }]}>{lead}</View> : null}
      {wraps ? <View style={styles.wraps}>{main}</View> : main}
      {trailing}
      {accessory === 'chevron' ? <Icon name="chevron-forward" size={18} color={c.tertiaryLabel} style={styles.chevron} /> : null}
      {accessory === 'check' ? <Icon name="checkmark" size={22} color={c.tint} style={styles.chevron} /> : null}
    </>
  );
  const body = (
    <>
      <RowSeparator inset={inset} />
      {content}
      {action}
    </>
  );

  if (!onPress && !onLongPress) {
    return (
      <View
        style={[styles.row, style]}
        accessible={Boolean(accessibilityLabel)}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
        accessibilityState={accessibilityState}
      >
        {body}
      </View>
    );
  }
  const a11y = {
    accessibilityRole: accessibilityRole ?? 'button',
    accessibilityLabel,
    accessibilityState: { disabled: Boolean(disabled), ...accessibilityState },
  } as const;
  if (action) {
    // A button can't sit inside another, so the row's tap area stops before the action.
    return (
      <View style={[styles.row, styles.split, pressed ? { backgroundColor: c.cellPressed } : null, style]}>
        <RowSeparator inset={inset} />
        <Pressable
          onPress={onPress}
          onLongPress={onLongPress}
          onPressIn={() => setPressed(true)}
          onPressOut={() => setPressed(false)}
          disabled={disabled}
          {...a11y}
          style={styles.splitMain}
        >
          {content}
        </Pressable>
        <View style={styles.splitAction}>{action}</View>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      {...a11y}
      style={({ pressed: down }) => [styles.row, down ? { backgroundColor: c.cellPressed } : null, style]}
    >
      {body}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { marginTop: 26, marginHorizontal: MARGIN },
  header: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: MARGIN, paddingBottom: 7, gap: 8 },
  headerProminent: { paddingHorizontal: 4, paddingBottom: 9, alignItems: 'center', minHeight: 32 },
  caps: { letterSpacing: 0.2 },
  card: { borderRadius: RADIUS, overflow: 'hidden' },
  plain: { gap: 10 },
  footer: { paddingHorizontal: MARGIN, paddingTop: 7 },
  separator: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: ROW_HEIGHT, paddingHorizontal: MARGIN, paddingVertical: 10, gap: 14 },
  split: { paddingLeft: 0, paddingVertical: 0, alignItems: 'stretch' },
  splitMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ROW_HEIGHT,
    paddingLeft: MARGIN,
    paddingVertical: 10,
    gap: 14,
  },
  splitAction: { justifyContent: 'center', paddingLeft: 12 },
  leading: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, justifyContent: 'center', gap: 2 },
  wraps: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2 },
  bodyWraps: { flexGrow: 1, flexShrink: 1, justifyContent: 'center', gap: 2 },
  centered: { alignItems: 'center' },
  value: { maxWidth: '55%', textAlign: 'right' },
  valueWraps: { flexShrink: 1 },
  chevron: { marginRight: -4 },
});
