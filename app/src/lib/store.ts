// Small JSON files on this phone that can be read while the first screen is
// drawn. They are never part of a backup, and Android may delete them when
// space is short.
import { File, Paths } from 'expo-file-system';

const fileFor = (name: string) => new File(Paths.cache, `${name}.json`);

export function readSaved(name: string): unknown {
  try {
    const file = fileFor(name);
    return file.exists ? JSON.parse(file.textSync()) : null;
  } catch {
    return null; // cut off while it was written
  }
}

export function writeSaved(name: string, value: unknown): void {
  try {
    fileFor(name).writeSync(JSON.stringify(value));
  } catch {
    deleteSaved(name); // no space left
  }
}

export function deleteSaved(name: string): void {
  try {
    const file = fileFor(name);
    if (file.exists) file.delete();
  } catch {
    // Android already deleted it.
  }
}
