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
import { AuthService, AuthSession } from '../services/AuthService';
import { HopeColors } from '../theme/theme';

interface LoginScreenProps {
  onSignedIn: (session: AuthSession) => void;
  onLinkAcceptedToSetPassword: (session: AuthSession) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onSignedIn,
  onLinkAcceptedToSetPassword,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'pasteLink'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inviteLinkText, setInviteLinkText] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handlePrimarySubmit = async () => {
    setBanner(null);
    if (!email.trim()) {
      setBanner({ type: 'error', text: 'Please enter your email address.' });
      return;
    }
    if (!password) {
      setBanner({ type: 'error', text: 'Please enter your password.' });
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        const session = await AuthService.signIn(email, password);
        onSignedIn(session);
      } else {
        const res = await AuthService.signUp(email, password);
        if (res.session) {
          onSignedIn(res.session);
        } else {
          setBanner({
            type: 'success',
            text: 'Account created! Please check your email to confirm, then sign in.',
          });
          setMode('login');
        }
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Authentication failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResetPasswordEmail = async () => {
    setBanner(null);
    if (!email.trim()) {
      setBanner({
        type: 'error',
        text: 'Enter your email above first, then tap Reset Password.',
      });
      return;
    }
    setBusy(true);
    try {
      await AuthService.sendPasswordResetEmail(email);
      setBanner({
        type: 'success',
        text: 'Password reset link sent to your email. Tap the link on your phone (or paste it below) to set a new password.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not send reset password email.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenLinkSubmit = async () => {
    setBanner(null);
    if (!inviteLinkText.trim()) {
      setBanner({
        type: 'error',
        text: 'Paste the invite or reset link from your email.',
      });
      return;
    }
    setBusy(true);
    try {
      const res = await AuthService.handleAuthCallbackUrl(inviteLinkText);
      if (!res) {
        setBanner({
          type: 'error',
          text: 'Could not find invite or recovery token in that link.',
        });
        return;
      }
      onLinkAcceptedToSetPassword(res.session);
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Invalid or expired invite/reset link.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBanner(null);
    setBusy(true);
    try {
      await AuthService.startGoogleSignIn();
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Unable to start Google Sign-In.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="login-screen">
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <HopeLogo size="large" />
          <Text style={styles.title}>HOPE FOUNDATION</Text>
          <Text style={styles.subtitle}>
            {mode === 'login'
              ? 'Sign in to access your donation registers'
              : mode === 'signup'
              ? 'Create your personal register account'
              : 'Open Invite or Reset Link'}
          </Text>

          {banner && (
            <View
              style={[
                styles.banner,
                banner.type === 'success'
                  ? styles.bannerSuccess
                  : styles.bannerError,
              ]}
              testID="login-banner">
              <Text
                style={[
                  styles.bannerText,
                  {
                    color:
                      banner.type === 'success'
                        ? HopeColors.greenDark
                        : HopeColors.error,
                  },
                ]}>
                {banner.text}
              </Text>
            </View>
          )}

          {mode === 'pasteLink' ? (
            <View style={styles.form}>
              <Text style={styles.label}>Invite / Reset Email Link</Text>
              <TextInput
                style={[styles.input, styles.multilineInput]}
                value={inviteLinkText}
                onChangeText={setInviteLinkText}
                placeholder="Paste URL from email (hopefoundation://... or https://...)"
                placeholderTextColor={HopeColors.disabledText}
                autoCapitalize="none"
                autoCorrect={false}
                multiline
                testID="paste-link-input"
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleOpenLinkSubmit}
                disabled={busy}
                testID="paste-link-submit-btn">
                {busy ? (
                  <ActivityIndicator size="small" color={HopeColors.white} />
                ) : (
                  <Text style={styles.primaryBtnText}>Continue to Set Password</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.linkBtn}
                onPress={() => {
                  setBanner(null);
                  setMode('login');
                }}>
                <Text style={styles.linkBtnText}>Back to Sign In</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="user@example.com"
                placeholderTextColor={HopeColors.disabledText}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                testID="login-email-input"
              />

              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter password"
                  placeholderTextColor={HopeColors.disabledText}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  testID="login-password-input"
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

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handlePrimarySubmit}
                disabled={busy}
                testID="login-submit-btn">
                {busy ? (
                  <ActivityIndicator size="small" color={HopeColors.white} />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                  </Text>
                )}
              </TouchableOpacity>

              <View style={styles.orDivider}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>OR</Text>
                <View style={styles.orLine} />
              </View>

              <TouchableOpacity
                style={styles.googleBtn}
                onPress={handleGoogleSignIn}
                disabled={busy}
                testID="google-signin-btn">
                <Icon name="google" size={18} color={HopeColors.primary} />
                <Text style={styles.googleBtnText}>Continue with Google</Text>
              </TouchableOpacity>

              <View style={styles.linksRow}>
                <TouchableOpacity
                  onPress={handleResetPasswordEmail}
                  disabled={busy}
                  testID="forgot-password-btn">
                  <Text style={styles.linkBtnText}>Reset Password</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setBanner(null);
                    setMode(mode === 'login' ? 'signup' : 'login');
                  }}
                  disabled={busy}
                  testID="toggle-auth-mode-btn">
                  <Text style={styles.linkBtnText}>
                    {mode === 'login' ? 'Create Account' : 'Have an account? Sign In'}
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.pasteToggleBtn}
                onPress={() => {
                  setBanner(null);
                  setMode('pasteLink');
                }}
                disabled={busy}
                testID="open-paste-link-btn">
                <Icon name="link-variant" size={15} color={HopeColors.primaryLight} />
                <Text style={styles.pasteToggleText}>
                  Have an invite or reset link? Paste here
                </Text>
              </TouchableOpacity>
            </View>
          )}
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
    letterSpacing: 0.6,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: HopeColors.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  banner: {
    width: '100%',
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  bannerSuccess: {
    backgroundColor: HopeColors.greenSoft,
    borderColor: HopeColors.greenBorder,
  },
  bannerError: {
    backgroundColor: HopeColors.errorSoft,
    borderColor: HopeColors.errorBorder,
  },
  bannerText: {
    fontSize: 12,
    fontWeight: '600',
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
  input: {
    width: '100%',
    backgroundColor: HopeColors.surfaceMuted,
    borderWidth: 1,
    borderColor: HopeColors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '600',
    color: HopeColors.textPrimary,
  },
  multilineInput: {
    minHeight: 76,
    textAlignVertical: 'top',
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
  primaryBtn: {
    marginTop: 18,
    backgroundColor: HopeColors.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: HopeColors.white,
  },
  orDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 12,
    gap: 10,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: HopeColors.border,
  },
  orText: {
    fontSize: 11,
    fontWeight: '700',
    color: HopeColors.textMuted,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: HopeColors.white,
    borderWidth: 1.5,
    borderColor: HopeColors.borderStrong,
    borderRadius: 12,
    paddingVertical: 12,
  },
  googleBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    gap: 10,
  },
  linkBtn: {
    marginTop: 14,
    alignItems: 'center',
  },
  linkBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.primaryLight,
  },
  pasteToggleBtn: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: HopeColors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pasteToggleText: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.textSecondary,
  },
});
