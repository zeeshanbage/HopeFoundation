import { NativeModules, Platform } from 'react-native';
import {
  AllRegistersData,
  DONOR_COUNT,
  DonorAmount,
  LocalBackupInfo,
  MONTHS,
  MonthlySheetData,
  REGISTER_COUNT,
} from '../types/donation';
import {
  buildBackupPayload,
  createBlankSheet,
  createEmptyDatabase,
  normalizeSheet,
} from '../utils/donationUtils';

export interface NativeHopeStorage {
  getAllData(): Promise<Record<string, Record<string, (number | null)[]>>>;
  setDonorAmount(
    registerId: number,
    monthIndex: number,
    donorIndex: number,
    amount: number,
    isNull: boolean,
  ): Promise<boolean>;
  saveMonthSheet(
    registerId: number,
    monthIndex: number,
    amountsJson: string,
  ): Promise<boolean>;
  copyForwardMonth(
    registerId: number,
    fromMonthIndex: number,
  ): Promise<(number | null)[]>;
  clearMonthSheet(registerId: number, monthIndex: number): Promise<boolean>;
  restoreFullBackup(registersJson: string): Promise<boolean>;
  saveFileWithPicker(
    suggestedFileName: string,
    mimeType: string,
    content: string,
  ): Promise<{ saved: boolean; cancelled?: boolean; fileName?: string }>;
  openFileWithPicker(): Promise<{
    cancelled: boolean;
    content?: string;
    fileName?: string;
  }>;
  saveLocalSnapshot(fileName: string, content: string): Promise<boolean>;
  listLocalSnapshots(): Promise<LocalBackupInfo[]>;
  readLocalSnapshot(fileName: string): Promise<string>;
  deleteLocalSnapshot(fileName: string): Promise<boolean>;
}

/**
 * Fallback/Test storage adapter used when running in Jest or non-native environments.
 */
class InMemoryHopeStorage implements NativeHopeStorage {
  private db: AllRegistersData = createEmptyDatabase();
  private snapshots: Map<string, { content: string; modifiedAt: number }> =
    new Map();

  async getAllData(): Promise<Record<string, Record<string, (number | null)[]>>> {
    const out: Record<string, Record<string, (number | null)[]>> = {};
    for (let r = 1; r <= REGISTER_COUNT; r++) {
      out[String(r)] = {};
      for (let m = 0; m < MONTHS.length; m++) {
        out[String(r)][String(m)] = [...this.db[r][m]];
      }
    }
    return out;
  }

  async setDonorAmount(
    registerId: number,
    monthIndex: number,
    donorIndex: number,
    amount: number,
    isNull: boolean,
  ): Promise<boolean> {
    if (
      registerId < 1 ||
      registerId > REGISTER_COUNT ||
      monthIndex < 0 ||
      monthIndex >= MONTHS.length ||
      donorIndex < 0 ||
      donorIndex >= DONOR_COUNT
    ) {
      throw new Error('Invalid register, month, or donor index.');
    }
    this.db[registerId][monthIndex][donorIndex] = isNull ? null : amount;
    return true;
  }

  async saveMonthSheet(
    registerId: number,
    monthIndex: number,
    amountsJson: string,
  ): Promise<boolean> {
    const parsed = JSON.parse(amountsJson);
    this.db[registerId][monthIndex] = normalizeSheet(parsed);
    return true;
  }

  async copyForwardMonth(
    registerId: number,
    fromMonthIndex: number,
  ): Promise<(number | null)[]> {
    if (fromMonthIndex < 0 || fromMonthIndex >= MONTHS.length - 1) {
      throw new Error('Cannot copy forward from December.');
    }
    const source = [...this.db[registerId][fromMonthIndex]];
    this.db[registerId][fromMonthIndex + 1] = source;
    return source;
  }

  async clearMonthSheet(registerId: number, monthIndex: number): Promise<boolean> {
    this.db[registerId][monthIndex] = createBlankSheet();
    return true;
  }

  async restoreFullBackup(registersJson: string): Promise<boolean> {
    const parsed = JSON.parse(registersJson) as Record<
      string,
      Record<string, (number | null)[]>
    >;
    const nextDb = createEmptyDatabase();
    for (let r = 1; r <= REGISTER_COUNT; r++) {
      for (let m = 0; m < MONTHS.length; m++) {
        nextDb[r][m] = normalizeSheet(parsed?.[String(r)]?.[String(m)]);
      }
    }
    this.db = nextDb;
    return true;
  }

  async saveFileWithPicker(
    suggestedFileName: string,
    _mimeType: string,
    _content: string,
  ): Promise<{ saved: boolean; cancelled?: boolean; fileName?: string }> {
    return { saved: true, fileName: suggestedFileName };
  }

  async openFileWithPicker(): Promise<{
    cancelled: boolean;
    content?: string;
    fileName?: string;
  }> {
    return { cancelled: true };
  }

  async saveLocalSnapshot(fileName: string, content: string): Promise<boolean> {
    this.snapshots.set(fileName, { content, modifiedAt: Date.now() });
    return true;
  }

  async listLocalSnapshots(): Promise<LocalBackupInfo[]> {
    const items: LocalBackupInfo[] = [];
    this.snapshots.forEach((val, key) => {
      items.push({
        fileName: key,
        sizeBytes: val.content.length,
        modifiedAt: val.modifiedAt,
      });
    });
    return items.sort((a, b) => b.modifiedAt - a.modifiedAt);
  }

  async readLocalSnapshot(fileName: string): Promise<string> {
    const entry = this.snapshots.get(fileName);
    if (!entry) {
      throw new Error('Backup snapshot not found.');
    }
    return entry.content;
  }

  async deleteLocalSnapshot(fileName: string): Promise<boolean> {
    this.snapshots.delete(fileName);
    return true;
  }
}

class StorageServiceClass {
  private adapter: NativeHopeStorage;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor() {
    const nativeMod = NativeModules?.HopeStorageModule as
      | NativeHopeStorage
      | undefined;
    if (Platform.OS === 'android' && nativeMod) {
      this.adapter = nativeMod;
    } else {
      this.adapter = new InMemoryHopeStorage();
    }
  }

  /**
   * Used in tests to inject or reset storage adapters cleanly.
   */
  setAdapterForTesting(customAdapter?: NativeHopeStorage) {
    this.adapter = customAdapter ?? new InMemoryHopeStorage();
    this.writeQueue = Promise.resolve();
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  async flushPendingWrites(): Promise<void> {
    await this.writeQueue;
  }

  async loadAllData(): Promise<AllRegistersData> {
    await this.flushPendingWrites();
    const raw = await this.adapter.getAllData();
    const db = createEmptyDatabase();

    for (let r = 1; r <= REGISTER_COUNT; r++) {
      const regRaw = raw?.[String(r)];
      if (!regRaw) continue;
      for (let m = 0; m < MONTHS.length; m++) {
        db[r][m] = normalizeSheet(regRaw[String(m)]);
      }
    }
    return db;
  }

  setDonorAmount(
    registerId: number,
    monthIndex: number,
    donorIndex: number,
    amount: DonorAmount,
  ): Promise<boolean> {
    const isNull = amount === null || amount === undefined;
    const numericVal = isNull ? 0 : amount;
    return this.enqueueWrite(() =>
      this.adapter.setDonorAmount(
        registerId,
        monthIndex,
        donorIndex,
        numericVal,
        isNull,
      ),
    );
  }

  saveMonthSheet(
    registerId: number,
    monthIndex: number,
    sheet: MonthlySheetData,
  ): Promise<boolean> {
    const normalized = normalizeSheet(sheet);
    return this.enqueueWrite(() =>
      this.adapter.saveMonthSheet(
        registerId,
        monthIndex,
        JSON.stringify(normalized),
      ),
    );
  }

  copyForwardMonth(
    registerId: number,
    fromMonthIndex: number,
  ): Promise<MonthlySheetData> {
    if (fromMonthIndex < 0 || fromMonthIndex >= MONTHS.length - 1) {
      return Promise.reject(new Error('Cannot copy forward from December.'));
    }
    return this.enqueueWrite(async () => {
      const copied = await this.adapter.copyForwardMonth(
        registerId,
        fromMonthIndex,
      );
      return normalizeSheet(copied);
    });
  }

  clearMonthSheet(registerId: number, monthIndex: number): Promise<boolean> {
    return this.enqueueWrite(() =>
      this.adapter.clearMonthSheet(registerId, monthIndex),
    );
  }

  restoreFullDatabase(registers: AllRegistersData): Promise<boolean> {
    const payload = buildBackupPayload(registers);
    return this.enqueueWrite(() =>
      this.adapter.restoreFullBackup(JSON.stringify(payload.registers)),
    );
  }

  async exportFileToDevice(
    suggestedFileName: string,
    mimeType: string,
    content: string,
  ): Promise<{ saved: boolean; cancelled?: boolean; fileName?: string }> {
    await this.flushPendingWrites();
    return this.adapter.saveFileWithPicker(suggestedFileName, mimeType, content);
  }

  async pickBackupFileFromDevice(): Promise<{
    cancelled: boolean;
    content?: string;
    fileName?: string;
  }> {
    return this.adapter.openFileWithPicker();
  }

  async saveLocalSnapshot(fileName: string, content: string): Promise<boolean> {
    await this.flushPendingWrites();
    return this.adapter.saveLocalSnapshot(fileName, content);
  }

  listLocalSnapshots(): Promise<LocalBackupInfo[]> {
    return this.adapter.listLocalSnapshots();
  }

  readLocalSnapshot(fileName: string): Promise<string> {
    return this.adapter.readLocalSnapshot(fileName);
  }

  deleteLocalSnapshot(fileName: string): Promise<boolean> {
    return this.adapter.deleteLocalSnapshot(fileName);
  }
}

export const StorageService = new StorageServiceClass();

