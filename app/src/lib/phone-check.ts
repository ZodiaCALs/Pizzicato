// The phone's own question whether it is you: a fingerprint, a face, or else the PIN, pattern or password of its
// screen lock. Android asks it and only tells the app how it went.
import { Linking } from 'react-native';

import phone, { type PhoneAnswer } from '../../modules/phone-check';

export type { PhoneAnswer };

export const CAN_CHECK = phone !== null;
export const checkPerson = async (question: string): Promise<PhoneAnswer> => phone?.ask(question) ?? 'passed';

// The page of the phone's settings where a screen lock is set up.
export const setUpScreenLock = () =>
  Linking.sendIntent('android.app.action.SET_NEW_PASSWORD')
    .catch(() => Linking.sendIntent('android.settings.SECURITY_SETTINGS'))
    .catch(() => undefined);
