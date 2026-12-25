import { toast } from '@/ui';

import { errorMessage } from './errors';

// For a form with its button in the bar, where the message at its end may be out of sight.
export const sayError = (error: unknown) => toast(errorMessage(error));

// Does what a button asks for and says how it went at the top of the
// screen. Returns whether it worked.
export async function attempt(work: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await work();
    if (done) toast(done);
    return true;
  } catch (e) {
    sayError(e);
    return false;
  }
}
