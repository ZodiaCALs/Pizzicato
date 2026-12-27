// Browser version of phone-check.ts. A browser has no such question, so the app is not locked there. The browser
// tests put their own in place.
import type { PhoneAnswer } from './phone-check';

const { askPhone } = globalThis as { askPhone?: (question: string) => Promise<PhoneAnswer> };

export const CAN_CHECK = askPhone !== undefined;
export const checkPerson = async (question: string): Promise<PhoneAnswer> => askPhone?.(question) ?? 'passed';
export const setUpScreenLock = async () => undefined;
