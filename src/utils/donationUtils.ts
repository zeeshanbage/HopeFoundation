import {
  AllRegistersData,
  BackupPayload,
  BackupPreview,
  DONOR_COUNT,
  DONOR_EXPAND_STEP,
  DonorAmount,
  INITIAL_VISIBLE_DONORS,
  MONTHS,
  MonthlySheetData,
  REGISTER_COUNT,
  RegisterSummary,
} from '../types/donation';

const MAX_DONATION_AMOUNT = 1_000_000_000_000; // 1 Trillion safety cap

export function createBlankSheet(): MonthlySheetData {
  return Array<DonorAmount>(DONOR_COUNT).fill(null);
}

export function normalizeSheet(raw?: unknown): MonthlySheetData {
  const sheet = createBlankSheet();
  if (!Array.isArray(raw)) {
    return sheet;
  }
  for (let i = 0; i < DONOR_COUNT; i++) {
    const val = raw[i];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      sheet[i] = Math.round(val * 100) / 100;
    } else {
      sheet[i] = null;
    }
  }
  return sheet;
}

export function createEmptyDatabase(): AllRegistersData {
  const data: AllRegistersData = {};
  for (let r = 1; r <= REGISTER_COUNT; r++) {
    data[r] = {};
    for (let m = 0; m < MONTHS.length; m++) {
      data[r][m] = createBlankSheet();
    }
  }
  return data;
}

export function getRegisterName(registerId: number): string {
  return `Register ${registerId}`;
}

export function getNextVisibleDonorCount(currentVisible: number): number {
  if (currentVisible >= DONOR_COUNT) {
    return DONOR_COUNT;
  }
  return Math.min(DONOR_COUNT, currentVisible + DONOR_EXPAND_STEP);
}

/**
 * Formats a non-negative number using Indian currency numbering (lakhs, crores).
 * Example: 1234567 -> ₹12,34,567 ; 1250.5 -> ₹1,250.50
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

/**
 * Validates user text input for a donor amount.
 * Rejects negatives, letters, multiple decimal points, or >2 decimal digits.
 */
export function parseAndValidateAmountInput(rawText: string): AmountValidationResult {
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

  // Allow digits with optional single decimal point and up to 2 decimal places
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

  const normalizedValue = Math.round(parsed * 100) / 100;
  return {
    valid: true,
    value: normalizedValue,
    sanitizedText: trimmed,
  };
}

export function formatAmountForInput(amount: DonorAmount): string {
  if (amount === null || amount === undefined) {
    return '';
  }
  return String(amount);
}

/**
 * Calculates total of all 100 donor slots (including hidden columns).
 */
export function calculateSheetTotal(sheet: MonthlySheetData): number {
  let sumCents = 0;
  for (let i = 0; i < DONOR_COUNT; i++) {
    const val = sheet[i];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      sumCents += Math.round(val * 100);
    }
  }
  return sumCents / 100;
}

export function calculateHiddenColumnsTotal(
  sheet: MonthlySheetData,
  visibleCount: number = INITIAL_VISIBLE_DONORS,
): number {
  let sumCents = 0;
  for (let i = visibleCount; i < DONOR_COUNT; i++) {
    const val = sheet[i];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      sumCents += Math.round(val * 100);
    }
  }
  return sumCents / 100;
}

export function countEnteredDonors(sheet: MonthlySheetData): number {
  let count = 0;
  for (let i = 0; i < DONOR_COUNT; i++) {
    if (sheet[i] !== null && sheet[i] !== undefined) {
      count++;
    }
  }
  return count;
}

/**
 * Returns true if the monthly sheet has any entered value (non-null).
 */
export function hasSheetData(sheet: MonthlySheetData): boolean {
  for (let i = 0; i < DONOR_COUNT; i++) {
    if (sheet[i] !== null && sheet[i] !== undefined) {
      return true;
    }
  }
  return false;
}

export function getRegisterSummary(
  registerId: number,
  allData: AllRegistersData,
): RegisterSummary {
  const sheets = allData[registerId] || {};
  let totalCents = 0;
  let activeMonthsCount = 0;
  let filledEntriesCount = 0;

  for (let m = 0; m < MONTHS.length; m++) {
    const sheet = sheets[m];
    if (!sheet) continue;
    const monthEntered = countEnteredDonors(sheet);
    if (monthEntered > 0) {
      activeMonthsCount++;
      filledEntriesCount += monthEntered;
      totalCents += Math.round(calculateSheetTotal(sheet) * 100);
    }
  }

  return {
    registerId,
    name: getRegisterName(registerId),
    totalAmount: totalCents / 100,
    activeMonthsCount,
    filledEntriesCount,
  };
}

export function getGrandTotal(allData: AllRegistersData): number {
  let totalCents = 0;
  for (let r = 1; r <= REGISTER_COUNT; r++) {
    totalCents += Math.round(getRegisterSummary(r, allData).totalAmount * 100);
  }
  return totalCents / 100;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds UTF-8 BOM CSV compatible with Microsoft Excel & Google Sheets.
 * Includes Register, Month, Total (INR), and Donor 1..Donor 100 columns.
 */
export function buildCsvExport(
  allData: AllRegistersData,
  registerFilter?: number,
): string {
  const headers: string[] = ['Register', 'Month', 'Total (INR)'];
  for (let d = 1; d <= DONOR_COUNT; d++) {
    headers.push(`Donor ${d}`);
  }

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  const startReg = registerFilter ?? 1;
  const endReg = registerFilter ?? REGISTER_COUNT;

  for (let r = startReg; r <= endReg; r++) {
    const regName = getRegisterName(r);
    const sheets = allData[r] || {};
    for (let m = 0; m < MONTHS.length; m++) {
      const sheet = sheets[m] || createBlankSheet();
      const total = calculateSheetTotal(sheet);
      const row: (string | number)[] = [regName, MONTHS[m], total.toFixed(2)];
      for (let d = 0; d < DONOR_COUNT; d++) {
        const val = sheet[d];
        row.push(val === null || val === undefined ? '' : val);
      }
      lines.push(row.map(escapeCsvCell).join(','));
    }
  }

  // UTF-8 BOM ensures Excel opens currency/text cleanly
  return '\uFEFF' + lines.join('\r\n');
}

export function buildBackupPayload(allData: AllRegistersData): BackupPayload {
  const registers: Record<string, Record<string, DonorAmount[]>> = {};
  for (let r = 1; r <= REGISTER_COUNT; r++) {
    const regKey = String(r);
    registers[regKey] = {};
    for (let m = 0; m < MONTHS.length; m++) {
      const monthKey = String(m);
      registers[regKey][monthKey] = normalizeSheet(allData[r]?.[m]);
    }
  }
  return {
    app: 'HOPE_FOUNDATION',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    registers,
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
  if (obj.app !== 'HOPE_FOUNDATION' || obj.schemaVersion !== 1) {
    throw new Error('This file is not a valid HOPE FOUNDATION backup.');
  }

  if (!obj.registers || typeof obj.registers !== 'object') {
    throw new Error('Backup file is missing register records.');
  }

  const rawRegisters = obj.registers as Record<string, unknown>;
  const registers = createEmptyDatabase();

  let activeRegisters = 0;
  let activeMonths = 0;
  let totalCents = 0;

  for (let r = 1; r <= REGISTER_COUNT; r++) {
    const rawReg = rawRegisters[String(r)];
    if (rawReg === undefined) continue;
    if (!rawReg || typeof rawReg !== 'object') {
      throw new Error(`Corrupted data in Register ${r}.`);
    }

    const regObj = rawReg as Record<string, unknown>;
    let regHasData = false;

    for (let m = 0; m < MONTHS.length; m++) {
      const rawMonth = regObj[String(m)];
      if (rawMonth === undefined) continue;
      if (!Array.isArray(rawMonth) || rawMonth.length !== DONOR_COUNT) {
        throw new Error(
          `Corrupted monthly sheet in Register ${r}, ${MONTHS[m]}. Expected ${DONOR_COUNT} donor entries.`,
        );
      }

      const validatedSheet = createBlankSheet();
      for (let d = 0; d < DONOR_COUNT; d++) {
        const cell = rawMonth[d];
        if (cell === null || cell === undefined) {
          validatedSheet[d] = null;
        } else if (typeof cell === 'number' && Number.isFinite(cell) && cell >= 0) {
          validatedSheet[d] = Math.round(cell * 100) / 100;
        } else {
          throw new Error(
            `Invalid donor amount in Register ${r}, ${MONTHS[m]}, Donor ${d + 1}.`,
          );
        }
      }

      registers[r][m] = validatedSheet;
      if (hasSheetData(validatedSheet)) {
        regHasData = true;
        activeMonths++;
        totalCents += Math.round(calculateSheetTotal(validatedSheet) * 100);
      }
    }

    if (regHasData) {
      activeRegisters++;
    }
  }

  return {
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : 'Unknown date',
    activeRegisters,
    activeMonths,
    totalAmount: totalCents / 100,
    registers,
  };
}

