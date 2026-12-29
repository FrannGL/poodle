import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { VlcPlayerView } from 'rn-vlc-plyr';
import type { useCameraPlayer } from '../hooks/use-camera-player';
import type { CameraSettings, StreamQuality } from '../types/camera';
import { QualityButton } from './quality-button';

type CameraPreviewCardProps = {
  camera: CameraSettings | null;
  playerState: ReturnType<typeof useCameraPlayer>;
  onOpenFullscreen: () => void;
  onStreamChange: (stream: StreamQuality) => void;
};

export function CameraPreviewCard({
  camera,
  playerState,
  onOpenFullscreen,
  onStreamChange,
}: CameraPreviewCardProps) {
  const { player, isPlaying, isOpening, hasError } = playerState;

  return (
    <View style={styles.card}>
      <View style={styles.topline}>
        <View style={[styles.liveDot, isPlaying && styles.liveDotOn]} />
        <Text style={styles.label}>
          {isPlaying ? 'EN VIVO' : camera ? camera.name.toUpperCase() : 'VISTA DE CASA'}
        </Text>
        <View style={styles.spacer} />
        {camera ? <Text style={styles.lensLabel}>2 LENTES</Text> : null}
        {camera ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver en pantalla completa"
            onPress={onOpenFullscreen}
            style={styles.fullscreenButton}
          >
            <Text style={styles.fullscreenGlyph}>⛶</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.videoFrame}>
        {camera ? (
          <VlcPlayerView player={player} style={styles.player} resizeMode="contain" />
        ) : (
          <View style={styles.emptyVideo}>
            <View style={styles.poodleBadge}>
              <Text style={styles.poodleEmoji}>🐩</Text>
            </View>
            <Text style={styles.emptyTitle}>La cámara te espera</Text>
            <Text style={styles.emptyCopy}>Conectá la Dalton para ver a tus poodles.</Text>
          </View>
        )}
        {camera && !isPlaying ? (
          <View pointerEvents="none" style={styles.videoOverlay}>
            {isOpening ? <ActivityIndicator color="#B4E3D0" size="large" /> : null}
            <Text style={styles.videoOverlayText}>
              {isOpening
                ? 'Conectando con casa…'
                : hasError
                  ? 'No pudimos abrir el video'
                  : 'Preparando la cámara…'}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottom}>
        <View style={styles.identity}>
          <Text style={styles.cameraName}>{camera?.name ?? 'Entrada'}</Text>
          <Text style={styles.connectionText}>
            {camera
              ? isPlaying
                ? 'Conectada en tu red'
                : 'RTSP · red local'
              : 'Todavía sin configurar'}
          </Text>
        </View>
        {camera ? (
          <View style={styles.qualitySwitch}>
            <QualityButton
              selected={camera.stream === 1}
              label="Liviano"
              onPress={() => onStreamChange(1)}
            />
            <QualityButton
              selected={camera.stream === 0}
              label="HD"
              onPress={() => onStreamChange(0)}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#17383D',
    borderRadius: 25,
    padding: 13,
    shadowColor: '#183A3D',
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  topline: {
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    marginBottom: 8,
    gap: 7,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#7B9B91' },
  liveDotOn: { backgroundColor: '#8DE0BA' },
  label: { color: '#D8EAE2', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  spacer: { flex: 1 },
  lensLabel: { color: '#A6C8BC', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  fullscreenButton: {
    width: 31,
    height: 29,
    borderRadius: 9,
    backgroundColor: '#25494B',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 3,
  },
  fullscreenGlyph: { color: '#DDECE5', fontSize: 19, lineHeight: 21 },
  videoFrame: {
    backgroundColor: '#0B171A',
    aspectRatio: 0.9,
    borderRadius: 17,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  player: { width: '100%', height: '100%' },
  emptyVideo: { alignItems: 'center', paddingHorizontal: 26 },
  poodleBadge: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: '#203D40',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  poodleEmoji: { fontSize: 34 },
  emptyTitle: { color: '#F4F6EF', fontSize: 16, fontWeight: '700' },
  emptyCopy: { color: '#A6BCB4', fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 17 },
  videoOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(8, 18, 20, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 11,
  },
  videoOverlayText: { color: '#EAF2EE', fontSize: 13, fontWeight: '600' },
  bottom: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
    paddingTop: 10,
  },
  identity: { flex: 1 },
  cameraName: { color: '#F4F7F3', fontSize: 14, fontWeight: '700' },
  connectionText: { color: '#A5C1B6', fontSize: 11, marginTop: 3 },
  qualitySwitch: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 13,
    backgroundColor: '#26494B',
    gap: 2,
  },
});
