import { Pressable, StyleSheet, View } from 'react-native';

import { AppIconImage } from '@/components/AppIconImage';
import { COLORS, DESIGNS } from '@/lib/app-icons';
import { useAppIcon } from '@/lib/use-app-icon';
import { t } from '@/text';
import { Icon, ListSection, MARGIN, Screen, Segmented, Text, useColors } from '@/ui';

const SIZE = 78;

// Which icon this phone shows for the app.
export default function AppIconScreen() {
  const c = useColors();
  const [icon, choose] = useAppIcon();

  return (
    <Screen title={t.appIcon.title}>
      <Segmented
        value={icon.colors}
        onChange={(colors) => choose({ ...icon, colors })}
        options={COLORS.map((value) => ({ value, label: t.appIcon.colors[value] }))}
        style={styles.colors}
      />
      <ListSection footer={t.appIcon.text} style={styles.section}>
        <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={t.appIcon.design}>
          {DESIGNS.map((design) => {
            const chosen = design === icon.design;
            return (
              <Pressable
                key={design}
                onPress={() => choose({ ...icon, design })}
                accessibilityRole="radio"
                accessibilityLabel={t.appIcon.designs[design]}
                aria-checked={chosen}
                style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}
              >
                <View style={[styles.ring, { borderColor: chosen ? c.tint : 'transparent' }]}>
                  <AppIconImage icon={{ ...icon, design }} size={SIZE} />
                  {chosen ? (
                    <View style={[styles.check, { backgroundColor: c.cell }]}>
                      <Icon name="checkmark-circle" size={26} color={c.tint} />
                    </View>
                  ) : null}
                </View>
                <Text variant="footnote" weight={chosen ? 'semibold' : undefined} color={chosen ? c.tint : c.label} numberOfLines={1}>
                  {t.appIcon.designs[design]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ListSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  colors: { marginHorizontal: MARGIN, marginTop: 12 },
  section: { marginTop: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, paddingTop: 16, paddingBottom: 6 },
  option: { width: '33.33%', alignItems: 'center', gap: 6, paddingBottom: 14 },
  ring: { padding: 4, borderWidth: 3, borderRadius: SIZE * 0.225 + 7 },
  check: { position: 'absolute', right: -8, bottom: -8, borderRadius: 14, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
});
