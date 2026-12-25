// Turns errors from the database, the sign-in service and the network into
// short messages for people. Database functions raise
//   raise exception '<code>' using detail = '<message for people>'
// which arrives as { code: 'P0001', message: '<code>', details: '<message>' }.

export class AppError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

const NETWORK =
  /network request failed|failed to fetch|fetch failed|networkerror|load failed|network error|aborted|ECONNREFUSED|ENOTFOUND/i;
const TIMEOUT = /timed? ?out|has been canceled/i;

export const NETWORK_MESSAGE = 'No connection. Check your internet and try again.';
export const SERVER_MESSAGE = 'The server is not answering right now. Please try again in a moment.';

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function humanize(code: string): string {
  const words = code.replace(/[_-]+/g, ' ').trim();
  return words ? `${words.charAt(0).toUpperCase()}${words.slice(1)}.` : 'Something went wrong.';
}

// `status` is 0 when no answer came, or the connection broke while it was read.
export function toAppError(error: unknown, status?: number): AppError {
  if (error instanceof AppError) return error;
  if (typeof error === 'string') return new AppError('error', error);
  if (!error || typeof error !== 'object') {
    return new AppError('error', 'Something went wrong. Please try again.');
  }

  const e = error as Record<string, unknown>;
  const message = text(e.message);
  const details = text(e.details);
  const code = text(e.code);
  const name = text(e.name);

  // Raised by our database functions.
  if (code === 'P0001' && message) {
    return new AppError(message, details || humanize(message));
  }
  // The server's libraries pass on why a request failed as text (see request.ts).
  if (message.includes(SERVER_MESSAGE)) return new AppError('network', SERVER_MESSAGE);
  // 'network' errors are tried again at once. Here that would only double the wait.
  if (TIMEOUT.test(message)) return new AppError('timeout', NETWORK_MESSAGE);
  if (status === 0 || NETWORK.test(message) || NETWORK.test(details) || name === 'AuthRetryableFetchError') {
    return new AppError('network', NETWORK_MESSAGE);
  }
  // Sign-in service.
  if (code === 'invalid_credentials' || message === 'Invalid login credentials') {
    return new AppError('invalid_credentials', 'Wrong username or password.');
  }
  if (code === 'over_request_rate_limit' || /rate limit/i.test(message)) {
    return new AppError('rate_limited', 'Too many attempts. Wait a minute and try again.');
  }
  if (code === 'user_banned') {
    return new AppError('account_disabled', 'This account has been disabled.');
  }
  // REST API.
  if (code === 'PGRST301' || code === 'PGRST303' || /jwt expired/i.test(message)) {
    return new AppError('session_expired', 'Your session ended. Please sign in again.');
  }
  if (code === 'PGRST200' || code === 'PGRST202') {
    return new AppError('old_server', 'The server is older than this app. The README tells the owner how to update it.');
  }
  if (code === 'PGRST116') {
    return new AppError('not_found', 'This was not found. It may have been deleted.');
  }
  if (code === '42501') {
    return new AppError('not_allowed', 'You are not allowed to do this.');
  }
  if (code === '23505') {
    return new AppError('name_taken', 'This name is already used.');
  }
  if (code === '23514' || code === '22P02' || code === '22001') {
    return new AppError('invalid', 'Some values are not allowed. Please check the form.');
  }
  if (code === '23503') {
    return new AppError('in_use', 'This is still in use.');
  }
  if (message) return new AppError(code || 'error', message);
  return new AppError(code || 'error', 'Something went wrong. Please try again.');
}

export function errorMessage(error: unknown): string {
  return toAppError(error).message;
}

export function errorCode(error: unknown): string {
  return toAppError(error).code;
}
