// Browser version of photo-cache.ts: photos stay in memory while the page is open.
import type { PhotoData, PhotoSize } from './api';

const saved = new Map<string, string>();
const keyOf = (...parts: string[]) => parts.join(' ');

export function savedPhoto(itemId: string, version: string, size: PhotoSize): string | null {
  return saved.get(keyOf(itemId, version, size)) ?? null;
}

export async function savePhoto(itemId: string, version: string, size: PhotoSize, photo: PhotoData): Promise<string> {
  const uri = `data:${photo.mimeType};base64,${photo.base64}`;
  saved.set(keyOf(itemId, version, size), uri);
  return uri;
}

export function forgetPhoto(itemId: string, version: string, size: PhotoSize): void {
  saved.delete(keyOf(itemId, version, size));
}

export async function clearPhotoCache(): Promise<void> {
  saved.clear();
}
