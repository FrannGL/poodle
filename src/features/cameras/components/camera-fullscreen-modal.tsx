import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VlcPlayerView } from 'rn-vlc-plyr';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import type { useCameraPlayer } from '../hooks/use-camera-player';
import type { CameraSettings, FullscreenMode, StreamQuality } from '../types/camera';
import { QualityButton } from './quality-button';
import { PtzControls } from './ptz-controls';
import { useCameraPlayer as usePlayer } from '../hooks/use-camera-player';
import { useCameraZoom } from '../hooks/use-camera-zoom';

type GridCameraTileProps = {
  camera: CameraSettings | null;
  playerState: ReturnType<typeof useCameraPlayer>;
  tileSize: { width: number; height: number };
  onTileLayout: (event: LayoutChangeEvent) => void;
};

function GridCameraTile({ camera, playerState, tileSize, onTileLayout }: GridCameraTileProps) {
  const zoom = useCameraZoom({
    width: playerState.videoSize.height,
    height: playerState.videoSize.width,
  });
  const tileContent = (
    <View onLayout={onTileLayout} style={styles.gridTile}>
      {camera ? (
        <Animated.View style={[styles.gridVideoViewport, zoom.translationStyle]}>
          <Animated.View style={[styles.gridVideoViewport, zoom.scaleStyle]}>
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
                player={playerState.player}
                style={styles.gridPlayer}
                resizeMode="contain"
                surfaceType="texture"
              />
            </View>
          </Animated.View>
        </Animated.View>
      ) : (
        <View style={styles.gridEmpty}>
          <Text style={styles.gridEmptyText}>Cámara sin configurar</Text>
        </View>
      )}
      {camera ? (
        <>
          <View style={styles.gridTileLabel}>
            <View style={[styles.gridLiveDot, playerState.isPlaying && styles.gridLiveDotOn]} />
            <Text numberOfLines={1} style={styles.gridTileName}>
              {camera.name}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Restablecer zoom de ${camera.name}, ${zoom.scale.toFixed(1)} por`}
            onPress={zoom.reset}
            style={styles.gridZoomButton}
          >
            <Text style={styles.gridZoomText}>{zoom.scale.toFixed(1)}×</Text>
          </Pressable>
          {!playerState.isPlaying ? (
            <View pointerEvents="none" style={styles.gridLoading}>
              {playerState.isOpening ? <ActivityIndicator color="#FCE0AF" /> : null}
              <Text style={styles.loadingText}>
                {playerState.hasError ? 'No pudimos abrir el video' : 'Conectando…'}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );

  return camera ? (
    <GestureDetector gesture={zoom.gesture}>
      <View onLayout={zoom.onLayout} style={styles.gridGestureTarget}>
        {tileContent}
      </View>
    </GestureDetector>
  ) : (
    tileContent
  );
}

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
      <GestureHandlerRootView style={styles.page}>
        {mode === 'grid' ? (
          <View
            style={[
              styles.cameraGrid,
              { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 12 },
            ]}
          >
            {gridCameras.map((camera, index) => {
              const cameraPlayer = gridPlayers[index];
              return (
                <GridCameraTile
                  key={camera?.id ?? `empty-${index}`}
                  camera={camera}
                  playerState={cameraPlayer}
                  tileSize={tileSize}
                  onTileLayout={(event) => {
                    const { width, height } = event.nativeEvent.layout;
                    setTileSize((current) =>
                      current.width === width && current.height === height
                        ? current
                        : { width, height },
                    );
                  }}
                />
              );
            })}
          </View>
        ) : (
          <GestureDetector gesture={zoom.gesture}>
            <View onLayout={zoom.onLayout} style={styles.fullscreenVideo}>
              <Animated.View style={[styles.fullscreenPlayer, zoom.translationStyle]}>
                <Animated.View style={[styles.fullscreenScale, zoom.scaleStyle]}>
                  {activeCamera ? (
                    <VlcPlayerView
                      player={player}
                      style={styles.videoSurface}
                      resizeMode="contain"
                      surfaceType="texture"
                    />
                  ) : null}
                </Animated.View>
              </Animated.View>
              {!isPlaying ? (
                <View pointerEvents="none" style={styles.fullscreenLoading}>
                  {isOpening ? <ActivityIndicator color="#FCE0AF" size="large" /> : null}
                  <Text style={styles.loadingText}>
                    {hasError ? 'No pudimos abrir el video' : 'Conectando…'}
                  </Text>
                </View>
              ) : null}
            </View>
          </GestureDetector>
        )}

        <View
          style={[styles.topBar, { top: insets.top + 10 }, mode === 'grid' && styles.gridTopBar]}
        >
          <Text
            numberOfLines={1}
            style={[styles.cameraTitle, mode === 'grid' && styles.gridHeaderTitle]}
          >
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
            style={[styles.closeButton, mode === 'grid' && styles.gridCloseButton]}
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
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0D0705' },
  fullscreenVideo: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  fullscreenPlayer: { ...StyleSheet.absoluteFill },
  fullscreenScale: { ...StyleSheet.absoluteFill },
  videoSurface: { flex: 1, width: '100%' },
  cameraGrid: {
    flex: 1,
    paddingHorizontal: 8,
    gap: 8,
  },
  gridTile: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#1C100B',
    borderRadius: 12,
    overflow: 'hidden',
  },
  gridGestureTarget: { flex: 1, minHeight: 0 },
  gridVideoViewport: { ...StyleSheet.absoluteFill },
  gridRotator: { position: 'absolute' },
  gridPlayer: StyleSheet.absoluteFill,
  gridEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridEmptyText: { color: '#9C8375', fontSize: 13 },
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
    backgroundColor: 'rgba(38, 22, 16, 0.78)',
    transform: [{ rotate: '90deg' }],
  },
  gridHeaderTitle: {
    position: 'absolute',
    left: 0,
    right: 0,
    flex: 0,
    textAlign: 'center',
  },
  gridLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#9C7B69' },
  gridLiveDotOn: { backgroundColor: '#F5A462' },
  gridTileName: { color: '#FFF5E6', fontSize: 11, fontWeight: '700', flexShrink: 1 },
  gridZoomButton: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    minWidth: 40,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(38, 22, 16, 0.78)',
  },
  gridZoomText: { color: '#FFF5E6', fontSize: 10, fontWeight: '800' },
  gridLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: { color: '#FFF5E6', fontSize: 13, fontWeight: '600' },
  topBar: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  gridTopBar: { justifyContent: 'center' },
  gridCloseButton: { position: 'absolute', right: 0 },
  closeButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(38, 22, 16, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#FFF5E6', fontSize: 29, lineHeight: 32, fontWeight: '300' },
  cameraTitle: { color: '#FFF5E6', fontSize: 16, fontWeight: '700', flex: 1 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(38, 22, 16, 0.76)',
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#F5A462' },
  liveText: { color: '#FCE0AF', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  bottomBar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: 15,
    backgroundColor: 'rgba(38, 22, 16, 0.82)',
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
    backgroundColor: 'rgba(252, 224, 175, 0.16)',
  },
  zoomResetText: { color: '#FFF5E6', fontSize: 10, fontWeight: '800' },
  fullscreenLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
});
