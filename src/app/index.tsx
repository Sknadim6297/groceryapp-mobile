import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { BrandLogo } from '@/components/ui/BrandLogo';
import { colors } from '@/constants/theme';
import { useAuthFlow } from '@/context/AuthFlowContext';
import { useAuthSession } from '@/context/AuthSessionContext';
import { canUseDevelopmentHome, isDevOtpEnabled } from '@/services/devOtp';
import { shouldSkipPostRegistrationOtp } from '@/services/mobileVerification';
import { resolveIncomingAppHref } from '@/utils/incomingAppLink';

export default function SplashScreen() {
  const { hydrated, session, devSession } = useAuthSession();
  const { nationalNumber, mobileVerification } = useAuthFlow();
  const [opacity] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(0.84));
  const [shift] = useState(() => new Animated.Value(14));
  const routed = useRef(false);

  useEffect(() => {
    const motion = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(shift, { toValue: 0, duration: 780, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    motion.start();
    if (!hydrated) {
      return () => {
        motion.stop();
      };
    }
    void (async () => {
      if (routed.current) {
        return;
      }
      // Preserve cold-start deep links (groceryapp://, mayapurbazaar://, trusted hosts).
      try {
        const initialUrl = await Linking.getInitialURL();
        const deepHref = resolveIncomingAppHref(initialUrl);
        if (deepHref) {
          routed.current = true;
          router.replace(deepHref);
          return;
        }
      } catch {
        // Fall through to default auth routing.
      }

      routed.current = true;
      if (session || canUseDevelopmentHome(devSession)) {
        router.replace('/home');
        return;
      }
      // OTP-first mid-onboarding: verified unregistered mobile resumes Personal Information.
      if (
        (isDevOtpEnabled() && devSession?.destination === 'complete-profile') ||
        (mobileVerification?.standing === 'unregistered' &&
          shouldSkipPostRegistrationOtp(mobileVerification, nationalNumber || mobileVerification.mobile))
      ) {
        router.replace('/complete-profile');
        return;
      }
      router.replace('/intro');
    })();
    return () => {
      motion.stop();
    };
  }, [devSession, hydrated, mobileVerification, nationalNumber, opacity, scale, session, shift]);

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <Animated.View style={{ opacity, transform: [{ scale }, { translateY: shift }] }}>
        <BrandLogo height={120} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
