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
    backgroundColor: '#F1E5D6',
    borderWidth: 1,
    borderColor: '#F1E5D6',
  },
  cameraPillActive: { backgroundColor: '#FCE0AF', borderColor: '#E8B872' },
  pillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#B59B8B' },
  pillDotActive: { backgroundColor: '#B85838' },
  cameraPillText: { color: '#6E5548', fontSize: 12, fontWeight: '600' },
  cameraPillTextActive: { color: '#3D2218', fontWeight: '800' },
  addCameraPill: {
    minHeight: 39,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D8BD9E',
    borderStyle: 'dashed',
  },
  addCameraPillText: { color: '#A64F32', fontSize: 12, fontWeight: '700' },
  gridHomeButton: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: '#F4E1C6',
    borderWidth: 1,
    borderColor: '#E6CBA4',
  },
  gridHomeGlyph: { color: '#A64F32', fontSize: 19, lineHeight: 21 },
  gridHomeButtonText: { color: '#3D2218', fontSize: 13, fontWeight: '800' },
  gridHomeArrow: {
    position: 'absolute',
    right: 15,
    color: '#A64F32',
    fontSize: 24,
    lineHeight: 27,
  },
});
