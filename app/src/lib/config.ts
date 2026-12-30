import built from '../../server.json' with { type: 'json' };

interface Server {
  url: string;
  publishableKey: string;
}

/**
 * The server is the one in app/server.json, unless the build names another one with two variables
 * (from app/.env or GitHub, see README). One variable is enough to leave the file aside: the
 * address of one server never goes with the key of another.
 */
export function chooseServer(variables: Partial<Server>, file: Server): Server {
  const { url = '', publishableKey = '' } = variables.url || variables.publishableKey ? variables : file;
  return { url: url.trim().replace(/\/+$/, ''), publishableKey: publishableKey.trim() };
}

/**
 * Whether this key gets around every security rule. In the app, everyone could read it, so the
 * tests and the workflow that builds the APK stop when they find one. The publishable key is meant
 * to be public.
 */
export function isSecretKey(key: string): boolean {
  if (key.includes('sb_secret_')) return true;
  // Older keys are signed tokens, which say in their middle part whom they are for.
  const [, claims = ''] = key.split('.');
  try {
    return JSON.parse(atob(claims.replaceAll('-', '+').replaceAll('_', '/'))).role === 'service_role';
  } catch {
    return false;
  }
}

const server = chooseServer(
  { url: process.env.EXPO_PUBLIC_SUPABASE_URL, publishableKey: process.env.EXPO_PUBLIC_SUPABASE_KEY },
  built,
);
export const SUPABASE_URL = server.url;
export const SUPABASE_KEY = server.publishableKey;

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

// Where the app finds out about new versions: the newest release of this project. A copy of the project has its own.
export const RELEASES_URL =
  process.env.EXPO_PUBLIC_RELEASES_URL || 'https://api.github.com/repos/ZodiaCALs/Pizzicato/releases/latest';
export const RELEASES_PAGE = 'https://github.com/ZodiaCALs/Pizzicato/releases/latest';
