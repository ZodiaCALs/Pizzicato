import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  base64ToBytes,
  bytesToBase64,
  CHUNK_BYTES,
  chunkCount,
  fileKind,
  fileType,
  PICKER_CACHES,
  safeFileName,
} from '../src/lib/files-core.ts';

describe('base64', () => {
  it('matches Node for every padding case', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 100, 1000, 65537]) {
      const bytes = new Uint8Array(randomBytes(length));
      const expected = Buffer.from(bytes).toString('base64');
      assert.equal(bytesToBase64(bytes), expected, `encode ${length}`);
      assert.deepEqual(Buffer.from(base64ToBytes(expected)), Buffer.from(bytes), `decode ${length}`);
    }
  });

  it('decodes text with line breaks', () => {
    assert.deepEqual(Buffer.from(base64ToBytes('aGVs\nbG8=')).toString(), 'hello');
  });

  it('gives parts that can be joined without padding', () => {
    const bytes = new Uint8Array(randomBytes(CHUNK_BYTES * 2 + 1234));
    const parts = [];
    for (let i = 0; i < chunkCount(bytes.length); i++) {
      parts.push(bytesToBase64(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)));
    }
    assert.equal(parts.length, 3);
    assert.ok(!parts[0].includes('=') && !parts[1].includes('='));
    assert.equal(parts.join(''), Buffer.from(bytes).toString('base64'));
  });
});

describe('chunks', () => {
  it('stays within the database limits', () => {
    assert.equal(CHUNK_BYTES % 3, 0);
    assert.ok(CHUNK_BYTES <= 524288);
    assert.equal(chunkCount(1), 1);
    assert.equal(chunkCount(CHUNK_BYTES), 1);
    assert.equal(chunkCount(CHUNK_BYTES + 1), 2);
    assert.ok(chunkCount(26214400) <= 400);
    assert.ok(chunkCount(26214400) >= Math.ceil(26214400 / 524288));
  });
});

describe('file names and types', () => {
  it('makes names safe for the cache', () => {
    assert.equal(safeFileName('a/b\\c:d*?.pdf'), 'a_b_c_d_.pdf');
    assert.equal(safeFileName('..hidden'), '_hidden');
    assert.equal(safeFileName('   '), 'file');
    const long = safeFileName(`${'x'.repeat(300)}.docx`);
    assert.equal(long.length, 120);
    assert.ok(long.endsWith('.docx'));
  });

  it('goes by the name of a file when the phone does not know its type', () => {
    assert.equal(fileType('Score.PDF'), 'application/pdf');
    assert.equal(fileType('photo.jpeg', ''), 'image/jpeg');
    assert.equal(fileType('setlist.txt', 'application/octet-stream'), 'text/plain');
    assert.equal(fileType('noextension', null), 'application/octet-stream');
    assert.equal(fileType('scan.pdf', 'image/png'), 'image/png');
  });

  it('tells the kinds of files apart', () => {
    assert.equal(fileKind('image/png'), 'image');
    assert.equal(fileKind('application/pdf'), 'pdf');
    assert.equal(fileKind('application/x-unknown'), 'other');
  });
});

describe('the copies that pickers leave behind', () => {
  it('are in the folders that the libraries use', () => {
    const code = (path: string) => readFileSync(new URL(`../node_modules/${path}`, import.meta.url), 'utf8');
    const android = 'android/src/main/java/expo/modules';
    const [files, photos, smaller] = PICKER_CACHES;
    assert.match(
      code(`expo-document-picker/${android}/documentpicker/DocumentPickerModule.kt`),
      new RegExp(`cacheDir,\\s*"${files}"`),
    );
    assert.match(code(`expo-image-picker/${android}/imagepicker/ImagePickerConstants.kt`), new RegExp(`CACHE_DIR_NAME = "${photos}"`));
    assert.match(code(`expo-image-manipulator/${android}/imagemanipulator/FileUtils.kt`), new RegExp(`cacheDirectory, "${smaller}"`));
  });
});
