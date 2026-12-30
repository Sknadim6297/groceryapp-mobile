/**
 * Holds the LocalTestingOtp returned by the local API for allowlisted mobiles
 * (9000000001 / 9000000002). Cleared after successful verify or number change.
 * Never invents codes — only stores what send/resend returned.
 */

let lastCode: string | null = null;
let lastMobile: string | null = null;

export function rememberLocalTestingOtp(mobile: string, code: string | null | undefined) {
  const digits = (code ?? '').replace(/\D/g, '');
  if (!mobile || digits.length !== 6) {
    return;
  }
  lastMobile = mobile;
  lastCode = digits;
}

export function peekLocalTestingOtp(mobile: string): string | null {
  if (!lastCode || !lastMobile || lastMobile !== mobile) {
    return null;
  }
  return lastCode;
}

export function clearLocalTestingOtp(mobile?: string) {
  if (mobile && lastMobile && lastMobile !== mobile) {
    return;
  }
  lastCode = null;
  lastMobile = null;
}

export function readLocalTestingOtpFromBody(body: unknown): string | null {
  const record = Array.isArray(body) ? body[0] : body;
  if (!record || typeof record !== 'object') {
    return null;
  }
  const row = record as Record<string, unknown>;
  const raw = row.LocalTestingOtp ?? row.localTestingOtp;
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return null;
  }
  const digits = String(raw).replace(/\D/g, '');
  return digits.length === 6 ? digits : null;
}
