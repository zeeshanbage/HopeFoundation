export const DEFAULT_REGISTER_COUNT = 4;
export const INITIAL_VISIBLE_ENTRIES = 30;
export const ENTRIES_EXPAND_STEP = 30;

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

export const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export type MonthName = (typeof MONTHS)[number];

/**
 * null represents an empty amount cell (counted as 0 in calculations).
 * number >= 0 represents an explicitly entered non-negative donation amount.
 */
export type DonorAmount = number | null;

/**
 * Always length 12 (January .. December)
 */
export type MonthlyAmounts = DonorAmount[];

export interface RegisterRecord {
  id: number;
  name: string;
  sortOrder: number;
  updatedAt: number;
  dirty?: boolean;
}

export interface DonorEntry {
  id: string;
  registerId: number;
  rowOrder: number;
  donorName: string;
  amounts: MonthlyAmounts;
  updatedAt: number;
  dirty?: boolean;
}

export interface HopeDatabaseState {
  registers: RegisterRecord[];
  entriesByRegister: Record<number, DonorEntry[]>;
}

export interface RegisterSummary {
  registerId: number;
  name: string;
  totalAmount: number;
  donorCount: number;
  activeMonthsCount: number;
}

export interface BackupPayload {
  app: 'HOPE_FOUNDATION';
  schemaVersion: 2;
  exportedAt: string;
  registers: RegisterRecord[];
  entries: DonorEntry[];
}

export interface LocalBackupInfo {
  fileName: string;
  sizeBytes: number;
  modifiedAt: number;
}

export interface BackupPreview {
  exportedAt: string;
  registerCount: number;
  entryCount: number;
  totalAmount: number;
  database: HopeDatabaseState;
}
