import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';

const DEVICE_ID_KEY = 'pizzicato.device_id';

// A random id for this installation of the app, kept until it is uninstalled.
export async function getDeviceId(): Promise<string> {
  let id = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!id) {
    id = Crypto.randomUUID();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getDeviceName(): string {
  const maker = Device.manufacturer ?? '';
  const model = Device.modelName ?? '';
  const hardware = model.toLowerCase().startsWith(maker.toLowerCase()) ? model : `${maker} ${model}`.trim();
  const name = Device.deviceName;
  if (name && hardware && name !== hardware) return `${name} (${hardware})`;
  return name || hardware || 'Android phone';
}
