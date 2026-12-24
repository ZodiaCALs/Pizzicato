// Connection settings, read from app/.env when the app is built (see README).
// The publishable key is meant to be public; never put a secret key in the app.
export const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

export const IS_CONFIGURED = /^https?:\/\/\S+$/.test(SUPABASE_URL) && SUPABASE_KEY.length > 0;

// Usernames are stored by the sign-in service as <username>@<LOGIN_DOMAIN>.
// Must match public.login_domain() in the database and the admin-accounts function.
export const LOGIN_DOMAIN = 'pizzicato.invalid';
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,31}$/;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72;

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${LOGIN_DOMAIN}`;
}
