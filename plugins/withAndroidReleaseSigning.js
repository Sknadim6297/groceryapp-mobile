const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_SIGNING_CONFIG_MARKER = '// MAYAPUR_RELEASE_SIGNING_CONFIG';
const RELEASE_SIGNING_GUARD_MARKER = '// MAYAPUR_RELEASE_SIGNING_GUARD';

const RELEASE_SIGNING_CONFIG_BLOCK = `        ${RELEASE_SIGNING_CONFIG_MARKER}
        release {
            def uploadStoreFile = findProperty('MAYAPUR_UPLOAD_STORE_FILE')
            if (uploadStoreFile) {
                storeFile file(uploadStoreFile)
                storePassword findProperty('MAYAPUR_UPLOAD_STORE_PASSWORD') ?: System.getenv('MAYAPUR_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('MAYAPUR_UPLOAD_KEY_ALIAS') ?: System.getenv('MAYAPUR_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('MAYAPUR_UPLOAD_KEY_PASSWORD') ?: System.getenv('MAYAPUR_UPLOAD_KEY_PASSWORD')
            }
        }`;

const RELEASE_SIGNING_GUARD_BLOCK = `
${RELEASE_SIGNING_GUARD_MARKER}
gradle.taskGraph.whenReady { taskGraph ->
    def runningReleaseTask = taskGraph.allTasks.any { task ->
        task.project == project &&
            (task.name == 'assembleRelease' ||
                task.name == 'bundleRelease' ||
                task.name.endsWith('ReleaseBundle') ||
                task.name.endsWith('ReleaseApk'))
    }
    def isEasManagedBuild =
        System.getenv('EAS_BUILD') == 'true' || file('eas-build.gradle').exists()
    def hasExternalReleaseKeystore =
        project.hasProperty('MAYAPUR_UPLOAD_STORE_FILE') &&
            (findProperty('MAYAPUR_UPLOAD_STORE_FILE') ?: '').toString().trim().length() > 0

    if (runningReleaseTask && !isEasManagedBuild && !hasExternalReleaseKeystore) {
        throw new GradleException(
            'Refusing to build an Android release binary signed with debug.keystore. ' +
            'Use EAS Build with managed release credentials, or supply MAYAPUR_UPLOAD_STORE_FILE, ' +
            'MAYAPUR_UPLOAD_STORE_PASSWORD, MAYAPUR_UPLOAD_KEY_ALIAS, and MAYAPUR_UPLOAD_KEY_PASSWORD ' +
            'via ~/.gradle/gradle.properties or -P flags.'
        )
    }
}
`;

function applyReleaseSigning(contents) {
  let next = contents;

  if (!next.includes(RELEASE_SIGNING_CONFIG_MARKER)) {
    const debugSigningAnchor = `        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }`;
    if (next.includes(debugSigningAnchor)) {
      next = next.replace(
        debugSigningAnchor,
        `${debugSigningAnchor}\n${RELEASE_SIGNING_CONFIG_BLOCK}`,
      );
    }
  }

  // Only rewrite signingConfig inside buildTypes.release — never buildTypes.debug or signingConfigs.release.
  const releaseBlockPattern =
    /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (
    releaseBlockPattern.test(next) &&
    !next.includes('MAYAPUR_UPLOAD_STORE_FILE ? signingConfigs.release')
  ) {
    next = next.replace(
      releaseBlockPattern,
      "$1signingConfig findProperty('MAYAPUR_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    );
  }

  if (!next.includes(RELEASE_SIGNING_GUARD_MARKER)) {
    next = `${next.trimEnd()}\n${RELEASE_SIGNING_GUARD_BLOCK}`;
  }

  return next;
}

module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language === 'groovy') {
      mod.modResults.contents = applyReleaseSigning(mod.modResults.contents);
    }
    return mod;
  });
};
