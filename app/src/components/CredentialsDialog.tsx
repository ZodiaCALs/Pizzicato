import * as Clipboard from 'expo-clipboard';
import { StyleSheet } from 'react-native';
import { Button, Dialog, Portal, Text } from 'react-native-paper';

import { useToast } from './toast';

// Shows a username and password once, to hand to the person.
export function CredentialsDialog({
  credentials,
  onDismiss,
}: {
  credentials: { username: string; password: string } | null;
  onDismiss: () => void;
}) {
  const toast = useToast();
  const text = credentials ? `Pizzicato\nUsername: ${credentials.username}\nPassword: ${credentials.password}` : '';
  return (
    <Portal>
      <Dialog visible={credentials !== null} onDismiss={onDismiss}>
        <Dialog.Title>Give these to the person</Dialog.Title>
        <Dialog.Content style={styles.content}>
          <Text variant="bodyLarge" selectable>
            {`Username: ${credentials?.username ?? ''}`}
          </Text>
          <Text variant="bodyLarge" selectable>
            {`Password: ${credentials?.password ?? ''}`}
          </Text>
          <Text variant="bodySmall">The password is not shown again. You can always set a new one.</Text>
        </Dialog.Content>
        <Dialog.Actions>
          <Button
            icon="content-copy"
            onPress={async () => {
              await Clipboard.setStringAsync(text);
              toast('Copied');
            }}
          >
            Copy
          </Button>
          <Button onPress={onDismiss}>Done</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  content: { gap: 8 },
});
