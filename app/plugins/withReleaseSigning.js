// Signs release builds with your own key when one is set, so phones accept
// later versions as updates of the same app. Without a key, release builds
// use the debug key that every React Native project shares.
//
// Set these Gradle properties, for example in ~/.gradle/gradle.properties or as
// ORG_GRADLE_PROJECT_<name> environment variables (the GitHub workflow does this):
//   PIZZICATO_KEYSTORE           absolute path of the .keystore file
//   PIZZICATO_KEYSTORE_PASSWORD
//   PIZZICATO_KEY_ALIAS
//   PIZZICATO_KEY_PASSWORD
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// Pizzicato release signing';

function addReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;

  const withConfig = gradle.replace(
    /^(\s*)signingConfigs \{\n/m,
    (line, indent) =>
      `${line}${indent}    ${MARKER}\n` +
      `${indent}    if (findProperty('PIZZICATO_KEYSTORE')) {\n` +
      `${indent}        release {\n` +
      `${indent}            storeFile file(findProperty('PIZZICATO_KEYSTORE'))\n` +
      `${indent}            storePassword findProperty('PIZZICATO_KEYSTORE_PASSWORD')\n` +
      `${indent}            keyAlias findProperty('PIZZICATO_KEY_ALIAS')\n` +
      `${indent}            keyPassword findProperty('PIZZICATO_KEY_PASSWORD')\n` +
      `${indent}        }\n` +
      `${indent}    }\n`,
  );

  // The release build type: its first signingConfig line after the comments.
  const withRelease = withConfig.replace(
    /(\n\s*release \{\n(?:\s*\/\/.*\n)*\s*)signingConfig signingConfigs\.debug/,
    "$1signingConfig findProperty('PIZZICATO_KEYSTORE') ? signingConfigs.release : signingConfigs.debug",
  );

  if (withConfig === gradle || withRelease === withConfig) {
    throw new Error(
      'withReleaseSigning: android/app/build.gradle no longer has the expected signing blocks. ' +
        'Update app/plugins/withReleaseSigning.js for this Expo version.',
    );
  }
  return withRelease;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = addReleaseSigning(mod.modResults.contents);
    return mod;
  });
};

module.exports.addReleaseSigning = addReleaseSigning;
