// The icons people can choose in Settings > App Icon.
//
// Android has no call for changing an app's icon. What it can do is switch entries of an app on
// the home screen on and off. So the entry of the app itself (MainActivity) is replaced by one
// entry (an activity-alias) for every icon. All of them open MainActivity, and one is on: `main`,
// with the app's own icon, until another is chosen. modules/app-icon switches them.
//
// The list of icons is src/lib/app-icons.json. A new design needs
//   1. a key there, of only a-z, 0-9 and _, because it becomes part of Android's file names, and a
//      name for people under appIcon in every file of src/text,
//   2. a painting in ALL in design/icons/piggies.py, and a run of design/icons/make.py,
//   3. its two images in src/components/AppIconImage.tsx, and the new number of icons in the tests.
//
// Never take an icon out of the list, or give it another key, once people have the app. A phone
// that uses it would be left without an entry, and the app could not be opened any more.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const { designs, colors } = require('../src/lib/app-icons.json');

const names = designs.flatMap((design) => colors.map((color) => `${design}_${color}`));

const LAUNCHER = 'android.intent.category.LAUNCHER';

const entry = (name, attributes) => ({
  $: {
    'android:name': `.icon.${name}`,
    'android:targetActivity': '.MainActivity',
    'android:exported': 'true',
    ...attributes,
  },
  'intent-filter': [
    {
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [{ $: { 'android:name': LAUNCHER } }],
    },
  ],
});

function addAppIcons(manifest) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);

  const isLauncher = (filter) => (filter.category ?? []).some((c) => c.$['android:name'] === LAUNCHER);
  activity['intent-filter'] = (activity['intent-filter'] ?? []).filter((filter) => !isLauncher(filter));

  const others = (app['activity-alias'] ?? []).filter((alias) => !alias.$['android:name'].startsWith('.icon.'));
  app['activity-alias'] = [
    ...others,
    entry('main', { 'android:enabled': 'true' }),
    ...names.map((name) => entry(name, { 'android:enabled': 'false', 'android:icon': `@mipmap/app_icon_${name}` })),
  ];
  return manifest;
}

module.exports = function withAppIcons(config) {
  return withAndroidManifest(config, (mod) => {
    mod.modResults = addAppIcons(mod.modResults);
    return mod;
  });
};

module.exports.addAppIcons = addAppIcons;
