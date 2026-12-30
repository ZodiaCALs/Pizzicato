import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, it } from 'node:test';

import {
  dayPerLine,
  fmtAgo,
  fmtBytes,
  fmtDateTime,
  fmtDay,
  fmtDistance,
  fmtMinutes,
  fmtRange,
  fmtTimeLeft,
} from '../src/lib/format.ts';
import { daysText, hoursText } from '../src/lib/meetings.ts';
import { clockDifference, nameCities, otherTime, zoneName, zoneTime } from '../src/lib/zones.ts';
import { LANGUAGES, pickLanguage, setLanguage, t, tagOf, type Language, type Texts } from '../src/text/index.ts';
import { newsText, refusalText } from '../src/text/server.ts';
import { inter } from './inter.ts';

const { LANGUAGES: IN_ANDROID } = createRequire(import.meta.url)('../plugins/withLanguages.js');

const textsIn = (language: Language): Texts => {
  setLanguage(language);
  return { ...t };
};
const en = textsIn('en');
const OTHERS = LANGUAGES.map(({ value }) => value).filter((language) => language !== 'en');

afterEach(() => {
  setLanguage('en');
  nameCities(null);
});

type Text = string | number | string[] | ((...values: unknown[]) => string);

// Every text with its name, as in "settings.title".
function* all(texts: object, path = ''): Generator<[string, Text]> {
  for (const [key, value] of Object.entries(texts)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) yield* all(value, `${path}${key}.`);
    else yield [path + key, value];
  }
}

describe('the languages', () => {
  it('are the same in the app and in the phone’s settings', () => {
    assert.deepEqual(LANGUAGES.map(({ value }) => tagOf(value)), IN_ANDROID);
  });

  it('are chosen by what the phone asks for first', () => {
    assert.equal(pickLanguage(['ja-JP', 'en-US']), 'ja');
    assert.equal(pickLanguage(['pt-BR', 'es-MX', 'en-US']), 'es'); // the app has no Portuguese
    assert.equal(pickLanguage(['de-DE']), 'en');
    assert.equal(pickLanguage([]), 'en');
    for (const tag of ['zh-Hans', 'zh-Hant-TW', 'zh_CN', 'ZH']) assert.equal(pickLanguage([tag]), 'zh');
    for (const { value } of LANGUAGES) assert.equal(pickLanguage([tagOf(value)]), value);
  });
});

describe('the texts', () => {
  // What a text can be given. Everything else is a word of its own, to find it again.
  const NUMBERS = /^(n|free|all|asked|more|min|max|files|year)$/;
  const LISTS = /^(names|ranges)$/;
  const DAY = { year: 2026, month: 11, day: 24, weekday: 4 };

  function valuesFor(text: (...values: unknown[]) => string, name: string): unknown[] {
    const [, list] = /^\(?([^()=]*)\)?\s*=>/.exec(String(text))!;
    return list.split(',').map((part, i) => {
      const value = part.trim();
      if (name === 'dates.month') return [11, 2026][i];
      if (name === 'dates.weekdayAndTime') return [4, '14:00'][i];
      if (value === 'd') return DAY;
      if (LISTS.test(value) && !name.startsWith('request.')) return ['Mei', 'Ken'];
      const counts = name.startsWith('dates.') ? /^(n|_minutes)$/.test(value) || /^dates\.(minutes|hours|days)$/.test(name) : NUMBERS.test(value);
      return counts ? 71 + i : `‹${value}›`;
    });
  }

  it('say everything in every language that they say in English', () => {
    for (const language of OTHERS) {
      const texts = new Map(all(textsIn(language)));
      for (const [name, english] of all(en)) {
        const text = texts.get(name)!;
        const where = `${language}: ${name}`;
        assert.equal(typeof text, typeof english, where);
        if (typeof english === 'function' && typeof text === 'function') {
          const values = valuesFor(english, name);
          const [said, says] = [english, text].map((write) => write(...values).toLowerCase());
          const marks = values.flat().filter((value) => typeof value !== 'object').map((value) => String(value).toLowerCase());
          for (const mark of marks) {
            // "Mei, Ken and 3 more" can also be "Mei, Ken and others, 5 people".
            const counted = name === 'meetingHours.people' && says.includes(String(Number(mark) + 2));
            if (said.includes(mark)) assert.ok(says.includes(mark) || counted, `${where} leaves out ${mark}: ${says}`);
          }
          assert.doesNotMatch(says, /undefined|null|\[object/, where);
        } else if (typeof english === 'string') {
          const words = (value: Text) => String(value).match(/\{\w+\}/g)?.sort() ?? [];
          assert.deepEqual(words(text), words(english), where);
          assert.ok(String(text).trim() || !english.trim(), `${where} is empty`);
        } else if (Array.isArray(english)) {
          assert.equal((text as string[]).length, english.length, where);
        }
      }
    }
  });

  it('name the other person when the name is known, and otherwise do without', () => {
    for (const { value } of LANGUAGES) {
      const { meetings, decision, request, inbox, location, sendLocation, messages } = textsIn(value);
      const named: ((name: string | null) => string)[] = [
        meetings.noTime,
        meetings.noTimeThisLong,
        meetings.noTimesSet,
        meetings.meetWith,
        (name) => meetings.legend(null, name, 'Tokyo', '14 h'),
        (name) => meetings.timeFor('14:00', name, 'Tokyo'),
        (name) => decision.memberTime(name, 'Tokyo', '14:00'),
        (name) => decision.booking(name, '14:00'),
        (name) => request.timeOf(name, 'Tokyo'),
        (name) => inbox.nextMeeting('14:00', name),
        location.stopText,
        location.notSharingMineText,
        location.stopMineText,
        location.asksYou,
        (name) => location.canSeeUntil(name, '14:00', '2 h'),
        sendLocation.text,
        messages.from,
      ];
      for (const write of named) {
        assert.ok(write('Mei').includes('Mei'), `${value}: ${write('Mei')}`);
        assert.doesNotMatch(write(null), /null|undefined|Mei| {2}/, `${value}: ${write(null)}`);
        assert.notEqual(write(null), write('Mei'));
      }
    }
  });

  it('can all be written with the app’s font where it has the letters of the language', () => {
    const font = inter('400Regular');
    for (const language of ['en', 'es', 'ru'] as const) {
      const letters = new Set([...all(textsIn(language))].flatMap(([, text]) => [...String(text)]));
      for (const letter of letters) assert.ok(letter === '\n' || font.has(letter), `${language}: ${letter}`);
    }
  });

  it('are short enough for the tab bar, which knows how wide the widest of them is', () => {
    const font = inter('600SemiBold');
    for (const { value } of LANGUAGES) {
      const { widest, ...names } = textsIn(value).tabs;
      const width = Math.max(...Object.values(names).map(font.widthOf));
      const room = widest / width;
      assert.ok(room > 1.03 && room < 1.08, `${value}: the widest is ${width.toFixed(2)}, not ${widest}`);
    }
  });
});

describe('dates, times and sizes', () => {
  const now = new Date(2026, 11, 23, 10, 0); // Wed 23 Dec 2026, 10:00 local time
  const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

  const EXPECTED: Record<Language, Record<string, string>> = {
    en: {
      day: 'Thu 24 Dec',
      otherYear: 'Sat 2 Jan 2027',
      moment: 'Thu 24 Dec, 09:05',
      range: 'Thu 24 Dec, 14:00–16:30',
      overnight: 'Thu 24 Dec, 22:00 –\nFri 25 Dec, 01:00',
      today: 'Thursday 24 December',
      month: 'December 2026',
      durations: '30 min, 1 h, 1 h 30 min, 1 day, 2 days, 5 days, 21 days',
      ago: 'just now, 5 min ago, 3 h ago, yesterday, 3 days ago',
      left: '45 min left, ended',
      sizes: '500 B, 1.5 KB, 25 MB',
      far: '350 m, 2.4 km, 120 km',
      weekdays: 'Mon–Fri, Sun',
      night: '22:00–02:00 the next day',
      elsewhere: 'Fri 10:00, 14 h ahead of you',
    },
    es: {
      day: 'jue 24 dic',
      otherYear: 'sáb 2 ene 2027',
      moment: 'jue 24 dic, 09:05',
      range: 'jue 24 dic, 14:00–16:30',
      overnight: 'jue 24 dic, 22:00 –\nvie 25 dic, 01:00',
      today: 'Jueves 24 de diciembre',
      month: 'Diciembre de 2026',
      durations: '30 min, 1 h, 1 h 30 min, 1 día, 2 días, 5 días, 21 días',
      ago: 'ahora mismo, hace 5 min, hace 3 h, ayer, hace 3 días',
      left: 'quedan 45 min, terminado',
      sizes: '500 B, 1,5 KB, 25 MB',
      far: '350 m, 2,4 km, 120 km',
      weekdays: 'Lun–Vie, Dom',
      night: '22:00–02:00 del día siguiente',
      elsewhere: 'vie 10:00, 14 h más que aquí',
    },
    ja: {
      day: '12月24日(木)',
      otherYear: '2027年1月2日(土)',
      moment: '12月24日(木) 09:05',
      range: '12月24日(木) 14:00～16:30',
      overnight: '12月24日(木) 22:00 ～\n12月25日(金) 01:00',
      today: '12月24日 木曜日',
      month: '2026年12月',
      durations: '30分, 1時間, 1時間30分, 1日, 2日, 5日, 21日',
      ago: 'たった今, 5分前, 3時間前, 昨日, 3日前',
      left: '残り45分, 終了',
      sizes: '500 B, 1.5 KB, 25 MB',
      far: '350 m, 2.4 km, 120 km',
      weekdays: '月～金、日',
      night: '22:00～02:00（翌日）',
      elsewhere: '金曜 10:00, あなたより14時間進んでいます',
    },
    zh: {
      day: '12月24日 周四',
      otherYear: '2027年1月2日 周六',
      moment: '12月24日 周四 09:05',
      range: '12月24日 周四 14:00–16:30',
      overnight: '12月24日 周四 22:00 –\n12月25日 周五 01:00',
      today: '12月24日 星期四',
      month: '2026年12月',
      durations: '30 分钟, 1 小时, 1 小时 30 分钟, 1 天, 2 天, 5 天, 21 天',
      ago: '刚刚, 5 分钟前, 3 小时前, 昨天, 3 天前',
      left: '还剩 45 分钟, 已结束',
      sizes: '500 B, 1.5 KB, 25 MB',
      far: '350 米, 2.4 公里, 120 公里',
      weekdays: '周一至周五、周日',
      night: '22:00–02:00（次日）',
      elsewhere: '周五 10:00, 比你快 14 小时',
    },
    ko: {
      day: '12월 24일 (목)',
      otherYear: '2027년 1월 2일 (토)',
      moment: '12월 24일 (목) 09:05',
      range: '12월 24일 (목) 14:00~16:30',
      overnight: '12월 24일 (목) 22:00 ~\n12월 25일 (금) 01:00',
      today: '12월 24일 목요일',
      month: '2026년 12월',
      durations: '30분, 1시간, 1시간 30분, 1일, 2일, 5일, 21일',
      ago: '방금, 5분 전, 3시간 전, 어제, 3일 전',
      left: '45분 남음, 종료됨',
      sizes: '500 B, 1.5 KB, 25 MB',
      far: '350 m, 2.4 km, 120 km',
      weekdays: '월~금, 일',
      night: '22:00~02:00 (다음 날)',
      elsewhere: '(금) 10:00, 내 시간보다 14시간 빠름',
    },
    ru: {
      day: 'чт 24 дек.',
      otherYear: 'сб 2 янв. 2027',
      moment: 'чт 24 дек., 09:05',
      range: 'чт 24 дек., 14:00–16:30',
      overnight: 'чт 24 дек., 22:00 –\nпт 25 дек., 01:00',
      today: 'Четверг, 24 декабря',
      month: 'Декабрь 2026',
      durations: '30 мин, 1 ч, 1 ч 30 мин, 1 день, 2 дня, 5 дней, 21 день',
      ago: 'только что, 5 мин назад, 3 ч назад, вчера, 3 дня назад',
      left: 'ещё 45 мин, срок истёк',
      sizes: '500 Б, 1,5 КБ, 25 МБ',
      far: '350 м, 2,4 км, 120 км',
      weekdays: 'Пн–Пт, Вс',
      night: '22:00–02:00 следующего дня',
      elsewhere: 'пт 10:00, на 14 ч больше, чем у вас',
    },
  };

  for (const { value } of LANGUAGES) {
    it(`are written as people do: ${value}`, () => {
      setLanguage(value);
      const [morning, afternoon] = [new Date(2026, 11, 24, 9, 5), new Date(2026, 11, 24, 14)];
      const written = {
        day: fmtDay(morning, now),
        otherYear: fmtDay(new Date(2027, 0, 2), now),
        moment: fmtDateTime(morning, now),
        range: dayPerLine(fmtRange(afternoon, new Date(2026, 11, 24, 16, 30), now)),
        overnight: dayPerLine(fmtRange(new Date(2026, 11, 24, 22), new Date(2026, 11, 25, 1), now)),
        today: t.dates.today({ year: 2026, month: 11, day: 24, weekday: 4 }),
        month: t.dates.month(11, 2026),
        durations: [30, 60, 90, 1440, 2880, 7200, 30240].map(fmtMinutes).join(', '),
        ago: [0.5, 5, 180, 1500, 4320].map((minutes) => fmtAgo(before(minutes), now)).join(', '),
        left: [-45, 1].map((minutes) => fmtTimeLeft(before(minutes), now)).join(', '),
        sizes: [500, 1536, 26214400].map(fmtBytes).join(', '),
        far: [348, 2400, 120_300].map(fmtDistance).join(', '),
        weekdays: daysText([1, 2, 3, 4, 5, 7]),
        night: hoursText({ starts: '22:00', ends: '02:00' }),
        elsewhere: [
          otherTime('2026-12-24T20:00', '2026-12-25T10:00'),
          clockDifference('2026-12-24T20:00', '2026-12-25T10:00'),
        ].join(', '),
      };
      assert.deepEqual(written, EXPECTED[value]);
    });
  }

  it('count days in Russian by the last digits', () => {
    const { days } = textsIn('ru').dates;
    assert.deepEqual(
      [1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111].map(days),
      ['1 день', '2 дня', '4 дня', '5 дней', '11 дней', '12 дней', '14 дней', '21 день', '22 дня', '25 дней', '101 день', '111 дней'],
    );
  });

  it('name cities as the phone does, and ask it for each of them once', () => {
    let asked = 0;
    nameCities((zone) => {
      asked += 1;
      return zone === 'Asia/Tokyo' ? '東京' : null;
    });
    setLanguage('ja');
    assert.equal(zoneTime('Asia/Tokyo'), '東京時間');
    assert.equal(zoneName('Asia/Tokyo'), '東京');
    assert.equal(zoneName('America/New_York'), 'New York'); // the phone does not know it
    assert.equal(zoneName('America/New_York'), 'New York');
    assert.equal(zoneName('Etc/UTC'), 'UTC');
    assert.equal(asked, 2);
  });
});

describe('what the server says', () => {
  const server = new URL('../../supabase/', import.meta.url);
  const migrations = readdirSync(new URL('migrations/', server))
    .map((name) => readFileSync(new URL(`migrations/${name}`, server), 'utf8'))
    .join('\n');
  const accounts = readFileSync(new URL('functions/admin-accounts/index.ts', server), 'utf8');

  const inSql = (code: string) => [...code.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replaceAll("''", "'"));
  const withGaps = (texts: Record<string, string>) => Object.values(texts).map((text) => text.replace(/\{\w+\}/g, '%s'));

  // The whole of every call, with the calls inside it.
  function callsOf(name: string): string[] {
    return [...migrations.matchAll(new RegExp(`perform public\\.${name}\\(`, 'g'))].map(({ 0: call, index }) => {
      let depth = 1;
      let end = index + call.length;
      for (let quoted = false; depth > 0; end += 1) {
        if (migrations[end] === "'") quoted = !quoted;
        else if (!quoted) depth += { '(': 1, ')': -1 }[migrations[end]] ?? 0;
      }
      return migrations.slice(index + call.length, end - 1);
    });
  }

  it('is known to the app: why something was refused', () => {
    const known = new Set(withGaps(en.refusals));
    const raised = [...migrations.matchAll(/raise exception '([^']+)'\s*using detail = ([\s\S]+?);\n/g)];
    assert.equal(raised.length, [...migrations.matchAll(/raise exception '[a-z_]+'/g)].length);
    for (const [, code, detail] of raised) {
      const texts = inSql(detail.replace(/ \|\| \w+$/, " || '%s'").replace("' || '", ''));
      assert.ok(texts.length, code);
      for (const text of texts) assert.ok(known.has(text), `${code}: ${text}`);
    }
    // These are for people who build something with the function.
    const technical = ['Use POST.', 'Send a JSON body.', 'Unknown action.', 'The function is missing its Supabase keys.'];
    const said = [...accounts.matchAll(/"([A-Z][^"]*\.)"/g)].map((m) => m[1]);
    assert.ok(said.length > 15);
    for (const text of said) assert.ok(known.has(text) || technical.includes(text), text);
  });

  it('is known to the app: the notifications', () => {
    const [titles, texts] = [Object.values(en.news), withGaps(en.newsText)];
    const calls = [...callsOf('notify'), ...callsOf('notify_owner'), ...callsOf('notify_other')];
    assert.ok(calls.length > 25);
    for (const call of calls) {
      // The kinds and states of requests in a "case" are not for people.
      const said = inSql(call.replace(/when '\w+' then|= '\w+' then/g, 'then'));
      const [title, ...others] = said.filter((text) => /\w/.test(text));
      assert.ok(titles.includes(title), title);
      for (const text of others) {
        // The database puts the kind of request into this one.
        const kinds = text.includes('approved %s request') ? ['room', 'rental', 'location'] : [''];
        for (const kind of kinds) {
          const whole = text.replace('approved %s', `approved ${kind}`);
          assert.ok(titles.includes(whole) || texts.some((known) => known.includes(whole)), whole);
        }
      }
    }
  });

  // What the server fills in. A second number or time in the same text is another one.
  const VALUES: Record<string, string> = {
    number: '3',
    duration: '1 h 30 min',
    time: '{time 1798120800 1798124400 2026-12-24T09:00 America/New_York}',
    name: 'Mr. $& (Mei)',
    names: 'Mei, Ken',
    room: 'Studio: 2',
    item: 'Tripod',
    reason: 'It is urgent. See you!',
    message: 'The key: under\nthe mat. $1',
  };
  const valueOf = (word: string) => {
    const [, kind, which] = /^([a-z]+)(\d?)$/.exec(word)!;
    return which ? VALUES[kind].replace(/\d/, which) : VALUES[kind];
  };
  const fill = (text: string, message = true) =>
    (message ? text : text.replace(/ ?\{message\}/, '')).replace(/\{(\w+)\}/g, (_, word: string) => valueOf(word));

  for (const language of OTHERS) {
    it(`is said in ${language}, with everything that the server has filled in`, () => {
      const texts = textsIn(language);
      const inWords = (text: string) => text.replaceAll('{duration}', fmtMinutes(90));
      for (const [name, english] of Object.entries(en.refusals)) {
        const translation = texts.refusals[name as keyof Texts['refusals']];
        assert.equal(refusalText(fill(english)), fill(inWords(translation)), name);
      }
      for (const [name, english] of Object.entries(en.news)) {
        assert.equal(newsText(english, null).title, texts.news[name as keyof Texts['news']]);
      }
      for (const [name, english] of Object.entries(en.newsText)) {
        const translation = inWords(texts.newsText[name as keyof Texts['newsText']]);
        for (const message of [true, false]) {
          assert.equal(newsText('Shared with you', fill(english, message)).body, fill(translation, message), name);
        }
      }
    });
  }

  it('stays as it is where people have written it themselves', () => {
    setLanguage('es');
    const reason = 'File: missing'; // also the beginning of a notification
    assert.deepEqual(newsText('Rental application declined', reason), {
      title: t.news.rentalDeclined,
      body: reason,
    });
    assert.equal(newsText('Shared with you', reason).body, 'Archivo: missing');
  });

  it('stays in English where the app does not know it', () => {
    setLanguage('ko');
    assert.equal(refusalText('The moon is full.'), 'The moon is full.');
    assert.deepEqual(newsText('Full moon', 'Tonight.'), { title: 'Full moon', body: 'Tonight.' });
    setLanguage('en');
    assert.equal(refusalText('Please sign in.'), 'Please sign in.');
  });
});
