import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StorageService } from '../services/StorageService';
import { HopeColors } from '../theme/theme';
import {
  DONOR_COUNT,
  DONOR_EXPAND_STEP,
  INITIAL_VISIBLE_DONORS,
  MONTHS,
  MonthlySheetData,
  RegisterSheetsMap,
} from '../types/donation';
import {
  calculateHiddenColumnsTotal,
  calculateSheetTotal,
  countEnteredDonors,
  createBlankSheet,
  formatAmountForInput,
  formatINR,
  getNextVisibleDonorCount,
  getRegisterName,
  hasSheetData,
  parseAndValidateAmountInput,
} from '../utils/donationUtils';

interface MonthlyRegisterScreenProps {
  registerId: number;
  registerSheets: RegisterSheetsMap;
  onUpdateSheet: (
    registerId: number,
    monthIndex: number,
    nextSheet: MonthlySheetData,
  ) => void;
  onBackToDashboard: () => void;
}

export const MonthlyRegisterScreen: React.FC<MonthlyRegisterScreenProps> = ({
  registerId,
  registerSheets,
  onUpdateSheet,
  onBackToDashboard,
}) => {
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(0);
  const [visibleDonors, setVisibleDonors] = useState<number>(
    INITIAL_VISIBLE_DONORS,
  );
  const [inputTexts, setInputTexts] = useState<string[]>(() =>
    Array(DONOR_COUNT).fill(''),
  );
  const [focusedDonor, setFocusedDonor] = useState<number | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [copyDialogVisible, setCopyDialogVisible] = useState(false);
  const [blankDialogVisible, setBlankDialogVisible] = useState(false);

  const horizontalScrollRef = useRef<ScrollView>(null);
  const registerSheetsRef = useRef<RegisterSheetsMap>(registerSheets);
  registerSheetsRef.current = registerSheets;

  const currentSheet = useMemo<MonthlySheetData>(
    () => registerSheets[selectedMonthIndex] || createBlankSheet(),
    [registerSheets, selectedMonthIndex],
  );

  // Sync text inputs cleanly whenever register or selected month changes
  useEffect(() => {
    const sheet =
      registerSheetsRef.current[selectedMonthIndex] || createBlankSheet();
    setInputTexts(sheet.map(formatAmountForInput));
    setVisibleDonors(INITIAL_VISIBLE_DONORS);
    setFocusedDonor(null);
    horizontalScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [registerId, selectedMonthIndex]);

  // Also sync text inputs if currentSheet is replaced externally (e.g. copy/blank/restore)
  const syncInputTextsFromSheet = (sheet: MonthlySheetData) => {
    setInputTexts(sheet.map(formatAmountForInput));
  };

  const monthTotal = useMemo(
    () => calculateSheetTotal(currentSheet),
    [currentSheet],
  );

  const hiddenTotal = useMemo(
    () => calculateHiddenColumnsTotal(currentSheet, visibleDonors),
    [currentSheet, visibleDonors],
  );

  const enteredDonorsCount = useMemo(
    () => countEnteredDonors(currentSheet),
    [currentSheet],
  );

  const isDecember = selectedMonthIndex === MONTHS.length - 1;
  const nextMonthName = !isDecember ? MONTHS[selectedMonthIndex + 1] : '';
  const destinationSheet = !isDecember
    ? registerSheets[selectedMonthIndex + 1] || createBlankSheet()
    : createBlankSheet();
  const destinationHasData = !isDecember && hasSheetData(destinationSheet);
  const destinationTotal = !isDecember
    ? calculateSheetTotal(destinationSheet)
    : 0;

  const remainingHidden = DONOR_COUNT - visibleDonors;
  const nextBatchSize = Math.min(DONOR_EXPAND_STEP, remainingHidden);

  const handleAmountChange = (donorIndex: number, rawText: string) => {
    const validation = parseAndValidateAmountInput(rawText);
    if (!validation.valid) {
      setStatusBanner({
        type: 'error',
        text: `Donor ${donorIndex + 1}: ${validation.error}`,
      });
      return;
    }

    // Clear error banner on valid entry
    if (statusBanner?.type === 'error') {
      setStatusBanner(null);
    }

    const updatedTexts = [...inputTexts];
    updatedTexts[donorIndex] = validation.sanitizedText;
    setInputTexts(updatedTexts);

    const nextSheet = [...currentSheet];
    nextSheet[donorIndex] = validation.value;
    onUpdateSheet(registerId, selectedMonthIndex, nextSheet);

    StorageService.setDonorAmount(
      registerId,
      selectedMonthIndex,
      donorIndex,
      validation.value,
    ).catch(() => {
      setStatusBanner({
        type: 'error',
        text: `Could not save Donor ${donorIndex + 1} to local storage.`,
      });
    });
  };

  const handleAmountBlur = (donorIndex: number) => {
    setFocusedDonor(prev => (prev === donorIndex ? null : prev));
    const currentVal = currentSheet[donorIndex];
    const formatted = formatAmountForInput(currentVal);
    if (inputTexts[donorIndex] !== formatted) {
      const updatedTexts = [...inputTexts];
      updatedTexts[donorIndex] = formatted;
      setInputTexts(updatedTexts);
    }
  };

  const handleExpandColumns = () => {
    setVisibleDonors(prev => getNextVisibleDonorCount(prev));
  };

  const handleCollapseColumns = () => {
    setVisibleDonors(INITIAL_VISIBLE_DONORS);
    horizontalScrollRef.current?.scrollTo({ x: 0, animated: true });
  };

  const handleCopyForwardPress = () => {
    if (isDecember) {
      setStatusBanner({
        type: 'error',
        text: 'Copy Forward is not allowed from December.',
      });
      return;
    }
    setCopyDialogVisible(true);
  };

  const confirmCopyForward = async () => {
    setCopyDialogVisible(false);
    if (isDecember) return;

    const targetMonthIndex = selectedMonthIndex + 1;
    try {
      const copiedSheet = await StorageService.copyForwardMonth(
        registerId,
        selectedMonthIndex,
      );
      onUpdateSheet(registerId, targetMonthIndex, copiedSheet);
      setSelectedMonthIndex(targetMonthIndex);
      setInputTexts(copiedSheet.map(formatAmountForInput));
      setVisibleDonors(INITIAL_VISIBLE_DONORS);
      setStatusBanner({
        type: 'success',
        text: `Copied all 100 donor amounts from ${MONTHS[selectedMonthIndex]} to ${MONTHS[targetMonthIndex]}.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to copy forward monthly sheet.',
      });
    }
  };

  const confirmNewBlankSheet = async () => {
    setBlankDialogVisible(false);
    try {
      await StorageService.clearMonthSheet(registerId, selectedMonthIndex);
      const blank = createBlankSheet();
      onUpdateSheet(registerId, selectedMonthIndex, blank);
      syncInputTextsFromSheet(blank);
      setStatusBanner({
        type: 'success',
        text: `Cleared ${MONTHS[selectedMonthIndex]} in ${getRegisterName(registerId)}. Total is now ₹0.`,
      });
    } catch {
      setStatusBanner({
        type: 'error',
        text: 'Failed to clear monthly sheet.',
      });
    }
  };

  const handleBackPress = async () => {
    await StorageService.flushPendingWrites();
    onBackToDashboard();
  };

  const visibleDonorIndices = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < visibleDonors; i++) {
      arr.push(i);
    }
    return arr;
  }, [visibleDonors]);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="monthly-register-screen">
      {/* 1. Back navigation + 2. Register name */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleBackPress}
          activeOpacity={0.75}
          testID="back-to-dashboard-btn">
          <Icon name="arrow-left" size={20} color={HopeColors.primary} />
          <Text style={styles.backText}>Registers</Text>
        </TouchableOpacity>

        <View style={styles.titleWrap}>
          <Text style={styles.registerTitle} testID="register-title">
            {getRegisterName(registerId)}
          </Text>
          <Text style={styles.registerSubtitle}>HOPE FOUNDATION</Text>
        </View>

        <View style={styles.monthBadge}>
          <Text style={styles.monthBadgeText}>{MONTHS[selectedMonthIndex]}</Text>
        </View>
      </View>

      {/* 3. Month Selector (12 independent monthly sheets) */}
      <View style={styles.monthSelectorWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.monthSelectorContent}>
          {MONTHS.map((month, idx) => {
            const active = idx === selectedMonthIndex;
            const sheetHasData = hasSheetData(
              registerSheets[idx] || createBlankSheet(),
            );
            return (
              <TouchableOpacity
                key={month}
                style={[styles.monthPill, active && styles.monthPillActive]}
                onPress={() => {
                  setStatusBanner(null);
                  setSelectedMonthIndex(idx);
                }}
                activeOpacity={0.75}
                testID={`month-tab-${idx}`}>
                <Text
                  style={[
                    styles.monthPillText,
                    active && styles.monthPillTextActive,
                  ]}>
                  {month}
                </Text>
                {sheetHasData && (
                  <View
                    style={[
                      styles.monthDataDot,
                      active && styles.monthDataDotActive,
                    ]}
                  />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.mainScroll}
        contentContainerStyle={styles.mainScrollContent}
        keyboardShouldPersistTaps="handled">
        {/* Validation / Status Banner */}
        {statusBanner && (
          <View
            style={[
              styles.banner,
              statusBanner.type === 'success'
                ? styles.bannerSuccess
                : styles.bannerError,
            ]}
            testID="status-banner">
            <Icon
              name={
                statusBanner.type === 'success'
                  ? 'check-circle-outline'
                  : 'alert-circle-outline'
              }
              size={18}
              color={
                statusBanner.type === 'success'
                  ? HopeColors.green
                  : HopeColors.error
              }
            />
            <Text
              style={[
                styles.bannerText,
                {
                  color:
                    statusBanner.type === 'success'
                      ? HopeColors.greenDark
                      : HopeColors.error,
                },
              ]}>
              {statusBanner.text}
            </Text>
            <TouchableOpacity onPress={() => setStatusBanner(null)}>
              <Icon name="close" size={16} color={HopeColors.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        {/* 5. TOTAL ROW — Positioned ABOVE the table and ABOVE the "+" button */}
        <View style={styles.totalRowCard} testID="total-row">
          <View style={styles.totalRowLeft}>
            <Text style={styles.totalRowTitle}>
              TOTAL — {MONTHS[selectedMonthIndex]}
            </Text>
            <Text style={styles.totalRowSub}>
              All {DONOR_COUNT} Donors • {enteredDonorsCount} entered
            </Text>
            {hiddenTotal > 0 && (
              <Text style={styles.hiddenSumNote} testID="hidden-total-note">
                Includes {formatINR(hiddenTotal)} from hidden columns (
                {visibleDonors + 1}–{DONOR_COUNT})
              </Text>
            )}
          </View>
          <View style={styles.totalAmountBox}>
            <Text style={styles.totalAmountText} testID="total-amount-text">
              {formatINR(monthTotal)}
            </Text>
          </View>
        </View>

        {/* 4. Donation Table: Sticky Serial Number column + Horizontally Scrollable Donor Columns */}
        <View style={styles.tableCard}>
          <View style={styles.tableMetaBar}>
            <Text style={styles.tableMetaText}>
              Showing Donors 1–{visibleDonors} of {DONOR_COUNT}
            </Text>
            <Text style={styles.tableScrollHint}>Swipe table left/right →</Text>
          </View>

          <View style={styles.tableContainer}>
            {/* Fixed Serial Number Column */}
            <View style={styles.serialColumn}>
              <View style={[styles.headerCell, styles.serialHeaderCell]}>
                <Text style={styles.headerText}>S.No.</Text>
              </View>
              <View style={[styles.dataCell, styles.serialDataCell]}>
                <Text style={styles.serialValueText}>1</Text>
              </View>
            </View>

            {/* Horizontally Scrollable Donor Columns */}
            <ScrollView
              ref={horizontalScrollRef}
              horizontal
              showsHorizontalScrollIndicator={true}
              keyboardShouldPersistTaps="handled"
              testID="donors-horizontal-scroll">
              <View>
                {/* Header Row */}
                <View style={styles.donorRow}>
                  {visibleDonorIndices.map(donorIndex => (
                    <View
                      key={`hdr-${donorIndex}`}
                      style={[
                        styles.headerCell,
                        styles.donorCellWidth,
                        focusedDonor === donorIndex && styles.headerCellFocused,
                      ]}>
                      <Text style={styles.headerText}>
                        Donor {donorIndex + 1}
                      </Text>
                    </View>
                  ))}
                </View>

                {/* Data Input Row */}
                <View style={styles.donorRow}>
                  {visibleDonorIndices.map(donorIndex => {
                    const hasVal =
                      currentSheet[donorIndex] !== null &&
                      currentSheet[donorIndex] !== undefined;
                    const isFocused = focusedDonor === donorIndex;
                    return (
                      <View
                        key={`cell-${donorIndex}`}
                        style={[
                          styles.dataCell,
                          styles.donorCellWidth,
                          hasVal && styles.dataCellFilled,
                          isFocused && styles.dataCellFocused,
                        ]}>
                        <TextInput
                          style={styles.amountInput}
                          value={inputTexts[donorIndex] ?? ''}
                          onChangeText={text =>
                            handleAmountChange(donorIndex, text)
                          }
                          onFocus={() => setFocusedDonor(donorIndex)}
                          onBlur={() => handleAmountBlur(donorIndex)}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          placeholderTextColor={HopeColors.disabledText}
                          returnKeyType="done"
                          selectTextOnFocus
                          accessibilityLabel={`Donor ${donorIndex + 1} amount`}
                          testID={`donor-input-${donorIndex + 1}`}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          </View>
        </View>

        {/* 6. "+" Button to reveal more donor columns (below TOTAL row & table) */}
        <View style={styles.expandRow}>
          {visibleDonors < DONOR_COUNT ? (
            <TouchableOpacity
              style={styles.expandBtn}
              onPress={handleExpandColumns}
              activeOpacity={0.8}
              testID="expand-columns-btn">
              <Icon name="plus-circle-outline" size={22} color={HopeColors.white} />
              <Text style={styles.expandBtnText}>
                + Show Next {nextBatchSize} Donors ({visibleDonors}/{DONOR_COUNT})
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.allVisibleBadge} testID="all-donors-visible-badge">
              <Icon name="check-decagram-outline" size={18} color={HopeColors.green} />
              <Text style={styles.allVisibleText}>
                All {DONOR_COUNT} Donor Columns Visible
              </Text>
            </View>
          )}

          {visibleDonors > INITIAL_VISIBLE_DONORS && (
            <TouchableOpacity
              style={styles.collapseBtn}
              onPress={handleCollapseColumns}
              activeOpacity={0.75}
              testID="collapse-columns-btn">
              <Icon name="minus-circle-outline" size={18} color={HopeColors.primary} />
              <Text style={styles.collapseBtnText}>Show 30</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 7. Copy Forward & 8. New Blank Sheet */}
        <View style={styles.sheetActionsRow}>
          <TouchableOpacity
            style={[
              styles.copyForwardBtn,
              isDecember && styles.actionBtnDisabled,
            ]}
            onPress={handleCopyForwardPress}
            activeOpacity={isDecember ? 1 : 0.8}
            testID="copy-forward-btn">
            <Icon
              name="content-copy"
              size={18}
              color={isDecember ? HopeColors.disabledText : HopeColors.white}
            />
            <View>
              <Text
                style={[
                  styles.copyForwardTitle,
                  isDecember && styles.actionTextDisabled,
                ]}>
                Copy Forward
              </Text>
              <Text
                style={[
                  styles.copyForwardSub,
                  isDecember && styles.actionTextDisabled,
                ]}>
                {isDecember ? 'Disabled for Dec' : `To ${nextMonthName}`}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.blankSheetBtn}
            onPress={() => setBlankDialogVisible(true)}
            activeOpacity={0.8}
            testID="new-blank-sheet-btn">
            <Icon
              name="file-document-remove-outline"
              size={18}
              color={HopeColors.error}
            />
            <View>
              <Text style={styles.blankSheetTitle}>New Blank Sheet</Text>
              <Text style={styles.blankSheetSub}>
                Clear {MONTHS[selectedMonthIndex]}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Copy Forward Confirmation Dialog */}
      <ConfirmDialog
        visible={copyDialogVisible}
        title={
          destinationHasData
            ? `Overwrite ${nextMonthName} Data?`
            : `Copy Forward to ${nextMonthName}?`
        }
        tone={destinationHasData ? 'warning' : 'primary'}
        confirmLabel={destinationHasData ? 'Replace & Copy' : 'Copy Forward'}
        message={
          destinationHasData
            ? `WARNING: ${nextMonthName} in ${getRegisterName(registerId)} already contains donation records (Current Total: ${formatINR(destinationTotal)}).\n\nCopying forward from ${MONTHS[selectedMonthIndex]} will replace all 100 donor values in ${nextMonthName} (including hidden columns). Continue?`
            : `Copy all 100 donor amounts (including hidden columns) from ${MONTHS[selectedMonthIndex]} to ${nextMonthName} in ${getRegisterName(registerId)}?`
        }
        onConfirm={confirmCopyForward}
        onCancel={() => setCopyDialogVisible(false)}
      />

      {/* New Blank Sheet Confirmation Dialog */}
      <ConfirmDialog
        visible={blankDialogVisible}
        title="Create New Blank Sheet?"
        tone="danger"
        confirmLabel="Clear Sheet"
        message={
          hasSheetData(currentSheet)
            ? `Are you sure you want to clear all 100 donor entries for ${MONTHS[selectedMonthIndex]} in ${getRegisterName(registerId)} (Total: ${formatINR(monthTotal)})?\n\nOther months and registers will NOT be affected.`
            : `Reset ${MONTHS[selectedMonthIndex]} in ${getRegisterName(registerId)} to 100 empty donor entries?`
        }
        onConfirm={confirmNewBlankSheet}
        onCancel={() => setBlankDialogVisible(false)}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: HopeColors.background,
  },
  topBar: {
    backgroundColor: HopeColors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: HopeColors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
  },
  backText: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  registerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: HopeColors.textPrimary,
  },
  registerSubtitle: {
    fontSize: 10,
    fontWeight: '700',
    color: HopeColors.primaryLight,
    letterSpacing: 0.6,
  },
  monthBadge: {
    backgroundColor: HopeColors.greenSoft,
    borderWidth: 1,
    borderColor: HopeColors.greenBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  monthBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.greenDark,
  },
  monthSelectorWrap: {
    backgroundColor: HopeColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.border,
  },
  monthSelectorContent: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: HopeColors.surfaceMuted,
    borderWidth: 1,
    borderColor: HopeColors.border,
  },
  monthPillActive: {
    backgroundColor: HopeColors.primary,
    borderColor: HopeColors.primary,
  },
  monthPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: HopeColors.textSecondary,
  },
  monthPillTextActive: {
    color: HopeColors.white,
    fontWeight: '700',
  },
  monthDataDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: HopeColors.green,
  },
  monthDataDotActive: {
    backgroundColor: '#7CE3A6',
  },
  mainScroll: {
    flex: 1,
  },
  mainScrollContent: {
    padding: 14,
    paddingBottom: 28,
    gap: 14,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  totalRowCard: {
    backgroundColor: HopeColors.greenSoft,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: HopeColors.greenBorder,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  totalRowLeft: {
    flex: 1,
  },
  totalRowTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: HopeColors.greenDark,
    letterSpacing: 0.3,
  },
  totalRowSub: {
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.textSecondary,
    marginTop: 2,
  },
  hiddenSumNote: {
    fontSize: 11,
    fontWeight: '700',
    color: HopeColors.primary,
    marginTop: 4,
  },
  totalAmountBox: {
    backgroundColor: HopeColors.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.greenBorder,
    minWidth: 108,
    alignItems: 'flex-end',
  },
  totalAmountText: {
    fontSize: 20,
    fontWeight: '800',
    color: HopeColors.greenDark,
  },
  tableCard: {
    backgroundColor: HopeColors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HopeColors.border,
    overflow: 'hidden',
  },
  tableMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: HopeColors.primarySoft,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.border,
  },
  tableMetaText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  tableScrollHint: {
    fontSize: 11,
    fontWeight: '600',
    color: HopeColors.textMuted,
  },
  tableContainer: {
    flexDirection: 'row',
  },
  serialColumn: {
    width: 58,
    borderRightWidth: 1.5,
    borderRightColor: HopeColors.primaryBorder,
    backgroundColor: HopeColors.surfaceMuted,
  },
  donorRow: {
    flexDirection: 'row',
  },
  headerCell: {
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: HopeColors.primary,
    borderRightWidth: 1,
    borderRightColor: HopeColors.primaryLight,
    paddingHorizontal: 6,
  },
  headerCellFocused: {
    backgroundColor: HopeColors.green,
  },
  serialHeaderCell: {
    backgroundColor: HopeColors.primaryDark,
    borderRightWidth: 0,
  },
  headerText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.white,
    textAlign: 'center',
  },
  donorCellWidth: {
    width: 96,
  },
  dataCell: {
    height: 58,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: HopeColors.surface,
    borderRightWidth: 1,
    borderRightColor: HopeColors.border,
    paddingHorizontal: 6,
  },
  serialDataCell: {
    backgroundColor: HopeColors.surfaceMuted,
    borderRightWidth: 0,
  },
  serialValueText: {
    fontSize: 15,
    fontWeight: '800',
    color: HopeColors.primary,
  },
  dataCellFilled: {
    backgroundColor: '#F3FBF6',
  },
  dataCellFocused: {
    backgroundColor: HopeColors.primarySoft,
    borderWidth: 1.5,
    borderColor: HopeColors.primary,
  },
  amountInput: {
    width: '100%',
    height: 42,
    backgroundColor: HopeColors.white,
    borderWidth: 1,
    borderColor: HopeColors.borderStrong,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: HopeColors.textPrimary,
    paddingHorizontal: 6,
  },
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  expandBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: HopeColors.primaryLight,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    elevation: 1,
  },
  expandBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.white,
  },
  allVisibleBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: HopeColors.greenSoft,
    borderWidth: 1,
    borderColor: HopeColors.greenBorder,
    paddingVertical: 12,
    borderRadius: 12,
  },
  allVisibleText: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.greenDark,
  },
  collapseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: HopeColors.surface,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  collapseBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  sheetActionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  copyForwardBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: HopeColors.primary,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    elevation: 1,
  },
  actionBtnDisabled: {
    backgroundColor: HopeColors.disabledBg,
    elevation: 0,
  },
  copyForwardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.white,
  },
  copyForwardSub: {
    fontSize: 11,
    color: '#CBE1F7',
    fontWeight: '600',
    marginTop: 1,
  },
  actionTextDisabled: {
    color: HopeColors.disabledText,
  },
  blankSheetBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: HopeColors.surface,
    borderWidth: 1.5,
    borderColor: HopeColors.errorBorder,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  blankSheetTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.error,
  },
  blankSheetSub: {
    fontSize: 11,
    color: HopeColors.textSecondary,
    fontWeight: '600',
    marginTop: 1,
  },
});
