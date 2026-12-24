import { toast } from '@/ui';

import { errorMessage } from './errors';

// Does what a button asks for and says how it went at the bottom of the
// screen. Returns whether it worked.
export async function attempt(work: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await work();
    if (done) toast(done);
    return true;
  } catch (e) {
    toast(errorMessage(e));
    return false;
  }
}
