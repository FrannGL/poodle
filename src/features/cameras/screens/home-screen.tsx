import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraFullscreenModal } from '../components/camera-fullscreen-modal';
import { CameraPreviewCard } from '../components/camera-preview-card';
import { CameraSelector } from '../components/camera-selector';
import { CameraSetupModal } from '../components/camera-setup-modal';
import { useCameraPlayer } from '../hooks/use-camera-player';
import { useCameraZoom } from '../hooks/use-camera-zoom';
import { useCameras } from '../hooks/use-cameras';
import { RecordingsScreen } from './recordings-screen';
import type { CameraForm, FullscreenMode, StreamQuality } from '../types/camera';
import { checkDvripRecordings } from '../services/dvrip-recordings-check';

const emptyForm: CameraForm = { name: '', ip: '', username: '', password: '' };

export function HomeScreen() {
  const {
    cameras,
    activeCamera,
    activeCameraId,
    setActiveCameraId,
    loading,
    loadError,
    saveCamera,
    chooseStream,
  } = useCameras();

  const [form, setForm] = useState<CameraForm>(emptyForm);
  const [editingCameraId, setEditingCameraId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenMode, setFullscreenMode] = useState<FullscreenMode>('single');
  const [recordingsOpen, setRecordingsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkingStorage, setCheckingStorage] = useState(false);
  const [storageCheckResult, setStorageCheckResult] = useState('');
  const [formError, setFormError] = useState('');
  const gridMode = fullscreen && fullscreenMode === 'grid';
  const playerState = useCameraPlayer(
    activeCamera,
    !gridMode && !recordingsOpen,
    undefined,
    undefined,
    !(fullscreen && !gridMode && !recordingsOpen),
  );
  const zoom = useCameraZoom(playerState.videoSize);

  const openAddCamera = () => {
    setEditingCameraId(null);
    setForm({ ...emptyForm, name: `Cámara ${cameras.length + 1}` });
    setFormError('');
    setStorageCheckResult('');
    setSetupOpen(true);
  };

  const openEditCamera = () => {
    if (!activeCamera) return openAddCamera();
    setEditingCameraId(activeCamera.id);
    setForm({ ...activeCamera, password: '' });
    setFormError('');
    setStorageCheckResult('');
    setSetupOpen(true);
  };

  const handleSaveCamera = async () => {
    setSaving(true);
    setFormError('');
    const result = await saveCamera(form, editingCameraId);
    setFormError(result.error);
    if (!result.error) setSetupOpen(false);
    setSaving(false);
  };

  const handleCheckStorage = async () => {
    const existing = cameras.find((camera) => camera.id === editingCameraId);
    const camera = {
      id: existing?.id ?? `camera-check-${Date.now()}`,
      name: form.name.trim(),
      ip: form.ip.trim(),
      username: form.username.trim(),
      password: form.password || existing?.password || '',
      stream: existing?.stream ?? 1,
    };
    if (!camera.ip || !camera.username || !camera.password) {
      setStorageCheckResult('Completá IP, usuario y contraseña para probar la tarjeta SD.');
      return;
    }

    setCheckingStorage(true);
    setStorageCheckResult('');
    try {
      const result = await checkDvripRecordings(camera);
      setStorageCheckResult(
        result.count >= 64
          ? `DVRIP respondió. Devolvió ${result.count} grabaciones en la primera página de las últimas 48 horas; puede haber más.`
          : result.count === 1
            ? 'DVRIP respondió. Encontré 1 grabación en las últimas 48 horas.'
            : `DVRIP respondió. Encontré ${result.count} grabaciones en las últimas 48 horas.`,
      );
    } catch (error) {
      setStorageCheckResult(
        error instanceof Error ? error.message : 'No pudimos consultar las grabaciones SD.',
      );
    } finally {
      setCheckingStorage(false);
    }
  };

  const openFullscreen = (mode: FullscreenMode) => {
    zoom.reset();
    setFullscreenMode(mode);
    setFullscreen(true);
  };

  const changeStream = (stream: StreamQuality) => {
    void chooseStream(stream);
  };

  return (
    <View style={styles.app}>
      <StatusBar style={fullscreen ? 'light' : 'dark'} hidden={fullscreen} />
      <SafeAreaView style={styles.safeContent}>
        {recordingsOpen ? (
          <RecordingsScreen
            cameras={cameras}
            initialCamera={activeCamera}
            onClose={() => setRecordingsOpen(false)}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <View style={styles.brandLockup}>
              <Image
                source={require('../../../../assets/icon.png')}
                style={styles.brandMark}
                accessibilityIgnoresInvertColors
              />
              <Text style={styles.brand}>poodle</Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={activeCamera ? 'Editar cámara' : 'Configurar cámara'}
                onPress={openEditCamera}
                style={styles.settingsButton}
              >
                <Text style={styles.settingsGlyph}>•••</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.intro}>
            <Text style={styles.eyebrow}>TU CASA, A LA VISTA</Text>
          </View>

          <CameraPreviewCard
            camera={activeCamera}
            playerState={playerState}
            onOpenFullscreen={() => openFullscreen('single')}
            onStreamChange={changeStream}
          />

          <CameraSelector
            cameras={cameras}
            activeCameraId={activeCameraId}
            onSelect={setActiveCameraId}
            onAdd={openAddCamera}
            onOpenGrid={() => openFullscreen('grid')}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver grabaciones de las cámaras"
            onPress={() => setRecordingsOpen(true)}
            style={styles.recordingsAccessButton}
          >
            <Text style={styles.recordingsAccessGlyph}>◷</Text>
            <Text style={styles.recordingsAccessText}>Ver grabaciones</Text>
            <Text style={styles.recordingsAccessArrow}>›</Text>
          </Pressable>

          {loading ? <Text style={styles.loadingText}>Buscando cámaras guardadas…</Text> : null}
          {loadError && !setupOpen ? <Text style={styles.startupError}>{loadError}</Text> : null}
          </ScrollView>
        )}
      </SafeAreaView>

      <CameraSetupModal
        visible={setupOpen}
        editing={editingCameraId !== null}
        form={form}
        error={formError}
        saving={saving}
        storageCheckResult={storageCheckResult}
        checkingStorage={checkingStorage}
        onChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))}
        onClose={() => setSetupOpen(false)}
        onSave={() => void handleSaveCamera()}
        onCheckStorage={() => void handleCheckStorage()}
      />

      <CameraFullscreenModal
        visible={fullscreen}
        mode={fullscreenMode}
        cameras={cameras}
        activeCamera={activeCamera}
        playerState={playerState}
        zoom={zoom}
        onModeChange={setFullscreenMode}
        onClose={() => {
          setFullscreen(false);
        }}
        onStreamChange={changeStream}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#FAF3E8' },
  safeContent: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 32 },
  header: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
  },
  brand: { color: '#2A1610', fontSize: 22, fontWeight: '800', letterSpacing: -0.8 },
  settingsButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#F0E4D4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  settingsGlyph: { color: '#4A2B1F', fontSize: 18, fontWeight: '800', letterSpacing: 1 },
  intro: { paddingTop: 20, paddingBottom: 12 },
  eyebrow: { color: '#B85838', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  recordingsAccessButton: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: '#F4E1C6',
    borderWidth: 1,
    borderColor: '#E6CBA4',
  },
  recordingsAccessGlyph: { color: '#A64F32', fontSize: 26, lineHeight: 28, fontWeight: '700' },
  recordingsAccessText: { color: '#3D2218', fontSize: 13, fontWeight: '800' },
  recordingsAccessArrow: {
    position: 'absolute',
    right: 15,
    color: '#A64F32',
    fontSize: 24,
    lineHeight: 27,
  },
  loadingText: { color: '#8C7265', fontSize: 11, textAlign: 'center', marginTop: 9 },
  startupError: { color: '#B53D2A', fontSize: 12, textAlign: 'center', marginTop: 12 },
});
