import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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

  it('gives expo-task-manager and Android the background check in the form that they expect', () => {
    // The library makes the task by its class's name and with these two values, and Android starts the service by its name.
    const library = read('node_modules/expo-task-manager/android/src/main/java/expo/modules/taskmanager/TaskService.java');
    assert.ok(library.includes('getDeclaredConstructor(Context.class, TaskManagerUtilsInterface.class)'));
    const task = kotlinOf('background-check', 'com.pizzicato.backgroundcheck.CheckTask');
    assert.match(task, /\n@DoNotStrip\nclass CheckTask @DoNotStrip constructor\(context: Context\?, \w+: TaskManagerUtilsInterface\?\)/);

    const manifest = read('modules/background-check/android/src/main/AndroidManifest.xml');
    assert.match(manifest, /android:name="\.CheckService"/);
    assert.match(kotlinOf('background-check', 'com.pizzicato.backgroundcheck.CheckService'), /\nclass CheckService : JobService\(\)/);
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

describe('the movements of the pages', () => {
  const { ANIMATIONS } = createRequire(import.meta.url)('../plugins/withTransitions.js') as { ANIMATIONS: Record<string, string> };
  const library = 'node_modules/react-native-screens/android/src/main/';

  it('take the place of those that the library has under the same names', () => {
    const own = readdirSync(new URL(`${library}res/base/anim/`, app));
    for (const name of Object.keys(ANIMATIONS)) assert.ok(own.includes(`${name}.xml`), name);
  });

  it('are all that the library uses for a page, for a form and for a fade', () => {
    const kotlin = read(`${library}java/com/swmansion/rnscreens/utils/FragmentTransactionKt.kt`);
    for (const kind of ['IOS_FROM_RIGHT', 'SLIDE_FROM_BOTTOM', 'FADE']) {
      const calls = [...kotlin.matchAll(new RegExp(`StackAnimation\\.${kind} ->\\s*this\\.setCustomAnimations\\(([^)]*)\\)`, 'g'))];
      assert.equal(calls.length, 2, kind); // to open and to close
      for (const [, name] of calls.flatMap(([, names]) => [...names.matchAll(/R\.anim\.(\w+)/g)])) assert.ok(name in ANIMATIONS, name);
    }
  });

  it('keep their own curve, although the library puts them into a set with another one', () => {
    const wrapper = read(`${library}java/com/swmansion/rnscreens/stack/views/ScreensCoordinatorLayout.kt`);
    assert.ok(wrapper.includes('AnimationSet(true)'), 'the library does not do that any more');
    for (const [name, content] of Object.entries(ANIMATIONS)) {
      assert.match(content, /^<set [^>]*android:shareInterpolator="false">/, name);
      const parts = [...content.matchAll(/<(?:translate|alpha) [^>]*>/g)];
      assert.ok(parts.length && parts.every(([part]) => part.includes('android:interpolator="@anim/glide"')), name);
    }
  });

  it('follow the curve that things inside a page follow', () => {
    const [, curve] = /bezier\(([\d., ]+)\)/.exec(read('src/ui/motion.tsx'))!;
    const plugin = read('plugins/withTransitions.js');
    const [x1, y1, x2, y2] = curve.split(', ');
    assert.ok(plugin.includes(`{ controlX1: ${x1}, controlY1: ${y1}, controlX2: ${x2}, controlY2: ${y2} }`));
  });
});
