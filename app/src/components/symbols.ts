// Which symbol and color stand for each kind of thing in the app.
import type { FileKind } from '@/lib/files-core';
import type { Feature, RequestKind } from '@/lib/types';
import type { Colors, IconName } from '@/ui';

export const KIND_SYMBOL: Record<RequestKind, IconName> = {
  room: 'key',
  meeting: 'calendar',
  rental: 'cube',
  location: 'location',
};

export function kindColor(c: Colors, kind: RequestKind): string {
  return { room: c.blue, meeting: c.purple, rental: c.orange, location: c.green }[kind];
}

export const FEATURE_SYMBOL: Record<Feature, IconName> = {
  rooms: 'key',
  meetings: 'calendar',
  rentals: 'cube',
  files: 'folder',
  location: 'location',
};

export function featureColor(c: Colors, feature: Feature): string {
  return { rooms: c.blue, meetings: c.purple, rentals: c.orange, files: c.teal, location: c.green }[feature];
}

const FILE_SYMBOL: Record<FileKind, IconName> = {
  image: 'image',
  video: 'videocam',
  audio: 'musical-notes',
  pdf: 'document-text',
  sheet: 'grid',
  slides: 'easel',
  doc: 'document-text',
  text: 'document-text-outline',
  archive: 'archive',
  other: 'document-outline',
};

export function fileSymbol(c: Colors, kind: FileKind): { name: IconName; color: string } {
  const color: Record<FileKind, string> = {
    image: c.purple,
    video: c.pink,
    audio: c.pink,
    pdf: c.red,
    sheet: c.green,
    slides: c.orange,
    doc: c.blue,
    text: c.gray,
    archive: c.brown,
    other: c.gray,
  };
  return { name: FILE_SYMBOL[kind], color: color[kind] };
}
