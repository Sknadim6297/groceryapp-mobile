const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const {
  DEV_CLIENT_AUTOLINK_EXCLUDE,
  shouldIncludeDevClient,
} = require('./releaseBuildEnv');

const MARKER_KEY = '__mayapurReleaseAutolinkingPatched';

/**
 * Ensures expo-dev-client natives are not autolinked on release prebuilds.
 * Patches package.json only on the build machine during prebuild (revert with git if needed locally).
 */
module.exports = function withAndroidReleaseAutolinking(config) {
  if (shouldIncludeDevClient()) {
    return config;
  }

  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const packageJsonPath = path.join(projectRoot, 'package.json');
      const raw = fs.readFileSync(packageJsonPath, 'utf8');
      const pkg = JSON.parse(raw);

      pkg.expo = pkg.expo && typeof pkg.expo === 'object' ? pkg.expo : {};
      const autolinking =
        pkg.expo.autolinking && typeof pkg.expo.autolinking === 'object'
          ? pkg.expo.autolinking
          : {};
      const android =
        autolinking.android && typeof autolinking.android === 'object'
          ? autolinking.android
          : {};

      const exclude = new Set([
        ...(Array.isArray(android.exclude) ? android.exclude : []),
        ...DEV_CLIENT_AUTOLINK_EXCLUDE,
      ]);

      pkg.expo.autolinking = {
        ...autolinking,
        android: {
          ...android,
          exclude: [...exclude],
          [MARKER_KEY]: true,
        },
      };

      fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`);
      return cfg;
    },
  ]);
};