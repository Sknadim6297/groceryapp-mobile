/**
 * Shared release vs development native build switches (read by app.config.ts,
 * config plugins, react-native.config.js, and EAS env).
 */

const RELEASE_EAS_PROFILES = new Set([
  'release-apk',
  'release-apk-arm64',
  'production',
  'client-apk',
  'preview',
  'internal-qa',
]);

const DEV_CLIENT_AUTOLINK_EXCLUDE = [
  'expo-dev-client',
  'expo-dev-launcher',
  'expo-dev-menu',
  'expo-dev-menu-interface',
];

function envValue(name) {
  return String(process.env[name] ?? '').trim();
}

function shouldIncludeDevClient() {
  if (envValue('EXPO_DEV_CLIENT').toLowerCase() === '0') {
    return false;
  }
  const profile = envValue('EAS_BUILD_PROFILE');
  if (profile === 'development') {
    return true;
  }
  if (RELEASE_EAS_PROFILES.has(profile)) {
    return false;
  }
  return true;
}

/** arm64-only when profile or env requests it (production AAB stays multi-ABI). */
function resolveAndroidBuildArchs() {
  const explicit = envValue('EXPO_ANDROID_BUILD_ARCHS');
  if (explicit) {
    return explicit
      .split(/[,\s]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  if (envValue('EAS_BUILD_PROFILE') === 'release-apk-arm64') {
    return ['arm64-v8a'];
  }
  return undefined;
}

module.exports = {
  RELEASE_EAS_PROFILES,
  DEV_CLIENT_AUTOLINK_EXCLUDE,
  envValue,
  shouldIncludeDevClient,
  resolveAndroidBuildArchs,
};