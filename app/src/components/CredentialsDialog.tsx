import * as Clipboard from 'expo-clipboard';
import { StyleSheet, View } from 'react-native';

import { t } from '@/text';
import { showAlert, Text, toast, useColors } from '@/ui';

function Credentials({ username, password }: { username: string; password: string }) {
  const c = useColors();
  return (
    <View style={[styles.box, { backgroundColor: c.tertiaryFill }]}>
      <View style={styles.line}>
        <Text variant="subheadline" color="secondaryLabel" style={styles.label}>
          {t.signIn.username}
        </Text>
        <Text variant="body" weight="semibold" selectable style={styles.value}>
          {username}
        </Text>
      </View>
      <View style={[styles.rule, { backgroundColor: c.separator }]} />
      <View style={styles.line}>
        <Text variant="subheadline" color="secondaryLabel" style={styles.label}>
          {t.signIn.password}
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
  const text = t.accounts.toCopy(credentials.username, credentials.password);
  await showAlert({
    title: t.accounts.giveThese,
    message: t.accounts.giveTheseText,
    content: <Credentials {...credentials} />,
    buttons: [
      {
        label: t.accounts.copy,
        keepOpen: true,
        onPress: () => {
          void Clipboard.setStringAsync(text).then(() => toast(t.accounts.copied));
        },
      },
      { label: t.accounts.done },
    ],
  });
}

const styles = StyleSheet.create({
  box: { borderRadius: 14, marginTop: 8 },
  // A long name or password goes under its label as a whole: in two pieces it is easily misread.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, columnGap: 10 },
  label: { minWidth: 82, flexShrink: 1 },
  value: { flexGrow: 1, flexShrink: 1 },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 14 },
});
