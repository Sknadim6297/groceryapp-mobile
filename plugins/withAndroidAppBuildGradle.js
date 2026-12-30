const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = 'MAYAPUR_WINDOWS_NATIVE_STAGING';
const CMAKE_ARGS = `
        // ${MARKER} — CMake hashes long source paths for Ninja on Windows (MAX_PATH).
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=128"
            }
        }`;

module.exports = function withAndroidAppCmakeObjectPathMax(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy' || mod.modResults.contents.includes(MARKER)) {
      return mod;
    }
    const anchor =
      'buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL", "\\"${findProperty(\'reactNativeReleaseLevel\') ?: \'stable\'}\\""';
    if (mod.modResults.contents.includes(anchor)) {
      mod.modResults.contents = mod.modResults.contents.replace(anchor, `${anchor}\n${CMAKE_ARGS}`);
    }
    return mod;
  });
};