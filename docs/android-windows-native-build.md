# Android native builds on Windows (short CMake paths)

## Problem

With `LongPathsEnabled=0`, CMake/Ninja output under `node_modules/.../.cxx/` can exceed `MAX_PATH` and fail with errors such as `ninja: mkdir: No such file or directory`.

`SUBST` to a virtual drive breaks Expo autolinking; do not use it for the project root.

## Solution

Root `android/gradle/mayapur-windows-native-staging.gradle` sets AGP `buildStagingDirectory` per native module under a short root (default `C:/Users/USER3`):

| Gradle project | Staging folder |
|----------------|----------------|
| `react-native-worklets` | `mb-wk` |
| `react-native-reanimated` | `mb-ra` |
| `react-native-gesture-handler` | `mb-rngh` |
| `react-native-screens` | `mb-rnscreens` |
| `expo-modules-core` | `mb-expo` |

Toggle in `android/gradle.properties`:

- `mayapur.windowsNativeStagingEnabled=true`
- `mayapur.nativeStagingRoot=C:/Users/USER3`

Survives `expo prebuild` via config plugin `./plugins/withAndroidWindowsNativeStaging`.

## Build (arm64 device, keep existing Metro on 8081)

```powershell
cd android
.\gradlew.bat :app:assembleDebug -x lint -x test `
  -PreactNativeArchitectures=arm64-v8a -PreactNativeDevServerPort=8081
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

Or `npx expo run:android --device --no-bundler` when Metro is already running.