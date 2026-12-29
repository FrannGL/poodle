import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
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
            <Image
              source={require('../../../../assets/icon.png')}
              style={styles.poodleBadge}
              accessibilityIgnoresInvertColors
            />
            <Text style={styles.emptyTitle}>La cámara te espera</Text>
            <Text style={styles.emptyCopy}>Conectá la Dalton para ver a tus poodles.</Text>
          </View>
        )}
        {camera && !isPlaying ? (
          <View pointerEvents="none" style={styles.videoOverlay}>
            {isOpening ? <ActivityIndicator color="#FCE0AF" size="large" /> : null}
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
    backgroundColor: '#341E16',
    borderRadius: 25,
    padding: 13,
    shadowColor: '#2A1610',
    shadowOpacity: 0.18,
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
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#9C7B69' },
  liveDotOn: { backgroundColor: '#F5A462' },
  label: { color: '#F7E7D3', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  spacer: { flex: 1 },
  lensLabel: { color: '#D4B69C', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  fullscreenButton: {
    width: 31,
    height: 29,
    borderRadius: 9,
    backgroundColor: '#4A2D21',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 3,
  },
  fullscreenGlyph: { color: '#FFF5E6', fontSize: 19, lineHeight: 21 },
  videoFrame: {
    backgroundColor: '#1A0E0A',
    aspectRatio: 0.9,
    borderRadius: 17,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  player: { width: '100%', height: '100%' },
  emptyVideo: { alignItems: 'center', paddingHorizontal: 26 },
  poodleBadge: {
    width: 72,
    height: 72,
    borderRadius: 22,
    marginBottom: 14,
  },
  emptyTitle: { color: '#FFF5E6', fontSize: 16, fontWeight: '700' },
  emptyCopy: { color: '#CCB4A0', fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 17 },
  videoOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(26, 14, 10, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 11,
  },
  videoOverlayText: { color: '#FFF5E6', fontSize: 13, fontWeight: '600' },
  bottom: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
    paddingTop: 10,
  },
  identity: { flex: 1 },
  cameraName: { color: '#FFF5E6', fontSize: 14, fontWeight: '700' },
  connectionText: { color: '#CBB29D', fontSize: 11, marginTop: 3 },
  qualitySwitch: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 13,
    backgroundColor: '#4A2D21',
    gap: 2,
  },
});
