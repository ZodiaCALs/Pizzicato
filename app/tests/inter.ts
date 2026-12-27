// What the app's font can write, and how wide that is, read from its files.
import { readFileSync } from 'node:fs';

export interface Font {
  has(letter: string): boolean;
  /** How wide a text is, in times the size of its letters. Letters that Inter does not have are square. */
  widthOf(text: string): number;
}

export function inter(name: '400Regular' | '600SemiBold'): Font {
  const file = new URL(`../node_modules/@expo-google-fonts/inter/${name}/Inter_${name}.ttf`, import.meta.url);
  const data = readFileSync(file);
  const tables = new Map<string, number>();
  for (let i = 0; i < data.readUInt16BE(4); i += 1) {
    const entry = 12 + 16 * i;
    tables.set(data.toString('latin1', entry, entry + 4), data.readUInt32BE(entry + 8));
  }

  // The table of letters has several parts. The one in format 12 has all of them.
  const cmap = tables.get('cmap')!;
  const parts = Array.from({ length: data.readUInt16BE(cmap + 2) }, (_, i) => cmap + data.readUInt32BE(cmap + 8 + 8 * i));
  const all = parts.find((part) => data.readUInt16BE(part) === 12)!;
  const groups = Array.from({ length: data.readUInt32BE(all + 12) }, (_, i) => all + 16 + 12 * i);
  const glyphOf = (letter: string): number => {
    const code = letter.codePointAt(0)!;
    const group = groups.find((g) => code >= data.readUInt32BE(g) && code <= data.readUInt32BE(g + 4));
    return group === undefined ? 0 : data.readUInt32BE(group + 8) + code - data.readUInt32BE(group);
  };

  const unit = data.readUInt16BE(tables.get('head')! + 18);
  const widths = data.readUInt16BE(tables.get('hhea')! + 34);
  const widthOfGlyph = (glyph: number) => data.readUInt16BE(tables.get('hmtx')! + 4 * Math.min(glyph, widths - 1)) / unit;

  return {
    has: (letter) => glyphOf(letter) > 0,
    widthOf: (text) => [...text].reduce((sum, letter) => sum + (glyphOf(letter) ? widthOfGlyph(glyphOf(letter)) : 1), 0),
  };
}
