import { t } from '../text/index.ts';
import { fmtAgo, unbroken } from './format.ts';
import { FEATURES, type Account, type Message, type Profile } from './types.ts';

// What somebody is called in the app. The server does the same with called().
export const nameOf = (person: Pick<Profile, 'display_name' | 'nickname'>): string => person.nickname || person.display_name;

// Which account it is. The owner also sees the name behind a nickname.
export const accountText = ({ display_name, nickname, username }: Pick<Profile, 'display_name' | 'nickname' | 'username'>) =>
  nickname ? `${display_name} · @${username}` : `@${username}`;

export function deviceText(account: Pick<Account, 'device'>, now: Date = new Date()): string {
  const { device } = account;
  if (!device) return t.accounts.notSignedIn;
  const phone = t.accounts.onPhone(device.device_name, fmtAgo(device.last_seen_at, now));
  return device.app_version ? `${phone} · ${unbroken(t.accounts.appVersion(device.app_version))}` : phone;
}

export function featureText(account: Pick<Account, 'features'>): string {
  const labels = FEATURES.filter((f) => account.features.includes(f)).map((f) => t.features[f].label);
  return labels.length ? t.kit.list(labels) : t.settings.noFunctions;
}

export const confirmedText = ({ recipients }: Pick<Message, 'recipients'>): string =>
  unbroken(t.messages.confirmedBy(recipients.filter((r) => r.confirmed_at).length, recipients.length));
