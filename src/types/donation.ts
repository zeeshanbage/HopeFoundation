export const REGISTER_COUNT = 10;
export const DONOR_COUNT = 100;
export const INITIAL_VISIBLE_DONORS = 30;
export const DONOR_EXPAND_STEP = 30;

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export type MonthName = (typeof MONTHS)[number];

/**
 * null represents an empty donor cell (counted as 0 in calculations).
 * number >= 0 represents an explicitly entered non-negative donation amount.
 */
export type DonorAmount = number | null;

export type MonthlySheetData = DonorAmount[]; // Always length 100

/**
 * Map of monthIndex ("0".."11") -> MonthlySheetData (100 donor slots)
 */
export type RegisterSheetsMap = Record<number, MonthlySheetData>;

/**
 * Map of registerId (1..10) -> RegisterSheetsMap
 */
export type AllRegistersData = Record<number, RegisterSheetsMap>;

export interface RegisterSummary {
  registerId: number;
  name: string;
  totalAmount: number;
  activeMonthsCount: number;
  filledEntriesCount: number;
}

export interface BackupPayload {
  app: 'HOPE_FOUNDATION';
  schemaVersion: 1;
  exportedAt: string;
  registers: Record<string, Record<string, DonorAmount[]>>;
}

export interface LocalBackupInfo {
  fileName: string;
  sizeBytes: number;
  modifiedAt: number;
}

export interface BackupPreview {
  exportedAt: string;
  activeRegisters: number;
  activeMonths: number;
  totalAmount: number;
  registers: AllRegistersData;
}

