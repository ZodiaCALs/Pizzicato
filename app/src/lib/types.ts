export type Role = 'owner' | 'member';
export type Feature = 'rooms' | 'meetings' | 'rentals' | 'files' | 'location';
export type RequestKind = 'room' | 'meeting' | 'location' | 'rental';
export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export const FEATURES: Feature[] = ['rooms', 'meetings', 'rentals', 'files', 'location'];

// Who does something about a request, or has to.
export type Side = Role;

export interface Profile {
  id: string;
  username: string;
  display_name: string; // the name that the owner has given
  nickname?: string | null; // the one that the person has chosen
  role: Role;
  features: Feature[];
  // Both are missing from a server that is older than version 1.0.1.
  needs_lock?: boolean; // whether the app asks for a fingerprint, a face or the PIN
  owner_name?: string;
}

export interface Person {
  display_name: string; // what this person is called: the nickname, if there is one
  username: string;
}

export interface DeviceSession {
  device_name: string | null;
  signed_in_at: string;
  last_seen_at: string;
  app_version: string | null; // not known before 1.0.2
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
  booked_until: string | null; // when it was to end, if it was completed before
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

// What one side would like to change, until the other one has answered: another time for a meeting, or more time for a
// visit or a rental.
export interface RequestChange {
  id: string;
  by_owner: boolean;
  starts_at: string | null; // only for meetings
  ends_at: string;
  instead_of: string; // the start of the meeting so far, or the end of the visit or the rental
  note: string | null;
  created_at: string;
  answer: 'agreed' | 'declined' | 'replaced' | 'taken_back' | 'closed' | null;
  answer_note: string | null;
  agreed_until: string | null; // if the owner has given less time than asked for
  there: MeetingDetails['there'];
}

export interface RequestRow {
  id: string;
  kind: RequestKind;
  requester_id: string;
  status: RequestStatus;
  waits_for: Side | null; // who has to answer next
  purpose: string | null;
  response: string | null;
  decided_at: string | null;
  cancelled_at: string | null;
  completed_at: string | null; // before its time was over
  completed_by: Side | null;
  created_at: string;
  updated_at: string;
  requester: Person | null;
  room: RoomDetails | null;
  location: LocationDetails | null;
  rental: RentalDetails | null;
  meeting: MeetingDetails | null;
  changes: RequestChange[]; // the oldest first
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
  is_hidden: boolean; // only the people see it with whom it is shared itself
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
  is_hidden: boolean;
  created_at: string;
}

// A member has loaded a file onto a phone.
export interface Download {
  id: number;
  file_id: string | null; // none once the file is deleted
  file_name: string | null;
  user_id: string;
  device_name: string | null;
  signed_in_at: string | null; // since when the account was signed in on that phone
  viewed_at: string;
  finished_at: string | null; // none if it was broken off
  user: Person | null;
}

export interface FileGrant {
  id: string;
  user_id: string;
  folder_id: string | null;
  file_id: string | null;
  expires_at: string | null;
  created_at: string;
}

// A text from the owner that members have to confirm. A member only sees one recipient: himself or herself.
export interface Message {
  id: string;
  body: string;
  created_at: string;
  recipients: { user_id: string; confirmed_at: string | null; user: Person | null }[];
}

export interface AppNotification {
  id: string;
  title: string;
  body: string | null;
  request_id: string | null;
  message_id?: string | null;
  page?: 'location' | null; // what it is about, when it is not a request
  read_at: string | null;
  created_at: string;
}

export interface MapPoint {
  latitude: number;
  longitude: number;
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

// A place that a member shares with the owner.
export interface MemberPlace extends SharedLocation {
  user_id: string;
  access_until: string;
  user: Person | null;
}

// The owner has asked this member for a place.
export interface LocationAsk {
  user_id: string;
  message: string | null;
  created_at: string;
  user: Person | null;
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
