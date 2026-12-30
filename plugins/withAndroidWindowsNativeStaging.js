const { withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins');
const withAndroidAppCmakeObjectPathMax = require('./withAndroidAppBuildGradle');
const fs = require('fs');
const path = require('path');

const MARKER = '// MAYAPUR_WINDOWS_NATIVE_STAGING';
const GRADLE_SNIPPET = `
${MARKER}
apply from: new File(rootDir, "gradle/mayapur-windows-native-staging.gradle")
`;

const BUILD_GRADLE_ANCHOR = 'apply plugin: "expo-root-project"';

/**
 * Short-path CMake/Ninja staging for Windows native builds (survives prebuild).
 */
module.exports = function withAndroidWindowsNativeStaging(config) {
  config = withAndroidAppCmakeObjectPathMax(config);
  config = withDangerousMod(config, [
    'android',
  async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const platformRoot = config.modRequest.platformProjectRoot;
      const source = path.join(projectRoot, 'plugins', 'android', 'mayapur-windows-native-staging.gradle');
      const target = path.join(platformRoot, 'gradle', 'mayapur-windows-native-staging.gradle');
      if (fs.existsSync(source)) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
      }
      return config;
    },
  ]);

  return withProjectBuildGradle(config, (mod) => {
    if (mod.modResults.language === 'groovy' && !mod.modResults.contents.includes(MARKER)) {
      if (mod.modResults.contents.includes(BUILD_GRADLE_ANCHOR)) {
        mod.modResults.contents = mod.modResults.contents.replace(
          BUILD_GRADLE_ANCHOR,
          `${GRADLE_SNIPPET.trim()}\n\n${BUILD_GRADLE_ANCHOR}`,
        );
      } else {
        mod.modResults.contents = `${mod.modResults.contents.trimEnd()}${GRADLE_SNIPPET}\n`;
      }
    }
    return mod;
  });
};