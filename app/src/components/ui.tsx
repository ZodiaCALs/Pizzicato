import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ActivityIndicator, Button, HelperText, Icon, Text, useTheme } from 'react-native-paper';

import { errorMessage } from '@/lib/errors';
import type { Tone } from '@/lib/status';

import { toneColors } from './theme';

export function Screen({
  children,
  refreshing,
  onRefresh,
  padded = true,
  footer,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  footer?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[padded && styles.padded, styles.grow]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} /> : undefined
        }
      >
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

export function Section({
  title,
  right,
  children,
  style,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.section, style]}>
      {title || right ? (
        <View style={styles.sectionHeader}>
          {title ? (
            <Text variant="titleSmall" style={{ color: theme.colors.primary }}>
              {title}
            </Text>
          ) : (
            <View />
          )}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Gap({ size = 12 }: { size?: number }) {
  return <View style={{ height: size }} />;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function StatusChip({ label, tone }: { label: string; tone: Tone }) {
  const theme = useTheme();
  const colors = toneColors(theme, tone);
  return (
    <View style={[styles.chip, { backgroundColor: colors.background }]}>
      <Text variant="labelMedium" style={{ color: colors.text }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Notice({ tone = 'info', icon, children }: { tone?: Tone; icon?: string; children: ReactNode }) {
  const theme = useTheme();
  const colors = toneColors(theme, tone);
  return (
    <View style={[styles.notice, { backgroundColor: colors.background }]}>
      {icon ? <Icon source={icon} size={20} color={colors.text} /> : null}
      <Text variant="bodyMedium" style={[styles.flex, { color: colors.text }]}>
        {children}
      </Text>
    </View>
  );
}

export function Empty({
  icon,
  title,
  message,
  action,
}: {
  icon: string;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <Icon source={icon} size={48} color={theme.colors.outline} />
      <Text variant="titleMedium" style={styles.center}>
        {title}
      </Text>
      {message ? (
        <Text variant="bodyMedium" style={[styles.center, { color: theme.colors.onSurfaceVariant }]}>
          {message}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator />
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Empty
      icon="alert-circle-outline"
      title="Could not load this"
      message={errorMessage(error)}
      action={
        onRetry ? (
          <Button mode="outlined" onPress={onRetry}>
            Try again
          </Button>
        ) : undefined
      }
    />
  );
}

export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <HelperText type="error" visible>
      {errorMessage(error)}
    </HelperText>
  );
}

// Shows loading and error states, then the content.
export function QueryView<T>({
  query,
  children,
}: {
  query: Pick<UseQueryResult<T>, 'data' | 'error' | 'isPending' | 'refetch'>;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.error || query.data === undefined) {
    return <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  }
  return <>{children(query.data)}</>;
}

export function Detail({ icon, label, value }: { icon: string; label: string; value: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.detail}>
      <Icon source={icon} size={20} color={theme.colors.onSurfaceVariant} />
      <View style={styles.flex}>
        <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
          {label}
        </Text>
        {typeof value === 'string' || typeof value === 'number' ? (
          <Text variant="bodyLarge">{value}</Text>
        ) : (
          value
        )}
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  padded: { padding: 16, paddingBottom: 96 },
  center: { textAlign: 'center' },
  section: { marginBottom: 20, gap: 8 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  chip: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  notice: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, alignItems: 'flex-start' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32, flexGrow: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  detail: { flexDirection: 'row', gap: 12, paddingVertical: 6, alignItems: 'flex-start' },
  fab: { position: 'absolute', right: 16, bottom: 16 },
  card: { marginBottom: 10 },
});
