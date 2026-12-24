import * as Clipboard from 'expo-clipboard';
import { StyleSheet, View } from 'react-native';

import { showAlert, Text, toast, useColors } from '@/ui';

function Credentials({ username, password }: { username: string; password: string }) {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.tertiaryFill }]}>
      <View style={styles.line}>
        <Text variant="subheadline" color="secondaryLabel" style={styles.label}>
          Username
        </Text>
        <Text variant="body" weight="semibold" selectable style={styles.value}>
          {username}
        </Text>
      </View>
      <View style={[styles.rule, { backgroundColor: c.separator }]} />
      <View style={styles.line}>
        <Text variant="subheadline" color="secondaryLabel" style={styles.label}>
          Password
        </Text>
        <Text variant="body" weight="semibold" selectable tabular style={styles.value}>
          {password}
        </Text>
      </View>
    </View>
  );
}

// Shows a username and password once, to hand to the person.
export async function showCredentials(credentials: { username: string; password: string }): Promise<void> {
  const text = `Pizzicato\nUsername: ${credentials.username}\nPassword: ${credentials.password}`;
  await showAlert({
    title: 'Give These to the Person',
    message: 'The password is not shown again. You can always set a new one.',
    content: <Credentials {...credentials} />,
    buttons: [
      {
        label: 'Copy',
        keepOpen: true,
        onPress: () => {
          void Clipboard.setStringAsync(text).then(() => toast('Copied'));
        },
      },
      { label: 'Done' },
    ],
  });
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, marginTop: 8 },
  line: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 10 },
  label: { width: 82 },
  value: { flex: 1 },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 14 },
});
