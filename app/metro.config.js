// Metro packs the app's code into the bundle inside the APK.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Expo Router can draw Android toolbars and symbols with these two packages, and
// packs them (over 1 MB, mostly one symbols font) whenever they are installed.
// This app draws its own bars, so Android builds treat them as not installed.
const LEFT_OUT = /^(@expo\/ui|expo-symbols)(\/|$)/;

const { resolveRequest } = config.resolver;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'android' && LEFT_OUT.test(moduleName)) {
    throw new Error(`metro.config.js leaves ${moduleName} out of Android builds.`);
  }
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
