import {
  buildBackupPayload,
  buildCsvExport,
  calculateHiddenColumnsTotal,
  calculateSheetTotal,
  createBlankSheet,
  createEmptyDatabase,
  formatINR,
  getNextVisibleDonorCount,
  hasSheetData,
  parseAndValidateAmountInput,
  validateAndParseBackupJson,
} from '../src/utils/donationUtils';
import { DONOR_COUNT, INITIAL_VISIBLE_DONORS, MONTHS, REGISTER_COUNT } from '../src/types/donation';

describe('HOPE FOUNDATION – Donation Utilities', () => {
  test('formats Indian currency conventions accurately', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(-50)).toBe('₹0');
    expect(formatINR(500)).toBe('₹500');
    expect(formatINR(1250)).toBe('₹1,250');
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR(12345678)).toBe('₹1,23,45,678');
    expect(formatINR(1250.5)).toBe('₹1,250.50');
  });

  test('validates non-negative numeric input and rejects negatives/invalid text', () => {
    expect(parseAndValidateAmountInput('')).toEqual({
      valid: true,
      value: null,
      sanitizedText: '',
    });
    expect(parseAndValidateAmountInput('2500')).toEqual({
      valid: true,
      value: 2500,
      sanitizedText: '2500',
    });
    expect(parseAndValidateAmountInput('99.75')).toEqual({
      valid: true,
      value: 99.75,
      sanitizedText: '99.75',
    });

    expect(parseAndValidateAmountInput('-100').valid).toBe(false);
    expect(parseAndValidateAmountInput('abc').valid).toBe(false);
    expect(parseAndValidateAmountInput('12.345').valid).toBe(false);
    expect(parseAndValidateAmountInput('12.3.4').valid).toBe(false);
  });

  test('expands visible donor columns in batches of 30 up to 100', () => {
    let visible = INITIAL_VISIBLE_DONORS;
    expect(visible).toBe(30);
    visible = getNextVisibleDonorCount(visible);
    expect(visible).toBe(60);
    visible = getNextVisibleDonorCount(visible);
    expect(visible).toBe(90);
    visible = getNextVisibleDonorCount(visible);
    expect(visible).toBe(100);
    visible = getNextVisibleDonorCount(visible);
    expect(visible).toBe(100);
  });

  test('calculates total across all 100 donors including hidden columns', () => {
    const sheet = createBlankSheet();
    sheet[0] = 1000; // Donor 1 (visible)
    sheet[29] = 500; // Donor 30 (visible)
    sheet[30] = 2500; // Donor 31 (hidden initially)
    sheet[99] = 4000; // Donor 100 (hidden initially)

    expect(calculateSheetTotal(sheet)).toBe(8000);
    expect(calculateHiddenColumnsTotal(sheet, 30)).toBe(6500);
    expect(calculateHiddenColumnsTotal(sheet, 60)).toBe(4000);
    expect(hasSheetData(sheet)).toBe(true);
    expect(hasSheetData(createBlankSheet())).toBe(false);
  });

  test('builds valid CSV export for Excel with BOM and 100 donor columns', () => {
    const db = createEmptyDatabase();
    db[1][0][0] = 1500;
    db[1][0][99] = 2500;
    const csv = buildCsvExport(db);
    expect(csv.startsWith('\uFEFFRegister,Month,Total (INR),Donor 1')).toBe(true);
    const lines = csv.split('\r\n');
    // 1 header + 10 registers * 12 months = 121 rows
    expect(lines.length).toBe(1 + REGISTER_COUNT * MONTHS.length);
    expect(lines[1]).toContain('Register 1,January,4000.00,1500');
  });

  test('builds and validates full backup JSON and rejects corrupted files', () => {
    const db = createEmptyDatabase();
    db[3][5][45] = 7500; // Register 3, June, Donor 46
    db[10][11][99] = 1200; // Register 10, December, Donor 100

    const payload = buildBackupPayload(db);
    const json = JSON.stringify(payload);
    const preview = validateAndParseBackupJson(json);

    expect(preview.activeRegisters).toBe(2);
    expect(preview.activeMonths).toBe(2);
    expect(preview.totalAmount).toBe(8700);
    expect(preview.registers[3][5][45]).toBe(7500);
    expect(preview.registers[10][11][99]).toBe(1200);
    expect(preview.registers[1][0].length).toBe(DONOR_COUNT);

    expect(() => validateAndParseBackupJson('{not json')).toThrow();
    expect(() =>
      validateAndParseBackupJson(JSON.stringify({ app: 'OTHER', schemaVersion: 1 })),
    ).toThrow();

    const badAmount = JSON.parse(json);
    badAmount.registers['1']['0'][0] = -50;
    expect(() => validateAndParseBackupJson(JSON.stringify(badAmount))).toThrow();
  });
});

