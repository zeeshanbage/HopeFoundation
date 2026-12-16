import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import {
  downloadAndInstallUpdate,
  DownloadProgressInfo,
  formatFileSize,
  ReleaseUpdateInfo,
} from '../services/UpdateService';
import { HopeColors } from '../theme/theme';

interface UpdateModalProps {
  visible: boolean;
  updateInfo: ReleaseUpdateInfo | null;
  onClose: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  visible,
  updateInfo,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgressInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!updateInfo) {
    return null;
  }

  const pct = progress ? Math.round(progress.progress * 100) : 0;

  const handleInstallPress = async () => {
    setDownloading(true);
    setErrorMsg(null);
    setProgress({
      progress: 0,
      writtenBytes: 0,
      totalBytes: updateInfo.apkSizeBytes,
      statusText: 'Starting update...',
    });
    try {
      await downloadAndInstallUpdate(updateInfo, info => {
        setProgress(info);
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to download or launch installer.',
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!downloading) onClose();
      }}>
      <View style={styles.overlay}>
        <View style={styles.card} testID="update-modal">
          <View style={styles.iconCircle}>
            <Icon name="cellphone-arrow-down" size={28} color={HopeColors.primary} />
          </View>

          <Text style={styles.title}>App Update Available</Text>
          <Text style={styles.versionBadge}>
            v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
          </Text>

          <Text style={styles.subtitle}>
            A new version of HOPE FOUNDATION is ready to download and install
            ({formatFileSize(updateInfo.apkSizeBytes)}). Your existing local
            records remain safe.
          </Text>

          {updateInfo.releaseNotes ? (
            <View style={styles.notesBox}>
              <Text style={styles.notesText}>{updateInfo.releaseNotes}</Text>
            </View>
          ) : null}

          {downloading && (
            <View style={styles.progressWrap}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
              <View style={styles.progressMetaRow}>
                <ActivityIndicator size="small" color={HopeColors.primary} />
                <Text style={styles.progressText}>
                  Downloading... {pct}% (
                  {formatFileSize(progress?.writtenBytes || 0)} /{' '}
                  {formatFileSize(
                    progress?.totalBytes || updateInfo.apkSizeBytes,
                  )}
                  )
                </Text>
              </View>
            </View>
          )}

          {errorMsg && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          )}

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.laterBtn, downloading && styles.btnDisabled]}
              onPress={onClose}
              disabled={downloading}
              testID="update-later-btn">
              <Text style={styles.laterText}>Later</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.updateBtn, downloading && styles.btnDisabled]}
              onPress={handleInstallPress}
              disabled={downloading}
              testID="update-install-btn">
              <Icon name="download" size={18} color={HopeColors.white} />
              <Text style={styles.updateText}>
                {downloading ? 'Downloading...' : 'Update Now'}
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
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: HopeColors.surface,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: HopeColors.border,
    elevation: 6,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: HopeColors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: HopeColors.textPrimary,
    textAlign: 'center',
  },
  versionBadge: {
    marginTop: 6,
    backgroundColor: HopeColors.greenSoft,
    borderWidth: 1,
    borderColor: HopeColors.greenBorder,
    color: HopeColors.greenDark,
    fontSize: 13,
    fontWeight: '800',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  subtitle: {
    marginTop: 12,
    fontSize: 13,
    lineHeight: 19,
    color: HopeColors.textSecondary,
    textAlign: 'center',
  },
  notesBox: {
    width: '100%',
    marginTop: 12,
    backgroundColor: HopeColors.surfaceMuted,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.border,
    padding: 10,
  },
  notesText: {
    fontSize: 12,
    color: HopeColors.textSecondary,
  },
  progressWrap: {
    width: '100%',
    marginTop: 16,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: HopeColors.primarySoft,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: HopeColors.green,
  },
  progressMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.primary,
  },
  errorBox: {
    width: '100%',
    marginTop: 12,
    backgroundColor: HopeColors.errorSoft,
    borderWidth: 1,
    borderColor: HopeColors.errorBorder,
    borderRadius: 8,
    padding: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.error,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 20,
  },
  laterBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.borderStrong,
    backgroundColor: HopeColors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontSize: 14,
    fontWeight: '600',
    color: HopeColors.textSecondary,
  },
  updateBtn: {
    flex: 1.4,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: HopeColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateText: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.white,
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
