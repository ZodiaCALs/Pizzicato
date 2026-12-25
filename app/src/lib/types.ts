export type Role = 'owner' | 'member';
export type Feature = 'rooms' | 'meetings' | 'rentals' | 'files' | 'location';
export type RequestKind = 'room' | 'meeting' | 'location' | 'rental';
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export const FEATURES: { key: Feature; label: string; description: string }[] = [
  { key: 'rooms', label: 'Rooms', description: 'Ask to enter rooms' },
  { key: 'meetings', label: 'Meetings', description: 'Book a time to meet you' },
  { key: 'rentals', label: 'Rentals', description: 'Borrow items from the catalog' },
  { key: 'files', label: 'Files', description: 'See files shared with them' },
  { key: 'location', label: 'Location', description: 'Ask to see your location' },
];

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  features: Feature[];
}

export interface DeviceSession {
  device_name: string | null;
  signed_in_at: string;
  last_seen_at: string;
}

export interface Account extends Profile {
  is_active: boolean;
  timezone: string | null; // of the phone they use, once they have signed in
  created_at: string;
  sessions_revoked_at: string | null;
  device: DeviceSession | null;
}

export interface MovedItem {
  name: string;
  quantity: number;
  direction: 'in' | 'out';
}

export interface RoomDetails {
  room_id: string | null;
  room_name: string;
  starts_at: string;
  ends_at: string;
  visitor_count: number;
  visitor_names: string | null;
  items_moved: MovedItem[];
  unlock_from: string | null;
  unlock_until: string | null;
}

export interface LocationDetails {
  requested_minutes: number;
  access_from: string | null;
  access_until: string | null;
  revoked_at: string | null;
}

export interface RentalDetails {
  item_id: string | null;
  item_name: string;
  quantity: number;
  pickup_at: string;
  return_at: string;
  agreed_to_rules: boolean;
  picked_up_at: string | null;
  returned_at: string | null;
  return_note: string | null;
}

// A time on somebody's clock, without a time zone: "2026-12-25T23:00".
export type ClockTime = string;

export type MeetBy = 'in_person' | 'phone' | 'video';

export interface MeetingDetails {
  starts_at: string;
  ends_at: string;
  meet_by: MeetBy;
  details: string | null; // a place, a phone number or a link
  asked_for: string | null; // when the owner chose another time
  // The same meeting on the clock of the other person: the owner's for members, the member's for the owner.
  there: { name: string | null; timezone: string; starts_at: ClockTime; ends_at: ClockTime } | null;
}

export interface RequestRow {
  id: string;
  kind: RequestKind;
  requester_id: string;
  status: RequestStatus;
  purpose: string | null;
  response: string | null;
  decided_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  requester: { display_name: string; username: string } | null;
  room: RoomDetails | null;
  location: LocationDetails | null;
  rental: RentalDetails | null;
  meeting: MeetingDetails | null;
}

// Part of the owner's week, such as Monday to Friday from "09:00" to "17:00". 1 is Monday.
// An end that is not after the start is on the next day.
export interface HoursBlock {
  weekdays: number[];
  starts: string;
  ends: string;
}

export interface DaysOff {
  first: string; // "2026-12-24"
  last: string;
}

export interface MeetingSettings {
  hours: HoursBlock[];
  days_off: DaysOff[];
  timezone: string | null; // where the hours count; none before they are saved for the first time
  max_minutes: number;
  notice_minutes: number;
}

export interface Room {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  is_active: boolean;
  created_at: string;
}

export interface Item {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  quantity: number;
  rules: string | null;
  is_visible: boolean;
  created_at: string;
  updated_at: string;
  available_now: number;
  photo: { updated_at: string } | null;
}

export interface Folder {
  id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
}

export interface FileRow {
  id: string;
  folder_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: number;
  chunk_count: number;
  is_complete: boolean;
  created_at: string;
}

export interface FileGrant {
  id: string;
  user_id: string;
  folder_id: string | null;
  file_id: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string | null;
  request_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface Place {
  label: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface SharedLocation extends Place {
  note: string | null;
  updated_at: string;
}

export interface SavedPlace extends Place {
  id: string;
  created_at: string;
}

export type OwnerLocationResult =
  | { status: 'ok' | 'not_set'; access_until?: string; location: SharedLocation | null }
  | { status: 'no_access'; pending: boolean }
  | { status: 'not_allowed' };

export interface StorageUsage {
  database_bytes: number;
  file_bytes: number;
  file_count: number;
  photo_bytes: number;
}
