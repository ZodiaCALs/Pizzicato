// Alerts and action sheets drawn over the whole app, in the iOS style, with a
// promise-based API: await confirm(...), await prompt(...), showActions(...).
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/text';

import { Icon, type IconName } from './icon';
import { NATIVE_DRIVER, useAnimatedValue } from './anim';
import { font, MAX_GROWTH, Text, WEB_INPUT } from './text';
import { useColors } from './theme';

export interface AlertButton {
  label: string;
  style?: 'default' | 'cancel' | 'destructive';
  keepOpen?: boolean; // runs onPress without closing, e.g. Copy
  onPress?: () => void;
}

export interface AlertOptions {
  title: string;
  message?: string;
  content?: ReactNode;
  buttons: AlertButton[];
  input?: { placeholder: string; initial?: string; allowEmpty?: boolean; isName?: boolean };
}

export interface SheetAction {
  label: string;
  icon?: IconName;
  destructive?: boolean;
  selected?: boolean;
  onPress?: () => void;
}

export interface SheetOptions {
  title?: string;
  message?: string;
  actions: SheetAction[];
}

type AlertResult = { index: number; text: string } | null;

type Overlay =
  | { id: number; kind: 'alert'; options: AlertOptions; resolve: (result: AlertResult) => void }
  | { id: number; kind: 'sheet'; options: SheetOptions; resolve: (index: number | null) => void };

let overlays: Overlay[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function add(overlay: Overlay) {
  overlays = [...overlays, overlay];
  emit();
}

function remove(id: number) {
  overlays = overlays.filter((o) => o.id !== id);
  emit();
}

export function showAlert(options: AlertOptions): Promise<AlertResult> {
  Keyboard.dismiss();
  return new Promise((resolve) => add({ id: nextId++, kind: 'alert', options, resolve }));
}

export function showActions(options: SheetOptions): Promise<number | null> {
  Keyboard.dismiss();
  return new Promise((resolve) => add({ id: nextId++, kind: 'sheet', options, resolve }));
}

export async function confirm(
  title: string,
  message: string,
  confirmLabel = t.kit.ok,
  destructive = false,
  cancelLabel = t.kit.cancel,
): Promise<boolean> {
  const result = await showAlert({
    title,
    message,
    buttons: [
      { label: cancelLabel, style: 'cancel' },
      { label: confirmLabel, style: destructive ? 'destructive' : 'default' },
    ],
  });
  return result?.index === 1;
}

export async function prompt(options: {
  title: string;
  message?: string;
  placeholder: string;
  initial?: string;
  confirmLabel: string;
  cancelLabel?: string;
  allowEmpty?: boolean;
  isName?: boolean;
}): Promise<string | null> {
  const result = await showAlert({
    title: options.title,
    message: options.message,
    input: { placeholder: options.placeholder, initial: options.initial, allowEmpty: options.allowEmpty, isName: options.isName },
    buttons: [{ label: options.cancelLabel ?? t.kit.cancel, style: 'cancel' }, { label: options.confirmLabel }],
  });
  return result && result.index === 1 ? result.text.trim() : null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Mounted once, above the navigator.
export function OverlayHost() {
  const list = useSyncExternalStore(subscribe, () => overlays, () => overlays);
  const closers = useRef(new Map<number, () => void>());

  useEffect(() => {
    if (!list.length) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const top = list[list.length - 1];
      closers.current.get(top.id)?.();
      return true;
    });
    return () => sub.remove();
  }, [list]);

  return (
    <>
      {list.map((o) =>
        o.kind === 'alert' ? (
          <AlertView
            key={o.id}
            options={o.options}
            register={(close) => {
              closers.current.set(o.id, close);
            }}
            onDone={(result) => {
              closers.current.delete(o.id);
              remove(o.id);
              o.resolve(result);
            }}
          />
        ) : (
          <SheetView
            key={o.id}
            options={o.options}
            register={(close) => {
              closers.current.set(o.id, close);
            }}
            onDone={(index) => {
              closers.current.delete(o.id);
              remove(o.id);
              o.resolve(index);
              if (index !== null) o.options.actions[index]?.onPress?.();
            }}
          />
        ),
      )}
    </>
  );
}

function useAppear() {
  const progress = useAnimatedValue(0);
  useEffect(() => {
    Animated.spring(progress, { toValue: 1, useNativeDriver: NATIVE_DRIVER, speed: 22, bounciness: 3 }).start();
  }, [progress]);
  const hide = (then: () => void) =>
    Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: NATIVE_DRIVER }).start(() => then());
  return { progress, hide };
}

function AlertView({
  options,
  register,
  onDone,
}: {
  options: AlertOptions;
  register: (close: () => void) => void;
  onDone: (result: AlertResult) => void;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const { progress, hide } = useAppear();
  const [text, setText] = useState(options.input?.initial ?? '');
  const closing = useRef(false);
  const cancelIndex = options.buttons.findIndex((b) => b.style === 'cancel');

  const finish = (index: number | null) => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    hide(() => onDone(index === null ? null : { index, text }));
  };
  useEffect(() => register(() => finish(cancelIndex >= 0 ? cancelIndex : null)));

  const blocked = Boolean(options.input && !options.input.allowEmpty && !text.trim());
  const side = options.buttons.length === 2;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: progress }]} />
      <KeyboardAvoidingView behavior="padding" style={styles.flex} pointerEvents="box-none">
        <View style={styles.center} pointerEvents="box-none">
          <Animated.View
            accessibilityRole="alert"
            style={[
              styles.alert,
              {
                width: Math.min(320, width - 48),
                backgroundColor: c.elevated,
                opacity: progress,
                transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }],
              },
            ]}
          >
            <ScrollView
              style={styles.alertScroll}
              contentContainerStyle={styles.alertBody}
              bounces={false}
              keyboardShouldPersistTaps="handled"
            >
              <Text variant="headline" accessibilityRole="header">
                {options.title}
              </Text>
              {options.message ? (
                <Text variant="subheadline" color="secondaryLabel">
                  {options.message}
                </Text>
              ) : null}
              {options.content}
              {options.input ? (
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder={options.input.placeholder}
                  placeholderTextColor={c.tertiaryLabel}
                  accessibilityLabel={options.input.placeholder}
                  autoCorrect={!options.input.isName}
                  autoFocus
                  selectionColor={c.tint}
                  cursorColor={c.tint}
                  underlineColorAndroid="transparent"
                  onSubmitEditing={() => !blocked && finish(options.buttons.length - 1)}
                  maxFontSizeMultiplier={MAX_GROWTH}
                  style={[font('body'), styles.alertInput, { color: c.label, backgroundColor: c.tertiaryFill }, WEB_INPUT]}
                />
              ) : null}
            </ScrollView>
            <View style={[styles.alertButtons, side ? styles.alertButtonsSide : null]}>
              {options.buttons.map((b, i) => {
                const primary = b.style !== 'cancel' && i === options.buttons.length - 1 && !b.keepOpen;
                const destructive = b.style === 'destructive';
                const disabled = primary && blocked;
                const background = disabled ? c.tertiaryFill : primary ? (destructive ? c.red : c.tintFill) : c.tertiaryFill;
                const color = disabled ? c.tertiaryLabel : primary ? c.onTint : destructive ? c.redText : c.label;
                return (
                  <Pressable
                    key={b.label}
                    disabled={disabled}
                    onPress={() => {
                      if (b.keepOpen) {
                        b.onPress?.();
                        return;
                      }
                      b.onPress?.();
                      finish(i);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ disabled }}
                    style={({ pressed }) => [
                      styles.alertButton,
                      side ? styles.alertButtonSide : null,
                      { backgroundColor: background, opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <Text variant="body" weight="semibold" color={color} numberOfLines={1}>
                      {b.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function SheetView({
  options,
  register,
  onDone,
}: {
  options: SheetOptions;
  register: (close: () => void) => void;
  onDone: (index: number | null) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { progress, hide } = useAppear();
  const closing = useRef(false);

  const finish = (index: number | null) => {
    if (closing.current) return;
    closing.current = true;
    hide(() => onDone(index));
  };
  useEffect(() => register(() => finish(null)));

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [420, 0] });

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => finish(null)} accessibilityLabel={t.kit.closeMenu} accessibilityRole="button">
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: progress }]} />
      </Pressable>
      <Animated.View
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 8) + 4, transform: [{ translateY }] }]}
        pointerEvents="box-none"
      >
        <View style={[styles.sheetCard, { backgroundColor: c.elevated }]}>
          {options.title || options.message ? (
            <View style={[styles.sheetHeader, { borderBottomColor: c.separator }]}>
              {options.title ? (
                <Text variant="footnote" weight="semibold" color="secondaryLabel" align="center" numberOfLines={2}>
                  {options.title}
                </Text>
              ) : null}
              {options.message ? (
                <Text variant="footnote" color="secondaryLabel" align="center">
                  {options.message}
                </Text>
              ) : null}
            </View>
          ) : null}
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={styles.sheetList}>
            {options.actions.map((a, i) => (
              <Pressable
                key={a.label}
                onPress={() => finish(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: a.selected }}
                style={({ pressed }) => [
                  styles.sheetRow,
                  i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator } : null,
                  pressed ? { backgroundColor: c.cellPressed } : null,
                ]}
              >
                <Text variant="body" color={a.destructive ? c.redText : c.label} style={styles.flex} numberOfLines={2}>
                  {a.label}
                </Text>
                {a.selected ? (
                  <Icon name="checkmark" size={22} color={c.tint} />
                ) : a.icon ? (
                  <Icon name={a.icon} size={22} color={a.destructive ? c.redText : c.label} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
        <Pressable
          onPress={() => finish(null)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.sheetCancel, { backgroundColor: pressed ? c.cellPressed : c.elevated }]}
        >
          <Text variant="body" weight="semibold" color="tint">
            {t.kit.cancel}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  alert: { borderRadius: 30, overflow: 'hidden', boxShadow: '0 16px 48px rgba(0,0,0,0.25)', maxHeight: '86%' },
  alertScroll: { flexGrow: 0 },
  alertBody: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 6, gap: 8 },
  alertInput: { height: 46, borderRadius: 12, paddingHorizontal: 12, marginTop: 6, includeFontPadding: false },
  alertButtons: { padding: 16, paddingTop: 14, gap: 10 },
  // Side by side, or the second above the first if one of them is too long for that, as on iOS.
  alertButtonsSide: { flexDirection: 'row', flexWrap: 'wrap-reverse' },
  alertButtonSide: { flexGrow: 1, minWidth: '47%' },
  alertButton: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 10, gap: 8 },
  sheetCard: { borderRadius: 28, overflow: 'hidden', maxHeight: 520 },
  sheetHeader: { paddingHorizontal: 20, paddingVertical: 14, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  sheetList: { flexGrow: 0 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 20, gap: 12 },
  sheetCancel: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});
