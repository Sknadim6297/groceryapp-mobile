/**
 * Local ARM64 release APK (run after `npm run prebuild:android:release`).
 */
const { spawnSync } = require('child_process');
const path = require('path');

const projectRoot = path.join(__dirname, '..');
const env = {
  ...process.env,
  EXPO_DEV_CLIENT: '0',
  EXPO_ANDROID_BUILD_ARCHS: 'arm64-v8a',
};

const result = spawnSync('npx', ['expo', 'run:android', '--variant', 'release'], {
  cwd: projectRoot,
  env,
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);