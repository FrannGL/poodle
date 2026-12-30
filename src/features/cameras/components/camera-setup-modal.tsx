import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { CameraForm } from '../types/camera';
import { CameraInput } from './camera-input';

type CameraSetupModalProps = {
  visible: boolean;
  editing: boolean;
  form: CameraForm;
  error: string;
  saving: boolean;
  storageCheckResult: string;
  checkingStorage: boolean;
  onChange: (field: keyof CameraForm, value: string) => void;
  onClose: () => void;
  onSave: () => void;
  onCheckStorage: () => void;
};

export function CameraSetupModal({
  visible,
  editing,
  form,
  error,
  saving,
  storageCheckResult,
  checkingStorage,
  onChange,
  onClose,
  onSave,
  onCheckStorage,
}: CameraSetupModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.scrim} onPress={onClose} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetScroll}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <Text style={styles.title}>{editing ? 'Editar cámara' : 'Sumar una cámara'}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar formulario de cámara"
                onPress={onClose}
                style={styles.closeButton}
              >
                <Text style={styles.closeText}>×</Text>
              </Pressable>
            </View>
            <Text style={styles.copy}>
              Usá la IP y las credenciales que muestra iCSee en “Conexión NVR/PC”.
            </Text>
            <CameraInput
              label="Nombre"
              value={form.name}
              placeholder="Living, patio…"
              onChangeText={(value) => onChange('name', value)}
              autoCapitalize="words"
            />
            <CameraInput
              label="IP local"
              value={form.ip}
              placeholder="192.168.1.x"
              onChangeText={(value) => onChange('ip', value)}
              keyboardType="decimal-pad"
            />
            <CameraInput
              label="Usuario de cámara"
              value={form.username}
              placeholder="Usuario de NVR/PC"
              onChangeText={(value) => onChange('username', value)}
            />
            <CameraInput
              label="Contraseña de cámara"
              value={form.password}
              placeholder={editing ? 'Dejá vacío para conservarla' : 'Contraseña de NVR/PC'}
              onChangeText={(value) => onChange('password', value)}
              secureTextEntry
            />
            <Pressable
              accessibilityRole="button"
              disabled={checkingStorage || saving}
              onPress={onCheckStorage}
              style={[styles.checkButton, (checkingStorage || saving) && styles.disabled]}
            >
              <Text style={styles.checkText}>
                {checkingStorage ? 'Consultando la tarjeta SD…' : 'Probar grabaciones SD'}
              </Text>
            </Pressable>
            {storageCheckResult ? <Text style={styles.checkResult}>{storageCheckResult}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              disabled={saving}
              onPress={onSave}
              style={[styles.saveButton, saving && styles.disabled]}
            >
              <Text style={styles.saveText}>
                {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar cámara'}
              </Text>
              {!saving ? <Text style={styles.arrow}>›</Text> : null}
            </Pressable>
            <Text style={styles.secureHint}>
              La contraseña queda guardada de forma segura en este teléfono.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(42, 22, 16, 0.45)' },
  sheetScroll: { flexGrow: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFF9F0',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 23,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 32 : 24,
  },
  handle: {
    width: 37,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2CEB8',
    alignSelf: 'center',
    marginBottom: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  title: { flex: 1, color: '#2A1610', fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1E5D6',
    marginLeft: 10,
  },
  closeText: { color: '#5A3628', fontSize: 27, lineHeight: 30, fontWeight: '400' },
  copy: { color: '#785E52', fontSize: 13, lineHeight: 19, marginTop: 7, marginBottom: 18 },
  error: { color: '#B53D2A', fontSize: 12, marginTop: -2, marginBottom: 8 },
  checkButton: {
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#D8BFA6',
    backgroundColor: '#FFF4E5',
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 15,
  },
  checkText: { color: '#6A4332', fontSize: 14, fontWeight: '800' },
  checkResult: { color: '#6E5548', fontSize: 12, lineHeight: 17, marginTop: 8 },
  saveButton: {
    height: 56,
    borderRadius: 17,
    backgroundColor: '#B85838',
    marginTop: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  saveText: { color: '#FFF8EE', fontSize: 15, fontWeight: '800' },
  arrow: {
    color: '#FFF8EE',
    fontSize: 26,
    fontWeight: '400',
    position: 'absolute',
    right: 18,
    top: 10,
  },
  disabled: { opacity: 0.7 },
  secureHint: { color: '#8C7265', fontSize: 11, textAlign: 'center', marginTop: 12 },
});
