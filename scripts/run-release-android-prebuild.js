/**
 * Release Android prebuild: no expo-dev-client plugin or autolinking.
 * May patch package.json on disk; run `git restore package.json` if needed.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const projectRoot = path.join(__dirname, '..');
const env = {
  ...process.env,
  EXPO_DEV_CLIENT: '0',
};

const args = ['expo', 'prebuild', '--platform', 'android', ...process.argv.slice(2)];
const result = spawnSync('npx', args, {
  cwd: projectRoot,
  env,
  stdio: 'inherit',
  shell: true,
});

process.exit(result.status ?? 1);