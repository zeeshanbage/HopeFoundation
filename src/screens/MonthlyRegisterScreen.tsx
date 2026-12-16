import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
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
import { HopeLogo } from '../components/HopeLogo';
import { RegisterEditorModal } from '../components/RegisterEditorModal';
import { StorageService } from '../services/StorageService';
import { HopeColors } from '../theme/theme';
import {
  DonorEntry,
  ENTRIES_EXPAND_STEP,
  INITIAL_VISIBLE_ENTRIES,
  MONTHS,
  RegisterRecord,
  SHORT_MONTHS,
} from '../types/donation';
import {
  calculateAllMonthTotals,
  calculateHiddenEntriesMonthTotal,
  calculateMonthTotalForEntries,
  calculateRegisterTotal,
  ensureTrailingEmptyRow,
  formatAmountForInput,
  formatINR,
  getNextVisibleEntryCount,
  hasMonthDataInEntries,
  isEntryBlank,
  parseAndValidateAmountInput,
} from '../utils/donationUtils';

interface MonthlyRegisterScreenProps {
  register: RegisterRecord;
  allRegisters: RegisterRecord[];
  entries: DonorEntry[];
  onSwitchRegister: (registerId: number) => void;
  onRenameRegister: (registerId: number, newName: string) => void;
  onUpdateEntries: (registerId: number, nextEntries: DonorEntry[]) => void;
  onBackToDashboard: () => void;
}

const MONTH_COL_WIDTH = 132;

export const MonthlyRegisterScreen: React.FC<MonthlyRegisterScreenProps> = ({
  register,
  allRegisters,
  entries,
  onSwitchRegister,
  onRenameRegister,
  onUpdateEntries,
  onBackToDashboard,
}) => {
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(0);
  const [visibleLimit, setVisibleLimit] = useState<number>(
    INITIAL_VISIBLE_ENTRIES,
  );
  // Draft decimal input texts keyed by `${entry.id}_${monthIndex}`
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [focusedCell, setFocusedCell] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [registerPickerVisible, setRegisterPickerVisible] = useState(false);
  const [renameModalVisible, setRenameModalVisible] = useState(false);
  const [copyDialogVisible, setCopyDialogVisible] = useState(false);
  const [blankDialogVisible, setBlankDialogVisible] = useState(false);
  const [pendingDeleteRow, setPendingDeleteRow] = useState<{
    entryId: string;
    srNo: number;
    donorName: string;
  } | null>(null);

  // Reset pagination & drafts when switching register
  useEffect(() => {
    setVisibleLimit(INITIAL_VISIBLE_ENTRIES);
    setAmountDrafts({});
    setFocusedCell(null);
    setStatusBanner(null);
  }, [register.id]);

  // Ensure there is always one trailing empty row ready for typing
  const normalizedEntries = useMemo(
    () => ensureTrailingEmptyRow(entries, register.id),
    [entries, register.id],
  );

  // Saved rows = all rows except the trailing empty row (so clearing a name never deletes a row!)
  const savedEntries = useMemo(() => {
    if (normalizedEntries.length === 0) return [];
    const last = normalizedEntries[normalizedEntries.length - 1];
    if (isEntryBlank(last)) {
      return normalizedEntries.slice(0, -1);
    }
    return normalizedEntries;
  }, [normalizedEntries]);

  const trailingEmptyRow = useMemo(() => {
    const last = normalizedEntries[normalizedEntries.length - 1];
    if (last && isEntryBlank(last)) {
      return last;
    }
    return null;
  }, [normalizedEntries]);

  // Show up to visibleLimit saved entries, PLUS always keep the 1 empty row at bottom
  const displayedRows = useMemo(() => {
    const sliced = savedEntries.slice(0, visibleLimit);
    return trailingEmptyRow ? [...sliced, trailingEmptyRow] : sliced;
  }, [savedEntries, visibleLimit, trailingEmptyRow]);

  const monthTotals = useMemo(
    () => calculateAllMonthTotals(savedEntries),
    [savedEntries],
  );

  const selectedMonthTotal = monthTotals[selectedMonthIndex] ?? 0;
  const registerTotal = useMemo(
    () => calculateRegisterTotal(savedEntries),
    [savedEntries],
  );

  const hiddenEntriesTotal = useMemo(
    () =>
      calculateHiddenEntriesMonthTotal(
        savedEntries,
        selectedMonthIndex,
        visibleLimit,
      ),
    [savedEntries, selectedMonthIndex, visibleLimit],
  );

  const isDecember = selectedMonthIndex === MONTHS.length - 1;
  const nextMonthName = !isDecember ? MONTHS[selectedMonthIndex + 1] : '';
  const destinationHasData =
    !isDecember && hasMonthDataInEntries(savedEntries, selectedMonthIndex + 1);
  const destinationTotal = !isDecember
    ? calculateMonthTotalForEntries(savedEntries, selectedMonthIndex + 1)
    : 0;

  const remainingHiddenCount = Math.max(0, savedEntries.length - visibleLimit);
  const nextBatchSize = Math.min(ENTRIES_EXPAND_STEP, remainingHiddenCount);

  const handleSelectMonth = (idx: number) => {
    setStatusBanner(null);
    setFocusedCell(null);
    setSelectedMonthIndex(idx);
  };

  const handleDonorNameChange = (entryId: string, nameText: string) => {
    const now = Date.now();
    const updated = normalizedEntries.map(row =>
      row.id === entryId ? { ...row, donorName: nameText, updatedAt: now } : row,
    );
    const withTrailing = ensureTrailingEmptyRow(updated, register.id);
    onUpdateEntries(register.id, withTrailing);

    const targetIdx = withTrailing.findIndex(r => r.id === entryId);
    if (targetIdx >= 0) {
      const isTrailing = targetIdx === withTrailing.length - 1;
      StorageService.saveEntry(withTrailing[targetIdx], !isTrailing).catch(
        () => undefined,
      );
    }
  };

  const handleDonorNameBlur = (entryId: string) => {
    setFocusedCell(prev => (prev === `name_${entryId}` ? null : prev));
  };

  const handleAmountChange = (
    entryId: string,
    monthIdx: number,
    rawText: string,
  ) => {
    const validation = parseAndValidateAmountInput(rawText);
    if (!validation.valid) {
      setStatusBanner({
        type: 'error',
        text: `${MONTHS[monthIdx]}: ${validation.error}`,
      });
      return;
    }

    if (statusBanner?.type === 'error') {
      setStatusBanner(null);
    }

    const draftKey = `${entryId}_${monthIdx}`;
    setAmountDrafts(prev => ({ ...prev, [draftKey]: validation.sanitizedText }));

    const now = Date.now();
    const updated = normalizedEntries.map(row => {
      if (row.id !== entryId) return row;
      const nextAmounts = [...row.amounts];
      nextAmounts[monthIdx] = validation.value;
      return { ...row, amounts: nextAmounts, updatedAt: now };
    });

    const withTrailing = ensureTrailingEmptyRow(updated, register.id);
    onUpdateEntries(register.id, withTrailing);

    const targetIdx = withTrailing.findIndex(r => r.id === entryId);
    if (targetIdx >= 0) {
      const isTrailing = targetIdx === withTrailing.length - 1;
      StorageService.saveEntry(withTrailing[targetIdx], !isTrailing).catch(
        () => {
          setStatusBanner({
            type: 'error',
            text: 'Could not save donation entry locally.',
          });
        },
      );
    }
  };

  const handleAmountBlur = (entryId: string, monthIdx: number) => {
    const draftKey = `${entryId}_${monthIdx}`;
    setFocusedCell(prev => (prev === draftKey ? null : prev));
    setAmountDrafts(prev => {
      if (!(draftKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[draftKey];
      return copy;
    });
  };

  const confirmDeleteRow = async () => {
    if (!pendingDeleteRow) return;
    const target = pendingDeleteRow;
    setPendingDeleteRow(null);
    const remaining = normalizedEntries.filter(r => r.id !== target.entryId);
    const nextEntries = ensureTrailingEmptyRow(remaining, register.id);
    onUpdateEntries(register.id, nextEntries);
    await StorageService.saveRegisterEntries(register.id, nextEntries);
    setStatusBanner({
      type: 'success',
      text: `Removed row ${target.srNo}${target.donorName ? ` (${target.donorName})` : ''}.`,
    });
  };

  const handleExpandEntries = () => {
    setVisibleLimit(prev => getNextVisibleEntryCount(prev, savedEntries.length));
  };

  const handleCollapseEntries = () => {
    setVisibleLimit(INITIAL_VISIBLE_ENTRIES);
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
    const targetMonth = selectedMonthIndex + 1;

    try {
      const nextEntries = await StorageService.copyForwardMonth(
        register.id,
        selectedMonthIndex,
        normalizedEntries,
      );
      setAmountDrafts({});
      onUpdateEntries(register.id, nextEntries);
      handleSelectMonth(targetMonth);
      setStatusBanner({
        type: 'success',
        text: `Copied ${MONTHS[selectedMonthIndex]} amounts to ${MONTHS[targetMonth]} across all entries.`,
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
      const nextEntries = await StorageService.clearMonthEntries(
        register.id,
        selectedMonthIndex,
        normalizedEntries,
      );
      setAmountDrafts({});
      onUpdateEntries(register.id, nextEntries);
      setStatusBanner({
        type: 'success',
        text: `Cleared ${MONTHS[selectedMonthIndex]} in ${register.name}. Total is now ₹0.`,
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

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      testID="monthly-register-screen">
      {/* Top Bar with Back, Logo, and Register Switcher */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleBackPress}
          activeOpacity={0.75}
          testID="back-to-dashboard-btn">
          <Icon name="arrow-left" size={18} color={HopeColors.primary} />
          <Text style={styles.backText}>Registers</Text>
        </TouchableOpacity>

        <View style={styles.brandCenter}>
          <HopeLogo size="small" />
          <Text style={styles.brandLabel}>HOPE FOUNDATION</Text>
        </View>

        <TouchableOpacity
          style={styles.registerDropdownBtn}
          onPress={() => setRegisterPickerVisible(true)}
          activeOpacity={0.8}
          testID="register-title">
          <Text style={styles.registerDropdownText} numberOfLines={1}>
            {register.name}
          </Text>
          <Icon name="chevron-down" size={16} color={HopeColors.white} />
        </TouchableOpacity>
      </View>

      {/* Month Selector */}
      <View style={styles.monthSelectorWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.monthSelectorContent}>
          {MONTHS.map((month, idx) => {
            const active = idx === selectedMonthIndex;
            const hasData = hasMonthDataInEntries(savedEntries, idx);
            return (
              <TouchableOpacity
                key={month}
                style={[styles.monthPill, active && styles.monthPillActive]}
                onPress={() => handleSelectMonth(idx)}
                activeOpacity={0.75}
                testID={`month-tab-${idx}`}>
                <Text
                  style={[
                    styles.monthPillText,
                    active && styles.monthPillTextActive,
                  ]}>
                  {month}
                </Text>
                {hasData && (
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

        {/* TOTAL ROW — Above Table and Above Next/Expand Button */}
        <View style={styles.totalRowCard} testID="total-row">
          <View style={styles.totalRowLeft}>
            <Text style={styles.totalRowTitle}>
              TOTAL — {MONTHS[selectedMonthIndex]}
            </Text>
            <Text style={styles.totalRowSub}>
              {savedEntries.length} Donors • Year Total: {formatINR(registerTotal)}
            </Text>
            {hiddenEntriesTotal > 0 && (
              <Text style={styles.hiddenSumNote} testID="hidden-total-note">
                Includes {formatINR(hiddenEntriesTotal)} from hidden entries
              </Text>
            )}
          </View>
          <View style={styles.totalAmountBox}>
            <Text style={styles.totalAmountText} testID="total-amount-text">
              {formatINR(selectedMonthTotal)}
            </Text>
          </View>
        </View>

        {/* Dynamic Spreadsheet Table: Sticky Sr.No + Donor Name | Scrollable Jan..Dec */}
        <View style={styles.tableCard}>
          <View style={styles.tableMetaBar}>
            <Text style={styles.tableMetaText}>
              {savedEntries.length === 0
                ? 'Type in Row 1 — new row adds automatically'
                : `${savedEntries.length} Entries • Hold Sr.No to remove row`}
            </Text>
            <TouchableOpacity
              onPress={() => setRenameModalVisible(true)}
              style={styles.inlineRenameBtn}>
              <Icon name="pencil-outline" size={13} color={HopeColors.primary} />
              <Text style={styles.inlineRenameText}>Rename</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.singleMonthTable}>
            {/* Table Header: Sr.No | Donor Name | Full Month Name (₹) */}
            <View style={styles.tableRow}>
              <View style={[styles.headerCell, styles.srCol]}>
                <Text style={styles.headerText}>Sr.No</Text>
              </View>
              <View style={[styles.headerCell, styles.nameColFlex]}>
                <Text style={styles.headerText}>Donor Name</Text>
              </View>
              <View
                style={[
                  styles.headerCell,
                  styles.monthCol,
                  styles.headerCellActive,
                  styles.lastColNoBorder,
                ]}>
                <Text style={styles.headerText} numberOfLines={1}>
                  {MONTHS[selectedMonthIndex]} (₹)
                </Text>
              </View>
            </View>

            {/* Dynamic Donor Rows (always keeps 1 trailing empty row) */}
            {displayedRows.map((entry, idx) => {
              const isTrailingRow =
                trailingEmptyRow !== null && entry.id === trailingEmptyRow.id;
              const rowSrNo = isTrailingRow
                ? savedEntries.length + 1
                : idx + 1;
              const nameFocusKey = `name_${entry.id}`;
              const draftKey = `${entry.id}_${selectedMonthIndex}`;
              const val = entry.amounts[selectedMonthIndex];
              const displayVal =
                draftKey in amountDrafts
                  ? amountDrafts[draftKey]
                  : formatAmountForInput(val);
              const isNameFocused = focusedCell === nameFocusKey;
              const isAmountFocused = focusedCell === draftKey;

              return (
                <View
                  key={entry.id}
                  style={[
                    styles.tableRow,
                    isTrailingRow && styles.trailingBlankRow,
                  ]}>
                  <TouchableOpacity
                    style={[styles.dataCell, styles.srCol]}
                    activeOpacity={isTrailingRow ? 1 : 0.7}
                    onLongPress={() => {
                      if (!isTrailingRow) {
                        setPendingDeleteRow({
                          entryId: entry.id,
                          srNo: rowSrNo,
                          donorName: entry.donorName,
                        });
                      }
                    }}
                    delayLongPress={450}
                    testID={`sr-cell-${rowSrNo}`}>
                    <Text
                      style={[
                        styles.srText,
                        isTrailingRow && styles.srTextMuted,
                      ]}>
                      {rowSrNo}
                    </Text>
                  </TouchableOpacity>

                  <View
                    style={[
                      styles.dataCell,
                      styles.nameColFlex,
                      isNameFocused && styles.cellFocused,
                    ]}>
                    <TextInput
                      style={styles.nameInput}
                      value={entry.donorName}
                      onChangeText={txt => handleDonorNameChange(entry.id, txt)}
                      onFocus={() => setFocusedCell(nameFocusKey)}
                      onBlur={() => handleDonorNameBlur(entry.id)}
                      placeholder={
                        isTrailingRow ? 'New donor name...' : 'Donor name'
                      }
                      placeholderTextColor={HopeColors.disabledText}
                      multiline={false}
                      scrollEnabled={false}
                      testID={`donor-name-input-${rowSrNo}`}
                    />
                  </View>

                  <View
                    style={[
                      styles.dataCell,
                      styles.monthCol,
                      styles.lastColNoBorder,
                      styles.selectedMonthCell,
                      val !== null && styles.filledAmountCell,
                      isAmountFocused && styles.cellFocused,
                    ]}>
                    <View
                      style={[
                        styles.amountInputWrap,
                        isAmountFocused && styles.amountInputWrapFocused,
                      ]}>
                      <Text style={styles.currencySymbol}>₹</Text>
                      <TextInput
                        style={styles.amountInput}
                        value={displayVal}
                        onChangeText={txt =>
                          handleAmountChange(entry.id, selectedMonthIndex, txt)
                        }
                        onFocus={() => setFocusedCell(draftKey)}
                        onBlur={() =>
                          handleAmountBlur(entry.id, selectedMonthIndex)
                        }
                        keyboardType="decimal-pad"
                        placeholder="0"
                        placeholderTextColor={HopeColors.disabledText}
                        multiline={false}
                        scrollEnabled={false}
                        testID={`amount-input-${rowSrNo}-${selectedMonthIndex}`}
                      />
                    </View>
                  </View>
                </View>
              );
            })}

            {/* Table Footer Total Row for Selected Month */}
            <View style={styles.tableFooterRow}>
              <View
                style={[styles.footerCell, styles.srCol, styles.footerNoBorder]}
              />
              <View style={[styles.footerCell, styles.nameColFlex]}>
                <Text style={styles.footerTotalLabel}>
                  Total ({MONTHS[selectedMonthIndex]})
                </Text>
              </View>
              <View
                style={[
                  styles.footerCell,
                  styles.monthCol,
                  styles.footerCellHighlighted,
                  styles.lastColNoBorder,
                ]}>
                <Text
                  style={styles.footerTotalAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {formatINR(selectedMonthTotal)}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Expand / Next Entries Bar (when > 30 saved entries) */}
        {(remainingHiddenCount > 0 || visibleLimit > INITIAL_VISIBLE_ENTRIES) && (
          <View style={styles.expandRow}>
            {remainingHiddenCount > 0 ? (
              <TouchableOpacity
                style={styles.expandBtn}
                onPress={handleExpandEntries}
                activeOpacity={0.8}
                testID="expand-entries-btn">
                <Icon
                  name="plus-circle-outline"
                  size={20}
                  color={HopeColors.white}
                />
                <Text style={styles.expandBtnText}>
                  Next {nextBatchSize} Entries ({visibleLimit}/
                  {savedEntries.length})
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.allVisibleBadge}>
                <Icon
                  name="check-decagram-outline"
                  size={18}
                  color={HopeColors.green}
                />
                <Text style={styles.allVisibleText}>
                  Showing All {savedEntries.length} Entries
                </Text>
              </View>
            )}

            {visibleLimit > INITIAL_VISIBLE_ENTRIES && (
              <TouchableOpacity
                style={styles.collapseBtn}
                onPress={handleCollapseEntries}
                testID="collapse-entries-btn">
                <Text style={styles.collapseBtnText}>Show 30</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Action Buttons (Copy Forward & New Blank Sheet — NO Print Button) */}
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
              <Text style={styles.blankSheetTitle}>New Sheet</Text>
              <Text style={styles.blankSheetSub}>
                Clear {SHORT_MONTHS[selectedMonthIndex]}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Register Switcher Modal */}
      <Modal
        visible={registerPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRegisterPickerVisible(false)}>
        <TouchableOpacity
          style={styles.pickerOverlay}
          activeOpacity={1}
          onPress={() => setRegisterPickerVisible(false)}>
          <View style={styles.pickerCard}>
            <Text style={styles.pickerTitle}>Switch Register</Text>
            {allRegisters.map(r => {
              const active = r.id === register.id;
              return (
                <TouchableOpacity
                  key={r.id}
                  style={[
                    styles.pickerItem,
                    active && styles.pickerItemActive,
                  ]}
                  onPress={() => {
                    setRegisterPickerVisible(false);
                    if (!active) onSwitchRegister(r.id);
                  }}>
                  <Text
                    style={[
                      styles.pickerItemText,
                      active && styles.pickerItemTextActive,
                    ]}>
                    {r.name}
                  </Text>
                  {active && (
                    <Icon name="check" size={18} color={HopeColors.primary} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      <RegisterEditorModal
        visible={renameModalVisible}
        mode="rename"
        initialName={register.name}
        onSave={newName => {
          setRenameModalVisible(false);
          onRenameRegister(register.id, newName);
        }}
        onCancel={() => setRenameModalVisible(false)}
      />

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
            ? `WARNING: ${nextMonthName} in ${register.name} already contains donation records (Current Total: ${formatINR(destinationTotal)}).\n\nCopying forward from ${MONTHS[selectedMonthIndex]} will replace all entries for ${nextMonthName}. Continue?`
            : `Copy all donor amounts from ${MONTHS[selectedMonthIndex]} to ${nextMonthName} in ${register.name}?`
        }
        onConfirm={confirmCopyForward}
        onCancel={() => setCopyDialogVisible(false)}
      />

      <ConfirmDialog
        visible={blankDialogVisible}
        title="Clear Monthly Sheet?"
        tone="danger"
        confirmLabel="Clear Sheet"
        message={
          hasMonthDataInEntries(savedEntries, selectedMonthIndex)
            ? `Clear all donation amounts for ${MONTHS[selectedMonthIndex]} in ${register.name} (Total: ${formatINR(selectedMonthTotal)})?\n\nOther months and registers will NOT be affected.`
            : `Reset ${MONTHS[selectedMonthIndex]} in ${register.name} to ₹0?`
        }
        onConfirm={confirmNewBlankSheet}
        onCancel={() => setBlankDialogVisible(false)}
      />

      <ConfirmDialog
        visible={pendingDeleteRow !== null}
        title="Remove Donor Row?"
        tone="danger"
        confirmLabel="Delete Row"
        message={
          pendingDeleteRow
            ? `Delete Row ${pendingDeleteRow.srNo}${pendingDeleteRow.donorName ? ` ("${pendingDeleteRow.donorName}")` : ''} and all its monthly amounts from ${register.name}?`
            : ''
        }
        onConfirm={confirmDeleteRow}
        onCancel={() => setPendingDeleteRow(null)}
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
    paddingHorizontal: 12,
    paddingVertical: 10,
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
    gap: 4,
    backgroundColor: HopeColors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
  },
  backText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  brandCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: HopeColors.primary,
  },
  registerDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: HopeColors.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    maxWidth: 125,
  },
  registerDropdownText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.white,
  },
  monthSelectorWrap: {
    backgroundColor: HopeColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.border,
  },
  monthSelectorContent: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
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
    fontSize: 12,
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
    padding: 12,
    paddingBottom: 28,
    gap: 12,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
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
    fontSize: 12,
    fontWeight: '600',
  },
  totalRowCard: {
    backgroundColor: HopeColors.greenSoft,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: HopeColors.greenBorder,
    padding: 13,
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
    marginTop: 3,
  },
  totalAmountBox: {
    backgroundColor: HopeColors.white,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HopeColors.greenBorder,
    minWidth: 100,
    alignItems: 'flex-end',
  },
  totalAmountText: {
    fontSize: 19,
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
    fontSize: 11,
    fontWeight: '700',
    color: HopeColors.primary,
    flex: 1,
  },
  inlineRenameBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: HopeColors.white,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
  },
  inlineRenameText: {
    fontSize: 11,
    fontWeight: '700',
    color: HopeColors.primary,
  },
  singleMonthTable: {
    width: '100%',
  },
  tableRow: {
    flexDirection: 'row',
    width: '100%',
  },
  trailingBlankRow: {
    backgroundColor: '#FAFCFF',
  },
  srCol: {
    width: 48,
  },
  nameColFlex: {
    flex: 1,
  },
  monthCol: {
    width: MONTH_COL_WIDTH,
  },
  lastColNoBorder: {
    borderRightWidth: 0,
  },
  headerCell: {
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: HopeColors.primary,
    borderRightWidth: 1,
    borderRightColor: HopeColors.primaryLight,
    paddingHorizontal: 4,
  },
  headerCellActive: {
    backgroundColor: HopeColors.green,
  },
  headerText: {
    fontSize: 12,
    fontWeight: '700',
    color: HopeColors.white,
    textAlign: 'center',
  },
  dataCell: {
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderRightWidth: 1,
    borderColor: HopeColors.border,
    paddingHorizontal: 4,
  },
  selectedMonthCell: {
    backgroundColor: '#F3F8FE',
  },
  filledAmountCell: {
    backgroundColor: '#F4FBF6',
  },
  cellFocused: {
    backgroundColor: HopeColors.primarySoft,
    borderColor: HopeColors.primary,
  },
  srText: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.textPrimary,
  },
  srTextMuted: {
    color: HopeColors.textMuted,
  },
  nameInput: {
    width: '100%',
    height: 38,
    fontSize: 13,
    fontWeight: '600',
    color: HopeColors.textPrimary,
    paddingHorizontal: 6,
  },
  amountInputWrap: {
    width: '100%',
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HopeColors.white,
    borderWidth: 1,
    borderColor: HopeColors.borderStrong,
    borderRadius: 6,
    paddingHorizontal: 8,
  },
  amountInputWrapFocused: {
    borderColor: HopeColors.primary,
    borderWidth: 1.5,
  },
  currencySymbol: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.greenDark,
    marginRight: 4,
  },
  amountInput: {
    flex: 1,
    height: 36,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.textPrimary,
    paddingHorizontal: 2,
    paddingVertical: 0,
  },
  tableFooterRow: {
    flexDirection: 'row',
    backgroundColor: HopeColors.primaryDark,
  },
  footerCell: {
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: HopeColors.primaryLight,
    paddingHorizontal: 4,
  },
  footerNoBorder: {
    borderRightWidth: 0,
  },
  footerCellHighlighted: {
    backgroundColor: HopeColors.greenDark,
  },
  footerTotalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: HopeColors.white,
  },
  footerTotalAmount: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FEF08A',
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
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  expandBtnText: {
    fontSize: 13,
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
    paddingVertical: 11,
    borderRadius: 12,
  },
  allVisibleText: {
    fontSize: 13,
    fontWeight: '700',
    color: HopeColors.greenDark,
  },
  collapseBtn: {
    backgroundColor: HopeColors.surface,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
  },
  collapseBtnText: {
    fontSize: 12,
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
    backgroundColor: HopeColors.green,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  actionBtnDisabled: {
    backgroundColor: HopeColors.disabledBg,
  },
  copyForwardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: HopeColors.white,
  },
  copyForwardSub: {
    fontSize: 11,
    color: '#DCFCE7',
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
    paddingVertical: 13,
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
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: HopeColors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: HopeColors.border,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: HopeColors.textPrimary,
    marginBottom: 12,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: HopeColors.surfaceMuted,
  },
  pickerItemActive: {
    backgroundColor: HopeColors.primarySoft,
    borderWidth: 1,
    borderColor: HopeColors.primaryBorder,
  },
  pickerItemText: {
    fontSize: 14,
    fontWeight: '600',
    color: HopeColors.textPrimary,
  },
  pickerItemTextActive: {
    color: HopeColors.primary,
    fontWeight: '800',
  },
});
