import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { useAuthFlow } from '@/context/AuthFlowContext';
import { activateDeviceSessionStore, clearAuthSession as clearStoredCredential } from '@/services/authSession';
import { logoutCustomerSession } from '@/services/customerAuth';
import {
  activateDeviceDevSessionStore,
  clearDevTestSession,
  isDevOtpEnabled,
  loadDevTestSession,
  readDevTestSession,
  saveDevTestSession,
  type DevTestSession,
} from '@/services/devOtp';
import {
  activateDeviceMobileVerificationStore,
  clearMobileOtpVerification,
  loadMobileOtpVerification,
} from '@/services/mobileVerificationStore';
import {
  activateDeviceTemporaryLoginStore,
  canEnterTemporaryUi,
  clearLegacyTemporaryUiLogin,
  clearTemporaryUiLogin,
  loadTemporaryUiLogin,
  saveTemporaryUiLogin,
} from '@/services/temporaryUiLogin';
import type { TemporaryUiLogin } from '@/types/customerApi';

type AuthSessionContextValue = {
  hydrated: boolean;
  /**
   * Device-only identity after verified OTP and any required registration.
   * Never use it as an API credential.
   */
  session: TemporaryUiLogin | null;
  /** Development-only UI login. Never a real customer session. */
  devSession: DevTestSession | null;
  signIn: (login: TemporaryUiLogin, isCurrent?: () => boolean) => Promise<boolean>;
  /** Updates the temporary UI login display name on this device only. */
  updateSessionName: (name: string) => Promise<boolean>;
  keepDevelopmentLogin: () => Promise<boolean>;
  clearAuthSession: () => Promise<boolean>;
};

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const { commitAuthFlow } = useAuthFlow();
  const [hydrated, setHydrated] = useState(false);
  const [session, setSession] = useState<TemporaryUiLogin | null>(null);
  const [devSession, setDevSession] = useState<DevTestSession | null>(null);
  const activeLogin = useRef<TemporaryUiLogin | null>(null);
  const sessionStorageReady = useRef(Platform.OS === 'web');
  const sessionRevision = useRef(0);
  const pendingStorage = useRef<Promise<unknown>>(Promise.resolve());

  const runStorage = useCallback((operation: () => Promise<boolean>) => {
    const next = pendingStorage.current.then(operation).catch(() => false);
    pendingStorage.current = next;
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const revision = sessionRevision.current;
    async function restore() {
      if (Platform.OS === 'web') {
        try {
          await activateDeviceTemporaryLoginStore();
          sessionStorageReady.current = true;
          await activateDeviceSessionStore();
        } catch {
          sessionStorageReady.current = true;
        }
      } else {
        await activateDeviceTemporaryLoginStore();
        sessionStorageReady.current = true;
        await activateDeviceSessionStore();
        await activateDeviceDevSessionStore();
        await activateDeviceMobileVerificationStore();
        void clearLegacyTemporaryUiLogin().catch(() => {});
      }
      const restored = await loadTemporaryUiLogin().catch(() => null);
      // Dev OTP off → wipe any leftover development-test session (do not treat as live login).
      const development = isDevOtpEnabled() ? await loadDevTestSession().catch(() => null) : null;
      if (!isDevOtpEnabled()) {
        await clearDevTestSession().catch(() => {});
      }
      let verification = await loadMobileOtpVerification().catch(() => null);
      if (verification?.source === 'development-test' && !isDevOtpEnabled()) {
        await clearMobileOtpVerification().catch(() => {});
        verification = null;
      }
      if (!cancelled && revision === sessionRevision.current) {
        const login = !isDevOtpEnabled() && canEnterTemporaryUi(restored) ? restored : null;
        activeLogin.current = login;
        setSession(login);
        setDevSession(development);
        if (development && isDevOtpEnabled()) {
          commitAuthFlow({
            nationalNumber: development.mobile,
            standing: development.destination === 'home' ? 'registered' : 'unregistered',
            otpDispatched: true,
            mobileVerification:
              verification && verification.mobile === development.mobile
                ? verification
                : development.destination === 'complete-profile'
                  ? {
                      mobile: development.mobile,
                      standing: 'unregistered',
                      source: 'development-test',
                      credential: null,
                    }
                  : null,
          });
        } else if (login) {
          commitAuthFlow({
            nationalNumber: login.mobile,
            standing: 'registered',
            otpDispatched: true,
            mobileVerification: null,
          });
        } else if (verification && verification.source !== 'development-test') {
          commitAuthFlow({
            nationalNumber: verification.mobile,
            standing: verification.standing,
            otpDispatched: true,
            mobileVerification: verification,
          });
        }
        setHydrated(true);
      }
    }
    void restore().catch(() => {
      if (!cancelled) setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [commitAuthFlow]);

  const signIn = useCallback((next: TemporaryUiLogin, isCurrent: () => boolean = () => true) => {
    const revision = sessionRevision.current;
    return runStorage(async () => {
      const current = activeLogin.current;
      if (
        !sessionStorageReady.current ||
        revision !== sessionRevision.current ||
        !isCurrent() ||
        (current && (
          current.mobile !== next.mobile ||
          (current.customerId && next.customerId && current.customerId !== next.customerId)
        ))
      ) return false;
      await clearMobileOtpVerification();
      if (revision !== sessionRevision.current || !isCurrent()) return false;
      if (!(await saveTemporaryUiLogin(next))) return false;
      if (revision !== sessionRevision.current) return false;
      if (!isCurrent()) {
        if (current) await saveTemporaryUiLogin(current);
        else await clearTemporaryUiLogin();
        return false;
      }
      activeLogin.current = next;
      setSession(next);
      return true;
    });
  }, [runStorage]);

  const updateSessionName = useCallback((name: string) => runStorage(async () => {
    const current = session;
    if (!current || current !== activeLogin.current || !canEnterTemporaryUi(current)) {
      return false;
    }
    const next: TemporaryUiLogin = {
      basis: 'temporary-ui',
      mobile: current.mobile,
      customerId: current.customerId,
      name: name.trim(),
    };
    const saved = await saveTemporaryUiLogin(next);
    if (!saved) {
      return false;
    }
    if (activeLogin.current !== current) {
      return false;
    }
    activeLogin.current = next;
    setSession(next);
    return true;
  }), [runStorage, session]);

  const keepDevelopmentLogin = useCallback(() => {
    const revision = sessionRevision.current;
    return runStorage(async () => {
      if (revision !== sessionRevision.current || !isDevOtpEnabled()) return false;
      const current = readDevTestSession();
      if (!current || !(await saveDevTestSession(current))) return false;
      const restored = await loadDevTestSession();
      if (!restored || revision !== sessionRevision.current) return false;
      commitAuthFlow({
        nationalNumber: restored.mobile,
        standing: restored.destination === 'home' ? 'registered' : 'unregistered',
        otpDispatched: true,
      });
      setDevSession(restored);
      return true;
    });
  }, [commitAuthFlow, runStorage]);

  const clear = useCallback(() => {
    sessionRevision.current += 1;
    activeLogin.current = null;
    setSession(null);
    setDevSession(null);
    commitAuthFlow({ nationalNumber: '', standing: 'unknown', otpDispatched: false, mobileVerification: null });
    return runStorage(async () => {
      const results = await Promise.allSettled([
        logoutCustomerSession(),
        clearTemporaryUiLogin(),
        clearStoredCredential(),
        clearDevTestSession(),
        clearMobileOtpVerification(),
      ]);
      return results.every((result) => result.status === 'fulfilled');
    });
  }, [commitAuthFlow, runStorage]);

  const value = useMemo(
    () => ({
      hydrated,
      session,
      devSession,
      signIn,
      updateSessionName,
      keepDevelopmentLogin,
      clearAuthSession: clear,
    }),
    [clear, devSession, hydrated, keepDevelopmentLogin, session, signIn, updateSessionName],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionContextValue {
  const value = useContext(AuthSessionContext);
  if (!value) {
    throw new Error('useAuthSession must be used within AuthSessionProvider');
  }
  return value;
}
