import { create, isAxiosError } from 'axios';

import { API_BASE_URL, LIVE_API_BASE_URL } from '@/constants/api';
import {
  activateDeviceSessionStore,
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from '@/services/authSession';

let customerRefreshPromise: Promise<string | null> | null = null;

async function refreshCustomerAccessToken(): Promise<string | null> {
  if (customerRefreshPromise) return customerRefreshPromise;
  customerRefreshPromise = (async () => {
    const session = await loadAuthSessionForRequest(false);
    if (!session?.refreshToken) return null;
    try {
      const response = await requestJson(
        'post',
        '/api/values/customer/refresh',
        { refreshToken: session.refreshToken },
        undefined,
        { skipRefreshRetry: true, skipSessionAuth: true, suppressDevLog: true },
      );
      if (response.status < 200 || response.status >= 300) return null;
      const record = Array.isArray(response.body) ? response.body[0] : response.body;
      if (!record || typeof record !== 'object') return null;
      const value = record as Record<string, unknown>;
      const accessToken = typeof value.accessToken === 'string' ? value.accessToken.trim() : '';
      const refreshToken = typeof value.refreshToken === 'string' ? value.refreshToken.trim() : '';
      if (!accessToken || !refreshToken) return null;
      const expiresInSeconds = typeof value.expiresInSeconds === 'number' ? value.expiresInSeconds : 900;
      await saveAuthSession({
        mobile: session.mobile,
        field: 'accessToken',
        value: accessToken,
        refreshToken,
        expiresAtMs: Date.now() + expiresInSeconds * 1000,
      });
      return accessToken;
    } catch {
      return null;
    }
  })();
  try {
    return await customerRefreshPromise;
  } finally {
    customerRefreshPromise = null;
  }
}

const TIMEOUT_MS = 15000;
/** After several reachability failures, pause outbound calls briefly to avoid stampede loops. */
const NETWORK_COOLDOWN_MS = 8000;
const NETWORK_FAIL_THRESHOLD = 3;
let consecutiveNetworkFailures = 0;
let networkCooldownUntilMs = 0;

function noteNetworkSuccess() {
  consecutiveNetworkFailures = 0;
  networkCooldownUntilMs = 0;
}

function noteNetworkFailure() {
  consecutiveNetworkFailures += 1;
  if (consecutiveNetworkFailures >= NETWORK_FAIL_THRESHOLD) {
    networkCooldownUntilMs = Date.now() + NETWORK_COOLDOWN_MS;
  }
}

/** Clear client-side network cooldown after the local API is confirmed reachable again. */
export function clearApiNetworkCooldown() {
  consecutiveNetworkFailures = 0;
  networkCooldownUntilMs = 0;
}

/**
 * Expo web in the browser is subject to CORS. Detect without importing react-native
 * so Node regression scripts that load this module still run.
 */
function isWebRuntime(): boolean {
  return typeof document !== 'undefined';
}

function isDevRuntime(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__;
}

function usesWebDevProxy(): boolean {
  if (!isWebRuntime()) {
    return false;
  }
  if (isDevRuntime()) {
    return true;
  }
  // Metro dev server (Expo web) must keep same-origin /api proxy even if __DEV__ is off in a chunk.
  try {
    const port = globalThis.location?.port ?? '';
    return port === '8081' || port === '19006' || port === '19000';
  } catch {
    return false;
  }
}

const CUSTOMER_OTP_PATHS = new Set([
  '/api/values/customer/send-otp',
  '/api/values/customer/resend-otp',
  '/api/values/customer/verify-otp',
]);

function normalizeApiPath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

function isCustomerOtpPath(path: string): boolean {
  return CUSTOMER_OTP_PATHS.has(normalizeApiPath(path));
}

async function loadAuthSessionForRequest(skipSessionAuth: boolean | undefined): Promise<Awaited<ReturnType<typeof loadAuthSession>>> {
  if (skipSessionAuth) {
    return null;
  }
  if (isWebRuntime()) {
    try {
      await activateDeviceSessionStore();
    } catch {
      // Fall through — OTP and anonymous calls must not fail on storage init.
    }
  }
  return loadAuthSession();
}

const isAllowedLocalDevelopmentHttpApi =
  isDevRuntime() && LIVE_API_BASE_URL.startsWith('http://');

function resolveApiBaseURL(): string {
  return usesWebDevProxy() ? '' : API_BASE_URL;
}

/** The only HTTP client used for customer authentication. */
export const apiClient = create({
  baseURL: resolveApiBaseURL(),
  timeout: TIMEOUT_MS,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
  validateStatus: () => true,
});

apiClient.interceptors.request.use((config) => {
  config.baseURL = resolveApiBaseURL();
  return config;
});

export type ApiPostResult = {
  status: number;
  body: unknown;
};

const SECRET_KEY =
  /otp|token|password|authorization|secret|cookie|session|jwt|bearer|exception|stack|customerid|customer_id|paymentsession|payment_session|^name$/i;
const PHONE_KEY = /mobile|phone|msisdn/i;
/** Never dump Base64 product photos into Metro logs. */
const IMAGE_KEY = /^image\d*$|imageurl|photo|thumbnail|avatar/i;

function maskDigits(value: string): string {
  return value.replace(/\d{6,}/g, (digits) => `${'*'.repeat(Math.max(digits.length - 2, 4))}${digits.slice(-2)}`);
}

function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 4) {
    return '[truncated]';
  }
  if (typeof value === 'string') {
    return maskDigits(value).slice(0, 180);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 3).map((item) => sanitizeForLog(item, depth + 1));
  }
  if (!value || typeof value !== 'object') {
    return value ?? null;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value).slice(0, 12)) {
    if (SECRET_KEY.test(key)) {
      sanitized[key] = '[redacted]';
    } else if (IMAGE_KEY.test(key)) {
      sanitized[key] =
        typeof item === 'string' && item.trim().length > 0
          ? `[image ${item.trim().length} chars]`
          : item == null
            ? null
            : '[image]';
    } else if (PHONE_KEY.test(key) && typeof item === 'string') {
      sanitized[key] = maskDigits(item);
    } else {
      sanitized[key] = sanitizeForLog(item, depth + 1);
    }
  }
  return sanitized;
}

function logCustomerCall(method: string, path: string, status: number, detail: unknown, category: string) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) {
    return;
  }
  const record = detail && typeof detail === 'object' ? (Array.isArray(detail) ? detail[0] : detail) : null;
  const messageField =
    record && typeof record === 'object'
      ? (record as Record<string, unknown>).Message ?? (record as Record<string, unknown>).message
      : typeof detail === 'string'
        ? detail
        : null;
  console.info('[customer-api]', {
    method,
    endpoint: path,
    baseURL: resolveApiBaseURL() || '(same-origin web proxy)',
    liveHost: LIVE_API_BASE_URL,
    status,
    category,
    shape: Array.isArray(detail) ? 'array' : detail === null || detail === undefined ? 'empty' : typeof detail,
    message: typeof messageField === 'string' ? maskDigits(messageField).slice(0, 180) : null,
    body: sanitizeForLog(detail),
  });
}

function classifyAxiosFailure(error: unknown): {
  category: 'timeout' | 'cors' | 'network' | 'unknown';
  message: string;
  detail: Record<string, unknown>;
} {
  if (!isAxiosError(error)) {
    return { category: 'unknown', message: 'Unable to connect. Please try again.', detail: {} };
  }

  const timedOut = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
  if (timedOut) {
    return {
      category: 'timeout',
      message: 'The request timed out. Please try again.',
      detail: { code: error.code ?? null },
    };
  }

  // Browser CORS: no response object; fetch/XHR surfaces as Network Error / Failed to fetch.
  // Native RN has no CORS — the same Axios shape means real reachability failure.
  const browserBlocked =
    isWebRuntime() &&
    !error.response &&
    (error.message === 'Network Error' || /failed to fetch/i.test(error.message));

  if (browserBlocked && !usesWebDevProxy()) {
    return {
      category: 'cors',
      message: 'Unable to connect. Please try again.',
      detail: {
        code: error.code ?? null,
        axiosMessage: error.message.slice(0, 120),
        hint: 'Browser CORS blocked the live API (missing ACAO / OPTIONS 405). Restart Metro so /api is proxied, or use Expo Go.',
      },
    };
  }

  return {
    category: 'network',
    message: 'Unable to connect. Please try again.',
    detail: {
      code: error.code ?? null,
      axiosMessage: error.message.slice(0, 120),
      web: isWebRuntime(),
      webProxy: usesWebDevProxy(),
    },
  };
}

async function webProxyRequestJson(
  method: 'get' | 'post',
  path: string,
  body?: unknown,
  query?: Record<string, string>,
  options?: JsonRequestOptions,
): Promise<ApiPostResult> {
  try {
    let session = await loadAuthSessionForRequest(options?.skipSessionAuth);
    if (
      !options?.skipSessionAuth &&
      session?.refreshToken &&
      session.expiresAtMs &&
      session.expiresAtMs - Date.now() < 60_000
    ) {
      const refreshed = await refreshCustomerAccessToken();
      if (refreshed) session = await loadAuthSessionForRequest(false);
    }
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (session && /accessToken|jwt|bearer|token/i.test(session.field)) {
      headers.Authorization = `Bearer ${session.value}`;
    }

    let url = path.startsWith('/') ? path : `/${path}`;
    if (query && Object.keys(query).length > 0) {
      const qs = new URLSearchParams(query).toString();
      url += `${url.includes('?') ? '&' : '?'}${qs}`;
    }

    const timeoutMs = options?.timeoutMs ?? TIMEOUT_MS;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    const externalSignal = options?.signal;
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    const response = await fetch(url, {
      method: method === 'post' ? 'POST' : 'GET',
      headers,
      body: method === 'post' ? JSON.stringify(body ?? {}) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const raw = await response.text();
    let payload: unknown = null;
    if (raw) {
      try {
        payload = JSON.parse(raw) as unknown;
      } catch {
        payload = raw;
      }
    }

    if (response.status === 401 && session?.refreshToken && !options?.skipRefreshRetry) {
      const refreshed = await refreshCustomerAccessToken();
      if (refreshed) {
        return webProxyRequestJson(method, path, body, query, { ...options, skipRefreshRetry: true });
      }
      await clearAuthSession();
    } else if (response.status === 401) {
      await clearAuthSession();
    }

    noteNetworkSuccess();
    if (!options?.suppressDevLog) {
      logCustomerCall(method.toUpperCase(), path, response.status, payload, 'http');
    }
    return { status: response.status, body: payload };
  } catch (error) {
    if (options?.signal?.aborted) {
      return { status: 0, body: { message: 'Request cancelled.', cancelled: true } };
    }
    noteNetworkFailure();
    const failure = classifyAxiosFailure(error);
    if (!options?.suppressDevLog) {
      logCustomerCall(method.toUpperCase(), path, 0, { ...failure.detail, message: failure.message }, failure.category);
    }
    return { status: 0, body: { message: failure.message } };
  }
}

export type JsonRequestOptions = {
  /** Abort in-flight work when a newer request supersedes this one. */
  signal?: AbortSignal;
  /** Per-request timeout; defaults to the shared client timeout (15s). */
  timeoutMs?: number;
  /** The caller emits its own stricter dev log for this request. */
  suppressDevLog?: boolean;
  /** Internal: prevent the refresh retry loop from retrying twice. */
  skipRefreshRetry?: boolean;
  /** OTP / token refresh: do not load stored credentials before the call. */
  skipSessionAuth?: boolean;
};

async function requestJson(
  method: 'get' | 'post',
  path: string,
  body?: unknown,
  query?: Record<string, string>,
  options?: JsonRequestOptions,
): Promise<ApiPostResult> {
  const normalizedPath = normalizeApiPath(path);
  if (isCustomerOtpPath(normalizedPath)) {
    clearApiNetworkCooldown();
    options = { ...options, skipSessionAuth: true };
  }

  if (!LIVE_API_BASE_URL.startsWith('https://') && !isAllowedLocalDevelopmentHttpApi) {
    return { status: 0, body: { message: 'The API address must use HTTPS.' } };
  }

  if (options?.signal?.aborted) {
    return { status: 0, body: { message: 'Request cancelled.', cancelled: true } };
  }

  if (Date.now() < networkCooldownUntilMs) {
    return {
      status: 0,
      body: {
        message: 'Unable to connect. Please try again.',
        cooldown: true,
      },
    };
  }

  if (usesWebDevProxy()) {
    return webProxyRequestJson(method, path, body, query, options);
  }

  try {
    let session = await loadAuthSessionForRequest(options?.skipSessionAuth);
    if (
      !options?.skipSessionAuth &&
      session?.refreshToken &&
      session.expiresAtMs &&
      session.expiresAtMs - Date.now() < 60_000
    ) {
      const refreshed = await refreshCustomerAccessToken();
      if (refreshed) session = await loadAuthSessionForRequest(false);
    }
    const authorization =
      session && /accessToken|jwt|bearer|token/i.test(session.field)
        ? { Authorization: `Bearer ${session.value}` }
        : undefined;
    const config = {
      params: query,
      signal: options?.signal,
      timeout: options?.timeoutMs,
      headers: authorization,
    };
    const response =
      method === 'post'
        ? await apiClient.post<unknown>(path, body, {
            signal: options?.signal,
            timeout: options?.timeoutMs,
            headers: authorization,
          })
        : await apiClient.get<unknown>(path, config);
    const payload = response.data ?? null;
    if (response.status === 401 && session?.refreshToken && !options?.skipRefreshRetry) {
      const refreshed = await refreshCustomerAccessToken();
      if (refreshed) {
        const retryResponse = method === 'post'
          ? await apiClient.post<unknown>(path, body, {
              signal: options?.signal,
              timeout: options?.timeoutMs,
              headers: { Authorization: `Bearer ${refreshed}` },
            })
          : await apiClient.get<unknown>(path, {
              params: query,
              signal: options?.signal,
              timeout: options?.timeoutMs,
              headers: { Authorization: `Bearer ${refreshed}` },
            });
        const retryPayload = retryResponse.data ?? null;
        if (retryResponse.status === 401) await clearAuthSession();
        return { status: retryResponse.status, body: retryPayload };
      }
      await clearAuthSession();
    } else if (response.status === 401) {
      await clearAuthSession();
    }
    noteNetworkSuccess();
    if (!options?.suppressDevLog) {
      logCustomerCall(method.toUpperCase(), path, response.status, payload, 'http');
    }
    return { status: response.status, body: payload };
  } catch (error) {
    if (
      options?.signal?.aborted ||
      (isAxiosError(error) && (error.code === 'ERR_CANCELED' || error.name === 'CanceledError'))
    ) {
      if (!options?.suppressDevLog) {
        logCustomerCall(method.toUpperCase(), path, 0, { message: 'Request cancelled.' }, 'network');
      }
      return { status: 0, body: { message: 'Request cancelled.', cancelled: true } };
    }
    noteNetworkFailure();
    const failure = classifyAxiosFailure(error);
    if (!options?.suppressDevLog) {
      logCustomerCall(method.toUpperCase(), path, 0, { ...failure.detail, message: failure.message }, failure.category);
    }
    return { status: 0, body: { message: failure.message } };
  }
}

export async function postJson(path: string, body: unknown, options?: JsonRequestOptions): Promise<ApiPostResult> {
  return requestJson('post', path, body, undefined, options);
}

/** Not used for OTP. Send, resend, and verify are POST only. */
export async function getJson(
  path: string,
  query: Record<string, string>,
  options?: JsonRequestOptions,
): Promise<ApiPostResult> {
  return requestJson('get', path, undefined, query, options);
}

export function isCancelledApiResult(result: ApiPostResult): boolean {
  const body = result.body;
  return (
    result.status === 0 &&
    !!body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    (body as { cancelled?: unknown }).cancelled === true
  );
}
