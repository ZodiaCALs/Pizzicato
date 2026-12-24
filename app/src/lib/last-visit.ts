// What the app showed last: the signed-in profile and the main lists. The next
// start draws them at once and asks the server afterwards.
import * as Application from 'expo-application';

import { packLists, unpackLists, type PackedList } from './cached';
import { queryClient } from './query';
import { deleteSaved, readSaved, writeSaved } from './store';
import type { Profile } from './types';

const NAME = 'last-visit';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
// Another version of the app may expect other data.
const BUILD = `${Application.nativeApplicationVersion} (${Application.nativeBuildVersion})`;

interface Visit {
  build: string;
  at: number;
  profile: Profile;
  lists: PackedList[];
}

export function saveVisit(profile: Profile): void {
  const visit: Visit = { build: BUILD, at: Date.now(), profile, lists: packLists(queryClient) };
  writeSaved(NAME, visit);
}

// Read once and then deleted: if something in it ever stopped the app, the next
// start would be a normal one.
export function takeVisit(): Profile | null {
  const visit = readSaved(NAME) as Visit | null;
  if (!visit) return null;
  deleteSaved(NAME);
  if (visit.build !== BUILD || Date.now() - visit.at > MAX_AGE) return null;
  unpackLists(queryClient, visit.lists);
  return visit.profile;
}

export function forgetVisit(): void {
  deleteSaved(NAME);
}
