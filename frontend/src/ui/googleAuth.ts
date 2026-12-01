import type { ForgeSpecApi, User } from '../index';

const NONCE_KEY = 'forgespec.google-nonce';

const ERRORS: Record<string, string> = {
  google_unavailable: 'Google sign-in is not set up yet. Use your email and password.',
  google_failed: 'Google sign-in did not finish. Try again.',
  email_taken: 'This email already has a password account. Sign in with your password.',
  email_not_allowed: 'Use a Google account whose email ends in .com or .ac.id.',
};

/** Leaves the app for Google's account page. */
export function startGoogleSignIn(api: Pick<ForgeSpecApi, 'auth'>) {
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(NONCE_KEY, nonce);
  window.location.assign(api.auth.googleUrl(nonce));
}

/**
 * Reads what the backend put in the URL fragment on the way back from Google. Returns null on a normal visit.
 * The nonce check stops a crafted link from signing someone into another person's account.
 */
export function readGoogleReturn(): { token: string } | { error: string } | null {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get('google_session');
  const failure = params.get('auth_error');
  if (!token && !failure) return null;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  const expected = sessionStorage.getItem(NONCE_KEY);
  sessionStorage.removeItem(NONCE_KEY);
  if (token && expected && params.get('nonce') === expected) return { token };
  return { error: ERRORS[failure ?? 'google_failed'] ?? ERRORS.google_failed! };
}

export type FinishGoogle = (token: string) => Promise<User>;
