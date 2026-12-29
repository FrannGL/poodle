import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { findPtzProfile, pulsePtz, type PtzDirection } from '../services/onvif-diagnostics';
import type { CameraSettings } from '../types/camera';

type PtzControlsProps = {
  camera: CameraSettings;
};

const directions: { direction: PtzDirection; label: string }[] = [
  { direction: 'up', label: '↑' },
  { direction: 'left', label: '←' },
  { direction: 'down', label: '↓' },
  { direction: 'right', label: '→' },
];

export function PtzControls({ camera }: PtzControlsProps) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profileToken, setProfileToken] = useState('');

  const toggleControls = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (profileToken) {
      setExpanded(true);
      return;
    }

    setLoading(true);
    try {
      const profile = await findPtzProfile(camera);
      if (!profile) {
        Alert.alert('Rotación no disponible', 'Esta cámara no anuncia un perfil PTZ.');
        return;
      }
      setProfileToken(profile.token);
      setExpanded(true);
    } catch (error) {
      Alert.alert(
        'No se pudo abrir Rotación',
        error instanceof Error ? error.message : 'No se pudieron cargar los controles.',
      );
    } finally {
      setLoading(false);
    }
  };

  const move = async (direction: PtzDirection) => {
    if (!profileToken || busy) return;
    setBusy(true);
    try {
      await pulsePtz(camera, profileToken, direction);
    } catch (error) {
      Alert.alert(
        'No se pudo mover el lente',
        error instanceof Error
          ? error.message
          : 'Revisá la conexión de la cámara e intentá de nuevo.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          expanded ? 'Ocultar controles de rotación' : 'Mostrar controles de rotación'
        }
        disabled={loading || busy}
        onPress={() => void toggleControls()}
        style={[styles.toggle, expanded && styles.toggleActive]}
      >
        <Text style={[styles.toggleText, expanded && styles.toggleTextActive]}>
          {loading ? '…' : 'Rotación'}
        </Text>
      </Pressable>
      {expanded ? (
        <View style={styles.pad}>
          <View style={styles.padHeading}>
            <Text style={styles.padTitle}>Rotación lente inferior</Text>
          </View>
          <View style={styles.padRow}>
            <DirectionButton item={directions[0]} disabled={busy} onPress={move} />
          </View>
          <View style={styles.padRow}>
            <DirectionButton item={directions[1]} disabled={busy} onPress={move} />
            <View style={styles.padCenter} />
            <DirectionButton item={directions[3]} disabled={busy} onPress={move} />
          </View>
          <View style={styles.padRow}>
            <DirectionButton item={directions[2]} disabled={busy} onPress={move} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function DirectionButton({
  item,
  disabled,
  onPress,
}: {
  item: (typeof directions)[number];
  disabled: boolean;
  onPress: (direction: PtzDirection) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Mover lente ${item.direction === 'up' ? 'arriba' : item.direction === 'down' ? 'abajo' : item.direction === 'left' ? 'a la izquierda' : 'a la derecha'}`}
      disabled={disabled}
      onPress={() => void onPress(item.direction)}
      style={({ pressed }) => [
        styles.directionButton,
        pressed && styles.directionPressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.directionText}>{item.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    zIndex: 4,
  },
  toggle: {
    minWidth: 72,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(252, 224, 175, 0.28)',
    backgroundColor: 'rgba(252, 224, 175, 0.14)',
  },
  toggleActive: { backgroundColor: '#F5C27D', borderColor: '#F5C27D' },
  toggleText: { color: '#FCE0AF', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  toggleTextActive: { color: '#2A1610' },
  pad: {
    position: 'absolute',
    bottom: 50,
    left: -84,
    width: 200,
    alignItems: 'center',
    gap: 5,
    padding: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(252, 224, 175, 0.22)',
    backgroundColor: 'rgba(34, 19, 14, 0.96)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 12,
  },
  padHeading: { alignItems: 'center', paddingBottom: 1 },
  padTitle: { color: '#FCE0AF', fontSize: 11, fontWeight: '700' },
  padRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  directionButton: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(252, 224, 175, 0.16)',
  },
  directionPressed: { backgroundColor: '#F5C27D' },
  directionText: {
    color: '#FFF5E6',
    fontSize: 19,
    lineHeight: 22,
    fontWeight: '700',
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  padCenter: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(252, 224, 175, 0.08)',
  },
  disabled: { opacity: 0.5 },
});
