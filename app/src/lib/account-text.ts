import { t } from '../text/index.ts';
import { fmtAgo, unbroken } from './format.ts';
import { FEATURES, type Account, type Message } from './types.ts';

export function deviceText(account: Pick<Account, 'device'>, now: Date = new Date()): string {
  if (!account.device) return t.accounts.notSignedIn;
  return t.accounts.onPhone(account.device.device_name, fmtAgo(account.device.last_seen_at, now));
}

export function featureText(account: Pick<Account, 'features'>): string {
  const labels = FEATURES.filter((f) => account.features.includes(f)).map((f) => t.features[f].label);
  return labels.length ? t.kit.list(labels) : t.settings.noFunctions;
}

export const confirmedText = ({ recipients }: Pick<Message, 'recipients'>): string =>
  unbroken(t.messages.confirmedBy(recipients.filter((r) => r.confirmed_at).length, recipients.length));
