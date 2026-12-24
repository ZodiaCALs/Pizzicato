import * as Crypto from 'expo-crypto';

import { passwordFromBytes } from './passwords';

export function randomPassword(length = 12): string {
  let password = '';
  while (password.length < length) {
    password += passwordFromBytes(Crypto.getRandomBytes(32), length - password.length);
  }
  return password;
}
