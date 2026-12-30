import { forgetOwnLeads } from './reminder-choices';
import type { RequestRow, Role } from './types';

export async function planReminders(_requests: RequestRow[], _role: Role): Promise<void> {}

export async function planRemindersInBackground(): Promise<void> {}

export const forgetReminders = forgetOwnLeads;
