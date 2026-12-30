// Upload and download of shared files, in parts (see files-core.ts).
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { t } from '@/text';

import opener from '../../modules/open-file';

import { rpc, withRetry } from './api';
import { AppError, toAppError } from './errors';
import { bytesToBase64, CHUNK_BYTES, chunkCount, fileType, MAX_FILE_BYTES, PICKER_CACHES, safeFileName } from './files-core.ts';
import { supabase } from './supabase';
import type { FileRow } from './types';

export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

export type Progress = (fraction: number) => void;

const OPENED_FILES = 'shared-files'; // in the app's cache

export async function pickFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const size = new File(asset.uri).size || asset.size || 0;
  return { uri: asset.uri, name: asset.name, size, mimeType: fileType(asset.name, asset.mimeType) };
}

/** isHidden: from the start, so that nobody sees it before the owner has chosen for whom it is. */
export async function uploadFile(picked: PickedFile, folderId: string | null, isHidden: boolean, onProgress: Progress): Promise<string> {
  const copy = new File(picked.uri); // made by the file picker, in the app's cache
  try {
    return await uploadCopy(copy, picked, folderId, isHidden, onProgress);
  } finally {
    if (copy.exists) copy.delete();
  }
}

async function uploadCopy(
  copy: File,
  picked: PickedFile,
  folderId: string | null,
  isHidden: boolean,
  onProgress: Progress,
): Promise<string> {
  if (picked.size < 1) throw new AppError('empty_file', t.files.empty);
  if (picked.size > MAX_FILE_BYTES) throw new AppError('file_too_large', t.files.tooLarge);
  const count = chunkCount(picked.size);
  const fileId = await rpc<string>('create_file', {
    p_name: picked.name,
    p_mime_type: picked.mimeType,
    p_size_bytes: picked.size,
    p_chunk_count: count,
    p_folder_id: folderId,
    p_hidden: isHidden,
  });
  const handle = copy.open(FileMode.ReadOnly);
  try {
    for (let idx = 0; idx < count; idx++) {
      const bytes = await handle.readBytes(CHUNK_BYTES);
      const data = bytesToBase64(bytes);
      await withRetry(() => rpc('put_file_chunk', { p_file_id: fileId, p_idx: idx, p_data_base64: data }));
      onProgress((idx + 1) / count);
    }
    await withRetry(() => rpc('finish_file', { p_file_id: fileId }));
  } catch (error) {
    await supabase.from('files').delete().eq('id', fileId);
    throw toAppError(error);
  } finally {
    handle.close();
  }
  return fileId;
}

async function download(f: FileRow, onProgress: Progress): Promise<File> {
  const folder = new Directory(Paths.cache, OPENED_FILES, f.id);
  const target = new File(folder, safeFileName(f.name));
  if (target.exists) {
    if (target.size === f.size_bytes) {
      onProgress(1);
      return target;
    }
    target.delete();
  }
  folder.create({ intermediates: true, idempotent: true });
  target.create();
  try {
    for (let idx = 0; idx < f.chunk_count; idx++) {
      const data = await withRetry(() => rpc<string>('read_file_chunk', { p_file_id: f.id, p_idx: idx }));
      await target.write(data, { encoding: 'base64', append: true });
      onProgress((idx + 1) / f.chunk_count);
    }
  } catch (error) {
    if (target.exists) target.delete();
    throw toAppError(error);
  }
  return target;
}

// Downloads the file (or uses the copy already on the phone) and opens it in
// an app that can show it. Returns false when no installed app can.
export async function openSharedFile(f: FileRow, onProgress: Progress): Promise<boolean> {
  const file = await download(f, onProgress);
  return (await opener?.open(file.contentUri, fileType(f.name, f.mime_type))) ?? false;
}

export async function shareSharedFile(f: FileRow, onProgress: Progress): Promise<void> {
  const file = await download(f, onProgress);
  if (!(await Sharing.isAvailableAsync())) {
    throw new AppError('cannot_share', t.files.cannotShare);
  }
  await Sharing.shareAsync(file.uri, { mimeType: fileType(f.name, f.mime_type), dialogTitle: f.name });
}

export async function clearFileCache(): Promise<void> {
  for (const name of [OPENED_FILES, ...PICKER_CACHES]) {
    const folder = new Directory(Paths.cache, name);
    if (folder.exists) folder.delete();
  }
}
