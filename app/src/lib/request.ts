// How the app asks the server for something. The server's libraries use this in
// place of fetch.
import { t } from '../text/index.ts';
import { AppError } from './errors.ts';

// Parts of files and photos are large. Everything else is small.
const LARGE = /\/(item_photos|\w+_file_chunk)\b/;

export const request: typeof fetch = async (input, init) => {
  // React Native waits forever when a connection goes silent. The limit includes
  // reading the answer; once that is done, it has no effect.
  const signal = init?.signal ?? AbortSignal.timeout(LARGE.test(String(input)) ? 120_000 : 15_000);
  const answer = await fetch(input, { ...init, signal });
  // From 500 on, and 402, the server has a problem of its own. On the Free plan 540
  // means that the project is paused, and 402 that its limits are used up. The
  // sign-in library takes these two for a refusal and would sign everybody out.
  if (answer.status >= 500 || answer.status === 402) throw new AppError('network', t.errors.server);
  return answer;
};
