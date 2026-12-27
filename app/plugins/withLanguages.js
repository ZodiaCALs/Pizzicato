// Tells Android which languages the app has.
//
// From Android 13 on, the phone's settings then offer them for this app. MainActivity takes note of a
// new language itself, because Android would otherwise build it anew while the app starts again in
// that language (src/lib/phone-watch.ts).
//
// A new language needs its texts in src/text, a line in src/text/index.ts, and its name here.
const fs = require('node:fs');
const path = require('node:path');

const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const LANGUAGES = ['en', 'es', 'ja', 'zh-Hans', 'ko', 'ru'];

const LIST = `<?xml version="1.0" encoding="utf-8"?>
<locale-config xmlns:android="http://schemas.android.com/apk/res/android">
${LANGUAGES.map((language) => `  <locale android:name="${language}" />`).join('\n')}
</locale-config>
`;

function addLanguages(manifest) {
  AndroidConfig.Manifest.getMainApplicationOrThrow(manifest).$['android:localeConfig'] = '@xml/languages';

  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  const known = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
  activity.$['android:configChanges'] = [...new Set([...known, 'locale', 'layoutDirection'])].join('|');
  return manifest;
}

module.exports = function withLanguages(config) {
  const listed = withDangerousMod(config, [
    'android',
    (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'languages.xml'), LIST);
      return mod;
    },
  ]);
  return withAndroidManifest(listed, (mod) => {
    mod.modResults = addLanguages(mod.modResults);
    return mod;
  });
};

module.exports.LANGUAGES = LANGUAGES;
module.exports.addLanguages = addLanguages;
