import React, { useEffect, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { HopeColors } from '../theme/theme';

interface RegisterEditorModalProps {
  visible: boolean;
  mode: 'add' | 'rename';
  initialName: string;
  onSave: (name: string) => void;
  onCancel: () => void;
}

export const RegisterEditorModal: React.FC<RegisterEditorModalProps> = ({
  visible,
  mode,
  initialName,
  onSave,
  onCancel,
}) => {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setError(null);
    }
  }, [visible, initialName]);

  const handleConfirm = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a register name.');
      return;
    }
    onSave(trimmed);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={styles.dialog} testID="register-editor-modal">
          <View style={styles.headerRow}>
            <Icon
              name={mode === 'add' ? 'book-plus-outline' : 'pencil-outline'}
              size={22}
              color={HopeColors.primary}
            />
            <Text style={styles.title}>
              {mode === 'add' ? 'Add New Register' : 'Edit Register Name'}
            </Text>
          </View>

          <Text style={styles.label}>Register Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={val => {
              setName(val);
              if (error) setError(null);
            }}
            placeholder="e.g. Register 5 or Zakat Fund"
            placeholderTextColor={HopeColors.disabledText}
            autoFocus
            selectTextOnFocus
            testID="register-name-input"
          />

          {error && <Text style={styles.errorText}>{error}</Text>}

          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onCancel}
              testID="register-editor-cancel">
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={handleConfirm}
              testID="register-editor-save">
              <Text style={styles.saveText}>
                {mode === 'add' ? 'Create' : 'Save Name'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: HopeColors.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: HopeColors.border,
    elevation: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.textSecondary,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1.5,
    borderColor: HopeColors.primaryBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '600',
    color: HopeColors.textPrimary,
    backgroundColor: HopeColors.surfaceMuted,
  },
  errorText: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.error,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.borderStrong,
    backgroundColor: HopeColors.surfaceMuted,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: HopeColors.textSecondary,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: HopeColors.primary,
    alignItems: 'center',
  },
  saveText: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.white,
  },
});
