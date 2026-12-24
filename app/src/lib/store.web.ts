// Browser version of store.ts.
const nameFor = (name: string) => `pizzicato.${name}`;

export function readSaved(name: string): unknown {
  try {
    return JSON.parse(globalThis.localStorage.getItem(nameFor(name)) ?? 'null');
  } catch {
    return null;
  }
}

export function writeSaved(name: string, value: unknown): void {
  try {
    globalThis.localStorage.setItem(nameFor(name), JSON.stringify(value));
  } catch {
    deleteSaved(name); // no space left
  }
}

export function deleteSaved(name: string): void {
  globalThis.localStorage?.removeItem(nameFor(name));
}
