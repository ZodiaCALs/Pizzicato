// Item photos: picked from the gallery, made small, stored in the database.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { AppError } from './errors';

const MAX_WIDTH = 1024;

export async function pickItemPhoto(): Promise<{ base64: string; mimeType: string } | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [4, 3],
    quality: 1,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const context = ImageManipulator.manipulate(asset.uri);
  if (!asset.width || asset.width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
  if (!saved.base64) throw new AppError('photo_failed', 'The photo could not be read.');
  if (saved.base64.length > 1_400_000) throw new AppError('photo_too_large', 'This photo is too large.');
  return { base64: saved.base64, mimeType: 'image/jpeg' };
}
