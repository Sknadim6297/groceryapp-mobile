/**
 * Pure availability rules for Android SMS OTP autofill.
 * Keep this free of react-native / Expo imports so unit tests can run in Node.
 */

export type AndroidSmsOtpRuntimeProbe = {
  platform: string;
  isExpoGo: boolean;
  nativeModulePresent: boolean;
};

/**
 * Expo Go (and the store client) cannot load custom Turbo Modules.
 */
export function isExpoGoFromConstants(constants: {
  appOwnership?: string | null;
  executionEnvironment?: string | null;
}): boolean {
  if (constants.appOwnership === 'expo') {
    return true;
  }
  if (constants.executionEnvironment === 'storeClient') {
    return true;
  }
  return false;
}

/**
 * Load `@pushpendersingh/react-native-otp-verify` only on Android native builds
 * where the Turbo Module is already linked. Never load in Expo Go, iOS, or web —
 * requiring the package calls TurboModuleRegistry.getEnforcing and crashes.
 */
export function shouldLoadAndroidSmsOtpNative(probe: AndroidSmsOtpRuntimeProbe): boolean {
  return probe.platform === 'android' && !probe.isExpoGo && probe.nativeModulePresent;
}
