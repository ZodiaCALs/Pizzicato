// Reminders before a meeting. The phone plans them itself, so they come on the minute, also while the app is closed and
// without a connection.
import * as Notifications from 'expo-notifications';
import { AndroidImportance, SchedulableTriggerInputTypes } from 'expo-notifications';

import { t } from '@/text';

import { listActive } from './api';
import { newsHere } from './phone-zone';
import { choicesLoaded, forgetOwnLeads, leadsOf } from './reminder-choices';
import { difference, isReminder, remindersFor, signature } from './reminders-core';
import { supabase } from './supabase';
import type { RequestRow, Role } from './types';

const CHANNEL = 'reminders';

// As the server writes it, which newsHere() then puts into the language of the app and on the phone's clock.
const write = (name: string | null, from: number, until: number) =>
  newsHere({ title: '', body: `With ${name ?? 'Someone'}: {time ${from / 1000} ${until / 1000}}.` }).body;

async function notedReminders(): Promise<Map<string, string>> {
  const noted = new Map<string, string>();
  for (const { identifier, content } of await Notifications.getAllScheduledNotificationsAsync()) {
    if (isReminder(identifier)) noted.set(identifier, String(content.data?.signature));
  }
  return noted;
}

// These and the new ones are handed to Android all at once. After the phone was switched on, each of them waits in a long
// queue there.
const takeBack = (ids: string[]) => Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id)));

// When somebody stops the app in the phone's settings, Android forgets every alarm of it, but the notes stay. So the
// first plan after a start does not trust them.
let isSure = false;

async function plan(requests: RequestRow[], role: Role): Promise<void> {
  await choicesLoaded;
  const wanted = remindersFor(requests, { role, now: Date.now(), leadsOf, write });
  const { remove, add } = difference(wanted, await notedReminders(), isSure);
  await takeBack(remove);
  if (add.length) {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: t.reminders.channel, importance: AndroidImportance.HIGH });
  }
  await Promise.all(
    add.map((reminder) => {
      const { id, at, title, body, isAlarm, requestId } = reminder;
      return Notifications.scheduleNotificationAsync({
        identifier: id,
        content: { title, body, data: { requestId, signature: signature(reminder) } },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: at,
          channelId: CHANNEL,
          delivery: isAlarm ? 'alarmClock' : 'bestEffort',
        },
      });
    }),
  );
  isSure = true;
}

let turn: Promise<void> = Promise.resolve();

/** One after the other, so that none works with a plan that another one is just changing. */
function next(work: () => Promise<void>): Promise<void> {
  turn = turn.then(work).catch((error) => console.warn('The reminders could not be planned', error));
  return turn;
}

let newest = 0;

/** Makes the phone's plan fit the meetings that are booked: new ones, some at another time, and some that are off. */
export function planReminders(requests: RequestRow[], role: Role): Promise<void> {
  const number = ++newest;
  return next(async () => {
    if (number === newest) await plan(requests, role); // otherwise there is a newer one by now
  });
}

/** While the app is closed: asks the server which meetings there are by now. */
export async function planRemindersInBackground(): Promise<void> {
  const me = await whoIsHere();
  if (!me) return;
  const requests = await listActive('meeting');
  if ((await whoIsHere()) !== me) return; // signed out in the meantime
  await planReminders(requests, requests.some((r) => r.requester_id !== me) ? 'owner' : 'member');
}

async function whoIsHere(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  // Nobody is signed in here any more, such as after a sign-in on another phone. With an error, that is not certain.
  if (!data.session && !error) await forgetReminders();
  return data.session?.user.id ?? null;
}

/** When somebody signs out. */
export function forgetReminders(): Promise<void> {
  return next(async () => {
    await forgetOwnLeads();
    await takeBack([...(await notedReminders()).keys()]);
  });
}
