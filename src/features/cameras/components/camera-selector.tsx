import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CameraSettings } from '../types/camera';

type CameraSelectorProps = {
  cameras: CameraSettings[];
  activeCameraId: string | null;
  onSelect: (cameraId: string) => void;
  onAdd: () => void;
  onOpenGrid: () => void;
};

export function CameraSelector({
  cameras,
  activeCameraId,
  onSelect,
  onAdd,
  onOpenGrid,
}: CameraSelectorProps) {
  return (
    <View>
      {cameras.length > 0 ? (
        <ScrollView
          horizontal
          contentContainerStyle={styles.cameraList}
          showsHorizontalScrollIndicator={false}
        >
          {cameras.map((camera) => {
            const selected = camera.id === activeCameraId;
            return (
              <Pressable
                key={camera.id}
                accessibilityRole="button"
                accessibilityLabel={`Ver cámara ${camera.name}`}
                onPress={() => onSelect(camera.id)}
                style={[styles.cameraPill, selected && styles.cameraPillActive]}
              >
                <View style={[styles.pillDot, selected && styles.pillDotActive]} />
                <Text style={[styles.cameraPillText, selected && styles.cameraPillTextActive]}>
                  {camera.name}
                </Text>
              </Pressable>
            );
          })}
          <Pressable onPress={onAdd} style={styles.addCameraPill}>
            <Text style={styles.addCameraPillText}>+ Agregar</Text>
          </Pressable>
        </ScrollView>
      ) : null}

      {cameras.length >= 3 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir la cuadrícula con las tres cámaras"
          onPress={onOpenGrid}
          style={styles.gridHomeButton}
        >
          <Text style={styles.gridHomeGlyph}>▦</Text>
          <Text style={styles.gridHomeButtonText}>Ver las 3 cámaras</Text>
          <Text style={styles.gridHomeArrow}>›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cameraList: { gap: 8, paddingTop: 14, paddingBottom: 1 },
  cameraPill: {
    minHeight: 39,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 13,
    backgroundColor: '#E1EBE7',
    borderWidth: 1,
    borderColor: '#E1EBE7',
  },
  cameraPillActive: { backgroundColor: '#D2E9DF', borderColor: '#A9D6C3' },
  pillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#9BAEA6' },
  pillDotActive: { backgroundColor: '#397A63' },
  cameraPillText: { color: '#5C726C', fontSize: 12, fontWeight: '600' },
  cameraPillTextActive: { color: '#204A40', fontWeight: '800' },
  addCameraPill: {
    minHeight: 39,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#C6D9D1',
    borderStyle: 'dashed',
  },
  addCameraPillText: { color: '#3C7563', fontSize: 12, fontWeight: '700' },
  gridHomeButton: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: '#D9EAE3',
    borderWidth: 1,
    borderColor: '#C7DED4',
  },
  gridHomeGlyph: { color: '#3C7563', fontSize: 19, lineHeight: 21 },
  gridHomeButtonText: { color: '#244D42', fontSize: 13, fontWeight: '800' },
  gridHomeArrow: {
    position: 'absolute',
    right: 15,
    color: '#3C7563',
    fontSize: 24,
    lineHeight: 27,
  },
});
