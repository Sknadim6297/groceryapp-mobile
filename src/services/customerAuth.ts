import { CUSTOMER_API } from '@/constants/api';
import { PRODUCTS_COMPANY } from '@/constants/liveData';
import { postJson } from '@/services/api/http';
import { clearAuthSession, saveAuthSession } from '@/services/authSession';
import {
  hasSuccessStatus,
  interpretCustomerResponse,
  readCustomerResponseMobile,
  readRegisteredCustomer,
  safeServerMessage,
  sessionFieldNames,
} from '@/services/api/interpretCustomerResponse';
import { isDevOtpEnabled } from '@/services/devOtp';
import {
  clearLocalTestingOtp,
  readLocalTestingOtpFromBody,
  rememberLocalTestingOtp,
} from '@/services/localTestingOtp';
import { nationalMobile } from '@/services/rememberedCustomer';
import { applyTemporaryUiLogin } from '@/services/temporaryUiLogin';
import type {
  CustomerApiResult,
  CustomerRegistrationRequest,
  CustomerUpdateRequest,
} from '@/types/customerApi';
import type { DeliveryLocation } from '@/types/location';
import { OTP_LENGTH } from '@/types/auth';
import { addressFieldsFromDeliveryLocation } from '@/utils/customerAddressPayload';
import { isValidEmail, parseIsoDate } from '@/utils/profileValidation';
import { isValidIndiaMobile } from '@/utils/phoneValidation';

const INVALID_MOBILE: CustomerApiResult = {
  tone: 'error',
  message: 'Enter a valid 10-digit mobile number.',
  confirmed: false,
  next: 'stay',
};

/** Hard stop: never hit live OTP endpoints while Development OTP mode is on. */
const DEV_OTP_NETWORK_BLOCKED: CustomerApiResult = {
  tone: 'error',
  message: 'Live OTP APIs are blocked while Development OTP mode is on.',
  confirmed: false,
  next: 'stay',
};

const DEV_REGISTER_NETWORK_BLOCKED: CustomerApiResult = {
  tone: 'error',
  message: 'Live registration is blocked while Development OTP mode is on. Demo onboarding only.',
  confirmed: false,
  next: 'stay',
};

function withServerMessage(status: number, body: unknown, fallback: string): CustomerApiResult {
  const result = interpretCustomerResponse(status, body, fallback);
  const exact = safeServerMessage(body);
  if (exact && !result.message.includes(exact)) {
    return { ...result, message: exact };
  }
  return result;
}

function responseRecord(body: unknown): Record<string, unknown> | null {
  const value = Array.isArray(body) ? body[0] : body;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function responseText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

async function saveVerifiedCustomerCredential(body: unknown, mobile: string): Promise<boolean> {
  const record = responseRecord(body);
  if (!record) return false;
  const accessToken = responseText(
    record.accessToken ?? record.AccessToken ?? record.token ?? record.Token ?? record.jwt ?? record.Jwt,
  );
  if (!accessToken) return false;
  const refreshToken = responseText(record.refreshToken ?? record.RefreshToken);
  const expiresInValue = Number(record.expiresInSeconds ?? record.ExpiresInSeconds);
  const expiresInSeconds = Number.isFinite(expiresInValue) && expiresInValue > 0
    ? expiresInValue
    : 900;
  return saveAuthSession({
    mobile,
    field: 'accessToken',
    value: accessToken,
    refreshToken: refreshToken || undefined,
    expiresAtMs: Date.now() + expiresInSeconds * 1000,
  });
}

function noteSession(path: string, body: unknown) {
  if (typeof __DEV__ === 'undefined' || __DEV__ !== true) {
    return;
  }
  const names = sessionFieldNames(body);
  console.info('[customer-api]', path, names.length === 0 ? 'no session credential' : `session credential fields: ${names.join(', ')}`);
}

export async function sendCustomerOtp(mobile: string): Promise<CustomerApiResult> {
  if (isDevOtpEnabled()) {
    return DEV_OTP_NETWORK_BLOCKED;
  }
  const normalized = nationalMobile(mobile);
  if (!normalized) {
    return INVALID_MOBILE;
  }
  const response = await postJson(CUSTOMER_API.sendOtp, { Mobile: normalized });
  noteSession(CUSTOMER_API.sendOtp, response.body);
  const localCode = readLocalTestingOtpFromBody(response.body);
  if (localCode) {
    rememberLocalTestingOtp(normalized, localCode);
  } else {
    clearLocalTestingOtp(normalized);
  }
  return withServerMessage(response.status, response.body, 'The server did not accept the OTP request.');
}

export async function logoutCustomerSession(): Promise<boolean> {
  try {
    const response = await postJson('/api/values/customer/logout', {});
    await clearAuthSession();
    return response.status >= 200 && response.status < 300;
  } catch {
    await clearAuthSession();
    return false;
  }
}

export async function resendCustomerOtp(mobile: string): Promise<CustomerApiResult> {
  if (isDevOtpEnabled()) {
    return DEV_OTP_NETWORK_BLOCKED;
  }
  const normalized = nationalMobile(mobile);
  if (!normalized) {
    return INVALID_MOBILE;
  }
  const response = await postJson(CUSTOMER_API.resendOtp, { Mobile: normalized });
  noteSession(CUSTOMER_API.resendOtp, response.body);
  const localCode = readLocalTestingOtpFromBody(response.body);
  if (localCode) {
    rememberLocalTestingOtp(normalized, localCode);
  }
  return withServerMessage(response.status, response.body, 'The server did not resend a code.');
}

export async function verifyCustomerOtp(mobile: string, otp: string): Promise<CustomerApiResult> {
  if (isDevOtpEnabled()) {
    return DEV_OTP_NETWORK_BLOCKED;
  }
  const normalized = nationalMobile(mobile);
  if (!normalized) {
    return INVALID_MOBILE;
  }
  if (otp.length !== OTP_LENGTH || !/^\d+$/.test(otp)) {
    return { tone: 'error', message: 'Enter the 6-digit code.', confirmed: false, next: 'stay' };
  }
  const response = await postJson(
    CUSTOMER_API.verifyOtp,
    { Mobile: normalized, OTP: otp },
    { suppressDevLog: true },
  );
  noteSession(CUSTOMER_API.verifyOtp, response.body);
  const result = withServerMessage(response.status, response.body, 'The server did not confirm this code.');
  if (response.status < 200 || response.status >= 300) {
    return { tone: 'error', message: 'Could not verify the code. Please try again.', confirmed: false, next: 'stay' };
  }
  const returnedMobile = readCustomerResponseMobile(response.body);
  if (returnedMobile !== null && nationalMobile(returnedMobile) !== normalized) {
    return { tone: 'error', message: 'Could not verify this mobile number. Please request a new code.', confirmed: false, next: 'stay' };
  }
  const loginResult = applyTemporaryUiLogin(result, response.body, normalized);
  if (loginResult.confirmed) {
    clearLocalTestingOtp(normalized);
  }
  if (loginResult.confirmed && loginResult.next === 'home') {
    try {
      if (!(await saveVerifiedCustomerCredential(response.body, normalized))) {
        return {
          ...loginResult,
          tone: 'error',
          message: 'The verified sign-in session could not be saved securely. Please try again.',
          confirmed: false,
          next: 'stay',
        };
      }
    } catch {
      return {
        ...loginResult,
        tone: 'error',
        message: 'The verified sign-in session could not be saved securely. Please try again.',
        confirmed: false,
        next: 'stay',
      };
    }
  }
  return loginResult;
}

export function buildCustomerRegistration(input: {
  mobile: string;
  name: string;
  email: string;
  dateOfBirth: string | null;
  location: DeliveryLocation | null;
  /** Server verification token from OTP-first verify-otp. Omitted when absent. */
  mobileVerificationToken?: string;
}): { ok: true; body: CustomerRegistrationRequest } | { ok: false; message: string } {
  const name = input.name.trim();
  const email = input.email.trim();
  if (!isValidIndiaMobile(input.mobile)) {
    return { ok: false, message: 'Enter a valid 10-digit mobile number.' };
  }
  if (name.length === 0) {
    return { ok: false, message: 'Enter your full name.' };
  }
  if (email.length > 0 && !isValidEmail(email)) {
    return { ok: false, message: 'Enter a valid email address.' };
  }

  const addressFields = addressFieldsFromDeliveryLocation(input.location);
  if (!addressFields) {
    return { ok: false, message: 'Select a delivery address before registering.' };
  }

  const body: CustomerRegistrationRequest = {
    Mobile: input.mobile,
    Name: name,
    Email: email,
    ...addressFields,
  };

  if (PRODUCTS_COMPANY) {
    body.CompanyMobile = PRODUCTS_COMPANY;
  }
  if (input.dateOfBirth && parseIsoDate(input.dateOfBirth)) {
    body.DOB = input.dateOfBirth;
  }
  const token = input.mobileVerificationToken?.trim();
  if (token) {
    body.MobileVerificationToken = token;
  }

  return { ok: true, body };
}

export function buildCustomerUpdate(input: {
  mobile: string;
  name?: string;
  email?: string;
  dateOfBirth?: string | null;
  /** Fills Address/Country/State/City/Pincode from the chosen delivery location. */
  location?: DeliveryLocation | null;
}): { ok: true; body: CustomerUpdateRequest } | { ok: false; message: string } {
  if (!isValidIndiaMobile(input.mobile)) {
    return { ok: false, message: 'Enter a valid 10-digit mobile number.' };
  }

  const body: CustomerUpdateRequest = { Mobile: input.mobile };
  const name = input.name?.trim();
  if (name) {
    body.Name = name;
  }
  if (input.email !== undefined) {
    const email = input.email.trim();
    if (email.length > 0 && !isValidEmail(email)) {
      return { ok: false, message: 'Enter a valid email address.' };
    }
    if (email.length > 0) {
      body.Email = email;
    }
  }
  if (input.dateOfBirth && parseIsoDate(input.dateOfBirth)) {
    body.DOB = input.dateOfBirth;
  }

  const addressFields = addressFieldsFromDeliveryLocation(input.location ?? null);
  if (addressFields) {
    Object.assign(body, addressFields);
  }

  const hasExtra = Boolean(body.Name || body.Email || body.DOB || body.Address);
  if (!hasExtra) {
    return { ok: false, message: 'Nothing to update.' };
  }

  return { ok: true, body };
}

export async function registerCustomer(body: CustomerRegistrationRequest): Promise<CustomerApiResult> {
  if (isDevOtpEnabled()) {
    return DEV_REGISTER_NETWORK_BLOCKED;
  }
  const response = await postJson(CUSTOMER_API.register, body, { suppressDevLog: true });
  const returnedMobile = readCustomerResponseMobile(response.body);
  if (returnedMobile !== null && nationalMobile(returnedMobile) !== body.Mobile) {
    return { tone: 'error', message: 'Could not confirm registration for this mobile number.', confirmed: false, next: 'stay' };
  }
  return interpretCustomerResponse(response.status, response.body, 'The server did not confirm registration.');
}

export async function updateCustomer(body: CustomerUpdateRequest): Promise<CustomerApiResult> {
  if (isDevOtpEnabled()) {
    return {
      tone: 'info',
      message: 'Live profile update is blocked while Development OTP mode is on.',
      confirmed: false,
      next: 'stay',
    };
  }
  const response = await postJson(CUSTOMER_API.update, body);
  const interpreted = interpretCustomerResponse(
    response.status,
    response.body,
    'The server did not confirm the profile update.',
  );
  if (
    response.status >= 200 &&
    response.status < 300 &&
    interpreted.tone !== 'error' &&
    hasSuccessStatus(response.body)
  ) {
    return {
      tone: 'success',
      message: safeServerMessage(response.body) ?? 'Profile updated.',
      confirmed: true,
      next: 'stay',
      customer: readRegisteredCustomer(response.body) ?? interpreted.customer,
    };
  }
  return interpreted;
}
