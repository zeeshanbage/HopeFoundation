import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { StorageService } from '../services/StorageService';
import { HopeColors } from '../theme/theme';
import {
  BackupPreview,
  HopeDatabaseState,
  LocalBackupInfo,
} from '../types/donation';
import {
  buildBackupPayload,
  buildCsvExport,
  formatINR,
  validateAndParseBackupJson,
} from '../utils/donationUtils';
import { ConfirmDialog } from './ConfirmDialog';

interface BackupRestoreModalProps {
  visible: boolean;
  database: HopeDatabaseState;
  onClose: () => void;
  onDataRestored: (restoredDb: HopeDatabaseState) => void;
}

function makeTimestampTag(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  visible,
  database,
  onClose,
  onDataRestored,
}) => {
  const [busy, setBusy] = useState(false);
  const [snapshots, setSnapshots] = useState<LocalBackupInfo[]>([]);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    preview: BackupPreview;
    sourceLabel: string;
  } | null>(null);
  const [pendingDeleteSnapshot, setPendingDeleteSnapshot] = useState<
    string | null
  >(null);

  const loadSnapshots = useCallback(async () => {
    try {
      const list = await StorageService.listLocalSnapshots();
      setSnapshots(list);
    } catch {
      setSnapshots([]);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setBanner(null);
      loadSnapshots();
    }
  }, [visible, loadSnapshots]);

  const handleExportBackupFile = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const payload = buildBackupPayload(database);
      const json = JSON.stringify(payload, null, 2);
      const fileName = `HopeFoundation_Backup_${makeTimestampTag()}.json`;
      const result = await StorageService.exportFileToDevice(
        fileName,
        'application/json',
        json,
      );
      if (result.cancelled) {
        setBanner({ type: 'error', text: 'Backup export was cancelled.' });
      } else {
        setBanner({
          type: 'success',
          text: `Backup saved (${result.fileName || fileName}).`,
        });
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to export backup.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsvFile = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const csv = buildCsvExport(database);
      const fileName = `HopeFoundation_Donations_${makeTimestampTag()}.csv`;
      const result = await StorageService.exportFileToDevice(
        fileName,
        'text/csv',
        csv,
      );
      if (result.cancelled) {
        setBanner({ type: 'error', text: 'CSV export was cancelled.' });
      } else {
        setBanner({
          type: 'success',
          text: `Excel/CSV file saved (${result.fileName || fileName}).`,
        });
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to export CSV.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePickRestoreFile = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const result = await StorageService.pickBackupFileFromDevice();
      if (result.cancelled || !result.content) {
        setBusy(false);
        return;
      }
      const preview = validateAndParseBackupJson(result.content);
      setPendingRestore({
        preview,
        sourceLabel: result.fileName || 'selected backup file',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to read backup file.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveLocalSnapshot = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const payload = buildBackupPayload(database);
      const fileName = `snapshot_${makeTimestampTag()}.json`;
      await StorageService.saveLocalSnapshot(
        fileName,
        JSON.stringify(payload),
      );
      await loadSnapshots();
      setBanner({
        type: 'success',
        text: `Local snapshot "${fileName}" saved on device.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Failed to save snapshot.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePrepareSnapshotRestore = async (fileName: string) => {
    setBusy(true);
    setBanner(null);
    try {
      const content = await StorageService.readLocalSnapshot(fileName);
      const preview = validateAndParseBackupJson(content);
      setPendingRestore({ preview, sourceLabel: fileName });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Snapshot file is corrupted.',
      });
    } finally {
      setBusy(false);
    }
  };

  const confirmRestore = async () => {
    if (!pendingRestore) return;
    const target = pendingRestore;
    setPendingRestore(null);
    setBusy(true);
    try {
      await StorageService.restoreFullDatabase(target.preview.database);
      onDataRestored(target.preview.database);
      setBanner({
        type: 'success',
        text: `Restored backup (${target.preview.registerCount} registers, ${target.preview.entryCount} donor entries, Total ${formatINR(target.preview.totalAmount)}).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to restore backup into database.',
      });
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteSnapshot = async () => {
    if (!pendingDeleteSnapshot) return;
    const fileName = pendingDeleteSnapshot;
    setPendingDeleteSnapshot(null);
    try {
      await StorageService.deleteLocalSnapshot(fileName);
      await loadSnapshots();
      setBanner({ type: 'success', text: `Deleted snapshot "${fileName}".` });
    } catch {
      setBanner({ type: 'error', text: 'Could not delete snapshot.' });
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerTitleWrap}>
              <Icon name="database-export-outline" size={22} color={HopeColors.primary} />
              <Text style={styles.headerTitle}>Backup, Export & Restore</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityLabel="Close backup panel">
              <Icon name="close" size={22} color={HopeColors.textSecondary} />
            </TouchableOpacity>
          </View>

          {banner && (
            <View
              style={[
                styles.banner,
                banner.type === 'success'
                  ? styles.bannerSuccess
                  : styles.bannerError,
              ]}>
              <Icon
                name={
                  banner.type === 'success'
                    ? 'check-circle-outline'
                    : 'alert-circle-outline'
                }
                size={18}
                color={
                  banner.type === 'success'
                    ? HopeColors.green
                    : HopeColors.error
                }
              />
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

          {busy && (
            <View style={styles.busyRow}>
              <ActivityIndicator size="small" color={HopeColors.primary} />
              <Text style={styles.busyText}>Processing...</Text>
            </View>
          )}

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}>
            <Text style={styles.sectionLabel}>Export to Device Storage</Text>

            <TouchableOpacity
              style={styles.actionCard}
              onPress={handleExportCsvFile}
              disabled={busy}
              activeOpacity={0.75}>
              <View style={[styles.actionIcon, { backgroundColor: HopeColors.greenSoft }]}>
                <Icon name="file-excel-outline" size={22} color={HopeColors.green} />
              </View>
              <View style={styles.actionTextWrap}>
                <Text style={styles.actionTitle}>Export to Excel / CSV</Text>
                <Text style={styles.actionSubtitle}>
                  All registers, donor names, and 12 monthly columns (.csv)
                </Text>
              </View>
              <Icon name="chevron-right" size={20} color={HopeColors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionCard}
              onPress={handleExportBackupFile}
              disabled={busy}
              activeOpacity={0.75}>
              <View style={[styles.actionIcon, { backgroundColor: HopeColors.primarySoft }]}>
                <Icon name="download-box-outline" size={22} color={HopeColors.primary} />
              </View>
              <View style={styles.actionTextWrap}>
                <Text style={styles.actionTitle}>Export Full Backup (.json)</Text>
                <Text style={styles.actionSubtitle}>
                  Save a complete restorable backup file to Downloads or Files
                </Text>
              </View>
              <Icon name="chevron-right" size={20} color={HopeColors.textMuted} />
            </TouchableOpacity>

            <Text style={[styles.sectionLabel, styles.sectionSpaced]}>
              Restore from Backup File
            </Text>

            <TouchableOpacity
              style={styles.actionCard}
              onPress={handlePickRestoreFile}
              disabled={busy}
              activeOpacity={0.75}>
              <View style={[styles.actionIcon, { backgroundColor: HopeColors.warningSoft }]}>
                <Icon name="upload-outline" size={22} color={HopeColors.warning} />
              </View>
              <View style={styles.actionTextWrap}>
                <Text style={styles.actionTitle}>Restore from Backup File</Text>
                <Text style={styles.actionSubtitle}>
                  Select a previously exported HOPE FOUNDATION .json backup
                </Text>
              </View>
              <Icon name="chevron-right" size={20} color={HopeColors.textMuted} />
            </TouchableOpacity>

            <View style={[styles.snapshotHeader, styles.sectionSpaced]}>
              <Text style={styles.sectionLabel}>Quick Local Snapshots</Text>
              <TouchableOpacity
                style={styles.snapshotBtn}
                onPress={handleSaveLocalSnapshot}
                disabled={busy}
                activeOpacity={0.8}>
                <Icon name="content-save-plus-outline" size={16} color={HopeColors.white} />
                <Text style={styles.snapshotBtnText}>Save Snapshot</Text>
              </TouchableOpacity>
            </View>

            {snapshots.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  No quick snapshots saved yet. Tap "Save Snapshot" to store an offline restore point inside the app.
                </Text>
              </View>
            ) : (
              snapshots.map(item => (
                <View key={item.fileName} style={styles.snapshotRow}>
                  <View style={styles.snapshotInfo}>
                    <Text style={styles.snapshotName} numberOfLines={1}>
                      {item.fileName}
                    </Text>
                    <Text style={styles.snapshotMeta}>
                      {new Date(item.modifiedAt).toLocaleString()} •{' '}
                      {formatBytes(item.sizeBytes)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.restoreChip}
                    onPress={() => handlePrepareSnapshotRestore(item.fileName)}
                    disabled={busy}>
                    <Text style={styles.restoreChipText}>Restore</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.deleteChip}
                    onPress={() => setPendingDeleteSnapshot(item.fileName)}
                    disabled={busy}>
                    <Icon name="trash-can-outline" size={18} color={HopeColors.error} />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>

      <ConfirmDialog
        visible={pendingRestore !== null}
        title="Restore Database Backup?"
        tone="warning"
        confirmLabel="Restore Data"
        message={
          pendingRestore
            ? `Source: ${pendingRestore.sourceLabel}\nRegisters: ${pendingRestore.preview.registerCount}\nDonor Entries: ${pendingRestore.preview.entryCount}\nBackup Total: ${formatINR(pendingRestore.preview.totalAmount)}\n\nThis will replace all current donation records across all registers. Continue?`
            : ''
        }
        onConfirm={confirmRestore}
        onCancel={() => setPendingRestore(null)}
      />

      <ConfirmDialog
        visible={pendingDeleteSnapshot !== null}
        title="Delete Snapshot?"
        tone="danger"
        confirmLabel="Delete"
        message={`Delete local snapshot "${pendingDeleteSnapshot ?? ''}"?`}
        onConfirm={confirmDeleteSnapshot}
        onCancel={() => setPendingDeleteSnapshot(null)}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: HopeColors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.border,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  closeBtn: {
    padding: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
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
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 10,
  },
  busyText: {
    fontSize: 13,
    color: HopeColors.primary,
    fontWeight: '600',
  },
  scroll: {
    paddingHorizontal: 16,
  },
  scrollContent: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: HopeColors.textMuted,
    marginBottom: 8,
  },
  sectionSpaced: {
    marginTop: 18,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HopeColors.surfaceMuted,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HopeColors.border,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  actionIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTextWrap: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  actionSubtitle: {
    fontSize: 12,
    color: HopeColors.textSecondary,
    marginTop: 2,
  },
  snapshotHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  snapshotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: HopeColors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  snapshotBtnText: {
    color: HopeColors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyBox: {
    backgroundColor: HopeColors.surfaceMuted,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.border,
    padding: 14,
  },
  emptyText: {
    fontSize: 13,
    color: HopeColors.textSecondary,
    lineHeight: 18,
  },
  snapshotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HopeColors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.border,
    padding: 12,
    marginBottom: 8,
    gap: 8,
  },
  snapshotInfo: {
    flex: 1,
  },
  snapshotName: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  snapshotMeta: {
    fontSize: 11,
    color: HopeColors.textMuted,
    marginTop: 2,
  },
  restoreChip: {
    backgroundColor: HopeColors.primarySoft,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  restoreChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  deleteChip: {
    padding: 6,
  },
});
