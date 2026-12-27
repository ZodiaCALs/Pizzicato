import { requireOptionalNativeModule } from 'expo';

/** How it went. It also counts as dismissed when you leave the app instead of answering. */
export type PhoneAnswer = 'passed' | 'dismissed' | 'tooManyAttempts' | 'failed' | 'noScreenLock';

export interface PhoneCheckModule {
  /** Lets Android ask whether it is you, with this title. */
  ask(question: string): Promise<PhoneAnswer>;
}

// Null where the app runs without its own Android code. It is not locked there.
export default requireOptionalNativeModule<PhoneCheckModule>('PizzicatoPhoneCheck');
