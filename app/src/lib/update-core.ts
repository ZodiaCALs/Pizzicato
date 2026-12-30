// Reads what GitHub says about the newest release, and when to ask it again (see update.ts).

/** How often the app looks by itself. */
export const EVERY = 12 * 3_600_000;
/** After no answer, or while the APK of a new version is still being built. */
export const SOON = 3_600_000;

/** A time that is too far away comes from a clock that was wrong. */
export const isDue = (nextAt: number | null, now: number) => nextAt === null || now >= nextAt || nextAt > now + EVERY;

export interface Update {
  version: string; // "1.0.3"
  url: string; // of the APK
  size: number;
  sha256: string | null; // GitHub knows it for every file since 2025
  notes: string; // as written on the page of the release
  page: string;
}

interface Release {
  tag_name?: unknown;
  html_url?: unknown;
  body?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  assets?: { name?: unknown; size?: unknown; digest?: unknown; browser_download_url?: unknown }[];
}

const numbers = (version: string) => version.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);

/** Whether the first version is newer than the second one. */
export function isNewer(version: string, than: string): boolean {
  const [a, b] = [numbers(version), numbers(than)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference) return difference > 0;
  }
  return false;
}

export interface Found {
  update: Update | null;
  coming: string | null; // the version, while there is no APK of it
}

/** The newest release, if it is newer than this app. GitHub adds the APK some minutes after somebody has published it. */
export function readRelease(answer: unknown, current: string): Found {
  const release = answer as Release | null;
  const version = typeof release?.tag_name === 'string' ? release.tag_name.replace(/^v/i, '') : '';
  if (!/^\d+(\.\d+)+$/.test(version) || !isNewer(version, current) || release?.draft || release?.prerelease) {
    return { update: null, coming: null };
  }
  const apk = release?.assets?.find((a) => typeof a.name === 'string' && a.name.endsWith('.apk'));
  if (typeof apk?.browser_download_url !== 'string' || typeof apk.size !== 'number' || apk.size <= 0) {
    return { update: null, coming: version };
  }
  const [, sha256 = null] = /^sha256:([0-9a-f]{64})$/i.exec(String(apk.digest)) ?? [];
  const update = {
    version,
    url: apk.browser_download_url,
    size: apk.size,
    sha256: sha256?.toLowerCase() ?? null,
    notes: typeof release?.body === 'string' ? release.body : '',
    page: typeof release?.html_url === 'string' ? release.html_url : '',
  };
  return { update, coming: null };
}

export interface NoteLine {
  kind: 'title' | 'point' | 'text';
  text: string;
}

const plain = (text: string) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // only the words of a link
    .replace(/\*\*|__|`/g, '')
    .trim();

/** What is new, line by line, without the signs that GitHub draws. How to install it is of no use inside the app, and the
 * small print neither, which is written in HTML. */
export function readNotes(notes: string): NoteLine[] {
  const lines: NoteLine[] = [];
  let isSkipped = false;
  for (const line of notes.split(/\r?\n/).map((l) => l.trim())) {
    if (!line || line.startsWith('<')) continue;
    const title = /^#{1,6}\s+(.+)$/.exec(line)?.[1] ?? /^\*\*([^*]+)\*\*:?$/.exec(line)?.[1];
    if (title) isSkipped = /^install/i.test(plain(title));
    if (isSkipped) continue;
    if (title) lines.push({ kind: 'title', text: plain(title) });
    else {
      const point = /^(?:[-*•]|\d+\.)\s+(.+)$/.exec(line)?.[1];
      lines.push(point ? { kind: 'point', text: plain(point) } : { kind: 'text', text: plain(line) });
    }
  }
  return lines;
}
