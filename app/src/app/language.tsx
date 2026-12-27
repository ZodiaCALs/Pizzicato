import { useLanguage } from '@/lib/use-language';
import { LANGUAGES, t } from '@/text';
import { CheckRow, ListSection, Screen } from '@/ui';

// Which language the app is in on this phone.
export default function LanguageScreen() {
  const { chosen, choose } = useLanguage();
  return (
    <Screen title={t.language.title}>
      <ListSection footer={t.language.text}>
        {[{ value: null, label: t.language.likePhone }, ...LANGUAGES].map(({ value, label }) => (
          <CheckRow
            key={label}
            title={label}
            multiple={false}
            checked={value === chosen}
            onPress={() => choose(value)}
          />
        ))}
      </ListSection>
    </Screen>
  );
}
