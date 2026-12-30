import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CameraSettings } from '../types/camera';
import { listDvripRecordings, type DvripRecording } from '../services/dvrip-recordings';

type RecordingPlaybackPanelProps = {
  camera: CameraSettings;
  onSelectRecording: (recording: DvripRecording) => void;
};

function clipTime(value: string) {
  const [, time = ''] = value.split(' ');
  return time.slice(0, 5);
}

function clipDay(value: string) {
  const [date = ''] = value.split(' ');
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

function parseCameraTime(value: string) {
  const [date = '', time = ''] = value.split(' ');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute, second] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute, second);
}

type RecordingGroup = {
  dayKey: string;
  dayLabel: string;
  hour: number;
  recordings: DvripRecording[];
};

function groupRecordings(recordings: DvripRecording[]) {
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const groups = new Map<string, RecordingGroup>();

  recordings.forEach((recording) => {
    const date = parseCameraTime(recording.beginTime);
    const dayKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const hour = date.getHours();
    const key = `${dayKey}-${hour}`;
    let group = groups.get(key);
    if (!group) {
      const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
      const daysAgo = Math.round((todayStart - dayStart) / 86400000);
      const formattedDay = new Intl.DateTimeFormat('es-AR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(date);
      const dayLabel = daysAgo === 0 ? 'Hoy' : daysAgo === 1 ? 'Ayer' : formattedDay;
      group = { dayKey, dayLabel, hour, recordings: [] };
      groups.set(key, group);
    }
    group.recordings.push(recording);
  });

  return Array.from(groups.values());
}

function clipLength(recording: DvripRecording) {
  const parse = (value: string) => {
    const [date, time] = value.split(' ');
    const [year, month, day] = (date ?? '').split('-').map(Number);
    const [hour, minute, second] = (time ?? '').split(':').map(Number);
    return new Date(year, month - 1, day, hour, minute, second).getTime();
  };
  const seconds = Math.max(0, Math.round((parse(recording.endTime) - parse(recording.beginTime)) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
}

export function RecordingPlaybackPanel({ camera, onSelectRecording }: RecordingPlaybackPanelProps) {
  const [recordings, setRecordings] = useState<DvripRecording[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    void listDvripRecordings(camera)
      .then(({ recordings: nextRecordings }) => {
        if (current) setRecordings(nextRecordings);
      })
      .catch((cause: unknown) => {
        if (current) {
          setError(cause instanceof Error ? cause.message : 'No pudimos leer las grabaciones de la SD.');
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [camera]);

  return (
    <View style={styles.panel}>
      <View style={styles.listHeading}>
        <Text style={styles.listTitle}>Grabaciones recientes</Text>
        <Text style={styles.listSubtitle}>Últimas 48 horas</Text>
      </View>
      {loading ? (
        <View style={styles.message}>
          <ActivityIndicator color="#B85838" />
          <Text style={styles.messageText}>Buscando en la tarjeta SD…</Text>
        </View>
      ) : error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : recordings.length ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.recordingList}>
          {groupRecordings(recordings).map((group, index, allGroups) => {
            const isNewDay = index === 0 || allGroups[index - 1]?.dayKey !== group.dayKey;
            return (
              <View key={`${group.dayKey}-${group.hour}`} style={styles.recordingGroup}>
                {isNewDay ? <Text style={styles.dayHeading}>{group.dayLabel}</Text> : null}
                <Text style={styles.hourHeading}>
                  {String(group.hour).padStart(2, '0')}:00–{String(group.hour).padStart(2, '0')}:59
                </Text>
                {group.recordings.map((recording) => (
                  <Pressable
                    key={recording.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Reproducir ${clipDay(recording.beginTime)} de ${clipTime(recording.beginTime)} a ${clipTime(recording.endTime)}`}
                    onPress={() => onSelectRecording(recording)}
                    style={styles.recordingRow}
                  >
                    <View style={styles.recordingIcon}>
                      <Text style={styles.recordingGlyph}>▶</Text>
                    </View>
                    <View style={styles.recordingDetails}>
                      <Text style={styles.recordingTime}>
                        {clipTime(recording.beginTime)}–{clipTime(recording.endTime)}
                      </Text>
                      <Text style={styles.recordingMeta}>
                        {clipLength(recording)} · Cámara {recording.channel + 1}
                      </Text>
                    </View>
                    <Text style={styles.rowChevron}>›</Text>
                  </Pressable>
                ))}
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Todavía no hay grabaciones</Text>
          <Text style={styles.emptyText}>No encontramos clips de esta cámara en las últimas 48 horas.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0, paddingTop: 3 },
  listHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingVertical: 10 },
  listTitle: { color: '#2A1610', fontSize: 14, fontWeight: '800' },
  listSubtitle: { color: '#8C7265', fontSize: 10 },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 9 },
  messageText: { color: '#8C7265', fontSize: 12 },
  errorText: { color: '#A43C28', fontSize: 12, lineHeight: 18, paddingVertical: 12 },
  recordingList: { gap: 13, paddingBottom: 18 },
  recordingGroup: { gap: 6 },
  dayHeading: { color: '#4A2B1F', fontSize: 12, fontWeight: '800', marginBottom: 2, textTransform: 'capitalize' },
  hourHeading: { color: '#8C7265', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  recordingRow: {
    minHeight: 57,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 13,
    backgroundColor: '#F0E4D4',
  },
  recordingIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#4A2B1F' },
  recordingGlyph: { color: '#F7BE70', fontSize: 10, marginLeft: 2 },
  recordingDetails: { flex: 1 },
  recordingTime: { color: '#2A1610', fontSize: 12, fontWeight: '800' },
  recordingMeta: { color: '#8C7265', fontSize: 10, marginTop: 3 },
  rowChevron: { color: '#A8876E', fontSize: 25, marginTop: -2 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emptyTitle: { color: '#4A2B1F', fontSize: 14, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: '#8C7265', fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 6 },
});
