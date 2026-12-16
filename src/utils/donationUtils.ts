import {
  BackupPayload,
  BackupPreview,
  DEFAULT_REGISTER_COUNT,
  DonorAmount,
  DonorEntry,
  ENTRIES_EXPAND_STEP,
  HopeDatabaseState,
  INITIAL_VISIBLE_ENTRIES,
  MONTHS,
  MonthlyAmounts,
  RegisterRecord,
  RegisterSummary,
  SHORT_MONTHS,
} from '../types/donation';

const MAX_DONATION_AMOUNT = 1_000_000_000_000;

export function createEmptyAmounts(): MonthlyAmounts {
  return Array<DonorAmount>(MONTHS.length).fill(null);
}

export function normalizeAmounts(raw?: unknown): MonthlyAmounts {
  const out = createEmptyAmounts();
  if (!Array.isArray(raw)) {
    return out;
  }
  for (let i = 0; i < MONTHS.length; i++) {
    const val = raw[i];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      out[i] = Math.round(val * 100) / 100;
    } else {
      out[i] = null;
    }
  }
  return out;
}

export function generateEntryId(registerId: number): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `r${registerId}_${Date.now()}_${rand}`;
}

export function createEmptyRow(
  registerId: number,
  rowOrder: number,
): DonorEntry {
  return {
    id: generateEntryId(registerId),
    registerId,
    rowOrder,
    donorName: '',
    amounts: createEmptyAmounts(),
    updatedAt: 0,
  };
}

export function isEntryBlank(entry: DonorEntry): boolean {
  if (entry.donorName.trim().length > 0) {
    return false;
  }
  for (let m = 0; m < MONTHS.length; m++) {
    if (entry.amounts[m] !== null && entry.amounts[m] !== undefined) {
      return false;
    }
  }
  return true;
}

/**
 * Ensures every register always has exactly one trailing empty row at the end
 * so the user never needs to tap an "Add Row" button.
 */
export function ensureTrailingEmptyRow(
  entries: DonorEntry[],
  registerId: number,
  pruneMiddleBlanks: boolean = false,
): DonorEntry[] {
  const cleaned: DonorEntry[] = [];
  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    const isLast = i === entries.length - 1;
    if (isEntryBlank(item)) {
      if (pruneMiddleBlanks && !isLast) {
        continue;
      }
      if (!pruneMiddleBlanks && !isLast && i === entries.length - 2 && isEntryBlank(entries[entries.length - 1])) {
        continue;
      }
    }
    cleaned.push({
      ...item,
      registerId,
      rowOrder: cleaned.length,
    });
  }

  // Strip multiple trailing blank rows down to 1, or append 1 if none
  while (
    cleaned.length >= 2 &&
    isEntryBlank(cleaned[cleaned.length - 1]) &&
    isEntryBlank(cleaned[cleaned.length - 2])
  ) {
    cleaned.pop();
  }

  if (cleaned.length === 0 || !isEntryBlank(cleaned[cleaned.length - 1])) {
    cleaned.push(createEmptyRow(registerId, cleaned.length));
  }

  return cleaned.map((row, idx) =>
    row.rowOrder === idx ? row : { ...row, rowOrder: idx },
  );
}

export function createDefaultRegisters(): RegisterRecord[] {
  const list: RegisterRecord[] = [];
  for (let i = 1; i <= DEFAULT_REGISTER_COUNT; i++) {
    list.push({
      id: i,
      name: `Register ${i}`,
      sortOrder: i,
      updatedAt: 0,
    });
  }
  return list;
}

export function createDefaultDatabase(): HopeDatabaseState {
  const registers = createDefaultRegisters();
  const entriesByRegister: Record<number, DonorEntry[]> = {};
  for (const reg of registers) {
    entriesByRegister[reg.id] = [createEmptyRow(reg.id, 0)];
  }
  return { registers, entriesByRegister };
}

export function getNextRegisterId(registers: RegisterRecord[]): number {
  let maxId = 0;
  for (const reg of registers) {
    if (reg.id > maxId) maxId = reg.id;
  }
  return maxId + 1;
}

export function getNextVisibleEntryCount(
  currentVisible: number,
  totalSavedCount: number,
): number {
  if (currentVisible >= totalSavedCount) {
    return Math.max(INITIAL_VISIBLE_ENTRIES, totalSavedCount);
  }
  return Math.min(totalSavedCount, currentVisible + ENTRIES_EXPAND_STEP);
}

/**
 * Formats a non-negative number using Indian currency numbering (lakhs, crores).
 */
export function formatINR(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return '₹0';
  }
  const rounded = Math.round(amount * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  const fixed = isWhole ? String(Math.round(rounded)) : rounded.toFixed(2);
  const [intPart, decPart] = fixed.split('.');

  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const remaining = intPart.slice(0, -3);
    const groupedRemaining = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRemaining},${lastThree}`;
  }

  return decPart !== undefined ? `₹${formattedInt}.${decPart}` : `₹${formattedInt}`;
}

export interface AmountValidationResult {
  valid: boolean;
  value: DonorAmount;
  sanitizedText: string;
  error?: string;
}

export function parseAndValidateAmountInput(
  rawText: string,
): AmountValidationResult {
  const trimmed = rawText.trim();
  if (trimmed === '') {
    return { valid: true, value: null, sanitizedText: '' };
  }

  if (trimmed.includes('-')) {
    return {
      valid: false,
      value: null,
      sanitizedText: rawText,
      error: 'Negative donation amounts are not allowed.',
    };
  }

  const numericPattern = /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/;
  if (!numericPattern.test(trimmed)) {
    if (/^\d+\.\d{3,}$/.test(trimmed)) {
      return {
        valid: false,
        value: null,
        sanitizedText: rawText,
        error: 'Enter at most 2 decimal places.',
      };
    }
    return {
      valid: false,
      value: null,
      sanitizedText: rawText,
      error: 'Enter a valid non-negative numeric amount.',
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      valid: false,
      value: null,
      sanitizedText: rawText,
      error: 'Enter a valid non-negative numeric amount.',
    };
  }

  if (parsed > MAX_DONATION_AMOUNT) {
    return {
      valid: false,
      value: null,
      sanitizedText: rawText,
      error: 'Amount exceeds maximum supported limit.',
    };
  }

  return {
    valid: true,
    value: Math.round(parsed * 100) / 100,
    sanitizedText: trimmed,
  };
}

export function formatAmountForInput(amount: DonorAmount): string {
  if (amount === null || amount === undefined) {
    return '';
  }
  return String(amount);
}

export function calculateMonthTotalForEntries(
  entries: DonorEntry[],
  monthIndex: number,
): number {
  let cents = 0;
  for (const entry of entries) {
    const val = entry.amounts[monthIndex];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      cents += Math.round(val * 100);
    }
  }
  return cents / 100;
}

export function calculateAllMonthTotals(entries: DonorEntry[]): number[] {
  return MONTHS.map((_, idx) => calculateMonthTotalForEntries(entries, idx));
}

export function calculateHiddenEntriesMonthTotal(
  savedEntries: DonorEntry[],
  monthIndex: number,
  visibleCount: number,
): number {
  if (savedEntries.length <= visibleCount) {
    return 0;
  }
  let cents = 0;
  for (let i = visibleCount; i < savedEntries.length; i++) {
    const val = savedEntries[i].amounts[monthIndex];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      cents += Math.round(val * 100);
    }
  }
  return cents / 100;
}

export function calculateRegisterTotal(entries: DonorEntry[]): number {
  let cents = 0;
  for (const entry of entries) {
    for (let m = 0; m < MONTHS.length; m++) {
      const val = entry.amounts[m];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        cents += Math.round(val * 100);
      }
    }
  }
  return cents / 100;
}

export function hasMonthDataInEntries(
  entries: DonorEntry[],
  monthIndex: number,
): boolean {
  for (const entry of entries) {
    const val = entry.amounts[monthIndex];
    if (val !== null && val !== undefined) {
      return true;
    }
  }
  return false;
}

export function getRegisterSummary(
  register: RegisterRecord,
  entries: DonorEntry[],
): RegisterSummary {
  const nonBlank = entries.filter(e => !isEntryBlank(e));
  let activeMonthsCount = 0;
  for (let m = 0; m < MONTHS.length; m++) {
    if (hasMonthDataInEntries(nonBlank, m)) {
      activeMonthsCount++;
    }
  }

  return {
    registerId: register.id,
    name: register.name,
    totalAmount: calculateRegisterTotal(nonBlank),
    donorCount: nonBlank.length,
    activeMonthsCount,
  };
}

export function getGrandTotal(db: HopeDatabaseState): number {
  let cents = 0;
  for (const reg of db.registers) {
    const entries = db.entriesByRegister[reg.id] || [];
    cents += Math.round(calculateRegisterTotal(entries) * 100);
  }
  return cents / 100;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds Excel-compatible UTF-8 BOM CSV across all dynamic registers & donor rows.
 */
export function buildCsvExport(db: HopeDatabaseState): string {
  const headers = [
    'Register',
    'Sr.No',
    'Donor Name',
    ...SHORT_MONTHS.map(m => `${m} (INR)`),
    'Row Total (INR)',
  ];
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const reg of db.registers) {
    const rows = (db.entriesByRegister[reg.id] || []).filter(
      e => !isEntryBlank(e),
    );
    if (rows.length === 0) {
      lines.push(
        [reg.name, 1, '', ...Array(12).fill(''), '0.00']
          .map(escapeCsvCell)
          .join(','),
      );
      continue;
    }
    rows.forEach((row, index) => {
      let rowCents = 0;
      const monthCells = row.amounts.map(amt => {
        if (amt === null || amt === undefined) return '';
        rowCents += Math.round(amt * 100);
        return amt;
      });
      lines.push(
        [
          reg.name,
          index + 1,
          row.donorName,
          ...monthCells,
          (rowCents / 100).toFixed(2),
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    });
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function buildBackupPayload(db: HopeDatabaseState): BackupPayload {
  const allEntries: DonorEntry[] = [];
  for (const reg of db.registers) {
    const rows = (db.entriesByRegister[reg.id] || []).filter(
      e => !isEntryBlank(e),
    );
    rows.forEach((row, idx) => {
      allEntries.push({
        id: row.id,
        registerId: reg.id,
        rowOrder: idx,
        donorName: row.donorName,
        amounts: normalizeAmounts(row.amounts),
        updatedAt: row.updatedAt || Date.now(),
      });
    });
  }

  return {
    app: 'HOPE_FOUNDATION',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    registers: db.registers.map((r, idx) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sortOrder ?? idx + 1,
      updatedAt: r.updatedAt || Date.now(),
    })),
    entries: allEntries,
  };
}

export function validateAndParseBackupJson(jsonText: string): BackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup format.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'HOPE_FOUNDATION') {
    throw new Error('This file is not a valid HOPE FOUNDATION backup.');
  }

  // Support v2 dynamic schema (and gracefully reject unknown versions)
  if (obj.schemaVersion !== 2) {
    throw new Error('Unsupported backup schema version.');
  }

  if (!Array.isArray(obj.registers) || obj.registers.length === 0) {
    throw new Error('Backup file has no registers.');
  }

  if (!Array.isArray(obj.entries)) {
    throw new Error('Backup file is missing donor entries.');
  }

  const registers: RegisterRecord[] = [];
  const regIds = new Set<number>();

  for (let i = 0; i < obj.registers.length; i++) {
    const rawReg = obj.registers[i] as Record<string, unknown>;
    if (
      !rawReg ||
      typeof rawReg.id !== 'number' ||
      !Number.isInteger(rawReg.id) ||
      rawReg.id <= 0 ||
      typeof rawReg.name !== 'string' ||
      rawReg.name.trim() === ''
    ) {
      throw new Error(`Invalid register record at index ${i}.`);
    }
    if (!regIds.has(rawReg.id)) {
      regIds.add(rawReg.id);
      registers.push({
        id: rawReg.id,
        name: rawReg.name.trim(),
        sortOrder:
          typeof rawReg.sortOrder === 'number' ? rawReg.sortOrder : i + 1,
        updatedAt:
          typeof rawReg.updatedAt === 'number' ? rawReg.updatedAt : Date.now(),
      });
    }
  }

  const entriesByRegister: Record<number, DonorEntry[]> = {};
  for (const reg of registers) {
    entriesByRegister[reg.id] = [];
  }

  let totalCents = 0;
  let validEntryCount = 0;

  for (let i = 0; i < obj.entries.length; i++) {
    const rawEntry = obj.entries[i] as Record<string, unknown>;
    if (
      !rawEntry ||
      typeof rawEntry.id !== 'string' ||
      typeof rawEntry.registerId !== 'number' ||
      !regIds.has(rawEntry.registerId) ||
      !Array.isArray(rawEntry.amounts) ||
      rawEntry.amounts.length !== MONTHS.length
    ) {
      throw new Error(`Corrupted donor entry at index ${i}.`);
    }

    const amounts = createEmptyAmounts();
    for (let m = 0; m < MONTHS.length; m++) {
      const cell = rawEntry.amounts[m];
      if (cell === null || cell === undefined) {
        amounts[m] = null;
      } else if (typeof cell === 'number' && Number.isFinite(cell) && cell >= 0) {
        const rounded = Math.round(cell * 100) / 100;
        amounts[m] = rounded;
        totalCents += Math.round(rounded * 100);
      } else {
        throw new Error(
          `Invalid amount for entry "${String(rawEntry.donorName || rawEntry.id)}" in ${MONTHS[m]}.`,
        );
      }
    }

    const donorName =
      typeof rawEntry.donorName === 'string' ? rawEntry.donorName : '';

    const normalized: DonorEntry = {
      id: rawEntry.id,
      registerId: rawEntry.registerId,
      rowOrder:
        typeof rawEntry.rowOrder === 'number'
          ? rawEntry.rowOrder
          : entriesByRegister[rawEntry.registerId].length,
      donorName,
      amounts,
      updatedAt:
        typeof rawEntry.updatedAt === 'number' ? rawEntry.updatedAt : Date.now(),
    };

    if (!isEntryBlank(normalized)) {
      entriesByRegister[rawEntry.registerId].push(normalized);
      validEntryCount++;
    }
  }

  for (const reg of registers) {
    entriesByRegister[reg.id].sort((a, b) => a.rowOrder - b.rowOrder);
    entriesByRegister[reg.id] = ensureTrailingEmptyRow(
      entriesByRegister[reg.id],
      reg.id,
      true,
    );
  }

  return {
    exportedAt:
      typeof obj.exportedAt === 'string' ? obj.exportedAt : 'Unknown date',
    registerCount: registers.length,
    entryCount: validEntryCount,
    totalAmount: totalCents / 100,
    database: {
      registers,
      entriesByRegister,
    },
  };
}
