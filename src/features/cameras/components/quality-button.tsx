import { Pressable, StyleSheet, Text } from 'react-native';

type QualityButtonProps = {
  selected: boolean;
  label: string;
  onPress: () => void;
  centered?: boolean;
};

export function QualityButton({ selected, label, onPress, centered = false }: QualityButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.button, centered && styles.centered, selected && styles.selected]}
    >
      <Text style={[styles.text, selected && styles.selectedText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { paddingVertical: 7, paddingHorizontal: 10, borderRadius: 10 },
  centered: {
    width: 62,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  selected: { backgroundColor: '#A9DFC9' },
  text: { color: '#C2D7CE', fontSize: 10, fontWeight: '700' },
  selectedText: { color: '#17383D' },
});
