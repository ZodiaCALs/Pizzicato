// Files are stored in the database in parts of up to 512 KiB, sent as base64.
// A part size that is a multiple of 3 gives base64 parts without padding, so
// the parts of a download can simply be appended to each other.

export const CHUNK_BYTES = 524286; // 3 × 174762, just under 512 KiB
export const MAX_FILE_BYTES = 26214400; // 25 MiB, as in the database

// The folders in the app's cache where Android's pickers for files and photos
// leave their copies.
export const PICKER_CACHES = ['DocumentPicker', 'ImagePicker', 'ImageManipulator'];

export function chunkCount(size: number): number {
  return Math.max(1, Math.ceil(size / CHUNK_BYTES));
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
let pairs: string[] | null = null;
let reverse: Int16Array | null = null;

function pairTable(): string[] {
  if (!pairs) {
    pairs = new Array<string>(4096);
    for (let i = 0; i < 4096; i++) pairs[i] = ALPHABET[i >> 6] + ALPHABET[i & 63];
  }
  return pairs;
}

function reverseTable(): Int16Array {
  if (!reverse) {
    reverse = new Int16Array(128).fill(-1);
    for (let i = 0; i < ALPHABET.length; i++) reverse[ALPHABET.charCodeAt(i)] = i;
  }
  return reverse;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const table = pairTable();
  const length = bytes.length;
  const whole = length - (length % 3);
  const parts: string[] = [];
  let block: string[] = [];
  for (let i = 0; i < whole; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    block.push(table[n >> 12], table[n & 4095]);
    if (block.length >= 8192) {
      parts.push(block.join(''));
      block = [];
    }
  }
  if (block.length) parts.push(block.join(''));
  if (length - whole === 1) {
    parts.push(`${table[(bytes[whole] << 16) >> 12]}==`);
  } else if (length - whole === 2) {
    const n = (bytes[whole] << 16) | (bytes[whole + 1] << 8);
    parts.push(`${table[n >> 12]}${ALPHABET[(n >> 6) & 63]}=`);
  }
  return parts.join('');
}

export function base64ToBytes(base64: string): Uint8Array {
  const table = reverseTable();
  const clean = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const length = clean.length;
  const out = new Uint8Array(Math.floor((length * 3) / 4));
  let o = 0;
  for (let i = 0; i < length; i += 4) {
    const a = table[clean.charCodeAt(i)];
    const b = table[clean.charCodeAt(i + 1)] ?? 0;
    const c = i + 2 < length ? table[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < length ? table[clean.charCodeAt(i + 3)] : 0;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

// A name that is safe to use for a file in the app's cache.
export function safeFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, '_')
    .replace(/^\.+/, '_')
    .trim();
  if (!cleaned) return 'file';
  if (cleaned.length <= 120) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, 120 - ext.length) + ext;
}

const MIME_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  html: 'text/html',
  json: 'application/json',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  zip: 'application/zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const UNKNOWN = 'application/octet-stream';

// The type of a file as the phone calls it. Where the phone does not know, its name may tell.
export function fileType(name: string, called?: string | null): string {
  if (called && called !== UNKNOWN) return called;
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
  return MIME_TYPES[ext] ?? UNKNOWN;
}

export type FileKind = 'image' | 'video' | 'audio' | 'pdf' | 'sheet' | 'slides' | 'doc' | 'text' | 'archive' | 'other';

// What kind of document a file is, for its icon.
export function fileKind(mimeType: string): FileKind {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel') || mimeType === 'text/csv') return 'sheet';
  if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return 'slides';
  if (mimeType.includes('word')) return 'doc';
  if (mimeType.startsWith('text/') || mimeType === 'application/json') return 'text';
  if (mimeType.includes('zip')) return 'archive';
  return 'other';
}
