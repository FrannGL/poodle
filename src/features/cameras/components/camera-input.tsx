import { StyleSheet, Text, TextInput, View } from 'react-native';

type CameraInputProps = {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'decimal-pad';
};

export function CameraInput(props: CameraInputProps) {
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        autoCapitalize={props.autoCapitalize ?? 'none'}
        autoCorrect={false}
        keyboardType={props.keyboardType ?? 'default'}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor="#9E8679"
        secureTextEntry={props.secureTextEntry}
        style={styles.input}
        value={props.value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 13 },
  label: { color: '#4F3327', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: {
    height: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#E4D1BC',
    backgroundColor: '#FFFDF9',
    paddingHorizontal: 14,
    color: '#2A1610',
    fontSize: 14,
  },
});
