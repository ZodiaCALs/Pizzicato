// Upload and download of shared files, in parts (see files-core.ts).
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { rpc, withRetry } from './api';
import { AppError, toAppError } from './errors';
import { bytesToBase64, CHUNK_BYTES, chunkCount, guessMimeType, MAX_FILE_BYTES, safeFileName } from './files-core.ts';
import { supabase } from './supabase';
import type { FileRow } from './types';

export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

export type Progress = (fraction: number) => void;

export async function pickFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const size = new File(asset.uri).size || asset.size || 0;
  return { uri: asset.uri, name: asset.name, size, mimeType: asset.mimeType || guessMimeType(asset.name) };
}

export async function uploadFile(picked: PickedFile, folderId: string | null, onProgress: Progress): Promise<string> {
  if (picked.size < 1) throw new AppError('empty_file', 'This file is empty.');
  if (picked.size > MAX_FILE_BYTES) throw new AppError('file_too_large', 'Files can be up to 25 MB.');
  const count = chunkCount(picked.size);
  const fileId = await rpc<string>('create_file', {
    p_name: picked.name,
    p_mime_type: picked.mimeType,
    p_size_bytes: picked.size,
    p_chunk_count: count,
    p_folder_id: folderId,
  });
  const handle = new File(picked.uri).open(FileMode.ReadOnly);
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

function cacheRoot(): Directory {
  return new Directory(Paths.cache, 'shared-files');
}

async function download(f: FileRow, onProgress: Progress): Promise<File> {
  const folder = new Directory(cacheRoot(), f.id);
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
  const mimeType = f.mime_type || 'application/octet-stream';
  if (!(await file.canPreview({ mimeType }).catch(() => false))) return false;
  await file.preview({ title: f.name, mimeType });
  return true;
}

export async function shareSharedFile(f: FileRow, onProgress: Progress): Promise<void> {
  const file = await download(f, onProgress);
  if (!(await Sharing.isAvailableAsync())) {
    throw new AppError('cannot_share', 'Sharing is not available on this phone.');
  }
  await Sharing.shareAsync(file.uri, { mimeType: f.mime_type, dialogTitle: f.name });
}

export async function clearFileCache(): Promise<void> {
  const root = cacheRoot();
  if (root.exists) root.delete();
}
