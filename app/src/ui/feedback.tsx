// Empty, loading and error states, status pills, notices and progress, in the
// iOS manner (ContentUnavailableView, tinted badges, thin progress bars).
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { errorMessage } from '@/lib/errors';
import { t } from '@/text';

import { Button } from './button';
import { Icon, type IconName } from './icon';
import { MARGIN } from './list';
import { CameLate, useFadeIn } from './motion';
import { Spinner } from './spinner';
import { Text } from './text';
import { toneColors, useColors, type Tone } from './theme';

export function Empty({
  icon,
  title,
  message,
  action,
  compact,
}: {
  icon: IconName;
  title: string;
  message?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  const fade = useFadeIn();
  return (
    <Animated.View style={[styles.empty, compact ? styles.emptyCompact : null, fade]}>
      <Icon name={icon} size={compact ? 40 : 52} color="secondaryLabel" />
      <Text variant={compact ? 'title3' : 'title2'} weight="bold" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="body" color="secondaryLabel" align="center">
          {message}
        </Text>
      ) : null}
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </Animated.View>
  );
}

export function Loading() {
  return (
    <View style={styles.loading}>
      <Spinner size={26} />
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Empty
      icon="alert-circle-outline"
      title={t.kit.couldNotLoad}
      message={errorMessage(error)}
      action={onRetry ? <Button title={t.kit.tryAgain} variant="tinted" size="medium" onPress={onRetry} /> : undefined}
    />
  );
}

// Shows the content as soon as there is any, even if loading it again failed;
// before that, a loading or error state.
export function QueryView<T>({
  query,
  children,
}: {
  query: Pick<UseQueryResult<T>, 'data' | 'error' | 'isPending' | 'refetch'>;
  children: (data: T) => ReactNode;
}) {
  const [isLate] = useState(query.data === undefined);
  if (query.data !== undefined) return <CameLate value={isLate}>{children(query.data)}</CameLate>;
  if (query.isPending) return <Loading />;
  return <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
}

export function StatusPill({ label, tone, style }: { label: string; tone: Tone; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const colors = toneColors(c, tone);
  return (
    <View style={[styles.pill, { backgroundColor: colors.background }, style]}>
      <Text variant="caption1" weight="semibold" color={colors.text} numberOfLines={1} maxFontSizeMultiplier={1.5}>
        {label}
      </Text>
    </View>
  );
}

// A tinted box with a symbol, for warnings and confirmations inside a page.
export function Notice({
  tone = 'info',
  icon,
  children,
  style,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const colors = toneColors(c, tone);
  const symbol: IconName =
    icon ??
    (tone === 'success'
      ? 'checkmark-circle'
      : tone === 'warning'
        ? 'warning'
        : tone === 'danger'
          ? 'alert-circle'
          : 'information-circle');
  return (
    <View style={[styles.notice, { backgroundColor: colors.background }, style]}>
      <Icon name={symbol} size={22} color={tone === 'neutral' ? c.secondaryLabel : colors.solid} />
      <Text variant="subheadline" style={styles.flex}>
        {children}
      </Text>
    </View>
  );
}

// An error from a form, shown under it in red.
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <View style={styles.formError} accessibilityLiveRegion="polite">
      <Icon name="alert-circle" size={18} color="redText" />
      <Text variant="footnote" color="redText" style={styles.flex}>
        {errorMessage(error)}
      </Text>
    </View>
  );
}

export function ProgressBar({ fraction }: { fraction: number }) {
  const c = useColors();
  return (
    <View
      style={[styles.track, { backgroundColor: c.fill }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
    >
      <View style={[styles.bar, { width: `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`, backgroundColor: c.tintFill }]} />
    </View>
  );
}

// Space at the side of the page, for content outside of lists.
export function Inset({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.inset, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 36, paddingVertical: 48 },
  emptyCompact: { flexGrow: 0, paddingVertical: 28 },
  emptyAction: { marginTop: 10 },
  loading: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 48 },
  pill: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  notice: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 18, alignItems: 'flex-start' },
  formError: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: MARGIN * 2, paddingTop: 10 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  bar: { height: 4, borderRadius: 2 },
  inset: { marginHorizontal: MARGIN, marginTop: 16 },
});
