import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { BackupRestoreModal } from '../components/BackupRestoreModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { HopeLogo } from '../components/HopeLogo';
import { RegisterEditorModal } from '../components/RegisterEditorModal';
import {
  getInstalledAppVersion,
  ReleaseUpdateInfo,
} from '../services/UpdateService';
import { HopeColors } from '../theme/theme';
import { HopeDatabaseState, RegisterRecord } from '../types/donation';
import {
  formatINR,
  getGrandTotal,
  getRegisterSummary,
} from '../utils/donationUtils';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline';

interface DashboardScreenProps {
  database: HopeDatabaseState;
  userEmail: string;
  syncStatus: SyncStatus;
  availableUpdate: ReleaseUpdateInfo | null;
  updateCheckFeedback: string | null;
  checkingUpdate: boolean;
  onManualSync: () => void;
  onCheckForUpdate: () => void;
  onOpenUpdateModal: () => void;
  onOpenResetPassword: () => void;
  onSignOut: () => void;
  onSelectRegister: (registerId: number) => void;
  onAddRegister: (name: string) => void;
  onRenameRegister: (registerId: number, newName: string) => void;
  onDeleteRegister: (registerId: number) => void;
  onDataRestored: (restoredDb: HopeDatabaseState) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  database,
  userEmail,
  syncStatus,
  availableUpdate,
  updateCheckFeedback,
  checkingUpdate,
  onManualSync,
  onCheckForUpdate,
  onOpenUpdateModal,
  onOpenResetPassword,
  onSignOut,
  onSelectRegister,
  onAddRegister,
  onRenameRegister,
  onDeleteRegister,
  onDataRestored,
}) => {
  const { width } = useWindowDimensions();
  const [backupModalVisible, setBackupModalVisible] = useState(false);
  const [editorState, setEditorState] = useState<{
    visible: boolean;
    mode: 'add' | 'rename';
    registerId?: number;
    initialName: string;
  }>({ visible: false, mode: 'add', initialName: '' });
  const [pendingDeleteReg, setPendingDeleteReg] =
    useState<RegisterRecord | null>(null);

  const isNarrow = width < 330;

  const summaries = useMemo(() => {
    return database.registers.map(reg =>
      getRegisterSummary(reg, database.entriesByRegister[reg.id] || []),
    );
  }, [database]);

  const grandTotal = useMemo(() => getGrandTotal(database), [database]);
  const activeRegistersCount = useMemo(
    () => summaries.filter(s => s.donorCount > 0).length,
    [summaries],
  );

  const openAddRegisterModal = () => {
    const nextNum = database.registers.length + 1;
    setEditorState({
      visible: true,
      mode: 'add',
      initialName: `Register ${nextNum}`,
    });
  };

  const openRenameModal = (reg: RegisterRecord) => {
    setEditorState({
      visible: true,
      mode: 'rename',
      registerId: reg.id,
      initialName: reg.name,
    });
  };

  const handleEditorSave = (name: string) => {
    const mode = editorState.mode;
    const targetId = editorState.registerId;
    setEditorState(prev => ({ ...prev, visible: false }));
    if (mode === 'add') {
      onAddRegister(name);
    } else if (mode === 'rename' && targetId !== undefined) {
      onRenameRegister(targetId, name);
    }
  };

  return (
    <View style={styles.container} testID="dashboard-screen">
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <HopeLogo size="medium" />
          <View style={styles.brandTextWrap}>
            <Text style={styles.brandTitle}>HOPE FOUNDATION</Text>
            <TouchableOpacity
              style={styles.syncBadge}
              onPress={onManualSync}
              activeOpacity={0.7}
              testID="sync-status-btn">
              {syncStatus === 'syncing' ? (
                <ActivityIndicator size={11} color={HopeColors.primary} />
              ) : (
                <View
                  style={[
                    styles.syncDot,
                    {
                      backgroundColor:
                        syncStatus === 'synced'
                          ? HopeColors.green
                          : HopeColors.warning,
                    },
                  ]}
                />
              )}
              <Text
                style={[
                  styles.syncText,
                  {
                    color:
                      syncStatus === 'synced'
                        ? HopeColors.green
                        : syncStatus === 'syncing'
                        ? HopeColors.primary
                        : HopeColors.warning,
                  },
                ]}>
                {syncStatus === 'syncing'
                  ? 'Syncing DB...'
                  : syncStatus === 'synced'
                  ? 'DB Connected • Synced'
                  : 'Offline • Saved Locally'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={styles.backupBtn}
          onPress={() => setBackupModalVisible(true)}
          activeOpacity={0.8}
          testID="open-backup-modal-btn">
          <Icon
            name="database-export-outline"
            size={18}
            color={HopeColors.primary}
          />
          <Text style={styles.backupBtnText}>Backup / CSV</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* In-App Update Available Banner */}
        {availableUpdate?.hasUpdate && (
          <TouchableOpacity
            style={styles.updateBanner}
            onPress={onOpenUpdateModal}
            activeOpacity={0.85}
            testID="update-available-banner">
            <View style={styles.updateBannerLeft}>
              <Icon
                name="cellphone-arrow-down"
                size={22}
                color={HopeColors.white}
              />
              <View style={styles.updateBannerTextWrap}>
                <Text style={styles.updateBannerTitle}>
                  Update Available: v{availableUpdate.latestVersion}
                </Text>
                <Text style={styles.updateBannerSub}>
                  Tap to download & install automatically
                </Text>
              </View>
            </View>
            <View style={styles.updateBannerChip}>
              <Text style={styles.updateBannerChipText}>Update</Text>
            </View>
          </TouchableOpacity>
        )}

        {updateCheckFeedback && !availableUpdate?.hasUpdate && (
          <View style={styles.updateFeedbackBox}>
            <Text style={styles.updateFeedbackText}>
              {updateCheckFeedback}
            </Text>
          </View>
        )}

        {/* User Account Strip: Email + Reset Password + Logout */}
        <View style={styles.accountStrip}>
          <View style={styles.accountInfo}>
            <Icon name="account-circle-outline" size={18} color={HopeColors.primary} />
            <Text style={styles.accountEmail} numberOfLines={1}>
              {userEmail || 'Signed-in User'}
            </Text>
          </View>
          <View style={styles.accountActions}>
            <TouchableOpacity
              style={styles.resetPwBtn}
              onPress={onOpenResetPassword}
              testID="dashboard-reset-password-btn">
              <Icon name="lock-reset" size={14} color={HopeColors.primary} />
              <Text style={styles.resetPwText}>Reset Password</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={onSignOut}
              testID="dashboard-logout-btn">
              <Icon name="logout" size={14} color={HopeColors.error} />
              <Text style={styles.logoutText}>Logout</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Grand Total Summary Banner */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryMain}>
            <Text style={styles.summaryLabel}>
              TOTAL ACROSS {database.registers.length} REGISTERS
            </Text>
            <Text style={styles.summaryAmount} testID="dashboard-grand-total">
              {formatINR(grandTotal)}
            </Text>
          </View>
          <View style={styles.summaryPill}>
            <Icon name="book-check-outline" size={16} color={HopeColors.green} />
            <Text style={styles.summaryPillText}>
              {activeRegistersCount} / {database.registers.length} Active
            </Text>
          </View>
        </View>

        {/* Section Title + Add Register Button */}
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleWrap}>
            <Text style={styles.sectionTitle}>Select Register</Text>
            <Text style={styles.sectionHint}>
              Tap to open, pencil to rename, or add new
            </Text>
          </View>

          <TouchableOpacity
            style={styles.addRegBtn}
            onPress={openAddRegisterModal}
            activeOpacity={0.8}
            testID="add-register-btn">
            <Icon name="plus" size={16} color={HopeColors.white} />
            <Text style={styles.addRegBtnText}>Add Register</Text>
          </TouchableOpacity>
        </View>

        {/* Updatable Register Cards Grid */}
        <View style={styles.grid}>
          {database.registers.map((reg, index) => {
            const summary = summaries[index];
            const hasActivity = summary && summary.donorCount > 0;
            return (
              <TouchableOpacity
                key={reg.id}
                style={[
                  styles.registerCard,
                  isNarrow && styles.registerCardFull,
                  hasActivity && styles.registerCardActive,
                ]}
                onPress={() => onSelectRegister(reg.id)}
                activeOpacity={0.78}
                testID={`register-card-${reg.id}`}>
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.regBadge,
                      hasActivity && styles.regBadgeActive,
                    ]}>
                    <Text
                      style={[
                        styles.regBadgeText,
                        hasActivity && styles.regBadgeTextActive,
                      ]}>
                      R{index + 1}
                    </Text>
                  </View>

                  <View style={styles.cardIconActions}>
                    <TouchableOpacity
                      style={styles.cardActionIcon}
                      onPress={() => openRenameModal(reg)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel={`Rename ${reg.name}`}
                      testID={`edit-register-btn-${reg.id}`}>
                      <Icon
                        name="pencil-outline"
                        size={16}
                        color={HopeColors.primaryLight}
                      />
                    </TouchableOpacity>
                    {database.registers.length > 1 && (
                      <TouchableOpacity
                        style={styles.cardActionIcon}
                        onPress={() => setPendingDeleteReg(reg)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityLabel={`Delete ${reg.name}`}
                        testID={`delete-register-btn-${reg.id}`}>
                        <Icon
                          name="trash-can-outline"
                          size={16}
                          color={HopeColors.error}
                        />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text
                  style={styles.regTitle}
                  numberOfLines={1}
                  testID={`register-name-${reg.id}`}>
                  {reg.name}
                </Text>

                <Text style={styles.regTotalLabel}>Total Recorded</Text>
                <Text
                  style={[
                    styles.regTotalValue,
                    summary.totalAmount > 0 && styles.regTotalValuePositive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {formatINR(summary.totalAmount)}
                </Text>

                <View style={styles.regFooter}>
                  <View
                    style={[
                      styles.monthCountDot,
                      {
                        backgroundColor: hasActivity
                          ? HopeColors.green
                          : HopeColors.borderStrong,
                      },
                    ]}
                  />
                  <Text style={styles.regMonthsText}>
                    {summary.donorCount} Donors • {summary.activeMonthsCount}/12 Mo
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Version & Manual Update Check Footer */}
        <View style={styles.versionFooter}>
          <Text style={styles.versionText}>
            HOPE FOUNDATION v{getInstalledAppVersion()}
          </Text>
          <TouchableOpacity
            style={styles.checkUpdateBtn}
            onPress={
              availableUpdate?.hasUpdate ? onOpenUpdateModal : onCheckForUpdate
            }
            disabled={checkingUpdate}
            testID="check-update-btn">
            {checkingUpdate ? (
              <ActivityIndicator size={12} color={HopeColors.primary} />
            ) : (
              <Icon
                name="refresh"
                size={14}
                color={HopeColors.primary}
              />
            )}
            <Text style={styles.checkUpdateText}>
              {checkingUpdate
                ? 'Checking...'
                : availableUpdate?.hasUpdate
                ? `Install v${availableUpdate.latestVersion}`
                : 'Check for Updates'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <RegisterEditorModal
        visible={editorState.visible}
        mode={editorState.mode}
        initialName={editorState.initialName}
        onSave={handleEditorSave}
        onCancel={() => setEditorState(prev => ({ ...prev, visible: false }))}
      />

      <ConfirmDialog
        visible={pendingDeleteReg !== null}
        title="Delete Register?"
        tone="danger"
        confirmLabel="Delete"
        message={
          pendingDeleteReg
            ? `Are you sure you want to delete "${pendingDeleteReg.name}" and all of its donor entries? This cannot be undone.`
            : ''
        }
        onConfirm={() => {
          if (pendingDeleteReg) {
            onDeleteRegister(pendingDeleteReg.id);
          }
          setPendingDeleteReg(null);
        }}
        onCancel={() => setPendingDeleteReg(null)}
      />

      <BackupRestoreModal
        visible={backupModalVisible}
        database={database}
        onClose={() => setBackupModalVisible(false)}
        onDataRestored={onDataRestored}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: HopeColors.background,
  },
  header: {
    backgroundColor: HopeColors.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  brandTextWrap: {
    flex: 1,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: HopeColors.primary,
    letterSpacing: 0.5,
  },
  syncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  syncDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  syncText: {
    fontSize: 11,
    fontWeight: '700',
  },
  backupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: HopeColors.primarySoft,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  backupBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 28,
  },
  summaryCard: {
    backgroundColor: HopeColors.primary,
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    elevation: 2,
  },
  summaryMain: {
    flex: 1,
    paddingRight: 10,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#BFD9F2',
    letterSpacing: 0.6,
  },
  summaryAmount: {
    fontSize: 24,
    fontWeight: '800',
    color: HopeColors.white,
    marginTop: 4,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: HopeColors.greenSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  summaryPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.greenDark,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 10,
  },
  sectionTitleWrap: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  sectionHint: {
    fontSize: 12,
    color: HopeColors.textSecondary,
    marginTop: 2,
  },
  addRegBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: HopeColors.green,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  addRegBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.white,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  registerCard: {
    width: '48%',
    backgroundColor: HopeColors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: HopeColors.border,
    elevation: 1,
  },
  registerCardFull: {
    width: '100%',
  },
  registerCardActive: {
    borderColor: HopeColors.primaryBorder,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  regBadge: {
    backgroundColor: HopeColors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
  },
  regBadgeActive: {
    backgroundColor: HopeColors.primary,
    borderColor: HopeColors.primary,
  },
  regBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: HopeColors.primary,
  },
  regBadgeTextActive: {
    color: HopeColors.white,
  },
  cardIconActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardActionIcon: {
    padding: 4,
    borderRadius: 6,
    backgroundColor: HopeColors.surfaceMuted,
  },
  regTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: HopeColors.textPrimary,
    marginBottom: 8,
  },
  regTotalLabel: {
    fontSize: 11,
    color: HopeColors.textMuted,
    fontWeight: '600',
  },
  regTotalValue: {
    fontSize: 16,
    fontWeight: '800',
    color: HopeColors.textSecondary,
    marginTop: 2,
    marginBottom: 10,
  },
  regTotalValuePositive: {
    color: HopeColors.green,
  },
  regFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: HopeColors.surfaceMuted,
  },
  monthCountDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  regMonthsText: {
    fontSize: 11,
    fontWeight: '600',
    color: HopeColors.textSecondary,
  },
  updateBanner: {
    backgroundColor: HopeColors.green,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    elevation: 2,
  },
  updateBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  updateBannerTextWrap: {
    flex: 1,
  },
  updateBannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: HopeColors.white,
  },
  updateBannerSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#DCFCE7',
    marginTop: 1,
  },
  updateBannerChip: {
    backgroundColor: HopeColors.white,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  updateBannerChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: HopeColors.greenDark,
  },
  updateFeedbackBox: {
    backgroundColor: HopeColors.primarySoft,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  updateFeedbackText: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.primary,
    textAlign: 'center',
  },
  versionFooter: {
    marginTop: 22,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: HopeColors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  versionText: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.textMuted,
  },
  checkUpdateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: HopeColors.surface,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
  },
  checkUpdateText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  accountStrip: {
    backgroundColor: HopeColors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HopeColors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accountInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  accountEmail: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.textPrimary,
    flex: 1,
  },
  accountActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resetPwBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: HopeColors.primarySoft,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  resetPwText: {
    fontSize: 11,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: HopeColors.errorSoft,
    borderWidth: 1,
    borderColor: HopeColors.errorBorder,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  logoutText: {
    fontSize: 11,
    fontWeight: '700',
    color: HopeColors.error,
  },
});
