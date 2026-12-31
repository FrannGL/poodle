import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { VlcPlayerView } from 'rn-vlc-plyr';
import type { VlcSourceInput } from 'rn-vlc-plyr';
import { useCameraPlayer } from '../hooks/use-camera-player';
import type { CameraSettings } from '../types/camera';
import {
  createDvripRecordingMp4,
  startDvripRecordingStream,
  type DvripPlaybackStream,
  type DvripRecording,
} from '../services/dvrip-recordings';

type RecordingPlayerScreenProps = {
  camera: CameraSettings;
  recording: DvripRecording;
  onBack: () => void;
};

function clockTime(value: number) {
  const seconds = Math.max(0, Math.floor(value / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function parseCameraTime(value: string) {
  const timestamp = Date.parse(value.replace(' ', 'T'));
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function cameraTimeAt(value: string, offsetMs: number) {
  const date = new Date(parseCameraTime(value) + offsetMs);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function clipLabel(value: string) {
  const [date = '', time = ''] = value.split(' ');
  const [, month, day] = date.split('-');
  return `${day}/${month} · ${time.slice(0, 5)}`;
}

export function RecordingPlayerScreen({ camera, recording, onBack }: RecordingPlayerScreenProps) {
  const [source, setSource] = useState<VlcSourceInput>(null);
  const [streamError, setStreamError] = useState('');
  const [streamBytes, setStreamBytes] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareBytes, setShareBytes] = useState(0);
  const [shareError, setShareError] = useState('');
  const [shareStage, setShareStage] = useState<'download' | 'muxing'>('download');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [seekPreviewMs, setSeekPreviewMs] = useState<number | null>(null);
  const [seeking, setSeeking] = useState(false);
  const [playbackStartMs, setPlaybackStartMs] = useState(0);
  const elapsedBeforePlay = useRef(0);
  const pendingSeekMs = useRef<number | null>(null);
  const [restartPlayback, setRestartPlayback] = useState(0);
  const playbackSession = useRef<DvripPlaybackStream | null>(null);
  const lastShareProgressAt = useRef(0);
  const playerState = useCameraPlayer(camera, true, undefined, source, false);
  const { player, videoSize } = playerState;
  const recordingDurationMs = Math.max(0, parseCameraTime(recording.endTime) - parseCameraTime(recording.beginTime));
  const maxSeekMs = Math.max(0, recordingDurationMs - 1000);
  const displayedElapsedMs = seekPreviewMs ?? elapsedMs;

  useEffect(() => {
    if (player.status !== 'playing') return;
    const startedAt = Date.now();
    const baseElapsed = elapsedBeforePlay.current;
    const updateElapsed = () => setElapsedMs(baseElapsed + Date.now() - startedAt);
    const interval = setInterval(updateElapsed, 250);
    updateElapsed();
    return () => {
      elapsedBeforePlay.current = pendingSeekMs.current ?? baseElapsed + Date.now() - startedAt;
      pendingSeekMs.current = null;
      setElapsedMs(elapsedBeforePlay.current);
      clearInterval(interval);
    };
  }, [player.status, restartPlayback]);

  useEffect(() => {
    let current = true;
    let session: DvripPlaybackStream | null = null;
    void startDvripRecordingStream(
      camera,
      playbackStartMs > 0
        ? { ...recording, beginTime: cameraTimeAt(recording.beginTime, playbackStartMs) }
        : recording,
      (bytesSent) => current && setStreamBytes(bytesSent),
      (error) => {
        if (current) setStreamError(error.message);
      },
    )
      .then((nextSession) => {
        if (!current) {
          nextSession.stop();
          return;
        }
        session = nextSession;
        playbackSession.current = nextSession;
        setSeeking(false);
        setSource({
          uri: nextSession.uri,
          vlcOptions: [':demux=mp4', ':network-caching=1800'],
        });
      })
      .catch((error: unknown) => {
        if (current) {
          setSeeking(false);
          setStreamError(
            error instanceof Error ? error.message : 'No pudimos preparar este clip para reproducirlo.',
          );
        }
      });
    return () => {
      current = false;
      session?.stop();
      if (playbackSession.current === session) playbackSession.current = null;
    };
  }, [camera, playbackStartMs, recording, restartPlayback]);

  const seekTo = (value: number) => {
    const targetMs = Math.max(0, Math.min(maxSeekMs, Math.floor(value) * 1000));
    pendingSeekMs.current = targetMs;
    elapsedBeforePlay.current = targetMs;
    setElapsedMs(targetMs);
    setSeekPreviewMs(null);
    setSeeking(true);
    setStreamBytes(0);
    setStreamError('');
    playbackSession.current?.stop();
    playbackSession.current = null;
    setSource(null);
    setPlaybackStartMs(targetMs);
    setRestartPlayback((current) => current + 1);
  };

  const shareRecording = async () => {
    if (sharing) return;
    setSharing(true);
    setShareBytes(0);
    setShareError('');
    setShareStage('download');
    elapsedBeforePlay.current = 0;
    setElapsedMs(0);
    setPlaybackStartMs(0);
    setSource(null);
    playbackSession.current?.stop();
    playbackSession.current = null;
    let temporaryFile: File | null = null;
    try {
      const mp4 = await createDvripRecordingMp4(
        camera,
        recording,
        videoSize,
        (bytes) => {
          if (Date.now() - lastShareProgressAt.current >= 400) {
            lastShareProgressAt.current = Date.now();
            setShareBytes(bytes);
          }
        },
        () => setShareStage('muxing'),
      );
      temporaryFile = new File(Paths.cache, `poodle-${Date.now()}.mp4`);
      temporaryFile.create();
      await temporaryFile.write(new Uint8Array(mp4.bytes));
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('No hay una aplicación disponible para compartir archivos en este dispositivo.');
      }
      await Sharing.shareAsync(temporaryFile.uri, {
        dialogTitle: 'Compartir grabación',
        mimeType: 'video/mp4',
      });
    } catch (error) {
      setShareError(error instanceof Error ? error.message : 'No pudimos preparar el MP4 para compartir.');
    } finally {
      if (temporaryFile?.exists) temporaryFile.delete();
      setSharing(false);
      setRestartPlayback((value) => value + 1);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver a grabaciones" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backGlyph}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>{camera.name}</Text>
          <Text style={styles.headerSubtitle}>{clipLabel(recording.beginTime)}</Text>
        </View>
      </View>

      <View style={styles.videoStage}>
        {source ? (
          <VlcPlayerView
            player={player}
            style={styles.videoSurface}
            resizeMode="contain"
            surfaceType="texture"
          />
        ) : null}
        {player.status !== 'playing' && !streamError ? (
          <View pointerEvents="none" style={styles.videoLoading}>
            <ActivityIndicator color="#F7BE70" size="large" />
            <Text style={styles.videoLoadingText}>
              {source ? 'Iniciando reproducción…' : seeking ? 'Buscando en la grabación…' : 'Cargando búfer inicial…'}
            </Text>
            {streamBytes > 0 ? <Text style={styles.bufferText}>{Math.round(streamBytes / 1024)} KB</Text> : null}
          </View>
        ) : null}
        {streamError ? <Text style={styles.errorText}>{streamError}</Text> : null}
      </View>

      <View style={styles.controls}>
        <View style={styles.timeRow}>
          <Text style={styles.timeText}>{clockTime(displayedElapsedMs)}</Text>
          <Text style={styles.timeText}>{clockTime(recordingDurationMs)}</Text>
        </View>
        <Slider
          accessibilityLabel="Posición de la grabación"
          disabled={!source || Boolean(streamError) || recordingDurationMs <= 0}
          minimumValue={0}
          maximumValue={Math.max(1, Math.floor(maxSeekMs / 1000))}
          step={1}
          value={Math.min(displayedElapsedMs / 1000, Math.floor(maxSeekMs / 1000))}
          minimumTrackTintColor="#F7BE70"
          maximumTrackTintColor="#51372B"
          thumbTintColor="#F7BE70"
          onValueChange={(value) => setSeekPreviewMs(value * 1000)}
          onSlidingComplete={seekTo}
          style={styles.seekSlider}
        />
        <View style={styles.timeRow}>
          <Text style={styles.seekHint}>Arrastrá para avanzar o retroceder</Text>
        </View>
        <View style={styles.transportControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={player.status === 'playing' ? 'Pausar grabación' : 'Reproducir grabación'}
            disabled={!source || Boolean(streamError)}
            onPress={() => (player.status === 'playing' ? player.pause() : player.play())}
            style={[styles.playButton, (!source || Boolean(streamError)) && styles.playButtonDisabled]}
          >
            <Text style={styles.playText}>{player.status === 'playing' ? 'Ⅱ' : '▶'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Compartir grabación"
            disabled={sharing || !source || videoSize.width <= 0 || videoSize.height <= 0}
            onPress={() => void shareRecording()}
            style={[styles.shareButton, (sharing || !source || videoSize.width <= 0 || videoSize.height <= 0) && styles.playButtonDisabled]}
          >
            {sharing ? (
              <ActivityIndicator color="#FFF5E6" size="small" />
            ) : (
              <View style={styles.shareIcon}>
                <View style={styles.shareLineTop} />
                <View style={styles.shareLineBottom} />
                <View style={[styles.shareDot, styles.shareDotLeft]} />
                <View style={[styles.shareDot, styles.shareDotTop]} />
                <View style={[styles.shareDot, styles.shareDotBottom]} />
              </View>
            )}
          </Pressable>
        </View>
        {sharing ? (
          <View style={styles.shareProgress}>
            <ActivityIndicator color="#F7BE70" size="small" />
            <Text style={styles.shareStatus}>{shareStage === 'muxing' ? 'Preparando archivo MP4…' : `Descargando clip · ${(shareBytes / (1024 * 1024)).toFixed(1)} MB`}</Text>
          </View>
        ) : null}
        {shareError ? <Text style={styles.shareError}>{shareError}</Text> : null}
        <Text style={styles.footerHint}>Para compartir, se descarga temporalmente el clip completo desde la cámara.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0D0705', paddingHorizontal: 16 },
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2D1C14' },
  backGlyph: { color: '#FFF5E6', fontSize: 32, lineHeight: 34, marginTop: -3 },
  headerCopy: { flex: 1 },
  headerTitle: { color: '#FFF5E6', fontSize: 15, fontWeight: '800' },
  headerSubtitle: { color: '#B99C87', fontSize: 10, marginTop: 3 },
  videoStage: { flex: 1, minHeight: 180, borderRadius: 17, overflow: 'hidden', backgroundColor: '#000' },
  videoSurface: { flex: 1, width: '100%' },
  videoLoading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 10 },
  videoLoadingText: { color: '#FFF5E6', fontSize: 12, fontWeight: '700' },
  bufferText: { color: '#B99C87', fontSize: 10 },
  errorText: { color: '#F4A08A', fontSize: 12, lineHeight: 18, textAlign: 'center', paddingHorizontal: 24 },
  controls: { paddingTop: 16, paddingBottom: 16 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  timeText: { color: '#F6DFC2', fontSize: 11, fontVariant: ['tabular-nums'] },
  seekSlider: { width: '100%', height: 30, marginVertical: 0 },
  seekHint: { color: '#8B7464', fontSize: 9, marginBottom: 10 },
  transportControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  playButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7BE70' },
  playButtonDisabled: { opacity: 0.55 },
  playText: { color: '#321B11', fontSize: 17, fontWeight: '900' },
  shareButton: { width: 44, height: 44, position: 'absolute', right: 12, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2D1C14' },
  shareIcon: { width: 18, height: 18, position: 'relative' },
  shareDot: { width: 6, height: 6, position: 'absolute', borderRadius: 3, backgroundColor: '#F7BE70' },
  shareDotLeft: { left: 0, top: 6 },
  shareDotTop: { right: 0, top: 0 },
  shareDotBottom: { right: 0, bottom: 0 },
  shareLineTop: { position: 'absolute', left: 4, top: 4, width: 10, height: 2, borderRadius: 1, backgroundColor: '#F7BE70', transform: [{ rotate: '-28deg' }] },
  shareLineBottom: { position: 'absolute', left: 4, bottom: 4, width: 10, height: 2, borderRadius: 1, backgroundColor: '#F7BE70', transform: [{ rotate: '28deg' }] },
  shareProgress: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginTop: 12 },
  shareStatus: { color: '#B99C87', fontSize: 10 },
  shareError: { color: '#F4A08A', fontSize: 11, textAlign: 'center', marginTop: 10 },
  footerHint: { color: '#8B7464', fontSize: 9, textAlign: 'center', marginTop: 15 },
});
