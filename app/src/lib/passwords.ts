// Readable random passwords for new accounts (no 0/O, 1/l/I).
const CHARS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function passwordFromBytes(bytes: Uint8Array, length = 12): string {
  let out = '';
  for (let i = 0; i < bytes.length && out.length < length; i++) {
    // Skip values that would make some characters more likely than others.
    if (bytes[i] >= 256 - (256 % CHARS.length)) continue;
    out += CHARS[bytes[i] % CHARS.length];
  }
  return out;
}
