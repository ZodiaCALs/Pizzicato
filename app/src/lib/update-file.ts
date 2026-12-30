// The APK of a new version on this phone: loaded in small parts, looked at, and handed to Android's installer.
import * as Application from 'expo-application';
import { Directory, File, Paths } from 'expo-file-system';
import { fetch } from 'expo/fetch'; // that of React Native is slow with bytes

import { t } from '@/text';

import appUpdate from '../../modules/app-update';

import { AppError, toAppError } from './errors';
import type { Update } from './update-core';

const PART = 512 * 1024; // to begin with
const LARGEST = 4 * 1024 * 1024; // where the connection is quick
const QUICK = 4_000;
const PATIENCE = 90_000; // for one part, on a slow connection
const ATTEMPTS = 5;
const SPARE = 50 * 1024 * 1024; // Android needs some room as well

/** Whether this copy of the app can install anything. */
export const CAN_INSTALL = appUpdate !== null;

/** What is wrong with an APK that is not damaged: another try does not help. */
export const UNFIT = ['unsuitable', 'other_key'];

const folder = () => new Directory(Paths.cache, 'updates');
// Another file of the same version has another name, so that nobody goes on with the wrong one.
const fileOf = ({ version, sha256 }: Update) => new File(folder(), `pizzicato-${version}-${sha256?.slice(0, 8) ?? 'unknown'}.apk`);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadPart(url: string, first: number, last: number, stop: AbortSignal) {
  const response = await fetch(url, {
    headers: { Range: `bytes=${first}-${last}`, 'Accept-Encoding': 'identity' },
    signal: AbortSignal.any([stop, AbortSignal.timeout(PATIENCE)]),
  });
  if (response.status !== 206) throw new AppError('network', t.update.noAnswer);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== last - first + 1) throw new AppError('network', t.errors.network);
  return { bytes, url: response.url };
}

/** How much of it is here already, from 0 to 1. */
export function loadedPart(update: Update): number {
  const file = fileOf(update);
  return file.exists ? Math.min(file.size / update.size, 1) : 0;
}

/** Goes on where it stopped the last time, also if the app was closed since. `stop` ends it, and what is here stays. */
export async function loadUpdate(update: Update, onPart: (fraction: number) => void, stop: AbortSignal): Promise<void> {
  const file = fileOf(update);
  if (!folder().exists) folder().create({ intermediates: true, idempotent: true });
  if (file.exists && file.size > update.size) file.delete();
  if (!file.exists) file.create();
  if (Paths.availableDiskSpace < update.size - file.size + SPARE) throw new AppError('no_space', t.update.noSpace);

  let from = update.url;
  let part = PART;
  let failures = 0;
  while (file.size < update.size) {
    onPart(file.size / update.size);
    const started = Date.now();
    try {
      const { bytes, url } = await loadPart(from, file.size, Math.min(file.size + part, update.size) - 1, stop);
      await file.write(bytes, { append: true });
      failures = 0;
      // GitHub sends every request on to another server. The next one can go there at once.
      from = url || from;
      if (Date.now() - started < QUICK) part = Math.min(part * 2, LARGEST);
    } catch (error) {
      if (stop.aborted) return;
      failures += 1;
      if (failures === ATTEMPTS) throw toAppError(error);
      from = update.url; // the other address is only good for some time
      part = PART;
      await wait(1000 * failures);
    }
    if (stop.aborted) return;
  }
  await check(update, file);
}

// Android would refuse a wrong one too, but it does not say why.
async function check(update: Update, file: File): Promise<void> {
  const seen = await appUpdate?.look(decodeURIComponent(file.uri.replace(/^file:\/\//, '')));
  const app = seen?.app;
  if (update.sha256 ? seen?.sha256 !== update.sha256 : !app) {
    file.delete(); // so that the next try begins anew
    throw new AppError('damaged', t.update.damaged);
  }
  const isRight =
    app?.packageName === Application.applicationId &&
    app.versionName === update.version &&
    app.versionCode >= Number(Application.nativeBuildVersion);
  if (!isRight) throw new AppError('unsuitable', t.update.unsuitable);
  if (app.isSameKey === false) throw new AppError('other_key', t.update.otherKey);
}

/** Android then asks whether to install it. False when the phone does not let the app do this. */
export async function installUpdate(update: Update): Promise<boolean> {
  return (await appUpdate?.install(fileOf(update).contentUri)) ?? false;
}

/** After the update, or when there is a newer one. */
export function deleteUpdates(except: Update | null): void {
  if (!folder().exists) return;
  const kept = except && fileOf(except).name;
  for (const entry of folder().list()) if (entry.name !== kept) entry.delete();
}
