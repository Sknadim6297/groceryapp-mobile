import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/AppIcon';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useToast } from '@/components/ui/AppToast';
import { colors, fonts } from '@/constants/theme';
import { useAuthFlow } from '@/context/AuthFlowContext';
import { useAuthSession } from '@/context/AuthSessionContext';
import { useCustomerAccount } from '@/context/CustomerAccountContext';
import { useDeliveryLocation } from '@/context/DeliveryLocationContext';
import { useProfileDraft } from '@/context/ProfileDraftContext';
import { useRememberedCustomer } from '@/context/RememberedCustomerContext';
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { sendCustomerOtp } from '@/services/customerAuth';
import { ALREADY_REGISTERED_LOGIN_MESSAGE } from '@/navigation/alreadyRegisteredRecovery';
import { canUseDevelopmentHome, isDevOtpEnabled, promoteDevTestSessionToHome } from '@/services/devOtp';
import { clearMobileOtpVerification } from '@/services/mobileVerificationStore';
import { submitRegistrationThenOtp } from '@/services/registrationSubmission';
import { screenAfterCustomerCall } from '@/types/customerApi';
import { isValidEmail } from '@/utils/profileValidation';
import { formatIndiaMobileDisplay, isValidIndiaMobile } from '@/utils/phoneValidation';
import { registeredDisplayName, registeredDisplayPhone } from '@/utils/registeredIdentity';

export default function CompleteProfileScreen() {
  const insets = useSafeAreaInsets();
  const keyboardCover = useKeyboardOverlap();
  const keyboardOverlap = Platform.OS === 'android' ? keyboardCover : 0;
  const { width } = useWindowDimensions();
  const compact = width < 360;
  const { nationalNumber, standing, setStanding, setOtpDispatched, mobileVerification, setMobileVerification } =
    useAuthFlow();
  const focused = useIsFocused();
  const { hydrated, session, devSession, signIn, keepDevelopmentLogin, clearAuthSession } = useAuthSession();
  const { account, setAccount } = useCustomerAccount();
  const { confirmed, beginLocationEdit, clearDelivery } = useDeliveryLocation();
  const draft = useProfileDraft();
  const { customer: remembered } = useRememberedCustomer();
  const [nameCleared, setNameCleared] = useState(false);
  const { showToast } = useToast();
  const rememberedName = remembered?.mobile === nationalNumber ? remembered.name.trim() : '';
  const nameValue = draft.fullName.length > 0 ? draft.fullName : nameCleared ? '' : rememberedName;
  const [submitting, setSubmitting] = useState(false);
  const [registrationSent, setRegistrationSent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const mobileReady = isValidIndiaMobile(nationalNumber);
  const sameAccount = account && account.mobile === nationalNumber ? account : null;
  const alreadyRegistered = standing === 'registered';
  const canSubmit =
    alreadyRegistered ||
    (nameValue.trim().length > 0 && (draft.email.trim().length === 0 || isValidEmail(draft.email)));
  const signedIn = Boolean(session) || canUseDevelopmentHome(devSession);
  const finishingRegistration = isDevOtpEnabled() && devSession?.destination === 'complete-profile';
  const profileReady = signedIn || finishingRegistration || (mobileReady && standing !== 'unknown');
  const registrationRevision = useRef(0);

  useEffect(() => () => {
    registrationRevision.current += 1;
  }, [focused, nationalNumber]);

  useEffect(() => {
    if (!focused || !hydrated || profileReady) {
      return;
    }

    router.replace('/login');
  }, [focused, hydrated, profileReady]);

  function leaveSignedIn() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/home');
  }

  function openLocationForDelivery() {
    beginLocationEdit(signedIn ? 'change' : 'registration', {
      returnTo: signedIn ? '/home' : '/complete-profile',
    });
    router.push('/location');
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(alreadyRegistered || registrationSent || mobileVerification ? '/otp' : '/login');
  }

  async function openVerification() {
    // Development OTP mode: never call live send-otp from Personal Information.
    if (isDevOtpEnabled()) {
      showToast('error', 'Live OTP is blocked in Development OTP mode. Use Login → Development OTP.');
      setNotice('Live OTP is blocked in Development OTP mode.');
      return false;
    }
    const result = await sendCustomerOtp(nationalNumber);
    showToast(result.tone, result.message);
    setNotice(result.message);
    const screen = screenAfterCustomerCall(result, 'send');
    if (screen === 'otp') {
      setStanding('registered');
      setOtpDispatched(true);
      setTimeout(() => {
        router.replace('/otp');
      }, 60);
      return true;
    }
    if (screen === 'complete-profile') {
      setStanding('unregistered');
      setOtpDispatched(false);
    }
    return false;
  }

  async function completeProfile() {
    if (submitting) {
      return;
    }

    if (signedIn) {
      leaveSignedIn();
      return;
    }

    if (alreadyRegistered || registrationSent) {
      setSubmitting(true);
      let holdLoading = false;
      try {
        holdLoading = await openVerification();
      } finally {
        if (!holdLoading) {
          setSubmitting(false);
        }
      }
      return;
    }

    const name = nameValue.trim();
    const email = draft.email.trim();
    const nextNameError = name.length === 0 ? 'Enter your full name.' : null;
    const nextEmailError =
      email.length > 0 && !isValidEmail(email) ? 'Enter a valid email address.' : null;
    setNameError(nextNameError);
    setEmailError(nextEmailError);

    if (nextNameError || nextEmailError || !mobileReady) {
      showToast('error', nextNameError ?? nextEmailError ?? 'Enter a valid 10-digit mobile number.');
      return;
    }

    // Delivery address is collected only on Location / Choose Place — never on this screen.
    if (!confirmed) {
      openLocationForDelivery();
      return;
    }

    setSubmitting(true);
    setNotice(null);
    const revision = ++registrationRevision.current;
    const isCurrent = () => revision === registrationRevision.current;
    try {
      const result = await submitRegistrationThenOtp({
        mobile: nationalNumber,
        name,
        email,
        dateOfBirth: draft.dateOfBirth,
        location: confirmed,
        mobileVerification,
      });
      if (!isCurrent()) return;
      if (!result.ok) {
        if (result.reason === 'already-registered') {
          showToast('info', ALREADY_REGISTERED_LOGIN_MESSAGE);
          setNotice(ALREADY_REGISTERED_LOGIN_MESSAGE);
          setStanding('registered');
          setOtpDispatched(false);
          setMobileVerification(null);
          await clearAuthSession();
          draft.clearDraft();
          clearDelivery();
          setRegistrationSent(false);
          router.replace('/login');
          return;
        }
        showToast('error', result.message);
        setNotice(result.message);
        if (result.message.startsWith('Select a delivery address')) {
          openLocationForDelivery();
        }
        return;
      }
      if (result.customer) {
        setAccount(result.customer);
      }
      setStanding('registered');
      setRegistrationSent(true);
      showToast('success', result.message);
      // Development OTP demo: Home via development-test session only (no TemporaryUiLogin).
      if (result.next === 'home' && isDevOtpEnabled()) {
        promoteDevTestSessionToHome(nationalNumber);
        const saved = await keepDevelopmentLogin();
        if (!saved) {
          showToast('warning', 'This development sign-in could not be saved on this device.');
          return;
        }
        setMobileVerification(null);
        void clearMobileOtpVerification();
        router.replace('/home');
        return;
      }
      if (result.next === 'home' && result.temporaryLogin) {
        const saved = await signIn(result.temporaryLogin, isCurrent);
        if (!isCurrent()) return;
        if (!saved) {
          showToast('warning', 'Registration succeeded, but this sign-in could not be saved on this device.');
          return;
        }
        setMobileVerification(null);
        router.replace('/home');
        return;
      }
      setOtpDispatched(true);
      router.replace('/otp');
    } finally {
      setSubmitting(false);
    }
  }

  if (!hydrated || !profileReady) {
    return null;
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.hero, { paddingTop: insets.top + 8 }]}>
          <View style={styles.heroTop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={goBack}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
              <AppIcon name="back" color={colors.text} size={24} />
            </Pressable>
            <View style={styles.logoBadge}>
              <BrandLogo height={compact ? 44 : 52} />
            </View>
            <View style={styles.heroSide} />
          </View>
          <Text maxFontSizeMultiplier={1.25} style={[styles.heroLine, compact && styles.heroLineCompact]}>
            Fresh groceries, delivered{'\n'}to your door.
          </Text>
          <View style={styles.artRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Image source={require('@/assets/images/home/produce.jpg')} style={[styles.art, styles.artSide]} contentFit="cover" />
            <Image source={require('@/assets/images/onboarding/welcome-hero.jpg')} style={styles.artMain} contentFit="cover" />
            <Image source={require('@/assets/images/home/carrots.jpg')} style={[styles.art, styles.artSide]} contentFit="cover" />
          </View>
        </View>

        <Animated.View entering={FadeInDown.duration(380)} style={styles.sheet}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={[styles.sheetContent, { paddingBottom: Math.max(insets.bottom, 12) + 8 + keyboardOverlap }]}
            showsVerticalScrollIndicator={false}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={styles.title}>
              Personal information
            </Text>
            <Text maxFontSizeMultiplier={1.2} style={styles.subtitle}>
              {alreadyRegistered
                ? 'This number is already registered. Continue to the verification code.'
                : 'Add your full name to continue. Email is optional.'}
            </Text>

            {alreadyRegistered && sameAccount ? (
              <>
                <Field label="Full name" error={null}>
                  <View style={styles.inputRow}>
                    <Text style={styles.input}>{registeredDisplayName(sameAccount)}</Text>
                  </View>
                </Field>
                <Field label="Mobile" error={null}>
                  <View style={styles.inputRow}>
                    <Text style={styles.input}>{registeredDisplayPhone(sameAccount)}</Text>
                  </View>
                </Field>
                {sameAccount.companyMobile ? (
                  <Field label="Company mobile" error={null}>
                    <View style={styles.inputRow}>
                      <Text style={styles.input}>
                        {isValidIndiaMobile(sameAccount.companyMobile)
                          ? `+91 ${formatIndiaMobileDisplay(sameAccount.companyMobile)}`
                          : sameAccount.companyMobile}
                      </Text>
                    </View>
                  </Field>
                ) : null}
              </>
            ) : null}

            {alreadyRegistered ? null : (
              <>
                <Field label="Full name" error={nameError}>
                  <View style={[styles.inputRow, nameError ? styles.inputInvalid : null]}>
                    <TextInput
                      value={nameValue}
                      onChangeText={(next) => {
                        setNameCleared(next.length === 0);
                        draft.setFullName(next);
                        setNameError(null);
                        setNotice(null);
                      }}
                      placeholder="Enter your full name"
                      placeholderTextColor={colors.textSecondary}
                      autoCapitalize="words"
                      autoCorrect={false}
                      accessibilityLabel="Full name"
                      style={styles.input}
                    />
                    {nameValue.length > 0 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Clear full name"
                        onPress={() => {
                          setNameCleared(true);
                          draft.setFullName('');
                          setNameError(null);
                        }}
                        hitSlop={8}>
                        <AppIcon name="close" color={colors.textSecondary} size={16} />
                      </Pressable>
                    ) : null}
                  </View>
                </Field>

                <Field label="Email (optional)" error={emailError}>
                  <View style={[styles.inputRow, emailError ? styles.inputInvalid : null]}>
                    <TextInput
                      value={draft.email}
                      onChangeText={(next) => {
                        draft.setEmail(next);
                        setEmailError(null);
                        setNotice(null);
                      }}
                      placeholder="Optional"
                      placeholderTextColor={colors.textSecondary}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      accessibilityLabel="Email address, optional"
                      style={styles.input}
                    />
                  </View>
                </Field>

                <Field label="Delivery address" error={null}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      confirmed
                        ? `Change delivery address. ${formatDeliveryAddress(confirmed)}`
                        : 'Select delivery address'
                    }
                    onPress={openLocationForDelivery}
                    style={({ pressed }) => [styles.inputRow, styles.addressRow, pressed && styles.pressed]}>
                    <View style={styles.addressCopy}>
                      <Text style={styles.addressTitle}>{confirmed ? confirmed.label || 'Selected' : 'Not selected'}</Text>
                      <Text numberOfLines={2} style={styles.addressLine}>
                        {confirmed
                          ? formatDeliveryAddress(confirmed)
                          : 'Required for registration. Tap to choose on the map.'}
                      </Text>
                    </View>
                    <AppIcon name="chevron" color={colors.textSecondary} size={18} />
                  </Pressable>
                </Field>
              </>
            )}
            {notice ? (
              <Text accessibilityRole="alert" maxFontSizeMultiplier={1.15} numberOfLines={2} style={styles.notice}>
                {notice}
              </Text>
            ) : null}
            <View style={styles.spacer} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continue"
              accessibilityState={{ disabled: !canSubmit || submitting, busy: submitting }}
              disabled={!canSubmit || submitting}
              onPress={() => {
                void completeProfile();
              }}
              style={({ pressed }) => [styles.continue, canSubmit && styles.continueReady, pressed && styles.pressed]}>
              {submitting ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <Text style={[styles.continueLabel, canSubmit && styles.continueLabelReady]}>Continue</Text>
              )}
            </Pressable>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ label, error, children }: { label: string; error: string | null; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.brightYellow,
  },
  flex: {
    flex: 1,
  },
  hero: {
    paddingHorizontal: 16,
    paddingBottom: 78,
  },
  heroTop: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroSide: {
    width: 44,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoBadge: {
    backgroundColor: colors.white,
    borderRadius: 18,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  heroLine: {
    marginTop: 12,
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: colors.text,
    textAlign: 'center',
  },
  heroLineCompact: {
    fontSize: 18,
    lineHeight: 24,
  },
  artRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -28,
    height: 92,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 10,
    zIndex: 2,
  },
  art: {
    width: 86,
    height: 72,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: colors.white,
    backgroundColor: colors.white,
  },
  artSide: {
    marginBottom: 6,
  },
  artMain: {
    width: 108,
    height: 84,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: colors.white,
    backgroundColor: colors.white,
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    zIndex: 1,
  },
  sheetContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 48,
    gap: 14,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  subtitle: {
    marginTop: -6,
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  field: {
    gap: 6,
  },
  fieldLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  inputRow: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputInvalid: {
    borderColor: colors.danger,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.text,
    paddingVertical: 12,
  },
  addressRow: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  addressCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  addressTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  addressLine: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  error: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.danger,
  },
  notice: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  spacer: {
    flexGrow: 1,
    minHeight: 20,
  },
  continue: {
    minHeight: 54,
    borderRadius: 28,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueReady: {
    backgroundColor: colors.primary,
  },
  continueLabel: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.textSecondary,
  },
  continueLabelReady: {
    color: colors.text,
  },
  pressed: {
    opacity: 0.82,
  },
});
