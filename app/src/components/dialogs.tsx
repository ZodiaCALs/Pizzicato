import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Dialog, List, Portal, TextInput } from 'react-native-paper';

export interface Action {
  label: string;
  icon: string;
  onPress: () => void;
  destructive?: boolean;
}

// A list of actions for one row (rename, share, delete...).
export function ActionsDialog({
  title,
  actions,
  onDismiss,
}: {
  title: string | null;
  actions: Action[];
  onDismiss: () => void;
}) {
  return (
    <Portal>
      <Dialog visible={title !== null} onDismiss={onDismiss}>
        <Dialog.Title numberOfLines={2}>{title}</Dialog.Title>
        <Dialog.Content style={styles.list}>
          {actions.map((a) => (
            <List.Item
              key={a.label}
              title={a.label}
              left={(props) => <List.Icon {...props} icon={a.icon} />}
              titleStyle={a.destructive ? styles.destructive : undefined}
              onPress={() => {
                onDismiss();
                a.onPress();
              }}
            />
          ))}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>Close</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

// Asks for one line of text, such as a name.
export function PromptDialog({
  title,
  label,
  initial,
  confirmLabel,
  visible,
  onDismiss,
  onSubmit,
  allowEmpty = false,
}: {
  title: string;
  label: string;
  initial: string;
  confirmLabel: string;
  visible: boolean;
  onDismiss: () => void;
  onSubmit: (value: string) => void;
  allowEmpty?: boolean;
}) {
  const [value, setValue] = useState(initial);
  const [shownFor, setShownFor] = useState<string | null>(null);
  const key = visible ? `${title}:${initial}` : null;
  if (key !== shownFor) {
    setShownFor(key);
    setValue(initial);
  }
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Content>
          <TextInput
            mode="outlined"
            label={label}
            value={value}
            onChangeText={setValue}
            autoFocus
            onSubmitEditing={() => (allowEmpty || value.trim()) && onSubmit(value.trim())}
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>Cancel</Button>
          <Button disabled={!allowEmpty && !value.trim()} onPress={() => onSubmit(value.trim())}>
            {confirmLabel}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 0 },
  destructive: { color: '#B3261E' },
});
