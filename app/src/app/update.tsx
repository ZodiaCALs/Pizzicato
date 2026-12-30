import { Linking, StyleSheet, View } from 'react-native';

import { AppIconImage } from '@/components/AppIconImage';
import { RELEASES_PAGE } from '@/lib/config';
import { fmtAgo, fmtBytes } from '@/lib/format';
import { install, lookForUpdate, setAuto, startLoading, stopLoading, useUpdate } from '@/lib/update';
import { readNotes } from '@/lib/update-core';
import { CAN_INSTALL } from '@/lib/update-file';
import { useAppIcon } from '@/lib/use-app-icon';
import { useNow } from '@/lib/use-now';
import { CURRENT } from '@/lib/version';
import { t } from '@/text';
import { Button, ListRow, ListSection, Notice, ProgressBar, Screen, Spinner, SwitchRow, Text, toast } from '@/ui';

// Which version this is, whether there is a newer one, and how to get it.
export default function UpdateScreen() {
  const now = useNow();
  const [icon] = useAppIcon();
  const { found, coming, step, fraction, isUnfit, problem, isAuto, checkedAt } = useUpdate();
  const openPage = () => void Linking.openURL(found?.page || RELEASES_PAGE).catch(() => toast(t.request.cannotOpen));
  const isLoading = step === 'loading';
  const isChecking = step === 'checking';
  const canInstall = CAN_INSTALL && !isUnfit;
  const says = found
    ? t.update.isThere(found.version)
    : coming
      ? t.update.isComing(coming)
      : checkedAt
        ? t.update.isNewest
        : t.update.notChecked;

  return (
    <Screen title={t.update.title}>
      <View style={styles.header}>
        <AppIconImage icon={icon} size={84} />
        <Text variant="title2" align="center" style={styles.name}>
          {t.update.app(CURRENT)}
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center">
          {says}
        </Text>
      </View>

      {found ? (
        <>
          {isLoading ? (
            <ListSection>
              <View style={styles.loading}>
                <View style={styles.line}>
                  <Text variant="subheadline" style={styles.flex}>
                    {t.update.loading(found.version)}
                  </Text>
                  <Text variant="subheadline" color="secondaryLabel" tabular>
                    {`${Math.floor(fraction * 100)}%`}
                  </Text>
                </View>
                <ProgressBar fraction={fraction} />
              </View>
              <ListRow title={t.update.stop} tint centered onPress={stopLoading} />
            </ListSection>
          ) : canInstall ? (
            <Button
              title={fraction >= 1 ? t.update.install : fraction > 0 ? t.update.goOn : t.update.load(fmtBytes(found.size))}
              icon="cloud-download-outline"
              onPress={() => void (step === 'ready' ? install() : startLoading())}
              disabled={isChecking}
              style={styles.button}
            />
          ) : (
            <Button title={t.update.openPage} icon="open-outline" onPress={openPage} style={styles.button} />
          )}
          {isUnfit ? null : (
            <Text variant="footnote" color="secondaryLabel" style={styles.hint}>
              {canInstall ? t.update.installText : t.update.installElsewhere}
            </Text>
          )}
        </>
      ) : null}
      {problem ? (
        <Notice tone="warning" style={styles.notice}>
          {problem}
        </Notice>
      ) : null}
      {found?.notes ? <Notes text={found.notes} /> : null}

      <ListSection footer={t.update.autoText}>
        <SwitchRow title={t.update.auto} value={isAuto} onValueChange={setAuto} />
      </ListSection>
      <ListSection footer={checkedAt ? t.update.checked(fmtAgo(checkedAt, now)) : undefined}>
        <ListRow
          title={t.update.check}
          icon="refresh-outline"
          tint
          disabled={isChecking || isLoading}
          trailing={isChecking ? <Spinner size={18} /> : undefined}
          onPress={() => void lookForUpdate()}
        />
        <ListRow title={t.update.openPage} icon="open-outline" tint onPress={openPage} />
      </ListSection>
    </Screen>
  );
}

// Written for the page on GitHub, so it is in English.
function Notes({ text }: { text: string }) {
  const lines = readNotes(text);
  if (!lines.length) return null;
  return (
    <ListSection header={t.update.whatIsNew}>
      <View style={styles.notes}>
        {lines.map((line, i) =>
          line.kind === 'point' ? (
            <View key={i} style={styles.line}>
              <Text variant="body">•</Text>
              <Text variant="body" style={styles.flex}>
                {line.text}
              </Text>
            </View>
          ) : (
            <Text key={i} variant={line.kind === 'title' ? 'headline' : 'body'} style={line.kind === 'title' && i ? styles.title : null}>
              {line.text}
            </Text>
          ),
        )}
      </View>
    </ListSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingTop: 12 },
  name: { marginTop: 6 },
  button: { marginHorizontal: 16, marginTop: 22 },
  hint: { marginHorizontal: 32, marginTop: 8 },
  notice: { marginHorizontal: 16, marginTop: 14 },
  loading: { padding: 16, gap: 10 },
  line: { flexDirection: 'row', gap: 8 },
  notes: { padding: 16, gap: 8 },
  title: { marginTop: 8 },
});
