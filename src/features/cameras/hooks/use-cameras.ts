import { useEffect, useState } from 'react';
import { loadSavedCameras, saveCameras as persistCameras } from '../utils/storage';
import type { CameraForm, CameraSettings, StreamQuality } from '../types/camera';

export function useCameras() {
  const [cameras, setCameras] = useState<CameraSettings[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    async function load() {
      try {
        const savedCameras = await loadSavedCameras();
        setCameras(savedCameras);
        setActiveCameraId(savedCameras[0]?.id ?? null);
      } catch {
        setLoadError('No pudimos leer las cámaras guardadas. Revisá la configuración.');
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  const activeCamera = cameras.find((camera) => camera.id === activeCameraId) ?? null;

  const saveCamera = async (form: CameraForm, editingCameraId: string | null) => {
    const name = form.name.trim();
    const ip = form.ip.trim();
    const username = form.username.trim();
    if (!name || !ip || !username || (!form.password && !editingCameraId)) {
      return { error: 'Completá nombre, IP, usuario y contraseña.' };
    }

    const existing = cameras.find((camera) => camera.id === editingCameraId);
    const nextCamera: CameraSettings = {
      id: editingCameraId ?? `camera-${Date.now()}`,
      name,
      ip,
      username,
      password: form.password || existing?.password || '',
      stream: existing?.stream ?? 1,
    };
    const nextCameras = existing
      ? cameras.map((camera) => (camera.id === existing.id ? nextCamera : camera))
      : [...cameras, nextCamera];

    try {
      await persistCameras(nextCameras);
      setCameras(nextCameras);
      setActiveCameraId(nextCamera.id);
      return { error: '' };
    } catch {
      return { error: 'No pudimos guardar la contraseña de forma segura en este teléfono.' };
    }
  };

  const chooseStream = async (stream: StreamQuality) => {
    if (!activeCamera) return;
    const nextCameras = cameras.map((camera) =>
      camera.id === activeCamera.id ? { ...camera, stream } : camera,
    );
    setCameras(nextCameras);
    await persistCameras(nextCameras);
  };

  return {
    cameras,
    activeCamera,
    activeCameraId,
    setActiveCameraId,
    loading,
    loadError,
    saveCamera,
    chooseStream,
  };
}
