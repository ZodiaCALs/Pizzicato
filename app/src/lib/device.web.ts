const DEVICE_ID_KEY = 'pizzicato.device_id';

export async function getDeviceId(): Promise<string> {
  let id = globalThis.localStorage?.getItem(DEVICE_ID_KEY) ?? null;
  if (!id) {
    id = globalThis.crypto.randomUUID();
    globalThis.localStorage?.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getDeviceName(): string {
  return 'Web browser';
}
