import fs from 'fs';
import path from 'path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

// Shared with react-native.config.js and release autolinking plugin.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const releaseBuildEnv = require('./plugins/releaseBuildEnv') as {
  shouldIncludeDevClient: () => boolean;
  resolveAndroidBuildArchs: () => string[] | undefined;
};

type ExpoPlugin = NonNullable<ExpoConfig['plugins']>[number];

function pluginName(plugin: ExpoPlugin): string {
  return typeof plugin === 'string' ? plugin : String(plugin[0]);
}

function withoutPlugin(plugins: ExpoConfig['plugins'], name: string): ExpoPlugin[] {
  return (plugins ?? []).filter((plugin) => pluginName(plugin) !== name);
}

function withAndroidBuildProperties(
  plugins: ExpoConfig['plugins'],
  android: Record<string, unknown>,
): ExpoPlugin[] {
  const next = withoutPlugin(plugins, 'expo-build-properties');
  next.push([
    'expo-build-properties',
    {
      android,
    },
  ]);
  return next;
}

function envValue(name: string): string {
  return (process.env[name] ?? '').trim();
}

/**
 * Android-only app. The Maps SDK key comes from GOOGLE_MAPS_ANDROID_API_KEY only (local
 * `.env.local`, or an EAS environment variable for cloud builds) — never hardcoded.
 *
 * This key is restricted to "Android apps" + "Maps SDK for Android", so it must NOT be reused
 * for REST calls (Places / Geocoding) and is deliberately not exposed as EXPO_PUBLIC_*.
 */
function resolveGoogleMapsKeys() {
  return { android: envValue('GOOGLE_MAPS_ANDROID_API_KEY') };
}

function resolveGoogleServicesFile(): string | undefined {
  const configured = envValue('GOOGLE_SERVICES_JSON');
  if (configured) {
    return configured;
  }
  // Default path (gitignored). Present only after you drop Firebase console download here.
  return './google-services.json';
}

function withNotificationsPlugin(plugins: ExpoConfig['plugins']): ExpoPlugin[] {
  const next = withoutPlugin(plugins, 'expo-notifications');
  next.push([
    'expo-notifications',
    {
      icon: './assets/images/android-icon-monochrome.png',
      color: '#FFD633',
      defaultChannel: 'order-updates',
    },
  ]);
  return next;
}

function withGoogleMapsPlugin(plugins: ExpoConfig['plugins']): ExpoPlugin[] {
  const { android } = resolveGoogleMapsKeys();
  const cleaned = withoutPlugin(
    withoutPlugin(plugins, 'react-native-maps'),
    '@maplibre/maplibre-react-native',
  );
  cleaned.push([
    'react-native-maps',
    {
      ...(android ? { androidGoogleMapsApiKey: android } : {}),
    },
  ]);
  return cleaned;
}

function withReleaseSigningPlugin(plugins: ExpoConfig['plugins']): ExpoPlugin[] {
  const next = withoutPlugin(plugins, './plugins/withAndroidReleaseSigning');
  next.push('./plugins/withAndroidReleaseSigning');
  return next;
}

function withWindowsNativeStagingPlugin(plugins: ExpoConfig['plugins']): ExpoPlugin[] {
  const next = withoutPlugin(plugins, './plugins/withAndroidWindowsNativeStaging');
  next.push('./plugins/withAndroidWindowsNativeStaging');
  return next;
}

function shouldIncludeDevClient(): boolean {
  return releaseBuildEnv.shouldIncludeDevClient();
}

function withDevClientPlugin(plugins: ExpoConfig['plugins']): ExpoPlugin[] {
  const next = withoutPlugin(plugins ?? [], 'expo-dev-client');
  if (shouldIncludeDevClient()) {
    next.unshift('expo-dev-client');
  }
  return next;
}

function withReleaseAutolinkingPlugin(config: ExpoConfig): ExpoConfig {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const withAndroidReleaseAutolinking = require('./plugins/withAndroidReleaseAutolinking');
  return withAndroidReleaseAutolinking(config);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const name = config.name ?? 'Mayapur Bazaar';
  const slug = config.slug ?? 'GroceryApp';
  const { android } = resolveGoogleMapsKeys();
  const googleServicesFile = resolveGoogleServicesFile();
  const googleServicesExists = Boolean(
    googleServicesFile && fs.existsSync(path.resolve(__dirname, googleServicesFile)),
  );
  const cashfreeEnvironment =
    envValue('EXPO_PUBLIC_CASHFREE_ENV').toLowerCase() === 'production' ? 'production' : 'sandbox';
  const realPaymentsEnabled = ['on', 'true', '1', 'yes'].includes(
    envValue('EXPO_PUBLIC_ENABLE_REAL_PAYMENTS').toLowerCase(),
  );
  const mapsProxyEnabled = ['on', 'true', '1', 'yes'].includes(
    envValue('EXPO_PUBLIC_MAPS_PROXY').toLowerCase(),
  );

  const extra = {
    ...config.extra,
    /** Mirrored for runtime fallback if Metro env inlining is stale. */
    expoPublicDevOtp: process.env.EXPO_PUBLIC_DEV_OTP ?? '',
    deliveryMapProvider: 'google-maps',
    googleMapsConfigured: Boolean(android),
    /**
     * The Android Maps SDK key is baked into AndroidManifest at build time.
     * The map view must only mount when it was present, otherwise react-native-maps
     * aborts on Android ("API key not found").
     */
    googleMapsAndroidConfigured: Boolean(android),
    /** True only when google-services.json exists at config time (FCM / Expo push). */
    googleServicesFileConfigured: googleServicesExists,
    mapsProxyEnabled,
    /** Cashfree: native PG SDK when linked, official WebView session checkout otherwise. */
    cashfreeCheckoutMode: 'native-with-webview-fallback',
    cashfreeEnvironment,
    realPaymentsEnabled,
  };

  // SDK 58 enables R8 by default — keep reflection-based classes used by the native SDKs.
  const nativeSdkKeepRules = [
    '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
    '-keep class * extends androidx.work.InputMerger { <init>(); }',
    '-keep class com.swmansion.reanimated.** { *; }',
    '-keep class com.swmansion.worklets.** { *; }',
    '-keep class com.facebook.react.turbomodule.** { *; }',
    '-keep class expo.modules.** { *; }',
    // Cashfree PG SDK (drop checkout, UPI intents, JS bridge classes).
    '-keep class com.cashfree.** { *; }',
    '-dontwarn com.cashfree.**',
    '-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }',
    // Google Maps SDK + react-native-maps.
    '-keep class com.google.android.gms.maps.** { *; }',
    '-keep class com.rnmaps.** { *; }',
    '-dontwarn com.google.android.gms.**',
  ].join('\n');

  const buildArchs = releaseBuildEnv.resolveAndroidBuildArchs();
  const androidBuildProps = {
    enableMinifyInReleaseBuilds: true,
    enableShrinkResourcesInReleaseBuilds: true,
    enablePngCrunchInReleaseBuilds: true,
    enableBundleCompression: true,
    ...(buildArchs ? { buildArchs } : {}),
    extraProguardRules: nativeSdkKeepRules,
  };

  const androidWithMaps = {
    ...config.android,
    ...(android
      ? {
          config: {
            ...(config.android as { config?: Record<string, unknown> } | undefined)?.config,
            googleMaps: { apiKey: android },
          },
        }
      : {}),
    ...(googleServicesExists && googleServicesFile
      ? { googleServicesFile }
      : {}),
  };

  const baseConfig: ExpoConfig = {
    ...config,
    name,
    slug,
    android: {
      ...androidWithMaps,
      package: config.android?.package ?? 'com.groceryapp.mayapurbazaar',
    },
    plugins: withWindowsNativeStagingPlugin(
      withReleaseSigningPlugin(
        withAndroidBuildProperties(
          withNotificationsPlugin(
            withGoogleMapsPlugin(withDevClientPlugin(config.plugins)),
          ),
          androidBuildProps,
        ),
      ),
    ),
    extra,
  };

  return withReleaseAutolinkingPlugin(baseConfig);
};
