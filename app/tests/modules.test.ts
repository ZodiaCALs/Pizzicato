import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const app = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, app), 'utf8');

/** The class that a module's settings name. A module without one only takes part in the app's start. */
const classOf = (module: string): string | undefined =>
  JSON.parse(read(`modules/${module}/expo-module.config.json`)).android?.modules[0];
const kotlinOf = (module: string, name = classOf(module)!) =>
  read(`modules/${module}/android/src/main/java/${name.replaceAll('.', '/')}.kt`);

describe("the app's own Android code", () => {
  for (const module of readdirSync(new URL('modules/', app)).filter(classOf)) {
    it(`is found under the class and the name that it has: ${module}`, () => {
      const [, known] = /Name\("(\w+)"\)/.exec(kotlinOf(module))!;
      const script = `modules/${module}/index.ts`;
      if (!existsSync(new URL(script, app))) return; // works on its own, without being called
      assert.match(read(script), new RegExp(`requireOptionalNativeModule<\\w+>\\('${known}'\\)`));
    });
  }

  it('plans the background check for Android 7 with the parts of expo-background-task', () => {
    const kotlin = kotlinOf('background-check');
    const library = 'node_modules/expo-background-task/android';
    const scheduler = read(`${library}/src/main/java/expo/modules/backgroundtask/BackgroundTaskScheduler.kt`);

    const [, key] = /\.putString\("(\w+)", appScopeKey\)/.exec(scheduler)!;
    assert.ok(kotlin.includes(`putString("${key}", context.packageName)`), key);
    const [, worker, android7] = /PeriodicWorkRequestBuilder<(\w+)>([\s\S]*?)enqueueUniquePeriodicWork/.exec(scheduler)!;
    assert.ok(kotlin.includes(`Class.forName("expo.modules.backgroundtask.${worker}")`), worker);
    assert.ok(!android7.includes('setInputData'), 'the library does this itself now, so modules/background-check can go');

    // Under the library's name there is only one check, and the library leaves one that is planned alone.
    const [, name] = /WORKER_IDENTIFIER = "(\w+)"/.exec(scheduler)!;
    assert.ok(kotlin.includes(`const val CHECK = "${name}"`), name);
    assert.match(
      scheduler,
      /if \(\s*cancelExisting &&\s*\(existingWorkInfo\?\.state == WorkInfo\.State\.ENQUEUED \|\| existingWorkInfo\?\.state == WorkInfo\.State\.RUNNING\)\s*\) \{[^}]*return true\s*\}/,
    );

    const [, version] = /androidx\.work:work-runtime-ktx:([\d.]+)/.exec(read(`${library}/build.gradle`))!;
    assert.ok(read('modules/background-check/android/build.gradle').includes(`'androidx.work:work-runtime:${version}'`), version);
  });

  it('opens files without asking Android first whether an app can show them', () => {
    const library = read('node_modules/expo-file-system/android/src/main/java/expo/modules/filesystem/FileSystemModule.kt');
    assert.ok(library.includes('if (!canHandle(previewIntent))'), 'the library does this itself now, so modules/open-file can go');
  });

  it('leaves the end of the splash screen to Android before the app is asked about it', () => {
    const library = read('node_modules/expo-splash-screen/android/src/main/java/expo/modules/splashscreen/SplashScreenManager.kt');
    assert.ok(library.includes('setOnExitAnimationListener'), 'the library does this itself now, so modules/splash-end can go');

    // Expo finds it by the end of its name and by this line.
    const kotlin = kotlinOf('splash-end', 'com.pizzicato.splashend.SplashEndPackage');
    assert.match(kotlin, /^import expo\.modules\.core\.interfaces\.Package$/m);

    // It is called while the app's screen is made, not some time after. By then Android would have
    // given the app a splash screen that nobody takes away.
    const start = read('node_modules/expo/android/src/main/java/expo/modules/ReactActivityDelegateWrapper.kt');
    const [, onCreate] = /\n  override fun onCreate\(([\s\S]*?)\n  \}\n/.exec(start)!;
    assert.match(onCreate, /\n    reactActivityLifecycleListeners\.forEach \{ listener ->\n      listener\.onCreate\(/);
  });
});
