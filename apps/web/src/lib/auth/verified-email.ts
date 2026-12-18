/**
 * Remembers the address used at sign-up on this device so the sign-in form can be pre-filled
 * after the verification link is opened. The verification API does not return the email.
 */
const PENDING_KEY = 'wq:pending-email';
const VERIFIED_KEY = 'wq:verified-email';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function rememberPendingEmail(email: string) {
  storage()?.setItem(PENDING_KEY, email);
}

/** Called after a successful verification; promotes the pending address for one sign-in. */
export function markPendingEmailVerified() {
  const store = storage();
  const email = store?.getItem(PENDING_KEY);
  store?.removeItem(PENDING_KEY);
  if (email) {
    store?.setItem(VERIFIED_KEY, email);
  }
}

/** Returns and clears the verified address, if this device has one. */
export function takeVerifiedEmail(): string | null {
  const store = storage();
  const email = store?.getItem(VERIFIED_KEY) ?? null;
  store?.removeItem(VERIFIED_KEY);
  return email;
}
