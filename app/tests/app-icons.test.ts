import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { COLORS, DEFAULT_ICON, DESIGNS, iconOf, nameOf, type AppIcon } from '../src/lib/app-icons.ts';

const require = createRequire(import.meta.url);
const { addAppIcons } = require('../plugins/withAppIcons.js');
const config = require('../app.json').expo;

const app = new URL('../', import.meta.url);
const res = new URL('modules/app-icon/android/src/main/res/', app);
const all: AppIcon[] = DESIGNS.flatMap(({ value: design }) => COLORS.map(({ value: colors }) => ({ design, colors })));

const LAUNCHER = 'android.intent.category.LAUNCHER';
const filter = (action: string, category: string) => ({
  action: [{ $: { 'android:name': `android.intent.action.${action}` } }],
  category: [{ $: { 'android:name': category } }],
});

interface Entry {
  $: Record<string, string>;
  'intent-filter': ReturnType<typeof filter>[];
}

// What the manifest template of Expo has: the app opens from the home screen and from links.
function manifest() {
  const activity = {
    $: { 'android:name': '.MainActivity' },
    'intent-filter': [filter('MAIN', LAUNCHER), filter('VIEW', 'android.intent.category.BROWSABLE')],
  };
  return { manifest: { application: [{ $: { 'android:name': '.MainApplication' }, activity: [activity] }] } };
}

function entries(from: ReturnType<typeof manifest>): Entry[] {
  return addAppIcons(from).manifest.application[0]['activity-alias'];
}

describe('the list of app icons', () => {
  it('has six designs in two color versions, and the note as the default', () => {
    assert.equal(all.length, 12);
    assert.deepEqual(DEFAULT_ICON, { design: 'note', colors: 'gold_on_black' });
  });

  it('gives every icon a name of its own and finds it again by that name', () => {
    assert.equal(new Set(all.map(nameOf)).size, all.length);
    for (const icon of all) assert.deepEqual(iconOf(nameOf(icon)), icon);
    // The names are also names of Android's files.
    for (const { design, colors } of all) assert.match(`${design}_${colors}`, /^[a-z][a-z0-9_]*$/);
  });

  it('shows the default for the app’s own entry, and for names it does not know', () => {
    assert.equal(nameOf(DEFAULT_ICON), 'main');
    for (const name of ['main', null, '', 'cow_gold_on_black']) assert.deepEqual(iconOf(name), DEFAULT_ICON);
  });
});

describe('the app’s entries on the home screen', () => {
  it('has one entry for the app itself, switched on, and one for every icon, switched off', () => {
    const [main, ...others] = entries(manifest());
    assert.equal(main.$['android:name'], '.icon.main');
    assert.equal(main.$['android:enabled'], 'true');
    assert.equal(main.$['android:icon'], undefined); // the icon of the app
    assert.equal(others.length, all.length);
    assert.ok(others.every((entry) => entry.$['android:enabled'] === 'false'));
  });

  it('knows every name that the settings screen can ask for', () => {
    const names = entries(manifest()).map((entry) => entry.$['android:name']);
    for (const icon of all) assert.ok(names.includes(`.icon.${nameOf(icon)}`), nameOf(icon));
  });

  it('opens the app from every entry, and from links as before', () => {
    const from = manifest();
    for (const entry of entries(from)) {
      assert.equal(entry.$['android:targetActivity'], '.MainActivity');
      assert.equal(entry.$['android:exported'], 'true');
      assert.deepEqual(entry['intent-filter'], [filter('MAIN', LAUNCHER)]);
    }
    const activity = from.manifest.application[0].activity[0];
    assert.deepEqual(activity['intent-filter'], [filter('VIEW', 'android.intent.category.BROWSABLE')]);
  });

  it('stays the same when the project is generated again', () => {
    const from = manifest();
    const once = structuredClone(entries(from));
    assert.deepEqual(entries(from), once);
  });
});

describe('the Android code that switches the entries', () => {
  it('is found under the name and the class that it has', () => {
    const module = new URL('modules/app-icon/', app);
    const [name] = JSON.parse(readFileSync(new URL('expo-module.config.json', module), 'utf8')).android.modules;
    const kotlin = readFileSync(new URL(`android/src/main/java/${name.replaceAll('.', '/')}.kt`, module), 'utf8');
    const [, known] = /Name\("(\w+)"\)/.exec(kotlin)!;
    assert.match(readFileSync(new URL('index.ts', module), 'utf8'), new RegExp(`requireOptionalNativeModule<\\w+>\\('${known}'\\)`));
  });
});

describe('the images of the icons', () => {
  // Every image a file of the module names, such as @drawable/app_icon_note_ink.
  const find = (reference: string) => {
    const [, kind, name] = /^@(\w+)\/(\w+)$/.exec(reference)!;
    const folders = { mipmap: ['mipmap-anydpi-v26', 'mipmap-xxxhdpi'], drawable: ['drawable', 'drawable-xxxhdpi'] }[kind]!;
    return folders.flatMap((f) => [`${f}/${name}.xml`, `${f}/${name}.webp`]).filter((f) => existsSync(new URL(f, res)));
  };

  it('has the launcher icon of every entry, for new and for old Android versions', () => {
    const icons = new Map(entries(manifest()).map((entry) => [entry.$['android:name'], entry.$['android:icon']]));
    for (const { design, colors } of all) {
      const icon = `@mipmap/app_icon_${design}_${colors}`;
      assert.equal(icons.get(`.icon.${design}_${colors}`), icon);
      const files = find(icon);
      assert.equal(files.length, 2, icon);
      const xml = readFileSync(new URL(files[0], res), 'utf8');
      const layers = [...xml.matchAll(/<(background|foreground|monochrome) android:drawable="(@drawable\/\w+)"/g)];
      assert.deepEqual(layers.map((l) => l.slice(1)), [
        ['background', `@drawable/app_icon_ground_${colors}`],
        ['foreground', `@drawable/app_icon_${design}_${colors === 'gold_on_black' ? 'gold' : 'ink'}`],
        ['monochrome', `@drawable/app_icon_${design}_ink`],
      ]);
      for (const [, , drawable] of layers) assert.equal(find(drawable).length, 1, drawable);
    }
  });

  it('has the small picture of every icon for the settings screen', () => {
    const component = readFileSync(new URL('src/components/AppIconImage.tsx', app), 'utf8');
    for (const { design, colors } of all) {
      const file = `assets/app-icons/${design}_${colors}.webp`;
      assert.ok(existsSync(new URL(file, app)), file);
      assert.match(component, new RegExp(`${design}: \\{[^}]*${colors}: require\\('@/${file}'\\)`), file);
    }
  });

  it('has every image that app.json names', () => {
    const files = [...JSON.stringify(config).matchAll(/"(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(files.length >= 8);
    for (const file of files) assert.ok(existsSync(new URL(file, app)), file);
  });
});
