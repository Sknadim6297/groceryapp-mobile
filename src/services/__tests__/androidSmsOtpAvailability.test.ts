// @ts-nocheck — Node test runner types are not part of the Expo app tsconfig.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isExpoGoFromConstants,
  shouldLoadAndroidSmsOtpNative,
} from '../androidSmsOtpAvailability';
import { screenAfterCustomerCall, type CustomerApiResult } from '../../types/customerApi';

describe('android SMS OTP native availability', () => {
  it('detects Expo Go from appOwnership and storeClient', () => {
    assert.equal(isExpoGoFromConstants({ appOwnership: 'expo' }), true);
    assert.equal(isExpoGoFromConstants({ executionEnvironment: 'storeClient' }), true);
    assert.equal(isExpoGoFromConstants({ appOwnership: 'standalone' }), false);
    assert.equal(isExpoGoFromConstants({ executionEnvironment: 'standalone' }), false);
  });

  it('never loads native module in Expo Go, iOS, or web', () => {
    assert.equal(
      shouldLoadAndroidSmsOtpNative({
        platform: 'android',
        isExpoGo: true,
        nativeModulePresent: true,
      }),
      false,
    );
    assert.equal(
      shouldLoadAndroidSmsOtpNative({
        platform: 'ios',
        isExpoGo: false,
        nativeModulePresent: true,
      }),
      false,
    );
    assert.equal(
      shouldLoadAndroidSmsOtpNative({
        platform: 'web',
        isExpoGo: false,
        nativeModulePresent: true,
      }),
      false,
    );
  });

  it('loads only on Android when the Turbo Module is present outside Expo Go', () => {
    assert.equal(
      shouldLoadAndroidSmsOtpNative({
        platform: 'android',
        isExpoGo: false,
        nativeModulePresent: true,
      }),
      true,
    );
    assert.equal(
      shouldLoadAndroidSmsOtpNative({
        platform: 'android',
        isExpoGo: false,
        nativeModulePresent: false,
      }),
      false,
    );
  });
});

describe('OTP authentication screen routing', () => {
  const otpSent: CustomerApiResult = {
    tone: 'success',
    message: 'OTP sent successfully.',
    confirmed: true,
    next: 'otp',
  };

  const unregistered: CustomerApiResult = {
    tone: 'info',
    message: 'Customer not registered.',
    confirmed: false,
    next: 'register',
  };

  const verified: CustomerApiResult = {
    tone: 'success',
    message: 'OTP verified.',
    confirmed: true,
    next: 'home',
    localLogin: 'temporary-ui',
    temporaryLogin: {
      basis: 'temporary-ui',
      mobile: '0000000000',
      customerId: 'test-customer',
      name: 'Test Customer',
    },
  };

  it('routes successful send-otp to the OTP screen', () => {
    assert.equal(screenAfterCustomerCall(otpSent, 'send'), 'otp');
  });

  it('routes unregistered send-otp to complete-profile without blocking manual OTP later', () => {
    assert.equal(screenAfterCustomerCall(unregistered, 'send'), 'complete-profile');
  });

  it('routes verified OTP to home via temporary UI login', () => {
    assert.equal(screenAfterCustomerCall(verified, 'verify'), 'home');
  });

  it('stays on OTP when verify fails', () => {
    const failed: CustomerApiResult = {
      tone: 'error',
      message: 'Invalid OTP.',
      confirmed: false,
      next: 'stay',
    };
    assert.equal(screenAfterCustomerCall(failed, 'verify'), 'stay');
  });
});
