const { shouldIncludeDevClient } = require('./plugins/releaseBuildEnv');

/** Disables React Native CLI autolinking paths for dev-client packages on release builds. */
function devClientDependencyOverride() {
  if (shouldIncludeDevClient()) {
    return {};
  }
  const off = { platforms: { android: null, ios: null } };
  return {
    'expo-dev-client': off,
    'expo-dev-launcher': off,
    'expo-dev-menu': off,
    'expo-dev-menu-interface': off,
  };
}

/** @type {import('@react-native-community/cli-types').Config} */
module.exports = {
  dependencies: {
    ...devClientDependencyOverride(),
  },
};