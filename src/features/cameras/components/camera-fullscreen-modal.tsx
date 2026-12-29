import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VlcPlayerView } from 'rn-vlc-plyr';
import type { useCameraPlayer } from '../hooks/use-camera-player';
import type { useCameraZoom } from '../hooks/use-camera-zoom';
import type { CameraSettings, FullscreenMode, StreamQuality } from '../types/camera';
import { QualityButton } from './quality-button';
import { PtzControls } from './ptz-controls';
import { useCameraPlayer as usePlayer } from '../hooks/use-camera-player';

type CameraFullscreenModalProps = {
  visible: boolean;
  mode: FullscreenMode;
  cameras: CameraSettings[];
  activeCamera: CameraSettings | null;
  playerState: ReturnType<typeof useCameraPlayer>;
  zoom: ReturnType<typeof useCameraZoom>;
  onModeChange: (mode: FullscreenMode) => void;
  onClose: () => void;
  onStreamChange: (stream: StreamQuality) => void;
};

export function CameraFullscreenModal({
  visible,
  mode,
  cameras,
  activeCamera,
  playerState,
  zoom,
  onModeChange,
  onClose,
  onStreamChange,
}: CameraFullscreenModalProps) {
  const insets = useSafeAreaInsets();
  const [pinchResponder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length >= 2,
      onPanResponderGrant: (event) => zoom.beginPinch(event.nativeEvent.touches),
      onPanResponderStart: (event) => zoom.beginPinch(event.nativeEvent.touches),
      onPanResponderEnd: (event) => zoom.endPinch(event.nativeEvent.touches),
      onPanResponderMove: (event) => zoom.updatePinch(event.nativeEvent.touches),
      onPanResponderRelease: () => zoom.endPinch([]),
      onPanResponderTerminate: () => zoom.endPinch([]),
    }),
  );
  const gridMode = visible && mode === 'grid';
  const gridCameras = [cameras[0] ?? null, cameras[1] ?? null, cameras[2] ?? null];
  const gridPlayer0 = usePlayer(gridCameras[0], gridMode, 1);
  const gridPlayer1 = usePlayer(gridCameras[1], gridMode, 1);
  const gridPlayer2 = usePlayer(gridCameras[2], gridMode, 1);
  const gridPlayers = [gridPlayer0, gridPlayer1, gridPlayer2];
  const [tileSize, setTileSize] = useState({ width: 0, height: 0 });
  const { player, isPlaying, isOpening, hasError } = playerState;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      supportedOrientations={['portrait']}
      onRequestClose={onClose}
    >
      <View style={styles.page}>
        {mode === 'grid' ? (
          <View
            style={[
              styles.cameraGrid,
              { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 12 },
            ]}
          >
            {gridCameras.map((camera, index) => {
              const cameraPlayer = gridPlayers[index];
              const playing = cameraPlayer.isPlaying;
              return (
                <View
                  key={camera?.id ?? `empty-${index}`}
                  onLayout={(event) => {
                    const { width, height } = event.nativeEvent.layout;
                    setTileSize((current) =>
                      current.width === width && current.height === height
                        ? current
                        : { width, height },
                    );
                  }}
                  style={styles.gridTile}
                >
                  {camera ? (
                    <View
                      style={[
                        styles.gridRotator,
                        tileSize.width > 0 && {
                          width: tileSize.height,
                          height: tileSize.width,
                          left: (tileSize.width - tileSize.height) / 2,
                          top: (tileSize.height - tileSize.width) / 2,
                          transform: [{ rotate: '90deg' }],
                        },
                      ]}
                    >
                      <VlcPlayerView
                        player={cameraPlayer.player}
                        style={styles.gridPlayer}
                        resizeMode="contain"
                        surfaceType="texture"
                      />
                    </View>
                  ) : (
                    <View style={styles.gridEmpty}>
                      <Text style={styles.gridEmptyText}>Cámara sin configurar</Text>
                    </View>
                  )}
                  {camera ? (
                    <>
                      <View style={styles.gridTileLabel}>
                        <View style={[styles.gridLiveDot, playing && styles.gridLiveDotOn]} />
                        <Text numberOfLines={1} style={styles.gridTileName}>
                          {camera.name}
                        </Text>
                      </View>
                      {!playing ? (
                        <View pointerEvents="none" style={styles.gridLoading}>
                          {cameraPlayer.isOpening ? <ActivityIndicator color="#B4E3D0" /> : null}
                          <Text style={styles.loadingText}>
                            {cameraPlayer.hasError ? 'No pudimos abrir el video' : 'Conectando…'}
                          </Text>
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <View {...pinchResponder.panHandlers} style={styles.fullscreenVideo}>
            {activeCamera ? (
              <VlcPlayerView
                player={player}
                style={[styles.fullscreenPlayer, { transform: [{ scale: zoom.scale }] }]}
                resizeMode="contain"
              />
            ) : null}
            {!isPlaying ? (
              <View pointerEvents="none" style={styles.fullscreenLoading}>
                {isOpening ? <ActivityIndicator color="#B4E3D0" size="large" /> : null}
                <Text style={styles.loadingText}>
                  {hasError ? 'No pudimos abrir el video' : 'Conectando…'}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        <View style={[styles.topBar, { top: insets.top + 10 }]}>
          <Text numberOfLines={1} style={styles.cameraTitle}>
            {mode === 'grid' ? 'Todas las cámaras' : (activeCamera?.name ?? 'Cámara')}
          </Text>
          {mode === 'single' ? (
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>EN VIVO</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar pantalla completa"
            onPress={onClose}
            style={styles.closeButton}
          >
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>

        {mode === 'single' ? (
          <View style={[styles.bottomBar, { bottom: insets.bottom + 36 }]}>
            <View style={styles.qualityGroup}>
              <QualityButton
                selected={activeCamera?.stream === 1}
                label="Liviano"
                onPress={() => onStreamChange(1)}
                centered
              />
              <QualityButton
                selected={activeCamera?.stream === 0}
                label="HD"
                onPress={() => onStreamChange(0)}
                centered
              />
            </View>
            <View style={styles.utilityGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Restablecer zoom, ${zoom.scale.toFixed(1)} por`}
                onPress={zoom.reset}
                style={styles.zoomResetButton}
              >
                <Text style={styles.zoomResetText}>{zoom.scale.toFixed(1)}×</Text>
              </Pressable>
              {activeCamera ? <PtzControls camera={activeCamera} /> : null}
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#050A0B' },
  fullscreenVideo: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  fullscreenPlayer: { flex: 1, width: '100%' },
  cameraGrid: {
    flex: 1,
    paddingHorizontal: 8,
    gap: 8,
  },
  gridTile: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#111A1B',
    borderRadius: 12,
    overflow: 'hidden',
  },
  gridRotator: { position: 'absolute' },
  gridPlayer: StyleSheet.absoluteFill,
  gridEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridEmptyText: { color: '#82938D', fontSize: 13 },
  gridTileLabel: {
    position: 'absolute',
    top: 44,
    left: -34,
    width: 104,
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(12, 24, 25, 0.76)',
    transform: [{ rotate: '90deg' }],
  },
  gridLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#9B766B' },
  gridLiveDotOn: { backgroundColor: '#8DE0BA' },
  gridTileName: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', flexShrink: 1 },
  gridLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: { color: '#EAF2EE', fontSize: 13, fontWeight: '600' },
  topBar: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  closeButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(12, 24, 25, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#FFFFFF', fontSize: 29, lineHeight: 32, fontWeight: '300' },
  cameraTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', flex: 1 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(12, 24, 25, 0.72)',
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#8DE0BA' },
  liveText: { color: '#E1F1EA', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  bottomBar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: 15,
    backgroundColor: 'rgba(12, 24, 25, 0.78)',
    gap: 8,
  },
  qualityGroup: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  utilityGroup: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  zoomResetButton: {
    minWidth: 42,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(226, 240, 234, 0.16)',
  },
  zoomResetText: { color: '#E1F1EA', fontSize: 10, fontWeight: '800' },
  fullscreenLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
});
