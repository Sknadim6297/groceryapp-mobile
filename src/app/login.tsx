import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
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

import { MobileNumberInput } from '@/components/auth/MobileNumberInput';
import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useToast } from '@/components/ui/AppToast';
import { easeOut, PressScale, Reveal, springs, usePulse } from '@/components/ui/Motion';
import { BRAND_NAME } from '@/constants/brand';
import { colors, control, fonts, homeLayout, motion, radii, shadow, space } from '@/constants/theme';
import { useAuthFlow } from '@/context/AuthFlowContext';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCustomerAccount } from '@/context/CustomerAccountContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useProfileDraft } from '@/context/ProfileDraftContext';
import { useRememberedCustomer } from '@/context/RememberedCustomerContext';
import { clearApiNetworkCooldown } from '@/services/api/http';
import { sendCustomerOtp } from '@/services/customerAuth';
import { canUseDevelopmentHome, clearDevTestOtp, isDevOtpEnabled, issueDevTestOtp } from '@/services/devOtp';
import {
  isAndroidSmsOtpSupported,
  prepareAndroidSmsOtpListen,
  stopAndroidSmsOtpListen,
} from '@/services/androidSmsOtp';
import { clearMobileOtpVerification } from '@/services/mobileVerificationStore';
import { screenAfterCustomerCall } from '@/types/customerApi';
import { KeyboardFormAvoidingView } from '@/components/ui/KeyboardFormAvoidingView';
import { useKeyboardVisible } from '@/hooks/useKeyboardOverlap';
import { contentColumnWidth } from '@/utils/contentWidth';
import { hapticSelection } from '@/utils/haptics';
import { getIndiaMobileError, isValidIndiaMobile } from '@/utils/phoneValidation';

const hero = require('@/assets/images/onboarding/welcome-hero.jpg');
const produce = require('@/assets/images/home/produce.jpg');
const carrots = require('@/assets/images/home/carrots.jpg');

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const { width, height } = useWindowDimensions();
  const columnWidth = contentColumnWidth(width);
  const compact = columnWidth < 360;
  const gutter = compact ? homeLayout.gutter : 20;
  const [inputFocused, setInputFocused] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const keyboardOpen = keyboardVisible || inputFocused;
  const condensed = keyboardOpen || (height > 0 && height < 640);
  const { nationalNumber, setNationalNumber, setStanding, setOtpDispatched, setMobileVerification } = useAuthFlow();
  const focused = useIsFocused();
  const { hydrated, session, devSession } = useAuthSession();
  const { clearAccount } = useCustomerAccount();
  const { clearDelivery } = useDeliveryLocation();
  const { clearDraft } = useProfileDraft();
  const { hydrated: rememberedHydrated, customer: remembered } = useRememberedCustomer();
  const [typedMobile, setTypedMobile] = useState<string | null>(nationalNumber.length > 0 ? nationalNumber : null);
  const mobile = typedMobile ?? (rememberedHydrated ? (remembered?.mobile ?? nationalNumber) : nationalNumber);
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const requestRevision = useRef(0);
  const flowMobile = useRef(nationalNumber);
  const { showToast } = useToast();
  const error = touched
    ? mobile.length === 0
      ? 'Enter your mobile number.'
      : getIndiaMobileError(mobile)
    : null;

  useEffect(() => () => {
    requestRevision.current += 1;
  }, []);

  useEffect(() => {
    clearApiNetworkCooldown();
  }, []);

  function onChangeMobile(next: string) {
    requestRevision.current += 1;
    setTypedMobile(next);
    setNationalNumber(next);
    setNotice(null);
  }

  async function onGetOtp() {
    if (sending) {
      return;
    }

    if (mobile.length === 0) {
      setTouched(true);
      showToast('error', 'Enter your mobile number.');
      return;
    }

    if (!isValidIndiaMobile(mobile)) {
      setTouched(true);
      showToast('error', getIndiaMobileError(mobile) ?? 'Enter a valid 10-digit mobile number.');
      return;
    }

    const revision = ++requestRevision.current;
    if (flowMobile.current && flowMobile.current !== mobile) {
      clearAccount();
      clearDraft();
      clearDelivery();
    }
    flowMobile.current = mobile;
    setNationalNumber(mobile);
    setSending(true);
    setNotice(null);
    let holdLoading = false;
    try {
      clearApiNetworkCooldown();
      // Explicit Dev OTP mode: never call live send-otp / never send SMS.
      if (isDevOtpEnabled()) {
        const issued = issueDevTestOtp(mobile, 'unregistered');
        if (!issued) {
          showToast('error', 'Enter a valid 10-digit mobile number.');
          return;
        }
        holdLoading = true;
        setNationalNumber(mobile);
        setStanding('unregistered');
        setOtpDispatched(true);
        setMobileVerification(null);
        void clearMobileOtpVerification();
        showToast('info', 'Development OTP ready — Demo / Development only. No SMS was sent.');
        setTimeout(() => {
          if (revision === requestRevision.current) router.push('/otp');
          setSending(false);
        }, 60);
        return;
      }

      // Production / normal development without Dev OTP flag: live send-otp contract.
      clearDevTestOtp(mobile);
      // Google SMS Retriever / User Consent only deliver messages that arrive AFTER
      // listening starts — arm only when the native module is linked (not Expo Go).
      if (isAndroidSmsOtpSupported()) {
        prepareAndroidSmsOtpListen();
      }
      const result = await sendCustomerOtp(mobile);
      if (revision !== requestRevision.current) {
        stopAndroidSmsOtpListen();
        return;
      }
      const screen = screenAfterCustomerCall(result, 'send');

      if (screen === 'otp') {
        holdLoading = true;
        setNationalNumber(mobile);
        setStanding('registered');
        setOtpDispatched(true);
        setMobileVerification(null);
        void clearMobileOtpVerification();
        showToast('success', result.message || 'OTP sent successfully.');
        setTimeout(() => {
          if (revision === requestRevision.current) router.push('/otp');
          setSending(false);
        }, 60);
        return;
      }

      // Not registered → open registration form silently (no toast / no error line).
      if (screen === 'complete-profile') {
        stopAndroidSmsOtpListen();
        holdLoading = true;
        setNationalNumber(mobile);
        setStanding('unregistered');
        setOtpDispatched(false);
        setMobileVerification(null);
        void clearMobileOtpVerification();
        setNotice(null);
        setTimeout(() => {
          if (revision === requestRevision.current) router.push('/complete-profile');
          setSending(false);
        }, 60);
        return;
      }

      stopAndroidSmsOtpListen();
      showToast(result.tone === 'success' ? 'error' : result.tone, result.message);
      setNotice(result.message);
    } catch {
      stopAndroidSmsOtpListen();
      showToast('error', 'Could not send the verification code. Please try again.');
    } finally {
      if (!holdLoading) {
        setSending(false);
      }
    }
  }

  const ready = isValidIndiaMobile(mobile);

  if (!hydrated) {
    return null;
  }

  if (focused && (session || canUseDevelopmentHome(devSession))) {
    return <Redirect href="/home" />;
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
              </Reveal>

              {condensed ? null : <LoginArt ready={ready} compact={compact} motionActive={focused} />}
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
                  Enter your number
                </Text>
                <Text maxFontSizeMultiplier={1.25} style={styles.subtitle}>
                  Log in or create your account with one number.
                </Text>
              </Reveal>

              <Reveal index={2} offset={12} style={styles.form}>
                <MobileNumberInput
                  value={mobile}
                  onChange={onChangeMobile}
                  onBlur={() => setTouched(true)}
                  onFocusChange={setInputFocused}
                  error={error}
                  shakeKey={shakeKey}
                  busy={sending}
                />
                {notice ? (
                  <Reveal offset={-6} replayKey={notice} style={styles.notice}>
                    <View style={styles.noticeIcon}>
                      <AppIcon name="info" color={colors.danger} size={16} strokeWidth={2.2} />
                    </View>
                    <Text
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      maxFontSizeMultiplier={1.2}
                      numberOfLines={4}
                      style={styles.noticeText}>
                      {notice}
                    </Text>
                  </Reveal>
                ) : null}
              </Reveal>

              <View style={condensed ? styles.spacerCondensed : styles.spacer} />

              <Reveal index={3} offset={12} style={styles.actions}>
                <ContinueButton
                  ready={ready}
                  sending={sending}
                  onPress={() => {
                    if (!sending) {
                      if (ready) {
                        void hapticSelection();
                      } else {
                        setShakeKey((value) => value + 1);
                      }
                    }
                    void onGetOtp();
                  }}
                />
                <Text maxFontSizeMultiplier={1.3} style={styles.legal}>
                  By continuing, you agree to our{' '}
                  <Text accessibilityRole="link" style={styles.link} onPress={() => router.push('/terms')}>
                    Terms & Conditions
                  </Text>{' '}
                  and{' '}
                  <Text accessibilityRole="link" style={styles.link} onPress={() => router.push('/privacy')}>
                    Privacy Policy
                  </Text>
                </Text>
              </Reveal>
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardFormAvoidingView>
    </View>
  );
}

/** Smaller echo of the welcome artwork. The side photos fan out once the number is valid. */
function LoginArt({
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

/** Stays pressable before the number is valid so the existing validation messages still show. */
function ContinueButton({ ready, sending, onPress }: { ready: boolean; sending: boolean; onPress: () => void }) {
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
      accessibilityLabel={sending ? 'Continue, please wait' : 'Continue'}
      accessibilityState={{ disabled: sending, busy: sending }}
      disabled={sending}
      pressedScale={0.98}
      onPress={onPress}
      testID="get-otp"
      style={styles.continue}>
      <Animated.View pointerEvents="none" style={[styles.continueFill, fillStyle]} />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.25}
        style={[styles.continueLabel, ready && styles.continueLabelReady]}>
        {sending ? 'Please wait…' : 'Continue'}
      </Text>
      <View style={[styles.continueIcon, ready && styles.continueIconReady]}>
        {sending ? (
          <ActivityIndicator size="small" color={colors.primary} />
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
    gap: space.xs,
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
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  form: {
    gap: space.md,
  },
  notice: {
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
  noticeIcon: {
    marginTop: 1,
  },
  noticeText: {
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
  actions: {
    gap: space.md,
  },
  continue: {
    minHeight: control.button + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 21,
    paddingRight: 7,
    borderRadius: radii.md,
    backgroundColor: colors.borderSubtle,
  },
  continueFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.primary,
  },
  continueLabel: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  continueLabelReady: {
    color: colors.ink,
  },
  continueIcon: {
    width: 42,
    height: 42,
    borderRadius: radii.sm,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueIconReady: {
    backgroundColor: colors.ink,
  },
  legal: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  link: {
    fontFamily: fonts.semibold,
    color: colors.primaryInk,
    textDecorationLine: 'underline',
  },
});
