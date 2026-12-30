import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OtpInput } from '@/components/auth/OtpInput';
import { OtpResend } from '@/components/auth/OtpResend';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useToast } from '@/components/ui/AppToast';
import { easeOut, PressScale, Reveal, springs, usePulse } from '@/components/ui/Motion';
import { BRAND_NAME } from '@/constants/brand';
import { colors, control, fonts, homeLayout, motion, radii, shadow, space } from '@/constants/theme';
import { DevOtpPanel } from '@/components/auth/DevOtpPanel';
import { useAuthFlow } from '@/context/AuthFlowContext';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCustomerAccount } from '@/context/CustomerAccountContext';
import { useAndroidSmsOtpAutofill } from '@/hooks/useAndroidSmsOtpAutofill';
import { KeyboardFormAvoidingView } from '@/components/ui/KeyboardFormAvoidingView';
import { useKeyboardVisible } from '@/hooks/useKeyboardOverlap';
import { stopAndroidSmsOtpListen } from '@/services/androidSmsOtp';
import { resendCustomerOtp, verifyCustomerOtp } from '@/services/customerAuth';
import {
  canUseDevelopmentHome,
  hasDevOtpRecord,
  isDevOtpEnabled,
  issueDevTestOtp,
  peekDevTestOtp,
  setDevMockCustomerStatus,
  verifyDevTestOtp,
  type DevOtpFailure,
  type DevOtpView,
} from '@/services/devOtp';
import { peekLocalTestingOtp } from '@/services/localTestingOtp';
import { clearMobileOtpVerification, saveMobileOtpVerification } from '@/services/mobileVerificationStore';
import { screenAfterCustomerCall } from '@/types/customerApi';
import { INDIA_CALLING_CODE, OTP_LENGTH } from '@/types/auth';
import { contentColumnWidth } from '@/utils/contentWidth';
import { hapticSelection } from '@/utils/haptics';
import { isValidIndiaMobile } from '@/utils/phoneValidation';

const hero = require('@/assets/images/onboarding/welcome-hero.jpg');
const produce = require('@/assets/images/home/produce.jpg');
const carrots = require('@/assets/images/home/carrots.jpg');

const INCORRECT_OTP_MESSAGE = 'Incorrect verification code. Please try again.';

function developmentFailure(reason: DevOtpFailure): string {
  if (reason === 'expired') {
    return 'That development code has expired. Resend OTP creates a new one.';
  }
  if (reason === 'used') {
    return 'That development code was already used. Resend OTP creates a new one.';
  }
  if (reason === 'locked') {
    return 'Too many incorrect attempts. Resend OTP creates a new development code.';
  }
  if (reason === 'disabled') {
    return 'Development OTP is not available in this build.';
  }
  return INCORRECT_OTP_MESSAGE;
}

function liveIncorrectMessage(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('incorrect') ||
    lower.includes('invalid') ||
    lower.includes('wrong') ||
    lower.includes('mismatch') ||
    lower.includes('does not match') ||
    lower.includes('not match')
  ) {
    return INCORRECT_OTP_MESSAGE;
  }
  return message;
}

export default function OtpScreen() {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const { width, height } = useWindowDimensions();
  const columnWidth = contentColumnWidth(width);
  const compact = columnWidth < 360;
  const gutter = compact ? homeLayout.gutter : 20;
  const [inputFocused, setInputFocused] = useState(false);
  const [resending, setResending] = useState(false);
  // Android may resize the window instead of reporting overlap, so focus counts there too.
  const keyboardOpen = keyboardVisible || inputFocused;
  const { nationalNumber, setStanding, otpDispatched, setOtpDispatched, setMobileVerification } = useAuthFlow();
  const focused = useIsFocused();
  const { hydrated, session, devSession, signIn, keepDevelopmentLogin } = useAuthSession();
  const { setAccount } = useCustomerAccount();
  const [code, setCode] = useState('');
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [, setResendMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [devOtp, setDevOtp] = useState<DevOtpView | null>(() => (isDevOtpEnabled() ? peekDevTestOtp(nationalNumber) : null));
  const [localTestingOtp, setLocalTestingOtp] = useState<string | null>(() =>
    isDevOtpEnabled() ? null : peekLocalTestingOtp(nationalNumber),
  );
  const { showToast } = useToast();
  const ready = isValidIndiaMobile(nationalNumber);
  const complete = code.length === OTP_LENGTH;
  const leaving = useRef(false);
  const mountedRef = useRef(true);
  const verifyingRef = useRef(false);
  const requestIdRef = useRef(0);
  const lastFailedCodeRef = useRef<string | null>(null);
  const lastAutoSubmittedCodeRef = useRef<string | null>(null);
  const codeRef = useRef(code);

  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Invalidate any in-flight verification when leaving the screen.
      requestIdRef.current += 1;
      verifyingRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!focused || !hydrated || leaving.current) {
      return;
    }
    if (session || canUseDevelopmentHome(devSession)) {
      router.replace('/home');
      return;
    }
    if (ready && otpDispatched) {
      return;
    }

    router.replace('/login');
  }, [devSession, focused, hydrated, otpDispatched, ready, session]);

  function goBack() {
    stopAndroidSmsOtpListen();
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/login');
  }

  function invalidatePendingVerification() {
    requestIdRef.current += 1;
    verifyingRef.current = false;
    lastFailedCodeRef.current = null;
    lastAutoSubmittedCodeRef.current = null;
  }

  const applyIncomingCode = useCallback((next: string) => {
    // Allow fill while the resend button is idle; never interrupt an in-flight verify.
    if (leaving.current || verifyingRef.current) {
      return;
    }
    const digits = next.replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (digits.length !== OTP_LENGTH) {
      return;
    }
    lastFailedCodeRef.current = null;
    lastAutoSubmittedCodeRef.current = null;
    setVerifyMessage(null);
    setResendMessage(null);
    setCode(digits);
  }, []);

  const { restart: restartSmsOtpListener } = useAndroidSmsOtpAutofill({
    enabled: focused && hydrated && ready && otpDispatched,
    onCode: applyIncomingCode,
  });

  const runVerify = useCallback(
    async (source: 'auto' | 'manual') => {
      const submittedCode = codeRef.current;

      if (verifyingRef.current || leaving.current) {
        return;
      }

      if (!ready) {
        showToast('error', 'Enter a valid 10-digit mobile number.');
        router.replace('/login');
        return;
      }

      if (submittedCode.length !== OTP_LENGTH) {
        if (source === 'manual') {
          showToast('error', 'Enter the 6-digit code.');
        }
        return;
      }

      // Auto-verify only once per distinct complete code; manual can retry the same digits.
      if (source === 'auto') {
        if (lastFailedCodeRef.current === submittedCode) {
          return;
        }
        if (lastAutoSubmittedCodeRef.current === submittedCode) {
          return;
        }
        lastAutoSubmittedCodeRef.current = submittedCode;
      }

      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      verifyingRef.current = true;
      setBusy(true);
      setVerifyMessage(null);
      setResendMessage(null);

      const isStale = () => !mountedRef.current || requestId !== requestIdRef.current;

      let holdLoading = false;
      try {
        // Dev OTP mode: never call live verify-otp.
        if (isDevOtpEnabled()) {
          if (!hasDevOtpRecord(nationalNumber)) {
            if (!isStale()) {
              showToast('error', 'No development OTP is active. Go back and request a new one.');
            }
            return;
          }
          const outcome = verifyDevTestOtp(nationalNumber, submittedCode);
          if (isStale()) {
            return;
          }
          if (!outcome.ok) {
            const message = developmentFailure(outcome.reason);
            lastFailedCodeRef.current = submittedCode;
            showToast('error', message);
            setVerifyMessage(message);
            setDevOtp(peekDevTestOtp(nationalNumber));
            return;
          }
          leaving.current = true;
          stopAndroidSmsOtpListen();
          setVerifyMessage(null);
          setResendMessage(null);
          showToast('success', 'Logged in successfully.');
          const saved = await keepDevelopmentLogin();
          if (isStale()) {
            return;
          }
          if (!saved) {
            leaving.current = false;
            showToast('warning', 'This development sign-in could not be saved on this device.');
            return;
          }
          const verification = {
            mobile: nationalNumber,
            standing: (outcome.destination === 'home' ? 'registered' : 'unregistered') as 'registered' | 'unregistered',
            source: 'development-test' as const,
            credential: null,
          };
          setMobileVerification(verification);
          void saveMobileOtpVerification(verification);
          setStanding(verification.standing);
          holdLoading = true;
          setTimeout(() => {
            if (!mountedRef.current || requestId !== requestIdRef.current) {
              return;
            }
            router.replace(outcome.destination === 'home' ? '/home' : '/complete-profile');
            verifyingRef.current = false;
            setBusy(false);
          }, 60);
          return;
        }

        const result = await verifyCustomerOtp(nationalNumber, submittedCode);
        if (isStale()) {
          return;
        }

        const screen = screenAfterCustomerCall(result, 'verify');
        if (screen === 'home' && result.temporaryLogin) {
          // Toast only — do not paint the red under-field error line on success.
          setVerifyMessage(null);
          setResendMessage(null);
          const saved = await signIn(result.temporaryLogin, () => !isStale());
          if (isStale()) {
            return;
          }
          if (!saved) {
            showToast('warning', 'This sign-in could not be saved on this device.');
            return;
          }
          showToast('success', result.message || 'Logged in successfully.');
          setMobileVerification(null);
          setStanding('registered');
          setAccount({
            customerId: result.temporaryLogin.customerId,
            name: result.temporaryLogin.name,
            mobile: result.temporaryLogin.mobile,
            companyMobile: null,
          });
          leaving.current = true;
          stopAndroidSmsOtpListen();
          holdLoading = true;
          setTimeout(() => {
            if (!mountedRef.current || requestId !== requestIdRef.current) {
              return;
            }
            router.replace('/home');
            verifyingRef.current = false;
            setBusy(false);
          }, 60);
          return;
        }

        if (screen === 'complete-profile') {
          // Not registered / registration pending → open form silently (toast only for failures).
          setVerifyMessage(null);
          setResendMessage(null);
          leaving.current = true;
          stopAndroidSmsOtpListen();
          setStanding('unregistered');
          // A registration prompt alone does not prove the OTP was verified.
          setOtpDispatched(result.confirmed);
          const verification = result.confirmed ? {
            mobile: nationalNumber,
            standing: 'unregistered' as const,
            source: 'verify-otp' as const,
            credential: result.session
              ? { ...result.session, mobile: nationalNumber }
              : null,
          } : null;
          setMobileVerification(verification);
          if (verification) {
            void saveMobileOtpVerification(verification).catch(() => {});
          } else {
            void clearMobileOtpVerification().catch(() => {});
          }
          holdLoading = true;
          setTimeout(() => {
            if (!mountedRef.current || requestId !== requestIdRef.current) {
              return;
            }
            router.replace('/complete-profile');
            verifyingRef.current = false;
            setBusy(false);
          }, 60);
          return;
        }

        // Failed / stay — map common wrong-code responses to the shared customer copy.
        const message = liveIncorrectMessage(result.message || INCORRECT_OTP_MESSAGE);
        lastFailedCodeRef.current = submittedCode;
        showToast(result.tone, message);
        setVerifyMessage(message);
      } finally {
        if (!holdLoading && !isStale()) {
          verifyingRef.current = false;
          setBusy(false);
        } else if (!holdLoading) {
          verifyingRef.current = false;
        }
      }
    },
    [
      keepDevelopmentLogin,
      nationalNumber,
      ready,
      setAccount,
      setMobileVerification,
      setOtpDispatched,
      setStanding,
      showToast,
      signIn,
    ],
  );

  // Auto-verify as soon as six digits are present — still goes through trusted verify only.
  useEffect(() => {
    if (!focused || !hydrated || !ready || !otpDispatched || leaving.current) {
      return;
    }
    if (code.length !== OTP_LENGTH || busy || verifyingRef.current) {
      return;
    }
    if (lastFailedCodeRef.current === code || lastAutoSubmittedCodeRef.current === code) {
      return;
    }
    void runVerify('auto');
  }, [busy, code, focused, hydrated, otpDispatched, ready, runVerify]);

  async function onResend() {
    if (busy || verifyingRef.current) {
      return;
    }

    if (!ready) {
      return;
    }

    invalidatePendingVerification();
    setBusy(true);
    try {
      // Dev OTP mode: never call live resend-otp.
      if (isDevOtpEnabled()) {
        const current = peekDevTestOtp(nationalNumber);
        const next = issueDevTestOtp(nationalNumber, current?.mockStatus ?? 'unregistered');
        if (!next) {
          showToast('error', 'Enter a valid 10-digit mobile number.');
          return;
        }
        setDevOtp(next);
        setCode('');
        setVerifyMessage(null);
        setResendMessage(null);
        showToast('success', 'A new development OTP is ready. It was not sent by SMS.');
        return true;
      }
      // Re-arm native SMS listen BEFORE the gateway sends the next SMS.
      restartSmsOtpListener();
      const result = await resendCustomerOtp(nationalNumber);
      setCode('');
      setResendMessage(null);
      const screen = screenAfterCustomerCall(result, 'send');
      if (screen === 'complete-profile') {
        // Not registered → registration form without a failure toast.
        setVerifyMessage(null);
        leaving.current = true;
        setStanding('unregistered');
        setOtpDispatched(false);
        setTimeout(() => {
          router.replace('/complete-profile');
        }, 60);
        return;
      }
      if (screen === 'otp' || result.confirmed) {
        setVerifyMessage(null);
        setLocalTestingOtp(peekLocalTestingOtp(nationalNumber));
        showToast('success', result.message || 'OTP sent successfully.');
        setOtpDispatched(true);
        return true;
      }
      const message = result.message || 'Could not resend the code.';
      setVerifyMessage(message);
      showToast(result.tone === 'success' ? 'error' : result.tone, message);
    } finally {
      setBusy(false);
    }
  }

  if (!hydrated || !ready || !otpDispatched) {
    return null;
  }

  const maskedNumber = `${INDIA_CALLING_CODE} ${nationalNumber.slice(0, 2)}••• ••${nationalNumber.slice(-3)}`;
  const showDevOtp = Boolean(devOtp && isDevOtpEnabled() && hasDevOtpRecord(nationalNumber) && !devOtp.used);
  const showLocalOtp = !isDevOtpEnabled() && Boolean(localTestingOtp);
  const condensed = keyboardOpen || showDevOtp || showLocalOtp || (height > 0 && height < 680);
  const verifying = busy && !resending;

  async function requestResend(): Promise<boolean> {
    if (busy || verifyingRef.current) {
      return false;
    }
    setResending(true);
    try {
      return (await onResend()) === true;
    } finally {
      if (mountedRef.current) {
        setResending(false);
      }
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <LinearGradient
        pointerEvents="none"
        colors={[colors.primary, colors.brightYellow, colors.softYellow, colors.cream]}
        locations={[0, 0.25, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.halo} />

      <KeyboardFormAvoidingView>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, keyboardOpen && styles.scrollContentFit]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          bounces={false}>
          <View style={[styles.column, { width: columnWidth }]}>
            <View
              style={[
                styles.top,
                { paddingTop: insets.top + (condensed ? 8 : 12), paddingHorizontal: gutter },
                condensed && styles.topCondensed,
              ]}>
              <Reveal offset={-8} style={styles.brand}>
                <View style={styles.logo}>
                  <BrandLogo height={condensed ? 34 : 42} radius={10} />
                </View>
                <View style={styles.brandCopy}>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.brandName}>
                    {BRAND_NAME}
                  </Text>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.brandTag}>
                    Your neighbourhood grocery store
                  </Text>
                </View>
                {condensed ? (
                  <View style={styles.brandBadge} aria-hidden accessibilityElementsHidden>
                    <AppIcon name="shield" color={colors.primaryInk} size={18} />
                  </View>
                ) : null}
              </Reveal>

              {condensed ? null : <OtpArt ready={complete} compact={compact} motionActive={focused} />}
            </View>

            <Animated.View
              entering={FadeInDown.duration(380)}
              style={[
                styles.sheet,
                condensed && styles.sheetCondensed,
                {
                  paddingHorizontal: gutter,
                  paddingBottom: keyboardOpen ? space.md : Math.max(insets.bottom, space.lg) + space.xs,
                },
              ]}>
              <Reveal index={1} offset={12} style={styles.heading}>
                <Text
                  accessibilityRole="header"
                  maxFontSizeMultiplier={1.2}
                  style={[styles.title, (compact || condensed) && styles.titleCompact]}>
                  Verify your number
                </Text>
                <View style={styles.sentRow}>
                  <Text
                    maxFontSizeMultiplier={1.25}
                    style={styles.sent}
                    accessibilityLabel={`${OTP_LENGTH}-digit code sent to number ending in ${nationalNumber.slice(-3)}`}>
                    Sent to <Text style={styles.sentNumber}>{maskedNumber}</Text>
                  </Text>
                  <PressScale
                    accessibilityRole="button"
                    accessibilityLabel="Change number"
                    onPress={goBack}
                    hitSlop={8}
                    testID="otp-back"
                    style={styles.edit}>
                    <AppIcon name="pencil" color={colors.primaryInk} size={13} strokeWidth={2.2} />
                    <Text maxFontSizeMultiplier={1.2} style={styles.editLabel}>
                      Change number
                    </Text>
                  </PressScale>
                </View>
              </Reveal>

              {devOtp && showDevOtp ? (
                <DevOtpPanel
                  otp={devOtp}
                  onStatus={(status) => {
                    setDevMockCustomerStatus(nationalNumber, status);
                    setDevOtp(peekDevTestOtp(nationalNumber));
                  }}
                />
              ) : null}
              {showLocalOtp ? (
                <View style={styles.localOtpBanner} accessibilityRole="summary">
                  <View style={styles.localOtpRow}>
                    <Text style={styles.localOtpLabel}>Local API test OTP</Text>
                    <Text style={styles.localOtpCode} testID="local-testing-otp">
                      {localTestingOtp}
                    </Text>
                  </View>
                  <Text style={styles.localOtpHint}>Allowlisted local testing only — verify still uses the server.</Text>
                </View>
              ) : null}

              <Reveal index={2} offset={12} style={styles.form}>
                <OtpInput
                  value={code}
                  invalid={verifyMessage !== null}
                  editable={!busy}
                  compact={compact}
                  motionActive={focused}
                  onFocusChange={setInputFocused}
                  onChange={(next) => {
                    if (busy || verifyingRef.current) {
                      return;
                    }
                    if (next !== code) {
                      // Changing digits allows a fresh auto-attempt for a new complete code.
                      if (lastFailedCodeRef.current && !next.startsWith(lastFailedCodeRef.current.slice(0, next.length))) {
                        lastFailedCodeRef.current = null;
                      }
                      if (lastAutoSubmittedCodeRef.current && next !== lastAutoSubmittedCodeRef.current) {
                        lastAutoSubmittedCodeRef.current = null;
                      }
                    }
                    setCode(next);
                    setVerifyMessage(null);
                  }}
                />
                {verifyMessage ? (
                  <Reveal offset={-6} replayKey={verifyMessage} style={styles.message}>
                    <View style={styles.messageIcon}>
                      <AppIcon name="info" color={colors.danger} size={16} strokeWidth={2.2} />
                    </View>
                    <Text
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      maxFontSizeMultiplier={1.2}
                      numberOfLines={4}
                      style={styles.messageText}>
                      {verifyMessage}
                    </Text>
                  </Reveal>
                ) : (
                  <Text maxFontSizeMultiplier={1.25} accessibilityLiveRegion="polite" style={styles.hint}>
                    {verifying
                      ? 'Checking your code…'
                      : `Enter the ${OTP_LENGTH}-digit code. We’ll verify it automatically.`}
                  </Text>
                )}
                <OtpResend onPress={requestResend} disabled={busy} sending={resending} />
              </Reveal>

              <View style={condensed ? styles.spacerCondensed : styles.spacer} />

              <Reveal index={3} offset={12}>
                <VerifyButton
                  ready={complete}
                  busy={busy}
                  verifying={verifying}
                  onPress={() => {
                    void hapticSelection();
                    void runVerify('manual');
                  }}
                />
              </Reveal>
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardFormAvoidingView>
    </View>
  );
}

/** Same artwork as the login screen. The side photos fan out once the code is complete. */
function OtpArt({
  ready,
  compact,
  motionActive = true,
}: {
  ready: boolean;
  compact: boolean;
  motionActive?: boolean;
}) {
  const reduced = useReducedMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  const spread = useSharedValue(ready ? 1 : 0);
  const pulse = usePulse(ready, ready);
  const reach = compact ? 92 : 108;

  useEffect(() => {
    if (!motionActive || reduced) {
      enter.set(1);
      return;
    }
    enter.set(0);
    enter.set(withDelay(80, withSpring(1, springs.glide)));
  }, [enter, motionActive, reduced]);

  useEffect(() => {
    const target = ready ? 1 : 0;
    if (!motionActive || reduced) {
      spread.set(target);
      return;
    }
    spread.set(withSpring(target, springs.pop));
  }, [motionActive, ready, reduced, spread]);

  const mainStyle = useAnimatedStyle(() => {
    const e = enter.get();
    return { opacity: Math.min(1, e * 1.5), transform: [{ scale: 1.15 - e * 0.15 + pulse.get() * 0.04 }] };
  });
  const leftStyle = useAnimatedStyle(() => {
    const e = enter.get();
    const s = spread.get();
    return {
      opacity: Math.min(1, e),
      transform: [{ translateX: -(reach + s * 8) * e }, { translateY: 10 - s * 6 }, { rotate: `${-10 - s * 4}deg` }],
    };
  });
  const rightStyle = useAnimatedStyle(() => {
    const e = enter.get();
    const s = spread.get();
    return {
      opacity: Math.min(1, e),
      transform: [{ translateX: (reach + s * 8) * e }, { translateY: 10 - s * 6 }, { rotate: `${10 + s * 4}deg` }],
    };
  });

  return (
    <View
      style={styles.art}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.artSide, leftStyle]}>
        <Image source={produce} cachePolicy="memory-disk" style={styles.artSideImage} contentFit="cover" accessible={false} />
      </Animated.View>
      <Animated.View style={[styles.artSide, rightStyle]}>
        <Image source={carrots} cachePolicy="memory-disk" style={styles.artSideImage} contentFit="cover" accessible={false} />
      </Animated.View>
      <Animated.View style={[styles.artMain, mainStyle]}>
        <Image source={hero} cachePolicy="memory-disk" style={styles.artMainImage} contentFit="cover" accessible={false} />
      </Animated.View>
    </View>
  );
}

function VerifyButton({
  ready,
  busy,
  verifying,
  onPress,
}: {
  ready: boolean;
  busy: boolean;
  verifying: boolean;
  onPress: () => void;
}) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(ready ? 1 : 0);
  const pulse = usePulse(ready, ready);

  useEffect(() => {
    const target = ready ? 1 : 0;
    fill.set(reduced ? target : withTiming(target, { duration: motion.expand, easing: easeOut }));
  }, [fill, ready, reduced]);

  const fillStyle = useAnimatedStyle(() => ({ opacity: fill.get() }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateX: pulse.get() * 4 }] }));

  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={verifying ? 'Verifying' : 'Verify and continue'}
      accessibilityState={{ disabled: !ready || busy, busy }}
      disabled={!ready || busy}
      pressedScale={0.98}
      onPress={onPress}
      testID="verify-otp"
      style={styles.verify}>
      <Animated.View pointerEvents="none" style={[styles.verifyFill, fillStyle]} />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={[styles.verifyLabel, ready && styles.verifyLabelReady]}>
        {verifying ? 'Verifying…' : 'Verify & Continue'}
      </Text>
      <View style={[styles.verifyIcon, ready && styles.verifyIconReady]}>
        {verifying ? (
          <ActivityIndicator size="small" color={ready ? colors.primary : colors.primaryInk} />
        ) : (
          <Animated.View style={iconStyle}>
            <AppIcon name="arrow" color={ready ? colors.primary : colors.textSecondary} size={18} strokeWidth={2.4} />
          </Animated.View>
        )}
      </View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
    overflow: 'hidden',
  },
  halo: {
    position: 'absolute',
    top: -120,
    right: -90,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  scrollContentFit: {
    flexGrow: 0,
  },
  column: {
    flexGrow: 1,
  },
  top: {
    flexGrow: 1,
    gap: space.sm,
    paddingBottom: space.md,
  },
  topCondensed: {
    flexGrow: 0,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    padding: 3,
    borderRadius: radii.sm,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
  },
  brandName: {
    fontFamily: fonts.extrabold,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    color: colors.text,
  },
  brandTag: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  brandBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
  },
  art: {
    flexGrow: 1,
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artSide: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: colors.white,
    shadowColor: colors.primaryInk,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  artSideImage: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
    borderWidth: 3,
    borderColor: colors.white,
  },
  artMain: {
    width: 176,
    height: 132,
    borderRadius: 28,
    backgroundColor: colors.white,
    shadowColor: colors.primaryInk,
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  artMainImage: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
    borderWidth: 4,
    borderColor: colors.white,
  },
  sheet: {
    flexGrow: 1,
    paddingTop: space.xl,
    gap: 20,
    backgroundColor: colors.white,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    ...shadow.fab,
    shadowOffset: { width: 0, height: -6 },
  },
  sheetCondensed: {
    paddingTop: 18,
    gap: 14,
  },
  heading: {
    gap: 6,
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
    color: colors.text,
  },
  titleCompact: {
    fontSize: 23,
    lineHeight: 29,
  },
  sentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 10,
    rowGap: 6,
  },
  sent: {
    flexShrink: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  sentNumber: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  edit: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
  },
  editLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  localOtpBanner: {
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 2,
  },
  localOtpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  localOtpLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.primaryInk,
  },
  localOtpCode: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: 3,
    color: colors.text,
  },
  localOtpHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  form: {
    gap: space.md,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  message: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: colors.dangerSoft,
  },
  messageIcon: {
    marginTop: 1,
  },
  messageText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#B91C1C',
  },
  spacer: {
    flexGrow: 1,
    marginVertical: -10,
  },
  spacerCondensed: {
    flexGrow: 1,
    marginVertical: -7,
  },
  verify: {
    minHeight: control.button + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 21,
    paddingRight: 7,
    borderRadius: radii.md,
    backgroundColor: colors.borderSubtle,
  },
  verifyFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
  },
  verifyLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  verifyLabelReady: {
    color: colors.ink,
  },
  verifyIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.sm,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyIconReady: {
    backgroundColor: colors.ink,
  },
});
