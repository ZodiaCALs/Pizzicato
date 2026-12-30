import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EVERY, isDue, isNewer, readNotes, readRelease, SOON } from '../src/lib/update-core.ts';

const SHA = 'AB'.repeat(32);
const page = 'https://github.com/ZodiaCALs/Pizzicato/releases/tag/v1.0.3';
const apk = {
  name: 'pizzicato-1.0.3.apk',
  size: 48_000_000,
  digest: `sha256:${SHA}`,
  browser_download_url: 'https://github.com/ZodiaCALs/Pizzicato/releases/download/v1.0.3/pizzicato-1.0.3.apk',
};
const release = { tag_name: 'v1.0.3', html_url: page, body: 'New things', draft: false, prerelease: false, assets: [apk] };

describe('versions', () => {
  it('are compared number by number', () => {
    for (const [a, b] of [['1.0.3', '1.0.2'], ['1.0.10', '1.0.9'], ['1.1', '1.0.9'], ['2.0.0', '1.9.9'], ['1.0.2.1', '1.0.2'], ['v1.0.3', '1.0.2']]) {
      assert.ok(isNewer(a, b), `${a} ${b}`);
      assert.ok(!isNewer(b, a), `${b} ${a}`);
    }
    for (const [a, b] of [['1.0.2', '1.0.2'], ['1.0', '1.0.0']]) assert.ok(!isNewer(a, b), `${a} ${b}`);
  });
});

describe('what GitHub says about the newest release', () => {
  it('has all that the app needs', () => {
    assert.deepEqual(readRelease({ ...release, assets: [{ name: 'notes.txt' }, apk] }, '1.0.2'), {
      update: {
        version: '1.0.3',
        url: apk.browser_download_url,
        size: 48_000_000,
        sha256: SHA.toLowerCase(),
        notes: 'New things',
        page,
      },
      coming: null,
    });
  });

  it('is not a new version when it is the same one, an older one, or not meant for everybody', () => {
    const nothing = { update: null, coming: null };
    assert.deepEqual(readRelease(release, '1.0.3'), nothing);
    assert.deepEqual(readRelease(release, '1.0.4'), nothing);
    assert.deepEqual(readRelease({ ...release, draft: true }, '1.0.2'), nothing);
    assert.deepEqual(readRelease({ ...release, prerelease: true }, '1.0.2'), nothing);
    assert.deepEqual(readRelease({ ...release, tag_name: 'nightly' }, '1.0.2'), nothing);
  });

  it('can be a version whose APK is still being built', () => {
    const coming = { update: null, coming: '1.0.3' };
    assert.deepEqual(readRelease({ ...release, assets: [] }, '1.0.2'), coming);
    assert.deepEqual(readRelease({ ...release, assets: undefined }, '1.0.2'), coming);
    assert.deepEqual(readRelease({ ...release, assets: [{ name: 'notes.txt' }, { ...apk, size: 0 }] }, '1.0.2'), coming);
  });

  it('can also be something else', () => {
    for (const answer of [null, {}, [], 'Not Found', { message: 'API rate limit exceeded' }]) {
      assert.deepEqual(readRelease(answer, '1.0.2'), { update: null, coming: null });
    }
    assert.equal(readRelease({ ...release, body: null, assets: [{ ...apk, digest: null }] }, '1.0.2').update?.sha256, null);
  });
});

describe('the next time to ask', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');

  it('is at once in a new app, and then when its time has come', () => {
    assert.ok(isDue(null, now));
    assert.ok(!isDue(now + SOON, now));
    assert.ok(!isDue(now + EVERY, now));
    assert.ok(isDue(now, now) && isDue(now - 1, now));
  });

  it('is also at once when the clock of the phone was wrong before', () => {
    assert.ok(isDue(now + EVERY + 1, now));
    assert.ok(isDue(now + 365 * 24 * 3_600_000, now));
  });
});

describe('what is new', () => {
  it('is shown without the signs that GitHub draws, and without how to install it', () => {
    const notes = [
      'Version 1.0.3 of the app.',
      '',
      '## New',
      '- **Meetings**: suggest [another time](https://example.com).',
      '* `Files` can be hidden',
      '1. One more',
      '',
      '**Install it**',
      '1. Open the file on the phone.',
      '',
      '**For the server:**',
      'Nothing to do.',
      '',
      '<sub>SHA-256: 0123abcd</sub>',
    ].join('\r\n');
    assert.deepEqual(readNotes(notes), [
      { kind: 'text', text: 'Version 1.0.3 of the app.' },
      { kind: 'title', text: 'New' },
      { kind: 'point', text: 'Meetings: suggest another time.' },
      { kind: 'point', text: 'Files can be hidden' },
      { kind: 'point', text: 'One more' },
      { kind: 'title', text: 'For the server:' },
      { kind: 'text', text: 'Nothing to do.' },
    ]);
    assert.deepEqual(readNotes(''), []);
  });
});
