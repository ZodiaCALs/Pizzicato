// Says what comes from the server, errors and notifications, in the app's language. The server writes in
// English, so this finds out which of the English texts it is, takes out what the server has filled in,
// and puts that into the translation. See the end of en.ts for how the texts are written.
import { fmtMinutes } from '../lib/format.ts';
import { en } from './en.ts';
import { t } from './index.ts';

// What stands for one of the words in braces. Names can be anything.
const FORMS: Record<string, string> = {
  number: '\\d+',
  duration: '\\d+ (?:min|days?|h(?: \\d+ min)?)',
  time: '\\{time [^}]*\\}', // see fillTimes()
};
const NAME = '[\\s\\S]+?';

const WORD = /\{([a-z]+)\d?\}/g;

interface Pattern {
  find: RegExp;
  words: string[]; // in the order in which they come in the English text
  translation: () => string;
}

function patternOf(english: string, translation: () => string): Pattern {
  const words: string[] = [];
  const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let find = '';
  let end = 0;
  for (const { 0: word, 1: kind, index } of english.matchAll(WORD)) {
    const before = literal(english.slice(end, index));
    // Nobody has to write a message, and then the space before it is missing as well.
    find += kind === 'message' ? `${before.trimEnd()}(?: ([\\s\\S]+))?` : `${before}(${FORMS[kind] ?? NAME})`;
    words.push(word);
    end = index + word.length;
  }
  return { find: new RegExp(`^${find}${literal(english.slice(end))}$`), words, translation };
}

// "With {name}: {time}. It was {time2}." also fits "With {name}: {time}. {message}", so longer texts come first.
function patternsOf(section: 'refusals' | 'news' | 'newsText'): Pattern[] {
  const texts = Object.entries(en[section]).sort(([, a], [, b]) => b.length - a.length);
  return texts.map(([key, english]) => patternOf(english, () => (t[section] as Record<string, string>)[key]));
}

const patterns: Partial<Record<'refusals' | 'news' | 'newsText', Pattern[]>> = {};

function translate(section: 'refusals' | 'news' | 'newsText', text: string): string {
  if (t[section] === en[section]) return text;
  patterns[section] ??= patternsOf(section);
  for (const { find, words, translation } of patterns[section]) {
    const found = find.exec(text);
    if (!found) continue;
    const written = translation().replace(WORD, (word, kind: string) => {
      const value = found[words.indexOf(word) + 1] ?? '';
      return kind === 'duration' ? fmtMinutes(minutesIn(value)) : value;
    });
    return written.trimEnd(); // without a message, the space before it is left over
  }
  return text; // from a server that is newer than this app, or from another service
}

// Back from "1 h 30 min" to 90.
function minutesIn(duration: string): number {
  const minutes: Record<string, number> = { min: 1, h: 60, day: 1440, days: 1440 };
  return [...duration.matchAll(/(\d+) (\w+)/g)].reduce((sum, [, n, unit]) => sum + Number(n) * minutes[unit], 0);
}

// Why the server did not do something.
export const refusalText = (text: string) => translate('refusals', text);

// A notification. Its times stay marked (see fillTimes).
export function newsText(title: string, body: string | null): { title: string; body: string } {
  // Then the body is the reason or the message, as the owner has written it.
  const isTyped = title.endsWith(' declined') || title === en.news.message;
  return { title: translate('news', title), body: body && !isTyped ? translate('newsText', body) : (body ?? '') };
}
