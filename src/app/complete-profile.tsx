import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import Animated, {
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SAVINGS_INK } from '@/components/cart/cartStyles';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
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
import { KeyboardFormAvoidingView } from '@/components/ui/KeyboardFormAvoidingView';
import { useKeyboardVisible } from '@/hooks/useKeyboardOverlap';
import { formatDeliveryAddress } from '@/data/referenceLocations';
import { sendCustomerOtp } from '@/services/customerAuth';
import { ALREADY_REGISTERED_LOGIN_MESSAGE } from '@/navigation/alreadyRegisteredRecovery';
import { canUseDevelopmentHome, isDevOtpEnabled, promoteDevTestSessionToHome } from '@/services/devOtp';
import { clearMobileOtpVerification } from '@/services/mobileVerificationStore';
import { submitRegistrationThenOtp } from '@/services/registrationSubmission';
import { screenAfterCustomerCall } from '@/types/customerApi';
import { contentColumnWidth } from '@/utils/contentWidth';
import { hapticSelection } from '@/utils/haptics';
import { isValidEmail } from '@/utils/profileValidation';
import { formatIndiaMobileDisplay, isValidIndiaMobile } from '@/utils/phoneValidation';
import { registeredDisplayName, registeredDisplayPhone } from '@/utils/registeredIdentity';

const hero = require('@/assets/images/onboarding/welcome-hero.jpg');
const produce = require('@/assets/images/home/produce.jpg');
const carrots = require('@/assets/images/home/carrots.jpg');

type InputHandle = { focus: () => void };
type ScrollHandle = { scrollTo: (options: { y?: number; animated?: boolean }) => void };
type FieldName = 'name' | 'email';

export default function CompleteProfileScreen() {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const { width, height } = useWindowDimensions();
  const columnWidth = contentColumnWidth(width);
  const compact = columnWidth < 360;
  const gutter = compact ? homeLayout.gutter : 20;
  const [activeField, setActiveField] = useState<FieldName | null>(null);
  const [nameTouched, setNameTouched] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [noticeAtSubmit, setNoticeAtSubmit] = useState<string | null>(null);
  const emailRef = useRef<InputHandle | null>(null);
  const scrollRef = useRef<ScrollHandle | null>(null);
  const offsets = useRef({ sheet: 0, form: 0, name: 0, email: 0 });
  const keyboardOpen = keyboardVisible || activeField !== null;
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

  const nameReady = nameValue.trim().length > 0;
  const emailFilled = draft.email.trim().length > 0;
  const emailReady = !emailFilled || isValidEmail(draft.email);
  const detailsReady = nameReady && emailReady;
  // Continue stays disabled until the form is valid, so the same messages appear once a field is left.
  const shownNameError = nameError ?? (nameTouched && !nameReady ? 'Enter your full name.' : null);
  const shownEmailError = emailError ?? (emailTouched && !emailReady ? 'Enter a valid email address.' : null);
  const showArt = !keyboardOpen && height >= (alreadyRegistered ? 700 : 900);
  const condensed = keyboardOpen || !showArt;
  // A notice that is still on screen while loading is the confirmation shown before the OTP step.
  const noticeIsInfo = (submitting && notice !== noticeAtSubmit) || notice === ALREADY_REGISTERED_LOGIN_MESSAGE;

  function revealField(field: FieldName) {
    if (Platform.OS === 'web') {
      return;
    }
    setTimeout(() => {
      const { sheet, form } = offsets.current;
      const target = Math.max(0, sheet + form + offsets.current[field] - 96);
      scrollRef.current?.scrollTo({ y: field === 'name' ? 0 : target, animated: true });
    }, 280);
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
          ref={(node) => {
            scrollRef.current = node;
          }}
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
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                  onPress={goBack}
                  hitSlop={6}
                  style={styles.back}>
                  <AppIcon name="back" color={colors.text} size={22} strokeWidth={2.2} />
                </PressScale>
                <View style={styles.logo}>
                  <BrandLogo height={condensed ? 32 : 38} radius={10} />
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

              {showArt ? <SetupArt ready={alreadyRegistered || detailsReady} compact={compact} /> : null}

              {alreadyRegistered || keyboardOpen ? null : (
                <Reveal index={1} offset={8}>
                  <SetupProgress
                    steps={[
                      { label: 'Number', done: mobileReady },
                      { label: 'Details', done: detailsReady },
                      { label: 'Address', done: Boolean(confirmed) },
                    ]}
                  />
                </Reveal>
              )}
            </View>

            <Animated.View
              entering={FadeInDown.duration(380)}
              onLayout={(event) => {
                offsets.current.sheet = event.nativeEvent.layout.y;
              }}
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
                  {alreadyRegistered ? 'Welcome back' : 'Create your account'}
                </Text>
                {keyboardOpen ? null : (
                  <Text maxFontSizeMultiplier={1.25} style={styles.subtitle}>
                    {alreadyRegistered
                      ? 'This number is already registered. Continue to the verification code.'
                      : 'Tell us who you are and where to deliver.'}
                  </Text>
                )}
              </Reveal>

              <View
                style={[styles.form, keyboardOpen && styles.formTight]}
                onLayout={(event) => {
                  offsets.current.form = event.nativeEvent.layout.y;
                }}>
                {alreadyRegistered && sameAccount ? (
                  <Reveal index={2} style={styles.summary}>
                    <SummaryRow icon="profile" label="Full name" value={registeredDisplayName(sameAccount)} />
                    <SummaryRow icon="phone" label="Mobile" value={registeredDisplayPhone(sameAccount)} divided />
                    {sameAccount.companyMobile ? (
                      <SummaryRow
                        icon="briefcase"
                        label="Company mobile"
                        divided
                        value={
                          isValidIndiaMobile(sameAccount.companyMobile)
                            ? `+91 ${formatIndiaMobileDisplay(sameAccount.companyMobile)}`
                            : sameAccount.companyMobile
                        }
                      />
                    ) : null}
                  </Reveal>
                ) : null}

                {alreadyRegistered && !sameAccount ? (
                  <Reveal index={2} style={styles.summary}>
                    <SummaryRow
                      icon="shield"
                      label="Account found"
                      value={mobileReady ? `+91 ${formatIndiaMobileDisplay(nationalNumber)}` : 'Registered number'}
                    />
                  </Reveal>
                ) : null}

                {alreadyRegistered ? null : (
                  <>
                    <View
                      onLayout={(event) => {
                        offsets.current.name = event.nativeEvent.layout.y;
                      }}>
                      <Reveal index={2}>
                        <FormField
                          label="Full name"
                          required
                          icon="profile"
                          error={shownNameError}
                          valid={nameReady}
                          busy={submitting}
                          onClear={() => {
                            setNameCleared(true);
                            draft.setFullName('');
                            setNameError(null);
                          }}
                          clearLabel="Clear full name"
                          onFocusChange={(next) => {
                            setActiveField((current) => (next ? 'name' : current === 'name' ? null : current));
                            setNameTouched(!next);
                            if (next) {
                              revealField('name');
                            }
                          }}
                          input={{
                            value: nameValue,
                            onChangeText: (next) => {
                              setNameCleared(next.length === 0);
                              draft.setFullName(next);
                              setNameError(null);
                              setNotice(null);
                            },
                            placeholder: 'Enter your full name',
                            autoCapitalize: 'words',
                            autoCorrect: false,
                            autoComplete: 'name',
                            textContentType: 'name',
                            returnKeyType: 'next',
                            submitBehavior: 'submit',
                            onSubmitEditing: () => emailRef.current?.focus(),
                            accessibilityLabel: 'Full name, required',
                          }}
                        />
                      </Reveal>
                    </View>

                    <View
                      onLayout={(event) => {
                        offsets.current.email = event.nativeEvent.layout.y;
                      }}>
                      <Reveal index={3}>
                        <FormField
                          label="Email"
                          optional
                          icon="mail"
                          error={shownEmailError}
                          valid={emailFilled && emailReady}
                          busy={submitting}
                          inputRef={emailRef}
                          onFocusChange={(next) => {
                            setActiveField((current) => (next ? 'email' : current === 'email' ? null : current));
                            setEmailTouched(!next);
                            if (next) {
                              revealField('email');
                            }
                          }}
                          input={{
                            value: draft.email,
                            onChangeText: (next) => {
                              draft.setEmail(next);
                              setEmailError(null);
                              setNotice(null);
                            },
                            placeholder: 'name@example.com',
                            keyboardType: 'email-address',
                            autoCapitalize: 'none',
                            autoCorrect: false,
                            autoComplete: 'email',
                            textContentType: 'emailAddress',
                            returnKeyType: 'done',
                            accessibilityLabel: 'Email address, optional',
                          }}
                        />
                      </Reveal>
                    </View>

                    <Reveal index={4} style={styles.field}>
                      <FieldLabel label="Delivery address" required />
                      <PressScale
                        accessibilityRole="button"
                        accessibilityLabel={
                          confirmed
                            ? `Change delivery address. ${formatDeliveryAddress(confirmed)}`
                            : 'Select delivery address'
                        }
                        accessibilityHint="Required"
                        pressedScale={0.98}
                        onPress={openLocationForDelivery}
                        style={[styles.address, confirmed ? styles.addressSet : styles.addressEmpty, submitting && styles.busy]}>
                        <View style={[styles.iconTile, confirmed ? styles.iconTileSet : styles.iconTileActive]}>
                          <AppIcon
                            name="mapPin"
                            color={confirmed ? SAVINGS_INK : colors.primaryInk}
                            size={18}
                            strokeWidth={2}
                          />
                        </View>
                        <View style={styles.addressCopy}>
                          <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={styles.addressTitle}>
                            {confirmed ? confirmed.label || 'Selected' : 'Select delivery address'}
                          </Text>
                          <Text numberOfLines={2} maxFontSizeMultiplier={1.25} style={styles.addressLine}>
                            {confirmed ? formatDeliveryAddress(confirmed) : 'Tap to choose on the map.'}
                          </Text>
                        </View>
                        {confirmed ? (
                          <View style={styles.change}>
                            <AppIcon name="pencil" color={colors.primaryInk} size={13} strokeWidth={2.2} />
                            <Text maxFontSizeMultiplier={1.2} style={styles.changeLabel}>
                              Change
                            </Text>
                          </View>
                        ) : (
                          <AppIcon name="chevron" color={colors.primaryInk} size={18} strokeWidth={2.2} />
                        )}
                      </PressScale>
                    </Reveal>
                  </>
                )}

                {notice ? (
                  <Reveal offset={-6} replayKey={notice} style={[styles.notice, noticeIsInfo && styles.noticeInfo]}>
                    <View style={styles.noticeIcon}>
                      <AppIcon
                        name="info"
                        color={noticeIsInfo ? colors.primaryInk : colors.danger}
                        size={16}
                        strokeWidth={2.2}
                      />
                    </View>
                    <Text
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      maxFontSizeMultiplier={1.2}
                      numberOfLines={4}
                      style={[styles.noticeText, noticeIsInfo && styles.noticeTextInfo]}>
                      {notice}
                    </Text>
                  </Reveal>
                ) : null}
              </View>

              <View style={condensed ? styles.spacerCondensed : styles.spacer} />

              <Reveal index={5} offset={12}>
                <ContinueButton
                  ready={canSubmit}
                  submitting={submitting}
                  onPress={() => {
                    setNoticeAtSubmit(notice);
                    void hapticSelection();
                    void completeProfile();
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

function FieldLabel({ label, required, optional }: { label: string; required?: boolean; optional?: boolean }) {
  return (
    <View style={styles.labelRow}>
      <Text maxFontSizeMultiplier={1.25} style={styles.label}>
        {label}
        {required ? <Text style={styles.required}> *</Text> : null}
      </Text>
      {optional ? (
        <Text maxFontSizeMultiplier={1.2} style={styles.optional}>
          Optional
        </Text>
      ) : null}
    </View>
  );
}

function FormField({
  label,
  required,
  optional,
  icon,
  error,
  valid,
  busy,
  input,
  inputRef,
  onClear,
  clearLabel,
  onFocusChange,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  icon: AppIconName;
  error: string | null;
  valid: boolean;
  busy: boolean;
  input: TextInputProps;
  inputRef?: { current: InputHandle | null };
  onClear?: () => void;
  clearLabel?: string;
  onFocusChange: (focused: boolean) => void;
}) {
  const localRef = useRef<InputHandle | null>(null);
  const [focused, setFocused] = useState(false);
  const invalid = Boolean(error);
  const showCheck = valid && !invalid;
  const showClear = Boolean(onClear) && (input.value ?? '').length > 0;
  const reduced = useReducedMotion();
  const focus = useSharedValue(0);
  const bad = useSharedValue(invalid ? 1 : 0);
  const good = useSharedValue(showCheck ? 1 : 0);
  const shake = useSharedValue(0);

  useEffect(() => {
    const to = (target: number) =>
      reduced ? target : withTiming(target, { duration: motion.enter, easing: easeOut });
    focus.set(to(focused ? 1 : 0));
    bad.set(to(invalid ? 1 : 0));
    good.set(showCheck && !reduced ? withSpring(1, springs.pop) : to(showCheck ? 1 : 0));
  }, [bad, focus, focused, good, invalid, reduced, showCheck]);

  useEffect(() => {
    if (!invalid || reduced) {
      return;
    }
    const step = (x: number) => withTiming(x, { duration: 55 });
    shake.set(withSequence(step(-8), step(7), step(-5), step(3), step(0)));
  }, [invalid, reduced, shake]);

  const fieldStyle = useAnimatedStyle(() => {
    const b = bad.get();
    return {
      borderColor:
        b > 0
          ? interpolateColor(b, [0, 1], [colors.borderWarm, colors.danger])
          : interpolateColor(focus.get(), [0, 1], [colors.borderWarm, colors.primaryInk]),
      backgroundColor: interpolateColor(b, [0, 1], [colors.white, colors.dangerSoft]),
    };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: Math.max(focus.get(), bad.get()),
    backgroundColor: interpolateColor(bad.get(), [0, 1], [colors.softYellow, '#FEE2E2']),
  }));
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));
  const checkStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, good.get())),
    transform: [{ scale: 0.4 + good.get() * 0.6 }],
  }));

  function setFocus(next: boolean) {
    setFocused(next);
    onFocusChange(next);
  }

  return (
    <View style={styles.field}>
      <FieldLabel label={label} required={required} optional={optional} />
      <Animated.View style={[shakeStyle, busy && styles.busy]}>
        <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
        <Animated.View style={[styles.inputRow, fieldStyle]}>
          <Pressable
            accessible={false}
            onPress={() => localRef.current?.focus()}
            style={[styles.iconTile, focused && styles.iconTileActive, invalid && styles.iconTileInvalid]}>
            <AppIcon
              name={icon}
              color={invalid ? colors.danger : focused || valid ? colors.primaryInk : colors.textSecondary}
              size={18}
              strokeWidth={2}
            />
          </Pressable>
          <TextInput
            {...input}
            ref={(node) => {
              localRef.current = node;
              if (inputRef) {
                inputRef.current = node;
              }
            }}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            placeholderTextColor="#94A3B8"
            maxFontSizeMultiplier={1.25}
            style={[styles.input, (input.value ?? '').length > 0 && styles.inputFilled]}
            cursorColor={colors.primaryInk}
            selectionColor={colors.primaryDark}
          />
          {showCheck ? (
            <View style={[styles.trailing, showClear && styles.trailingPaired]}>
              <Animated.View style={[styles.check, checkStyle]}>
                <AppIcon name="check" color={colors.white} size={13} strokeWidth={3} />
              </Animated.View>
            </View>
          ) : null}
          {showClear ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={clearLabel}
              onPress={onClear}
              hitSlop={6}
              style={styles.trailing}>
              <View style={styles.clear}>
                <AppIcon name="close" color={colors.textSecondary} size={13} strokeWidth={2.4} />
              </View>
            </Pressable>
          ) : null}
        </Animated.View>
      </Animated.View>
      {error ? (
        <Reveal offset={-4} replayKey={error} style={styles.helper}>
          <AppIcon name="info" color={colors.danger} size={14} strokeWidth={2.2} />
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        </Reveal>
      ) : null}
    </View>
  );
}

function SummaryRow({
  icon,
  label,
  value,
  divided,
}: {
  icon: AppIconName;
  label: string;
  value: string;
  divided?: boolean;
}) {
  return (
    <View style={[styles.summaryRow, divided && styles.summaryDivided]} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={[styles.iconTile, styles.iconTileActive]}>
        <AppIcon name={icon} color={colors.primaryInk} size={18} strokeWidth={2} />
      </View>
      <View style={styles.addressCopy}>
        <Text maxFontSizeMultiplier={1.25} style={styles.addressLine}>
          {label}
        </Text>
        <Text maxFontSizeMultiplier={1.25} style={styles.summaryValue}>
          {value}
        </Text>
      </View>
    </View>
  );
}

/** Read-only progress through the registration steps. */
function SetupProgress({ steps }: { steps: { label: string; done: boolean }[] }) {
  const current = steps.findIndex((step) => !step.done);
  const completed = steps.filter((step) => step.done).length;

  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${completed} of ${steps.length} steps complete`}>
      {steps.map((step, index) => (
        <Fragment key={step.label}>
          {index > 0 ? <ProgressLink filled={steps[index - 1].done && step.done} delay={index * 120} /> : null}
          <ProgressStep index={index} label={step.label} done={step.done} active={index === current} />
        </Fragment>
      ))}
    </View>
  );
}

function ProgressLink({ filled, delay }: { filled: boolean; delay: number }) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(0);

  useEffect(() => {
    const target = filled ? 1 : 0;
    fill.set(reduced ? target : withDelay(delay, withTiming(target, { duration: 360, easing: easeOut })));
  }, [delay, fill, filled, reduced]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.get() * 100}%` }));

  return (
    <View style={styles.link}>
      <Animated.View style={[styles.linkFill, fillStyle]} />
    </View>
  );
}

function ProgressStep({ index, label, done, active }: { index: number; label: string; done: boolean; active: boolean }) {
  const reduced = useReducedMotion();
  const pop = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      pop.set(1);
      return;
    }
    pop.set(0.5);
    pop.set(withDelay(done ? 160 : index * 80, withSpring(1, springs.pop)));
  }, [done, index, pop, reduced]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));

  return (
    <View style={styles.step}>
      <Animated.View style={[styles.node, active && styles.nodeActive, done && styles.nodeDone, popStyle]}>
        {done ? (
          <AppIcon name="check" color={colors.white} size={12} strokeWidth={3} />
        ) : (
          <Text maxFontSizeMultiplier={1.1} style={[styles.nodeText, active && styles.nodeTextActive]}>
            {index + 1}
          </Text>
        )}
      </Animated.View>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.stepLabel, (active || done) && styles.stepLabelOn]}>
        {label}
      </Text>
    </View>
  );
}

/** Same artwork as the login screen, shown when there is room for it. */
function SetupArt({ ready, compact }: { ready: boolean; compact: boolean }) {
  const reduced = useReducedMotion();
  const enter = useSharedValue(reduced ? 1 : 0);
  const spread = useSharedValue(ready ? 1 : 0);
  const pulse = usePulse(ready, ready);
  const reach = compact ? 92 : 108;

  useEffect(() => {
    enter.set(reduced ? 1 : withDelay(80, withSpring(1, springs.glide)));
  }, [enter, reduced]);

  useEffect(() => {
    const target = ready ? 1 : 0;
    spread.set(reduced ? target : withSpring(target, springs.pop));
  }, [ready, reduced, spread]);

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
        <Image source={produce} style={styles.artSideImage} contentFit="cover" accessible={false} />
      </Animated.View>
      <Animated.View style={[styles.artSide, rightStyle]}>
        <Image source={carrots} style={styles.artSideImage} contentFit="cover" accessible={false} />
      </Animated.View>
      <Animated.View style={[styles.artMain, mainStyle]}>
        <Image source={hero} style={styles.artMainImage} contentFit="cover" accessible={false} />
      </Animated.View>
    </View>
  );
}

function ContinueButton({ ready, submitting, onPress }: { ready: boolean; submitting: boolean; onPress: () => void }) {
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
      accessibilityLabel={'Continue'}
      accessibilityState={{ disabled: !ready || submitting, busy: submitting }}
      disabled={!ready || submitting}
      pressedScale={0.98}
      onPress={onPress}
      style={styles.continue}>
      <Animated.View pointerEvents="none" style={[styles.continueFill, fillStyle]} />
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.25}
        style={[styles.continueLabel, ready && styles.continueLabelReady]}>
        {submitting ? 'Please wait…' : 'Continue'}
      </Text>
      <View style={[styles.continueIcon, ready && styles.continueIconReady]}>
        {submitting ? (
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
    gap: space.lg,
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
    minHeight: 20,
  },
  spacerCondensed: {
    flexGrow: 1,
    marginVertical: -7,
    minHeight: 14,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: 9,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  node: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.primaryDark,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeActive: {
    borderColor: colors.ink,
    backgroundColor: colors.ink,
  },
  nodeDone: {
    borderColor: colors.success,
    backgroundColor: colors.success,
  },
  nodeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.primaryInk,
  },
  nodeTextActive: {
    color: colors.primary,
  },
  stepLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  stepLabelOn: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  link: {
    flex: 1,
    minWidth: 8,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: 'rgba(120, 83, 10, 0.16)',
  },
  linkFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.success,
  },
  formTight: {
    gap: space.md,
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  required: {
    fontFamily: fonts.bold,
    color: colors.danger,
  },
  optional: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  busy: {
    opacity: 0.7,
  },
  ring: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    left: -4,
    right: -4,
    borderRadius: radii.md + 4,
  },
  inputRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radii.sm - 1,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileActive: {
    backgroundColor: colors.softYellow,
  },
  iconTileSet: {
    backgroundColor: colors.successSoft,
  },
  iconTileInvalid: {
    backgroundColor: '#FEE2E2',
  },
  input: {
    flex: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.text,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null),
  },
  inputFilled: {
    fontFamily: fonts.semibold,
  },
  trailing: {
    width: 32,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trailingPaired: {
    width: 26,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clear: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  error: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 17,
    color: colors.danger,
  },
  address: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 8,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  addressEmpty: {
    borderStyle: 'dashed',
    borderColor: colors.primaryDark,
    backgroundColor: colors.cream,
  },
  addressSet: {
    borderColor: colors.borderWarm,
    backgroundColor: colors.white,
  },
  addressCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  addressTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  addressLine: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  change: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.softYellow,
  },
  changeLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 16,
    color: colors.primaryInk,
  },
  summary: {
    paddingHorizontal: space.md,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  summaryDivided: {
    borderTopWidth: 1,
    borderTopColor: colors.borderWarm,
  },
  summaryValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  noticeInfo: {
    borderColor: colors.borderWarm,
    backgroundColor: colors.cream,
  },
  noticeTextInfo: {
    color: colors.primaryInk,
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
});
