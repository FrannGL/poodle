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
import type { CameraForm, FullscreenMode, StreamQuality } from '../types/camera';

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
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const gridMode = fullscreen && fullscreenMode === 'grid';
  const playerState = useCameraPlayer(activeCamera, !gridMode);
  const zoom = useCameraZoom(playerState.videoSize);

  const openAddCamera = () => {
    setEditingCameraId(null);
    setForm({ ...emptyForm, name: `Cámara ${cameras.length + 1}` });
    setFormError('');
    setSetupOpen(true);
  };

  const openEditCamera = () => {
    if (!activeCamera) return openAddCamera();
    setEditingCameraId(activeCamera.id);
    setForm({ ...activeCamera, password: '' });
    setFormError('');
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={activeCamera ? 'Editar cámara' : 'Configurar cámara'}
              onPress={openEditCamera}
              style={styles.settingsButton}
            >
              <Text style={styles.settingsGlyph}>•••</Text>
            </Pressable>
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

          {loading ? <Text style={styles.loadingText}>Buscando cámaras guardadas…</Text> : null}
          {loadError && !setupOpen ? <Text style={styles.startupError}>{loadError}</Text> : null}
        </ScrollView>
      </SafeAreaView>

      <CameraSetupModal
        visible={setupOpen}
        editing={editingCameraId !== null}
        form={form}
        error={formError}
        saving={saving}
        onChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))}
        onClose={() => setSetupOpen(false)}
        onSave={() => void handleSaveCamera()}
      />

      <CameraFullscreenModal
        visible={fullscreen}
        mode={fullscreenMode}
        cameras={cameras}
        activeCamera={activeCamera}
        playerState={playerState}
        zoom={zoom}
        onModeChange={setFullscreenMode}
        onClose={() => setFullscreen(false)}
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
  settingsGlyph: { color: '#4A2B1F', fontSize: 18, fontWeight: '800', letterSpacing: 1 },
  intro: { paddingTop: 20, paddingBottom: 12 },
  eyebrow: { color: '#B85838', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  loadingText: { color: '#8C7265', fontSize: 11, textAlign: 'center', marginTop: 9 },
  startupError: { color: '#B53D2A', fontSize: 12, textAlign: 'center', marginTop: 12 },
});
