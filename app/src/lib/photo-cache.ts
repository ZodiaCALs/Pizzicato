// Item photos kept as files on this phone. Each is downloaded once, and drawing
// it needs no conversion from text. Android may delete them when space is short.
import { Directory, File, Paths } from 'expo-file-system';

import type { PhotoData, PhotoSize } from './api';

const root = () => new Directory(Paths.cache, 'item-photos');
const stamp = (version: string) => version.replace(/\D/g, '');
const saved = new Map<string, string>();

function fileFor(itemId: string, version: string, size: PhotoSize): File {
  return new File(root(), itemId, `${stamp(version)}-${size}.jpg`);
}

// Where the photo is on this phone, or null.
export function savedPhoto(itemId: string, version: string, size: PhotoSize): string | null {
  const key = `${itemId} ${version} ${size}`;
  const known = saved.get(key);
  if (known) return known;
  const file = fileFor(itemId, version, size);
  if (!file.exists) return null;
  saved.set(key, file.uri);
  return file.uri;
}

// Keeps the photo and returns what to draw.
export async function savePhoto(itemId: string, version: string, size: PhotoSize, photo: PhotoData): Promise<string> {
  try {
    const file = fileFor(itemId, version, size);
    const folder = file.parentDirectory;
    folder.create({ intermediates: true, idempotent: true });
    // Photos this one replaced are not needed any more.
    for (const old of folder.list()) if (!old.name.startsWith(`${stamp(version)}-`)) old.delete();
    // Written under another name first, so an interrupted write is never drawn.
    const part = new File(folder, `${file.name}.part`);
    await part.write(photo.base64, { encoding: 'base64' });
    await part.move(file, { overwrite: true });
    saved.set(`${itemId} ${version} ${size}`, file.uri);
    return file.uri;
  } catch {
    return `data:${photo.mimeType};base64,${photo.base64}`; // no space left: draw it from memory
  }
}

export function forgetPhoto(itemId: string, version: string, size: PhotoSize): void {
  saved.delete(`${itemId} ${version} ${size}`);
  const file = fileFor(itemId, version, size);
  if (file.exists) file.delete();
}

export async function clearPhotoCache(): Promise<void> {
  saved.clear();
  const folder = root();
  if (folder.exists) folder.delete();
}
