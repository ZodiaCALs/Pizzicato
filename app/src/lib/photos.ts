// Item photos, stored in the database and kept on this phone once loaded.
import { getItemPhoto, getItemThumbs, type PhotoSize } from './api';
import { batched } from './batch.ts';
import { savePhoto } from './photo-cache';

const thumbs = batched(getItemThumbs);

// Downloads an item's photo and keeps it on this phone. Lists ask for the small
// version of every row at once, which becomes one request.
export async function loadPhoto(itemId: string, version: string, size: PhotoSize): Promise<string | null> {
  const small = size === 'thumb' ? await thumbs(itemId) : null;
  const photo = small ?? (await getItemPhoto(itemId));
  return photo ? savePhoto(itemId, version, size, photo) : null;
}
