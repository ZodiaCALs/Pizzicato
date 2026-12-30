// Browser version of files.ts, used to try the app on a computer.
import * as DocumentPicker from 'expo-document-picker';

import { t } from '@/text';

import { rpc, withRetry } from './api';
import { AppError, toAppError } from './errors';
import { base64ToBytes, bytesToBase64, CHUNK_BYTES, chunkCount, fileType, MAX_FILE_BYTES } from './files-core.ts';
import { supabase } from './supabase';
import type { FileRow } from './types';

export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  blob?: Blob;
}

export type Progress = (fraction: number) => void;

export async function pickFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  return {
    uri: asset.uri,
    name: asset.name,
    size: blob.size,
    mimeType: fileType(asset.name, asset.mimeType || blob.type),
    blob,
  };
}

export async function uploadFile(picked: PickedFile, folderId: string | null, isHidden: boolean, onProgress: Progress): Promise<string> {
  const blob = picked.blob ?? (await (await fetch(picked.uri)).blob());
  if (blob.size < 1) throw new AppError('empty_file', t.files.empty);
  if (blob.size > MAX_FILE_BYTES) throw new AppError('file_too_large', t.files.tooLarge);
  const count = chunkCount(blob.size);
  const fileId = await rpc<string>('create_file', {
    p_name: picked.name,
    p_mime_type: picked.mimeType,
    p_size_bytes: blob.size,
    p_chunk_count: count,
    p_folder_id: folderId,
    p_hidden: isHidden,
  });
  try {
    for (let idx = 0; idx < count; idx++) {
      const part = blob.slice(idx * CHUNK_BYTES, (idx + 1) * CHUNK_BYTES);
      const data = bytesToBase64(new Uint8Array(await part.arrayBuffer()));
      await withRetry(() => rpc('put_file_chunk', { p_file_id: fileId, p_idx: idx, p_data_base64: data }));
      onProgress((idx + 1) / count);
    }
    await withRetry(() => rpc('finish_file', { p_file_id: fileId }));
  } catch (error) {
    await supabase.from('files').delete().eq('id', fileId);
    throw toAppError(error);
  }
  return fileId;
}

async function download(f: FileRow, onProgress: Progress): Promise<Blob> {
  const parts: BlobPart[] = [];
  for (let idx = 0; idx < f.chunk_count; idx++) {
    const data = await withRetry(() => rpc<string>('read_file_chunk', { p_file_id: f.id, p_idx: idx }));
    parts.push(base64ToBytes(data) as Uint8Array<ArrayBuffer>);
    onProgress((idx + 1) / f.chunk_count);
  }
  return new Blob(parts, { type: fileType(f.name, f.mime_type) });
}

export async function openSharedFile(f: FileRow, onProgress: Progress): Promise<boolean> {
  const url = URL.createObjectURL(await download(f, onProgress));
  globalThis.open?.(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export async function shareSharedFile(f: FileRow, onProgress: Progress): Promise<void> {
  const url = URL.createObjectURL(await download(f, onProgress));
  const link = document.createElement('a');
  link.href = url;
  link.download = f.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function clearFileCache(): Promise<void> {}
