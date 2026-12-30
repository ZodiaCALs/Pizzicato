// Everything the app reads and writes. Members only read through the
// database's row level security and write through its functions.
import { t } from '@/text';
import { refusalText } from '@/text/server';

import { AppError, toAppError } from './errors';
import { supabase } from './supabase';
import type {
  Account,
  AppNotification,
  ClockTime,
  Download,
  Feature,
  FileGrant,
  FileRow,
  Folder,
  Item,
  LocationAsk,
  MeetBy,
  MeetingDetails,
  MeetingSettings,
  MemberPlace,
  Message,
  MovedItem,
  OwnerLocationResult,
  Person,
  Place,
  RequestChange,
  RequestKind,
  RequestRow,
  Room,
  SavedPlace,
  StorageUsage,
} from './types';

type Result<T> = { data: T | null; error: unknown; status?: number };

async function run<T>(query: PromiseLike<Result<unknown>>): Promise<T> {
  const { data, error, status } = await query;
  if (error) throw toAppError(error, status);
  return data as T;
}

export async function rpc<T = null>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  return run<T>(supabase.rpc(fn, args));
}

// Retries a step of a file transfer when the connection drops for a moment.
export async function withRetry<T>(step: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await step();
    } catch (error) {
      const appError = toAppError(error);
      if (appError.code !== 'network' || attempt >= attempts) throw appError;
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
}

// One-to-one embeds arrive as an object; accept a one-element list as well.
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const clean = (text: string | null | undefined) => {
  const typed = (text ?? '').trim();
  return typed ? typed : null;
};

export { keys } from './keys.ts';

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

// What people are called: `called` is the nickname, or else the name.
const PERSON = 'display_name:called, username';
const REQUEST_FIELDS = `*, requester:profiles!requester_id(${PERSON}), changes:request_changes(*, there)`;
const ROOM = 'room:room_requests(*)';
const LOCATION = 'location:location_requests(*)';
const RENTAL = 'rental:rental_requests(*)';
const MEETING = 'meeting:meeting_requests(*, there)';
const REQUEST_SELECT = `${REQUEST_FIELDS}, ${ROOM}, ${LOCATION}, ${RENTAL}, ${MEETING}`;

function normalizeRequest(row: Record<string, unknown>): RequestRow {
  const room = one(row.room as RequestRow['room']);
  return {
    ...(row as unknown as RequestRow),
    requester: one(row.requester as RequestRow['requester']),
    room: room ? { ...room, items_moved: Array.isArray(room.items_moved) ? room.items_moved : [] } : null,
    location: one(row.location as RequestRow['location']),
    rental: one(row.rental as RequestRow['rental']),
    meeting: one(row.meeting as RequestRow['meeting']),
    changes: [...((row.changes as RequestChange[] | null) ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

export type InboxFilter = 'pending' | 'approved' | 'all';

export async function listMyRequests(userId: string): Promise<RequestRow[]> {
  const rows = await run<Record<string, unknown>[]>(
    supabase
      .from('requests')
      .select(REQUEST_SELECT)
      .eq('requester_id', userId)
      .order('created_at', { ascending: false })
      .limit(100),
  );
  return rows.map(normalizeRequest);
}

export async function listMemberRequests(userId: string): Promise<RequestRow[]> {
  const rows = await run<Record<string, unknown>[]>(
    supabase
      .from('requests')
      .select(REQUEST_SELECT)
      .eq('requester_id', userId)
      .order('created_at', { ascending: false })
      .limit(20),
  );
  return rows.map(normalizeRequest);
}

// 'pending': whatever waits for the owner's answer, also more time or another time for something approved already.
export async function listInbox(filter: InboxFilter): Promise<RequestRow[]> {
  const query = supabase.from('requests').select(REQUEST_SELECT);
  const chosen =
    filter === 'pending'
      ? query.eq('waits_for', 'owner').order('updated_at', { ascending: true })
      : filter === 'approved'
        ? query.eq('status', 'approved').order('decided_at', { ascending: false })
        : query.order('created_at', { ascending: false });
  const rows = await run<Record<string, unknown>[]>(chosen.limit(200));
  return rows.map(normalizeRequest);
}

export async function getRequest(id: string): Promise<RequestRow | null> {
  const row = await run<Record<string, unknown> | null>(
    supabase.from('requests').select(REQUEST_SELECT).eq('id', id).maybeSingle(),
  );
  return row ? normalizeRequest(row) : null;
}

// Approved requests still in effect: visits and meetings not over, rentals not
// returned, location shares not ended. Sorted by what happens next.
export async function listActive(kind: RequestKind): Promise<RequestRow[]> {
  const now = new Date().toISOString();
  const base = supabase.from('requests');
  let rows: Record<string, unknown>[];
  if (kind === 'room') {
    rows = await run(
      base
        .select(`${REQUEST_FIELDS}, room:room_requests!inner(*)`)
        .eq('kind', 'room')
        .eq('status', 'approved')
        .gt('room.unlock_until', now)
        .limit(200),
    );
  } else if (kind === 'meeting') {
    rows = await run(
      base
        .select(`${REQUEST_FIELDS}, meeting:meeting_requests!inner(*, there)`)
        .eq('kind', 'meeting')
        .eq('status', 'approved')
        .gt('meeting.ends_at', now)
        .limit(200),
    );
  } else if (kind === 'rental') {
    rows = await run(
      base
        .select(`${REQUEST_FIELDS}, rental:rental_requests!inner(*)`)
        .eq('kind', 'rental')
        .eq('status', 'approved')
        .is('rental.returned_at', null)
        .limit(200),
    );
  } else {
    rows = await run(
      base
        .select(`${REQUEST_FIELDS}, location:location_requests!inner(*)`)
        .eq('kind', 'location')
        .eq('status', 'approved')
        .gt('location.access_until', now)
        .limit(200),
    );
  }
  const list = rows.map(normalizeRequest);
  const at = (r: RequestRow) =>
    Date.parse(
      r.room?.unlock_from ?? r.meeting?.starts_at ?? r.rental?.return_at ?? r.location?.access_until ?? r.created_at,
    );
  return list.sort((a, b) => at(a) - at(b));
}

export const rejectRequest = (id: string, reason: string) =>
  rpc('reject_request', { p_request_id: id, p_reason: reason });

export const cancelRequest = (id: string) => rpc('cancel_request', { p_request_id: id });

// ---------------------------------------------------------------------------
// What both sides have to agree on, and ending early
// ---------------------------------------------------------------------------

export const suggestMeetingTime = (id: string, startsAt: string, minutes: number, note: string, force = false) =>
  rpc<string>('suggest_meeting_time', {
    p_request_id: id,
    p_starts_at: startsAt,
    p_minutes: minutes,
    p_note: clean(note),
    p_force: force,
  });

export const askForMoreTime = (id: string, until: Date, note: string) =>
  rpc<string>('ask_for_more_time', { p_request_id: id, p_until: iso(until), p_note: clean(note) });

export interface ChangeAnswer {
  agree: boolean;
  note?: string;
  until?: Date; // less time than was asked for
  force?: boolean; // although it overlaps something
}

export const answerChange = (changeId: string, { agree, note, until, force = false }: ChangeAnswer) =>
  rpc('answer_change', { p_change_id: changeId, p_agree: agree, p_note: clean(note), p_until: iso(until), p_force: force });

export const takeBackChange = (changeId: string) => rpc('take_back_change', { p_change_id: changeId });

// A visit is over, or an item is back.
export const completeRequest = (id: string, note: string) =>
  rpc('complete_request', { p_request_id: id, p_note: clean(note) });

// The member said that an item is back, but it is not.
export const reopenRental = (id: string, note: string) => rpc('reopen_rental', { p_request_id: id, p_note: clean(note) });

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------

export async function listRooms(includeInactive: boolean): Promise<Room[]> {
  let query = supabase.from('rooms').select('*');
  if (!includeInactive) query = query.eq('is_active', true);
  return run(query.order('name'));
}

export async function getRoom(id: string): Promise<Room | null> {
  return run(supabase.from('rooms').select('*').eq('id', id).maybeSingle());
}

export interface RoomInput {
  name: string;
  description: string;
  capacity: number | null;
  is_active: boolean;
}

export async function saveRoom(id: string | null, input: RoomInput): Promise<Room> {
  const values = {
    name: input.name.trim(),
    description: clean(input.description),
    capacity: input.capacity,
    is_active: input.is_active,
  };
  const query = id ? supabase.from('rooms').update(values).eq('id', id) : supabase.from('rooms').insert(values);
  return run(query.select().single());
}

export const deleteRoom = (id: string) => run(supabase.from('rooms').delete().eq('id', id));

export interface BusySlot {
  unlock_from: string;
  unlock_until: string;
}

export const roomBusySlots = (roomId: string, from: Date, until: Date) =>
  rpc<BusySlot[]>('room_busy_slots', { p_room_id: roomId, p_from: iso(from), p_until: iso(until) });

export interface RoomConflict extends BusySlot {
  request_id: string;
  requester_name: string;
}

export const roomConflicts = (roomId: string, from: Date, until: Date, excludeId: string) =>
  rpc<RoomConflict[]>('room_conflicts', {
    p_room_id: roomId,
    p_from: iso(from),
    p_until: iso(until),
    p_exclude_request_id: excludeId,
  });

export interface RoomRequestInput {
  roomId: string;
  startsAt: Date;
  endsAt: Date;
  purpose: string;
  visitorCount: number;
  visitorNames: string;
  itemsMoved: MovedItem[];
}

export const submitRoomRequest = (r: RoomRequestInput) =>
  rpc<string>('submit_room_request', {
    p_room_id: r.roomId,
    p_starts_at: iso(r.startsAt),
    p_ends_at: iso(r.endsAt),
    p_purpose: r.purpose,
    p_visitor_count: r.visitorCount,
    p_visitor_names: clean(r.visitorNames),
    p_items_moved: r.itemsMoved,
  });

export const approveRoomRequest = (id: string, from: Date, until: Date, message: string, force: boolean) =>
  rpc('approve_room_request', {
    p_request_id: id,
    p_unlock_from: iso(from),
    p_unlock_until: iso(until),
    p_message: clean(message),
    p_force: force,
  });

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

export interface FreeTime {
  starts_at: string;
  there: ClockTime; // the same moment on the owner's clock
}

export interface MeetingTimes {
  owner_name: string | null;
  timezone: string | null; // of the owner's hours; none before they are set
  max_minutes: number;
  minutes: number; // the length that these times are for
  has_hours: boolean;
  times: FreeTime[];
}

// For another time of a meeting that is asked for or booked already, with its id.
export const meetingTimes = (minutes: number, requestId: string | null = null) =>
  rpc<MeetingTimes>('meeting_times', { p_minutes: minutes, p_request_id: requestId });

export interface MeetingInput {
  startsAt: string;
  minutes: number;
  purpose: string;
  meetBy: MeetBy;
  details: string;
}

export const submitMeetingRequest = (m: MeetingInput) =>
  rpc<string>('submit_meeting_request', {
    p_starts_at: m.startsAt,
    p_minutes: m.minutes,
    p_purpose: m.purpose,
    p_meet_by: m.meetBy,
    p_details: clean(m.details),
  });

export interface MeetingCheck {
  there: MeetingDetails['there'];
  overlaps: { name: string | null; starts_at: string; ends_at: string }[];
}

// What a time would mean, before the owner chooses it.
export const meetingCheck = (id: string, from: Date, minutes: number) =>
  rpc<MeetingCheck>('meeting_check', { p_request_id: id, p_starts_at: iso(from), p_minutes: minutes });

// At the time that the member has asked for. For another one, see suggestMeetingTime().
export const approveMeetingRequest = (id: string, message: string, force: boolean) =>
  rpc('approve_meeting_request', { p_request_id: id, p_message: clean(message), p_force: force });

export const cancelMeeting = (id: string, reason: string) => rpc('cancel_meeting', { p_request_id: id, p_reason: reason });

export const getMeetingSettings = () =>
  run<MeetingSettings>(
    supabase.from('meeting_settings').select('hours, days_off, timezone, max_minutes, notice_minutes').single(),
  );

export const saveMeetingSettings = (s: MeetingSettings) =>
  rpc('save_meeting_settings', {
    p_hours: s.hours,
    p_days_off: s.days_off,
    p_timezone: s.timezone,
    p_max_minutes: s.max_minutes,
    p_notice_minutes: s.notice_minutes,
  });

export interface MemberClock {
  timezone: string;
  names: string[];
  minutes: number; // ahead of the time zone asked about, or behind it if negative
}

export const memberClocks = (timezone: string) => rpc<MemberClock[]>('member_clocks', { p_timezone: timezone });

// ---------------------------------------------------------------------------
// Items and rentals
// ---------------------------------------------------------------------------

const ITEM_SELECT = '*, available_now, photo:item_photos(updated_at)';

function normalizeItem(row: Record<string, unknown>): Item {
  return { ...(row as unknown as Item), photo: one(row.photo as Item['photo']) };
}

export async function listItems(includeHidden: boolean): Promise<Item[]> {
  let query = supabase.from('items').select(ITEM_SELECT);
  if (!includeHidden) query = query.eq('is_visible', true);
  const rows = await run<Record<string, unknown>[]>(query.order('name'));
  return rows.map(normalizeItem);
}

export async function getItem(id: string): Promise<Item | null> {
  const row = await run<Record<string, unknown> | null>(
    supabase.from('items').select(ITEM_SELECT).eq('id', id).maybeSingle(),
  );
  return row ? normalizeItem(row) : null;
}

export type PhotoSize = 'thumb' | 'full';

export interface PhotoData {
  mimeType: string;
  base64: string;
}

export async function getItemPhoto(itemId: string): Promise<PhotoData | null> {
  const row = await run<{ mime_type: string; data_base64: string } | null>(
    supabase.from('item_photos').select('mime_type, data_base64').eq('item_id', itemId).maybeSingle(),
  );
  return row ? { mimeType: row.mime_type, base64: row.data_base64 } : null;
}

// The small versions of several photos, for lists.
export async function getItemThumbs(itemIds: string[]): Promise<Map<string, PhotoData>> {
  const rows = await run<{ item_id: string; mime_type: string; thumb_base64: string }[]>(
    supabase
      .from('item_photos')
      .select('item_id, mime_type, thumb_base64')
      .in('item_id', itemIds)
      .not('thumb_base64', 'is', null),
  );
  return new Map(rows.map((r) => [r.item_id, { mimeType: r.mime_type, base64: r.thumb_base64 }]));
}

export interface ItemInput {
  name: string;
  category: string;
  description: string;
  quantity: number;
  rules: string;
  is_visible: boolean;
}

export async function saveItem(id: string | null, input: ItemInput): Promise<string> {
  const values = {
    name: input.name.trim(),
    category: clean(input.category),
    description: clean(input.description),
    quantity: input.quantity,
    rules: clean(input.rules),
    is_visible: input.is_visible,
    updated_at: new Date().toISOString(),
  };
  const query = id ? supabase.from('items').update(values).eq('id', id) : supabase.from('items').insert(values);
  const row = await run<{ id: string }>(query.select('id').single());
  return row.id;
}

export const deleteItem = (id: string) => run(supabase.from('items').delete().eq('id', id));

export const setItemPhoto = (itemId: string, photo: PhotoData & { thumb: string | null }) =>
  run(
    supabase.from('item_photos').upsert({
      item_id: itemId,
      mime_type: photo.mimeType,
      data_base64: photo.base64,
      thumb_base64: photo.thumb,
      updated_at: new Date().toISOString(),
    }),
  );

export const removeItemPhoto = (itemId: string) => run(supabase.from('item_photos').delete().eq('item_id', itemId));

/** How many of an item are free. A request that is given does not count: it is the one that gets more time. */
export const itemAvailability = (itemId: string, from: Date, until: Date, exceptId?: string) =>
  rpc<number>('item_availability', { p_item_id: itemId, p_from: iso(from), p_until: iso(until), p_except_id: exceptId });

export interface RentalInput {
  itemId: string;
  quantity: number;
  pickupAt: Date;
  returnAt: Date;
  purpose: string;
  agreedToRules: boolean;
}

export const submitRentalRequest = (r: RentalInput) =>
  rpc<string>('submit_rental_request', {
    p_item_id: r.itemId,
    p_quantity: r.quantity,
    p_pickup_at: iso(r.pickupAt),
    p_return_at: iso(r.returnAt),
    p_purpose: r.purpose,
    p_agreed_to_rules: r.agreedToRules,
  });

export const approveRentalRequest = (id: string, message: string, force: boolean) =>
  rpc('approve_rental_request', { p_request_id: id, p_message: clean(message), p_force: force });

export const markPickedUp = (id: string) => rpc('mark_rental_picked_up', { p_request_id: id });

export const markReturned = (id: string, note: string) =>
  rpc('mark_rental_returned', { p_request_id: id, p_note: clean(note) });

// ---------------------------------------------------------------------------
// Location
// ---------------------------------------------------------------------------

export const getOwnerLocation = () => rpc<OwnerLocationResult>('get_owner_location');

export const submitLocationRequest = (minutes: number, reason: string) =>
  rpc<string>('submit_location_request', { p_minutes: minutes, p_reason: clean(reason) });

export const approveLocationRequest = (id: string, minutes: number, message: string) =>
  rpc('approve_location_request', { p_request_id: id, p_minutes: minutes, p_message: clean(message) });

export const grantLocationAccess = (userId: string, minutes: number, message: string) =>
  rpc<string>('grant_location_access', { p_user_id: userId, p_minutes: minutes, p_message: clean(message) });

export const revokeLocationAccess = (requestId: string) =>
  rpc('revoke_location_access', { p_request_id: requestId });

export const setOwnerLocation = (place: Place & { note: string | null }) =>
  rpc('set_owner_location', { ...placeValues(place), p_note: clean(place.note) });

export const clearOwnerLocation = () => rpc('clear_owner_location');

// Everybody has saved places of their own.
export const listSavedPlaces = () =>
  run<SavedPlace[]>(supabase.from('saved_places').select('*').order('label'));

const placeValues = (place: Place) => ({
  p_label: place.label.trim(),
  p_address: clean(place.address),
  p_latitude: place.latitude,
  p_longitude: place.longitude,
});

export const addSavedPlace = (place: Place) => rpc<string>('save_place', placeValues(place));

export const deleteSavedPlace = (id: string) => rpc('delete_place', { p_id: id });

// The other direction: members share a place with the owner.
const MEMBER_PLACE = `*, user:profiles!user_id(${PERSON})`;

export async function listMemberPlaces(): Promise<MemberPlace[]> {
  const rows = await run<MemberPlace[]>(
    supabase.from('member_locations').select(MEMBER_PLACE).order('updated_at', { ascending: false }),
  );
  return rows.map((row) => ({ ...row, user: one(row.user) }));
}

export const getMyPlace = (userId: string) =>
  run<MemberPlace | null>(supabase.from('member_locations').select('*').eq('user_id', userId).maybeSingle());

export const shareMyPlace = (place: Place & { note: string | null }, minutes: number) =>
  rpc('share_my_location', { ...placeValues(place), p_note: clean(place.note), p_minutes: minutes });

export const stopMyPlace = () => rpc('stop_my_location');

export async function listLocationAsks(): Promise<LocationAsk[]> {
  const rows = await run<LocationAsk[]>(supabase.from('location_asks').select(MEMBER_PLACE).order('created_at'));
  return rows.map((row) => ({ ...row, user: one(row.user) }));
}

export const askForLocation = (userIds: string[], message: string) =>
  rpc('ask_for_location', { p_user_ids: userIds, p_message: clean(message) });

export const cancelLocationAsk = (userId: string) => rpc('cancel_location_ask', { p_user_id: userId });

export const declineLocationAsk = (reason: string) => rpc('decline_location_ask', { p_reason: clean(reason) });

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export interface FolderListing {
  folders: Folder[];
  files: FileRow[];
}

export async function listFolder(folderId: string | null): Promise<FolderListing> {
  const folders = supabase.from('folders').select('*');
  const files = supabase.from('files').select('*');
  const [folderRows, fileRows] = await Promise.all([
    run<Folder[]>((folderId ? folders.eq('parent_id', folderId) : folders.is('parent_id', null)).order('name')),
    run<FileRow[]>((folderId ? files.eq('folder_id', folderId) : files.is('folder_id', null)).order('name')),
  ]);
  return { folders: folderRows, files: fileRows };
}

export interface SharedListing {
  folders: (Folder & { expires_at: string | null })[];
  files: (FileRow & { expires_at: string | null })[];
}

export async function listSharedWithMe(userId: string): Promise<SharedListing> {
  const grants = await run<{ expires_at: string | null; folder: unknown; file: unknown }[]>(
    supabase
      .from('file_grants')
      .select('expires_at, folder:folders(*), file:files(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  );
  const result: SharedListing = { folders: [], files: [] };
  for (const g of grants) {
    const folder = one(g.folder as Folder | null);
    const file = one(g.file as FileRow | null);
    if (folder) result.folders.push({ ...folder, expires_at: g.expires_at });
    if (file?.is_complete) result.files.push({ ...file, expires_at: g.expires_at });
  }
  result.folders.sort((a, b) => a.name.localeCompare(b.name));
  result.files.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}

export const getFolder = (id: string) =>
  run<Folder | null>(supabase.from('folders').select('*').eq('id', id).maybeSingle());

export const getFile = (id: string) =>
  run<FileRow | null>(supabase.from('files').select('*').eq('id', id).maybeSingle());

export const createFolder = (name: string, parentId: string | null) =>
  rpc<string>('create_folder', { p_name: name, p_parent_id: parentId });

export const renameFolder = (id: string, name: string) =>
  run(supabase.from('folders').update({ name: name.trim() }).eq('id', id));

export const deleteFolder = (id: string) => run(supabase.from('folders').delete().eq('id', id));

export const renameFile = (id: string, name: string) =>
  run(supabase.from('files').update({ name: name.trim() }).eq('id', id));

export const deleteFile = (id: string) => run(supabase.from('files').delete().eq('id', id));

export interface GrantWithUser extends FileGrant {
  user: Person | null;
}

export async function listGrants(target: { folderId?: string; fileId?: string }): Promise<GrantWithUser[]> {
  const column = target.folderId ? 'folder_id' : 'file_id';
  const rows = await run<Record<string, unknown>[]>(
    supabase
      .from('file_grants')
      .select(`*, user:profiles!user_id(${PERSON})`)
      .eq(column, target.folderId ?? target.fileId ?? '')
      .order('created_at'),
  );
  return rows.map((r) => ({ ...(r as unknown as GrantWithUser), user: one(r.user as GrantWithUser['user']) }));
}

export const shareWith = (userIds: string[], target: { folderId?: string; fileId?: string }, until: Date | null) =>
  rpc<number>('share_with', {
    p_user_ids: userIds,
    p_folder_id: target.folderId ?? null,
    p_file_id: target.fileId ?? null,
    p_expires_at: iso(until),
  });

export const revokeGrant = (id: string) => rpc('revoke_file_grant', { p_grant_id: id });

export const storageUsage = () => rpc<StorageUsage>('storage_usage');

// Everybody who has downloaded this file, or everything that somebody has downloaded, the newest first.
export async function listDownloads(of: { fileId?: string; userId?: string }): Promise<Download[]> {
  let query = supabase
    .from('file_views')
    .select(`id, file_id, file_name, user_id, device_name, signed_in_at, viewed_at, finished_at, user:profiles!user_id(${PERSON})`);
  if (of.fileId) query = query.eq('file_id', of.fileId);
  if (of.userId) query = query.eq('user_id', of.userId);
  const rows = await run<Download[]>(query.order('viewed_at', { ascending: false }).limit(200));
  return rows.map((row) => ({ ...row, user: one(row.user) }));
}

type FileTarget = { folderId?: string; fileId?: string };
const targetValues = (target: FileTarget) => ({ p_folder_id: target.folderId ?? null, p_file_id: target.fileId ?? null });

// Whether only the people see it with whom it is shared itself, and not those with whom the folder around it is shared.
export const setHidden = (target: FileTarget, hidden: boolean) =>
  rpc('set_hidden', { p_hidden: hidden, ...targetValues(target) });

export interface SeenThroughFolder {
  user_id: string;
  name: string;
  folder_id: string;
  folder_name: string;
  expires_at: string | null;
}

// Who sees it because a folder around it is shared, or would, if it is hidden.
export const seenThroughFolders = (target: FileTarget) =>
  rpc<SeenThroughFolder[]>('seen_through_folders', targetValues(target));

// ---------------------------------------------------------------------------
// Accounts (owner)
// ---------------------------------------------------------------------------

const ACCOUNT_SELECT = '*, device:device_sessions(device_name, signed_in_at, last_seen_at, app_version)';

function normalizeAccount(row: Record<string, unknown>): Account {
  return {
    ...(row as unknown as Account),
    features: (row.features as Feature[] | null) ?? [],
    device: one(row.device as Account['device']),
  };
}

export async function listAccounts(): Promise<Account[]> {
  const rows = await run<Record<string, unknown>[]>(
    supabase.from('profiles').select(ACCOUNT_SELECT).order('role').order('display_name'),
  );
  return rows.map(normalizeAccount);
}

export async function getAccount(id: string): Promise<Account | null> {
  const row = await run<Record<string, unknown> | null>(
    supabase.from('profiles').select(ACCOUNT_SELECT).eq('id', id).maybeSingle(),
  );
  return row ? normalizeAccount(row) : null;
}

export async function listMembers(): Promise<Account[]> {
  return (await listAccounts()).filter((a) => a.role === 'member');
}

export const updateAccount = (id: string, displayName: string | null, features: Feature[] | null) =>
  rpc('owner_update_account', { p_user_id: id, p_display_name: displayName, p_features: features });

// Everybody chooses their own. The owner can also change those of others.
export const setNickname = (nickname: string, userId: string | null = null) =>
  rpc('set_nickname', { p_nickname: clean(nickname), p_user_id: userId });

export const setAccountActive = (id: string, active: boolean) =>
  rpc('owner_set_active', { p_user_id: id, p_active: active });

export const signOutAccount = (id: string) => rpc('owner_sign_out_user', { p_user_id: id });

export const setAccountLock = (id: string, needsLock: boolean) =>
  rpc('owner_set_lock', { p_user_id: id, p_needs_lock: needsLock });

async function accountsFunction<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error, response } = await supabase.functions.invoke('admin-accounts', { body });
  if (!error) return data as T;
  const refusal = await response?.json().catch(() => null);
  if (refusal?.error === 'unknown_action') throw new AppError('old_server', t.errors.oldServer);
  if (typeof refusal?.message === 'string') throw new AppError(String(refusal.error ?? 'error'), refusalText(refusal.message));
  // Without a response, the reason why the request failed is in `context`.
  throw toAppError(error.context ?? error, response?.status ?? 0);
}

export interface NewAccount {
  username: string;
  password: string;
  display_name: string;
  features: Feature[];
  needs_lock: boolean;
}

export const createAccount = (account: NewAccount) =>
  accountsFunction<{ user_id: string; username: string }>({ action: 'create', ...account });

export const changeUsername = (userId: string, username: string) =>
  accountsFunction<{ username: string }>({ action: 'change_username', user_id: userId, username });

export const resetPassword = (userId: string, password: string) =>
  accountsFunction({ action: 'reset_password', user_id: userId, password });

export const deleteAccount = (userId: string) => accountsFunction({ action: 'delete', user_id: userId });

// ---------------------------------------------------------------------------
// Messages from the owner
// ---------------------------------------------------------------------------

// The owner gets everything, a member the messages that were sent to this account.
const messages = () =>
  supabase
    .from('messages')
    .select(`id, body, created_at, recipients:message_recipients(user_id, confirmed_at, user:profiles!user_id(${PERSON}))`);

const normalizeMessage = (row: Message): Message => ({
  ...row,
  recipients: row.recipients.map((r) => ({ ...r, user: one(r.user) })),
});

export async function listMessages(): Promise<Message[]> {
  const rows = await run<Message[]>(messages().order('created_at', { ascending: false }).limit(100));
  return rows.map(normalizeMessage);
}

export async function getMessage(id: string): Promise<Message | null> {
  const row = await run<Message | null>(messages().eq('id', id).maybeSingle());
  return row ? normalizeMessage(row) : null;
}

export const sendMessage = (userIds: string[], body: string) =>
  rpc<string>('send_message', { p_user_ids: userIds, p_body: body });

export const confirmMessage = (id: string) => rpc('confirm_message', { p_message_id: id });

export const deleteMessage = (id: string) => rpc('delete_message', { p_message_id: id });

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const listNotifications = () =>
  run<AppNotification[]>(
    supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100),
  );

export async function unreadCount(): Promise<number> {
  const { count, error, status } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (error) throw toAppError(error, status);
  return count ?? 0;
}

export const markNotificationsRead = (ids?: string[]) =>
  rpc('mark_notifications_read', { p_ids: ids ?? null });
