import {
  buildBackupPayload,
  buildCsvExport,
  calculateHiddenEntriesMonthTotal,
  calculateMonthTotalForEntries,
  createDefaultDatabase,
  createEmptyAmounts,
  createEmptyRow,
  ensureTrailingEmptyRow,
  formatINR,
  getNextVisibleEntryCount,
  parseAndValidateAmountInput,
  validateAndParseBackupJson,
} from '../src/utils/donationUtils';
import { DEFAULT_REGISTER_COUNT, INITIAL_VISIBLE_ENTRIES } from '../src/types/donation';
import { parseAuthCallbackParams } from '../src/services/AuthService';
import { formatFileSize, isVersionNewer } from '../src/services/UpdateService';

describe('HOPE FOUNDATION – Donation Utilities', () => {
  test('creates default 4 registers named Register 1..4', () => {
    const db = createDefaultDatabase();
    expect(db.registers.length).toBe(DEFAULT_REGISTER_COUNT);
    expect(db.registers.map(r => r.name)).toEqual([
      'Register 1',
      'Register 2',
      'Register 3',
      'Register 4',
    ]);
  });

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
    expect(parseAndValidateAmountInput('-100').valid).toBe(false);
    expect(parseAndValidateAmountInput('abc').valid).toBe(false);
    expect(parseAndValidateAmountInput('12.345').valid).toBe(false);
  });

  test('always keeps exactly one trailing empty row dynamically', () => {
    const row1 = createEmptyRow(1, 0);
    row1.donorName = 'Ayesha Khan';
    row1.amounts[0] = 1000;

    const withTrailing = ensureTrailingEmptyRow([row1], 1);
    expect(withTrailing.length).toBe(2);
    expect(withTrailing[0].donorName).toBe('Ayesha Khan');
    expect(withTrailing[1].donorName).toBe('');

    // Adding another blank row doesn't create two empty rows
    const extraBlank = createEmptyRow(1, 2);
    const deduped = ensureTrailingEmptyRow([...withTrailing, extraBlank], 1);
    expect(deduped.length).toBe(2);
  });

  test('calculates month total and hidden entries total in batches of 30', () => {
    const entries = [];
    for (let i = 0; i < 35; i++) {
      const e = createEmptyRow(1, i);
      e.donorName = `Donor ${i + 1}`;
      e.amounts[0] = 1000;
      entries.push(e);
    }

    expect(INITIAL_VISIBLE_ENTRIES).toBe(30);
    expect(calculateMonthTotalForEntries(entries, 0)).toBe(35000);
    expect(calculateHiddenEntriesMonthTotal(entries, 0, 30)).toBe(5000);
    expect(getNextVisibleEntryCount(30, 35)).toBe(35);
  });

  test('builds valid CSV export and validates JSON backup restore', () => {
    const db = createDefaultDatabase();
    db.registers[0].name = 'Zakat Fund';
    const e1 = createEmptyRow(1, 0);
    e1.donorName = 'Sameer Shaikh';
    e1.amounts = createEmptyAmounts();
    e1.amounts[0] = 2000;
    e1.amounts[1] = 2000;
    db.entriesByRegister[1] = ensureTrailingEmptyRow([e1], 1);

    const csv = buildCsvExport(db);
    expect(csv.startsWith('\uFEFFRegister,Sr.No,Donor Name,Jan (INR)')).toBe(true);
    expect(csv).toContain('Zakat Fund,1,Sameer Shaikh,2000,2000');

    const json = JSON.stringify(buildBackupPayload(db));
    const preview = validateAndParseBackupJson(json);
    expect(preview.registerCount).toBe(4);
    expect(preview.entryCount).toBe(1);
    expect(preview.totalAmount).toBe(4000);

    expect(() => validateAndParseBackupJson('{bad')).toThrow();
    expect(() =>
      validateAndParseBackupJson(JSON.stringify({ app: 'OTHER', schemaVersion: 2 })),
    ).toThrow();
  });

  test('compares app versions and formats APK file sizes for self-update', () => {
    expect(isVersionNewer('1.0.2', 'v1.0.3')).toBe(true);
    expect(isVersionNewer('1.0.9', 'v1.0.10')).toBe(true);
    expect(isVersionNewer('1.0.3', 'v1.0.3')).toBe(false);
    expect(isVersionNewer('1.0.4', 'v1.0.3')).toBe(false);
    expect(formatFileSize(38353394)).toBe('36.6 MB');
  });

  test('parses Supabase invite and recovery callback URLs (hash and query)', () => {
    const hashParams = parseAuthCallbackParams(
      'hopefoundation://auth/callback#access_token=tok123&refresh_token=ref456&type=invite',
    );
    expect(hashParams.access_token).toBe('tok123');
    expect(hashParams.refresh_token).toBe('ref456');
    expect(hashParams.type).toBe('invite');

    const queryParams = parseAuthCallbackParams(
      'https://localhost:3000/?token_hash=th999&type=recovery',
    );
    expect(queryParams.token_hash).toBe('th999');
    expect(queryParams.type).toBe('recovery');
  });
});
