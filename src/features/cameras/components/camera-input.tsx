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
        placeholderTextColor="#849393"
        secureTextEntry={props.secureTextEntry}
        style={styles.input}
        value={props.value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 13 },
  label: { color: '#34514D', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: {
    height: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D1E0D9',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    color: '#17353B',
    fontSize: 14,
  },
});
