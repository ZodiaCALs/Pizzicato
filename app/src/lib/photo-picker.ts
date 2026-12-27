// Picks an item's photo from the gallery and makes it small.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { t } from '@/text';

import { AppError } from './errors';

const FULL_PIXELS = 1024;
const THUMB_PIXELS = 240;
// Limits of the database.
const MAX_FULL = 1_400_000;
const MAX_THUMB = 60_000;

export interface PickedPhoto {
  uri: string; // shows it before it is saved
  mimeType: string;
  base64: string;
  thumb: string | null; // the small version for lists, in base64 as well
}

export async function pickItemPhoto(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 1,
  });
  if (result.canceled || !result.assets?.length) return null;
  const full = await shrink(result.assets[0].uri, FULL_PIXELS, 0.7);
  if (full.base64.length > MAX_FULL) throw new AppError('photo_too_large', t.items.photoTooLarge);
  const small = await shrink(full.uri, THUMB_PIXELS, 0.6);
  return {
    uri: full.uri,
    mimeType: 'image/jpeg',
    base64: full.base64,
    thumb: small.base64.length > MAX_THUMB ? null : small.base64,
  };
}

// Decodes the photo at the smaller size, so a large camera photo never fills the memory.
async function shrink(uri: string, pixels: number, compress: number): Promise<{ uri: string; base64: string }> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: pixels, maxHeight: pixels });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
  image.release();
  context.release();
  if (!saved.base64) throw new AppError('photo_failed', t.items.photoFailed);
  return { uri: saved.uri, base64: saved.base64 };
}
