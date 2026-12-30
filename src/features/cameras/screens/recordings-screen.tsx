import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RecordingPlaybackPanel } from '../components/recording-playback-panel';
import type { CameraSettings } from '../types/camera';
import type { DvripRecording } from '../services/dvrip-recordings';
import { RecordingPlayerScreen } from './recording-player-screen';

type RecordingsScreenProps = {
  cameras: CameraSettings[];
  initialCamera: CameraSettings | null;
  onClose: () => void;
};

export function RecordingsScreen({ cameras, initialCamera, onClose }: RecordingsScreenProps) {
  const [selectedCameraId, setSelectedCameraId] = useState(
    initialCamera?.id ?? cameras[0]?.id ?? '',
  );
  const [selectedRecording, setSelectedRecording] = useState<DvripRecording | null>(null);
  const selectedCamera =
    cameras.find((camera) => camera.id === selectedCameraId) ??
    cameras.find((camera) => camera.id === initialCamera?.id) ??
    cameras[0] ??
    null;

  return (
    <View style={styles.host}>
      <StatusBar style={selectedRecording ? 'light' : 'dark'} />
      <View style={[styles.screen, selectedRecording && styles.hidden]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver a cámaras"
            onPress={onClose}
            style={styles.backButton}
          >
            <Text style={styles.backGlyph}>‹</Text>
          </Pressable>
          <View style={styles.headingCopy}>
            <Text style={styles.eyebrow}>TARJETA SD</Text>
            <Text style={styles.title}>Grabaciones</Text>
          </View>
        </View>

        <View style={styles.cameraHeading}>
          <Text style={styles.sectionLabel}>Cámaras disponibles</Text>
        </View>
        {cameras.length ? (
          <ScrollView
            style={styles.cameraScroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cameraChoices}
          >
            {cameras.map((camera) => {
              const selected = camera.id === selectedCamera?.id;
              return (
                <Pressable
                  key={camera.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setSelectedRecording(null);
                    setSelectedCameraId(camera.id);
                  }}
                  style={[styles.cameraChoice, selected && styles.cameraChoiceSelected]}
                >
                  <Text
                    style={[styles.cameraChoiceText, selected && styles.cameraChoiceTextSelected]}
                  >
                    {camera.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <Text style={styles.noCameraText}>Agregá una cámara para consultar sus grabaciones.</Text>
        )}

        {selectedCamera ? (
          <RecordingPlaybackPanel
            key={selectedCamera.id}
            camera={selectedCamera}
            onSelectRecording={setSelectedRecording}
          />
        ) : null}
      </View>

      {selectedCamera && selectedRecording ? (
        <View style={styles.playerLayer}>
          <RecordingPlayerScreen
            camera={selectedCamera}
            recording={selectedRecording}
            onBack={() => setSelectedRecording(null)}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { flex: 1, backgroundColor: '#FAF3E8' },
  screen: { flex: 1, backgroundColor: '#FAF3E8', paddingHorizontal: 16 },
  hidden: { display: 'none' },
  playerLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0E4D4',
  },
  backGlyph: { color: '#4A2B1F', fontSize: 28, lineHeight: 30, marginTop: -3 },
  headingCopy: { gap: 1 },
  eyebrow: { color: '#B85838', fontSize: 8, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: '#2A1610', fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  cameraHeading: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 5 },
  sectionLabel: { color: '#8C7265', fontSize: 8, fontWeight: '800', letterSpacing: 0.9 },
  selectedCameraName: { color: '#4A2B1F', fontSize: 10, fontWeight: '700' },
  cameraScroll: { flexGrow: 0, flexShrink: 0, height: 36 },
  cameraChoices: { gap: 6, alignItems: 'center', paddingVertical: 3 },
  cameraChoice: {
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 9,
    borderRadius: 9,
    backgroundColor: '#F0E4D4',
  },
  cameraChoiceSelected: { backgroundColor: '#4A2B1F' },
  cameraChoiceText: { color: '#704E3E', fontSize: 9, fontWeight: '700' },
  cameraChoiceTextSelected: { color: '#FFF5E6' },
  noCameraText: { color: '#8C7265', fontSize: 11, paddingVertical: 12 },
});
