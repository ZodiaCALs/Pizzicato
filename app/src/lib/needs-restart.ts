import { LANGUAGE_AT_START, languageNow } from './language';
import { hasMoved } from './phone-zone';

// The time zone and the language are read when the app starts. Once the phone has moved to another time zone
// or the language has changed, what is on the screen is wrong, and only another start puts that right.
export const needsRestart = () => hasMoved() || languageNow() !== LANGUAGE_AT_START;
