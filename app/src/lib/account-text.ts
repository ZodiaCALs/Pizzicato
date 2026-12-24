import { fmtAgo } from './format.ts';
import { FEATURES, type Account } from './types.ts';

export function deviceText(account: Pick<Account, 'device'>, now: Date = new Date()): string {
  if (!account.device) return 'Not signed in';
  return `On ${account.device.device_name ?? 'a phone'} · seen ${fmtAgo(account.device.last_seen_at, now)}`;
}

export function featureText(account: Pick<Account, 'features'>): string {
  const labels = FEATURES.filter((f) => account.features.includes(f.key)).map((f) => f.label);
  return labels.length ? labels.join(', ') : 'No functions';
}
