// The names under which the app keeps what it loaded from the server. A change
// refreshes everything whose name starts the same way.
import type { InboxFilter, PhotoSize } from './api';
import type { RequestKind } from './types';

export const keys = {
  requests: ['requests'] as const,
  myRequests: ['requests', 'mine'] as const,
  inbox: (filter: InboxFilter) => ['requests', 'inbox', filter] as const,
  request: (id: string) => ['requests', 'one', id] as const,
  active: (kind: RequestKind) => ['requests', 'active', kind] as const,
  memberRequests: (userId: string) => ['requests', 'member', userId] as const,
  conflicts: (requestId: string, from: string, until: string) => ['requests', 'conflicts', requestId, from, until] as const,
  meetingTimes: (minutes: number, requestId: string | null = null) => ['requests', 'meeting-times', minutes, requestId] as const,
  meetingCheck: (requestId: string, from: string, minutes: number) =>
    ['requests', 'meeting-check', requestId, from, minutes] as const,
  meetingSettings: ['meeting-settings'] as const,
  rooms: ['rooms'] as const,
  room: (id: string) => ['rooms', id] as const,
  busy: (roomId: string, from: string, until: string) => ['rooms', 'busy', roomId, from, until] as const,
  items: ['items'] as const,
  item: (id: string) => ['items', id] as const,
  availability: (id: string, from: string, until: string, exceptId?: string) =>
    ['items', 'availability', id, from, until, exceptId ?? null] as const,
  photo: (itemId: string, version: string, size: PhotoSize) => ['photo', itemId, version, size] as const,
  files: ['files'] as const,
  folder: (id: string | null) => ['files', 'folder', id ?? 'root'] as const,
  folderInfo: (id: string) => ['files', 'info', id] as const,
  fileInfo: (id: string) => ['files', 'file-info', id] as const,
  shared: ['files', 'shared'] as const,
  grants: (targetId: string) => ['files', 'grants', targetId] as const,
  downloads: (of: { fileId?: string; userId?: string }) => ['files', 'downloads', of.fileId ?? null, of.userId ?? null] as const,
  throughFolders: (targetId: string) => ['files', 'through-folders', targetId] as const,
  usage: ['files', 'usage'] as const,
  location: ['location'] as const,
  memberPlaces: ['location', 'members'] as const,
  myPlace: ['location', 'mine'] as const,
  locationAsks: ['location', 'asks'] as const,
  places: ['places'] as const,
  accounts: ['accounts'] as const,
  account: (id: string) => ['accounts', id] as const,
  memberClocks: (timezone: string) => ['accounts', 'clocks', timezone] as const,
  messages: ['messages'] as const,
  message: (id: string) => ['messages', id] as const,
  notifications: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
};
