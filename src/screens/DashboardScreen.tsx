import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { BackupRestoreModal } from '../components/BackupRestoreModal';
import { HopeLogo } from '../components/HopeLogo';
import { HopeColors } from '../theme/theme';
import { AllRegistersData, REGISTER_COUNT } from '../types/donation';
import {
  formatINR,
  getGrandTotal,
  getRegisterSummary,
} from '../utils/donationUtils';

interface DashboardScreenProps {
  allData: AllRegistersData;
  onSelectRegister: (registerId: number) => void;
  onDataRestored: (restoredData: AllRegistersData) => void;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  allData,
  onSelectRegister,
  onDataRestored,
}) => {
  const { width } = useWindowDimensions();
  const [backupModalVisible, setBackupModalVisible] = useState(false);

  const isNarrow = width < 330;

  const summaries = useMemo(() => {
    const list = [];
    for (let r = 1; r <= REGISTER_COUNT; r++) {
      list.push(getRegisterSummary(r, allData));
    }
    return list;
  }, [allData]);

  const grandTotal = useMemo(() => getGrandTotal(allData), [allData]);
  const activeRegistersCount = useMemo(
    () => summaries.filter(s => s.activeMonthsCount > 0).length,
    [summaries],
  );

  return (
    <View style={styles.container} testID="dashboard-screen">
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <HopeLogo size="medium" />
          <View style={styles.brandTextWrap}>
            <Text style={styles.brandTitle}>HOPE FOUNDATION</Text>
            <View style={styles.offlineBadge}>
              <View style={styles.offlineDot} />
              <Text style={styles.offlineText}>Offline Register • Local SQLite</Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={styles.backupBtn}
          onPress={() => setBackupModalVisible(true)}
          activeOpacity={0.8}
          testID="open-backup-modal-btn">
          <Icon name="database-export-outline" size={18} color={HopeColors.primary} />
          <Text style={styles.backupBtnText}>Backup / CSV</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Grand Total Summary Banner */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryMain}>
            <Text style={styles.summaryLabel}>TOTAL ACROSS ALL 10 REGISTERS</Text>
            <Text style={styles.summaryAmount} testID="dashboard-grand-total">
              {formatINR(grandTotal)}
            </Text>
          </View>
          <View style={styles.summaryPill}>
            <Icon name="book-check-outline" size={16} color={HopeColors.green} />
            <Text style={styles.summaryPillText}>
              {activeRegistersCount} / {REGISTER_COUNT} Active
            </Text>
          </View>
        </View>

        {/* Section Title */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Donation Registers</Text>
          <Text style={styles.sectionHint}>Tap any register to manage 12 monthly sheets</Text>
        </View>

        {/* 10 Register Cards */}
        <View style={styles.grid}>
          {summaries.map(reg => {
            const hasActivity = reg.activeMonthsCount > 0;
            return (
              <TouchableOpacity
                key={reg.registerId}
                style={[
                  styles.registerCard,
                  isNarrow && styles.registerCardFull,
                  hasActivity && styles.registerCardActive,
                ]}
                onPress={() => onSelectRegister(reg.registerId)}
                activeOpacity={0.78}
                testID={`register-card-${reg.registerId}`}>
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
                      R{reg.registerId}
                    </Text>
                  </View>
                  <Icon
                    name="chevron-right"
                    size={20}
                    color={HopeColors.primaryLight}
                  />
                </View>

                <Text style={styles.regTitle}>{reg.name}</Text>

                <Text style={styles.regTotalLabel}>Total Recorded</Text>
                <Text
                  style={[
                    styles.regTotalValue,
                    reg.totalAmount > 0 && styles.regTotalValuePositive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {formatINR(reg.totalAmount)}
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
                    {reg.activeMonthsCount} / 12 Months
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <BackupRestoreModal
        visible={backupModalVisible}
        allData={allData}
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
    paddingVertical: 14,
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
    gap: 12,
    flex: 1,
  },
  brandTextWrap: {
    flex: 1,
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: HopeColors.primary,
    letterSpacing: 0.5,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  offlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: HopeColors.green,
  },
  offlineText: {
    fontSize: 11,
    fontWeight: '600',
    color: HopeColors.green,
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
  sectionHeader: {
    marginBottom: 12,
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
  regTitle: {
    fontSize: 16,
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
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.textSecondary,
  },
});

