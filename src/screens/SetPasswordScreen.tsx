import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { HopeLogo } from '../components/HopeLogo';
import { AuthService } from '../services/AuthService';
import { HopeColors } from '../theme/theme';

interface SetPasswordScreenProps {
  userEmail: string;
  canCancel?: boolean;
  onSuccess: () => void;
  onCancel?: () => void;
}

export const SetPasswordScreen: React.FC<SetPasswordScreenProps> = ({
  userEmail,
  canCancel = false,
  onSuccess,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setErrorMsg(null);
    if (!password) {
      setErrorMsg('Please enter a password.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      await AuthService.updatePassword(password);
      onSuccess();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save password.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="set-password-screen">
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <HopeLogo size="large" />
          <Text style={styles.title}>Set Password</Text>
          {userEmail ? (
            <Text style={styles.emailText}>{userEmail}</Text>
          ) : null}

          {errorMsg && (
            <View style={styles.errorBox} testID="set-password-error">
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          <View style={styles.form}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                style={styles.passwordInput}
                value={password}
                onChangeText={val => {
                  setPassword(val);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Enter password"
                placeholderTextColor={HopeColors.disabledText}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                testID="set-password-input"
              />
              <TouchableOpacity
                onPress={() => setShowPassword(p => !p)}
                style={styles.eyeBtn}>
                <Icon
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={HopeColors.textMuted}
                />
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Re-enter Password</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                style={styles.passwordInput}
                value={confirmPassword}
                onChangeText={val => {
                  setConfirmPassword(val);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Re-enter password"
                placeholderTextColor={HopeColors.disabledText}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                testID="set-password-confirm-input"
              />
            </View>

            <TouchableOpacity
              style={styles.saveBtn}
              onPress={handleSave}
              disabled={busy}
              testID="set-password-save-btn">
              {busy ? (
                <ActivityIndicator size="small" color={HopeColors.white} />
              ) : (
                <Text style={styles.saveBtnText}>Save Password</Text>
              )}
            </TouchableOpacity>

            {canCancel && onCancel && (
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={onCancel}
                disabled={busy}
                testID="set-password-cancel-btn">
                <Text style={styles.cancelBtnText}>Back to Dashboard</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: HopeColors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: HopeColors.surface,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: HopeColors.border,
    elevation: 3,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  title: {
    marginTop: 14,
    fontSize: 20,
    fontWeight: '800',
    color: HopeColors.primary,
  },
  emailText: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: HopeColors.green,
    marginBottom: 14,
  },
  errorBox: {
    width: '100%',
    backgroundColor: HopeColors.errorSoft,
    borderWidth: 1,
    borderColor: HopeColors.errorBorder,
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.error,
    textAlign: 'center',
  },
  form: {
    width: '100%',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.textSecondary,
    marginBottom: 6,
    marginTop: 10,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HopeColors.surfaceMuted,
    borderWidth: 1,
    borderColor: HopeColors.borderStrong,
    borderRadius: 10,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '600',
    color: HopeColors.textPrimary,
  },
  eyeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  saveBtn: {
    marginTop: 20,
    backgroundColor: HopeColors.green,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: HopeColors.white,
  },
  cancelBtn: {
    marginTop: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.primaryLight,
  },
});
