import type { Update } from './update-core';

export const CAN_INSTALL = false;

export const UNFIT: string[] = [];

export const loadedPart = (_update: Update) => 0;

export async function loadUpdate(_update: Update, _onPart: (fraction: number) => void, _stop: AbortSignal): Promise<void> {}

export const installUpdate = async (_update: Update) => false;

export function deleteUpdates(_except: Update | null): void {}
