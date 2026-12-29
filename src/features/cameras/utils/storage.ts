import * as SecureStore from 'expo-secure-store';
import type { CameraSettings } from '../types/camera';

const SETTINGS_KEY = 'poodle.cameras.v2';
const LEGACY_SETTINGS_KEY = 'poodle.camera.v1';

export async function loadSavedCameras(): Promise<CameraSettings[]> {
  const stored = await SecureStore.getItemAsync(SETTINGS_KEY);
  if (stored) return JSON.parse(stored) as CameraSettings[];

  const legacy = await SecureStore.getItemAsync(LEGACY_SETTINGS_KEY);
  if (!legacy) return [];

  const oldCamera = JSON.parse(legacy) as Omit<CameraSettings, 'id' | 'name'>;
  const migrated: CameraSettings[] = [{ ...oldCamera, id: 'camera-1', name: 'Entrada' }];

  await saveCameras(migrated);
  await SecureStore.deleteItemAsync(LEGACY_SETTINGS_KEY);

  return migrated;
}

export async function saveCameras(cameras: CameraSettings[]) {
  await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(cameras));
}
