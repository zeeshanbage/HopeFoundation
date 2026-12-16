import { NativeModules, Platform } from 'react-native';
import { getSupabaseClient } from '../config/supabase';
import {
  DonorEntry,
  HopeDatabaseState,
  LocalBackupInfo,
  MONTHS,
  RegisterRecord,
} from '../types/donation';
import {
  createDefaultDatabase,
  createDefaultRegisters,
  createEmptyRow,
  ensureTrailingEmptyRow,
  isEntryBlank,
  normalizeAmounts,
} from '../utils/donationUtils';

export interface NativeLoadedPayload {
  registers: RegisterRecord[];
  entries: DonorEntry[];
  deletedRegisters: string[];
  deletedEntries: string[];
}

export interface NativeHopeStorage {
  loadDatabase(): Promise<NativeLoadedPayload>;
  upsertRegister(
    id: number,
    name: string,
    sortOrder: number,
    updatedAt: number,
    dirty: boolean,
  ): Promise<boolean>;
  deleteRegister(id: number, queueSync: boolean): Promise<boolean>;
  upsertEntry(
    id: string,
    registerId: number,
    rowOrder: number,
    donorName: string,
    amountsJson: string,
    updatedAt: number,
    dirty: boolean,
  ): Promise<boolean>;
  deleteEntry(id: string, queueSync: boolean): Promise<boolean>;
  saveRegisterEntries(
    registerId: number,
    entriesJson: string,
    dirty: boolean,
  ): Promise<boolean>;
  replaceFullDatabase(
    registersJson: string,
    entriesJson: string,
    dirty: boolean,
  ): Promise<boolean>;
  markSynced(): Promise<boolean>;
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

class InMemoryHopeStorage implements NativeHopeStorage {
  private registers: RegisterRecord[] = createDefaultRegisters().map(r => ({
    ...r,
    dirty: false,
  }));
  private entries: DonorEntry[] = [];
  private deletedRegisters: Set<string> = new Set();
  private deletedEntries: Set<string> = new Set();
  private snapshots: Map<string, { content: string; modifiedAt: number }> =
    new Map();

  async loadDatabase(): Promise<NativeLoadedPayload> {
    return {
      registers: this.registers.map(r => ({ ...r })),
      entries: this.entries.map(e => ({
        ...e,
        amounts: [...e.amounts],
      })),
      deletedRegisters: Array.from(this.deletedRegisters),
      deletedEntries: Array.from(this.deletedEntries),
    };
  }

  async upsertRegister(
    id: number,
    name: string,
    sortOrder: number,
    updatedAt: number,
    dirty: boolean,
  ): Promise<boolean> {
    const idx = this.registers.findIndex(r => r.id === id);
    const next: RegisterRecord = {
      id,
      name: name.trim(),
      sortOrder,
      updatedAt,
      dirty,
    };
    if (idx >= 0) {
      this.registers[idx] = next;
    } else {
      this.registers.push(next);
    }
    this.registers.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    return true;
  }

  async deleteRegister(id: number, queueSync: boolean): Promise<boolean> {
    this.registers = this.registers.filter(r => r.id !== id);
    this.entries = this.entries.filter(e => e.registerId !== id);
    if (queueSync) {
      this.deletedRegisters.add(String(id));
    }
    return true;
  }

  async upsertEntry(
    id: string,
    registerId: number,
    rowOrder: number,
    donorName: string,
    amountsJson: string,
    updatedAt: number,
    dirty: boolean,
  ): Promise<boolean> {
    const amounts = normalizeAmounts(JSON.parse(amountsJson));
    const idx = this.entries.findIndex(e => e.id === id);
    const next: DonorEntry = {
      id,
      registerId,
      rowOrder,
      donorName,
      amounts,
      updatedAt,
      dirty,
    };
    if (idx >= 0) {
      this.entries[idx] = next;
    } else {
      this.entries.push(next);
    }
    return true;
  }

  async deleteEntry(id: string, queueSync: boolean): Promise<boolean> {
    this.entries = this.entries.filter(e => e.id !== id);
    if (queueSync) {
      this.deletedEntries.add(id);
    }
    return true;
  }

  async saveRegisterEntries(
    registerId: number,
    entriesJson: string,
    dirty: boolean,
  ): Promise<boolean> {
    const incoming = (JSON.parse(entriesJson) as DonorEntry[]).map(e => ({
      ...e,
      registerId,
      amounts: normalizeAmounts(e.amounts),
      dirty,
    }));
    const nextIds = new Set(incoming.map(e => e.id));
    for (const prev of this.entries) {
      if (prev.registerId === registerId && !nextIds.has(prev.id) && dirty) {
        this.deletedEntries.add(prev.id);
      }
    }
    this.entries = [
      ...this.entries.filter(e => e.registerId !== registerId),
      ...incoming,
    ];
    return true;
  }

  async replaceFullDatabase(
    registersJson: string,
    entriesJson: string,
    dirty: boolean,
  ): Promise<boolean> {
    this.registers = (JSON.parse(registersJson) as RegisterRecord[]).map(r => ({
      ...r,
      dirty,
    }));
    this.entries = (JSON.parse(entriesJson) as DonorEntry[]).map(e => ({
      ...e,
      amounts: normalizeAmounts(e.amounts),
      dirty,
    }));
    this.deletedRegisters.clear();
    this.deletedEntries.clear();
    return true;
  }

  async markSynced(): Promise<boolean> {
    this.registers = this.registers.map(r => ({ ...r, dirty: false }));
    this.entries = this.entries.map(e => ({ ...e, dirty: false }));
    this.deletedRegisters.clear();
    this.deletedEntries.clear();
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

export interface CloudSyncResult {
  synced: boolean;
  database?: HopeDatabaseState;
  error?: string;
}

class StorageServiceClass {
  private adapter: NativeHopeStorage;
  private writeQueue: Promise<unknown> = Promise.resolve();
  private syncInFlight: Promise<CloudSyncResult> | null = null;
  private syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private localMutationSeq = 0;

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

  setAdapterForTesting(customAdapter?: NativeHopeStorage) {
    this.adapter = customAdapter ?? new InMemoryHopeStorage();
    this.writeQueue = Promise.resolve();
    this.syncInFlight = null;
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    this.localMutationSeq = 0;
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.catch(() => undefined);
    return next;
  }

  async flushPendingWrites(): Promise<void> {
    await this.writeQueue;
  }

  private hydrateState(payload: NativeLoadedPayload): HopeDatabaseState {
    const registers =
      payload.registers.length > 0
        ? [...payload.registers].sort(
            (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
          )
        : createDefaultRegisters();

    const entriesByRegister: Record<number, DonorEntry[]> = {};
    for (const reg of registers) {
      entriesByRegister[reg.id] = [];
    }

    for (const rawEntry of payload.entries) {
      if (!entriesByRegister[rawEntry.registerId]) continue;
      const entry: DonorEntry = {
        ...rawEntry,
        amounts: normalizeAmounts(rawEntry.amounts),
      };
      entriesByRegister[rawEntry.registerId].push(entry);
    }

    for (const reg of registers) {
      entriesByRegister[reg.id].sort((a, b) => a.rowOrder - b.rowOrder);
      entriesByRegister[reg.id] = ensureTrailingEmptyRow(
        entriesByRegister[reg.id],
        reg.id,
      );
    }

    return { registers, entriesByRegister };
  }

  async loadLocalDatabase(): Promise<HopeDatabaseState> {
    await this.flushPendingWrites();
    const payload = await this.adapter.loadDatabase();
    return this.hydrateState(payload);
  }

  saveRegister(register: RegisterRecord): Promise<boolean> {
    this.localMutationSeq++;
    const now = register.updatedAt || Date.now();
    return this.enqueueWrite(async () => {
      await this.adapter.upsertRegister(
        register.id,
        register.name.trim(),
        register.sortOrder,
        now,
        true,
      );
      this.triggerBackgroundSync();
      return true;
    });
  }

  deleteRegister(registerId: number): Promise<boolean> {
    this.localMutationSeq++;
    return this.enqueueWrite(async () => {
      await this.adapter.deleteRegister(registerId, true);
      this.triggerBackgroundSync();
      return true;
    });
  }

  saveEntry(entry: DonorEntry, keepIfBlank: boolean = false): Promise<boolean> {
    this.localMutationSeq++;
    const now = entry.updatedAt || Date.now();
    return this.enqueueWrite(async () => {
      if (!keepIfBlank && isEntryBlank(entry)) {
        await this.adapter.deleteEntry(entry.id, true);
      } else {
        await this.adapter.upsertEntry(
          entry.id,
          entry.registerId,
          entry.rowOrder,
          entry.donorName,
          JSON.stringify(normalizeAmounts(entry.amounts)),
          now,
          true,
        );
      }
      this.triggerBackgroundSync();
      return true;
    });
  }

  deleteEntry(entryId: string): Promise<boolean> {
    this.localMutationSeq++;
    return this.enqueueWrite(async () => {
      await this.adapter.deleteEntry(entryId, true);
      this.triggerBackgroundSync();
      return true;
    });
  }

  saveRegisterEntries(
    registerId: number,
    entries: DonorEntry[],
  ): Promise<boolean> {
    this.localMutationSeq++;
    // Keep all rows except the single trailing blank row at the very end
    const normalized = ensureTrailingEmptyRow(entries, registerId);
    const persistable = normalized
      .slice(0, Math.max(0, normalized.length - 1))
      .map((e, idx) => ({
        ...e,
        registerId,
        rowOrder: idx,
        amounts: normalizeAmounts(e.amounts),
        updatedAt: e.updatedAt || Date.now(),
      }));

    return this.enqueueWrite(async () => {
      await this.adapter.saveRegisterEntries(
        registerId,
        JSON.stringify(persistable),
        true,
      );
      this.triggerBackgroundSync();
      return true;
    });
  }

  async copyForwardMonth(
    registerId: number,
    fromMonthIndex: number,
    currentEntries: DonorEntry[],
  ): Promise<DonorEntry[]> {
    if (fromMonthIndex < 0 || fromMonthIndex >= MONTHS.length - 1) {
      throw new Error('Copy Forward is not allowed from December.');
    }
    const targetMonth = fromMonthIndex + 1;
    const now = Date.now();

    const updated = currentEntries.map((entry, idx) => {
      const isTrailing = idx === currentEntries.length - 1 && isEntryBlank(entry);
      if (isTrailing) {
        return entry;
      }
      const nextAmounts = [...entry.amounts];
      nextAmounts[targetMonth] = entry.amounts[fromMonthIndex] ?? null;
      return {
        ...entry,
        amounts: nextAmounts,
        updatedAt: now,
      };
    });

    const normalized = ensureTrailingEmptyRow(updated, registerId);
    await this.saveRegisterEntries(registerId, normalized);
    return normalized;
  }

  async clearMonthEntries(
    registerId: number,
    monthIndex: number,
    currentEntries: DonorEntry[],
  ): Promise<DonorEntry[]> {
    const now = Date.now();
    const updated = currentEntries.map((entry, idx) => {
      const isTrailing = idx === currentEntries.length - 1 && isEntryBlank(entry);
      if (isTrailing) {
        return entry;
      }
      const nextAmounts = [...entry.amounts];
      nextAmounts[monthIndex] = null;
      return {
        ...entry,
        amounts: nextAmounts,
        updatedAt: now,
      };
    });

    const normalized = ensureTrailingEmptyRow(updated, registerId);
    await this.saveRegisterEntries(registerId, normalized);
    return normalized;
  }

  restoreFullDatabase(database: HopeDatabaseState): Promise<boolean> {
    this.localMutationSeq++;
    const now = Date.now();
    const regsPayload = database.registers.map((r, idx) => ({
      id: r.id,
      name: r.name.trim(),
      sortOrder: r.sortOrder ?? idx + 1,
      updatedAt: r.updatedAt || now,
    }));

    const entriesPayload: DonorEntry[] = [];
    for (const reg of regsPayload) {
      const list = (database.entriesByRegister[reg.id] || []).filter(
        e => !isEntryBlank(e),
      );
      list.forEach((e, idx) => {
        entriesPayload.push({
          id: e.id,
          registerId: reg.id,
          rowOrder: idx,
          donorName: e.donorName,
          amounts: normalizeAmounts(e.amounts),
          updatedAt: e.updatedAt || now,
        });
      });
    }

    return this.enqueueWrite(async () => {
      await this.adapter.replaceFullDatabase(
        JSON.stringify(regsPayload),
        JSON.stringify(entriesPayload),
        true,
      );
      this.triggerBackgroundSync();
      return true;
    });
  }

  private triggerBackgroundSync() {
    if (!getSupabaseClient()) return;
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
    }
    this.syncDebounceTimer = setTimeout(() => {
      this.syncDebounceTimer = null;
      this.syncWithSupabase().catch(() => undefined);
    }, 1200);
  }

  async syncWithSupabase(): Promise<CloudSyncResult> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { synced: false, error: 'Supabase not configured.' };
    }

    if (this.syncInFlight) {
      return this.syncInFlight;
    }

    const run = (async (): Promise<CloudSyncResult> => {
      try {
        await this.flushPendingWrites();
        const seqAtStart = this.localMutationSeq;
        const local = await this.adapter.loadDatabase();

        // 1. Push queued deletions
        if (local.deletedEntries.length > 0) {
          const { error } = await supabase
            .from('hf_entries')
            .delete()
            .in('id', local.deletedEntries);
          if (error) throw new Error(error.message);
        }

        if (local.deletedRegisters.length > 0) {
          const regIds = local.deletedRegisters
            .map(id => Number(id))
            .filter(n => Number.isInteger(n));
          if (regIds.length > 0) {
            const { error } = await supabase
              .from('hf_registers')
              .delete()
              .in('id', regIds);
            if (error) throw new Error(error.message);
          }
        }

        // 2. Push dirty registers
        const dirtyRegs = local.registers.filter(r => r.dirty);
        if (dirtyRegs.length > 0) {
          const { error } = await supabase.from('hf_registers').upsert(
            dirtyRegs.map(r => ({
              id: r.id,
              name: r.name,
              sort_order: r.sortOrder,
              updated_at: new Date(r.updatedAt || Date.now()).toISOString(),
            })),
            { onConflict: 'id' },
          );
          if (error) throw new Error(error.message);
        }

        // 3. Push dirty entries (including renamed rows whose name was temporarily cleared)
        const dirtyEntries = local.entries.filter(e => e.dirty);
        if (dirtyEntries.length > 0) {
          const { error } = await supabase.from('hf_entries').upsert(
            dirtyEntries.map(e => ({
              id: e.id,
              register_id: e.registerId,
              row_order: e.rowOrder,
              donor_name: e.donorName,
              amounts: normalizeAmounts(e.amounts),
              updated_at: new Date(e.updatedAt || Date.now()).toISOString(),
            })),
            { onConflict: 'id' },
          );
          if (error) throw new Error(error.message);
        }

        // If user edited anything while push was in flight, abort overwriting local state & re-sync
        if (this.localMutationSeq !== seqAtStart) {
          this.triggerBackgroundSync();
          return { synced: false };
        }

        await this.adapter.markSynced();

        // 4. Pull authoritative state from Supabase
        const { data: remoteRegs, error: regFetchErr } = await supabase
          .from('hf_registers')
          .select('id, name, sort_order, updated_at')
          .order('sort_order', { ascending: true })
          .order('id', { ascending: true });

        if (regFetchErr) throw new Error(regFetchErr.message);

        if (!remoteRegs || remoteRegs.length === 0) {
          const seedRegs =
            local.registers.length > 0
              ? local.registers
              : createDefaultDatabase().registers;
          const { error: seedErr } = await supabase.from('hf_registers').upsert(
            seedRegs.map(r => ({
              id: r.id,
              name: r.name,
              sort_order: r.sortOrder,
              updated_at: new Date().toISOString(),
            })),
            { onConflict: 'id' },
          );
          if (seedErr) throw new Error(seedErr.message);
          return { synced: true };
        }

        const { data: remoteEntries, error: entryFetchErr } = await supabase
          .from('hf_entries')
          .select('id, register_id, row_order, donor_name, amounts, updated_at')
          .order('register_id', { ascending: true })
          .order('row_order', { ascending: true });

        if (entryFetchErr) throw new Error(entryFetchErr.message);

        // Guard again right before touching local SQLite or React state
        if (this.localMutationSeq !== seqAtStart) {
          this.triggerBackgroundSync();
          return { synced: false };
        }

        const mappedRegs: RegisterRecord[] = remoteRegs.map(r => ({
          id: Number(r.id),
          name: String(r.name),
          sortOrder: Number(r.sort_order ?? r.id),
          updatedAt: r.updated_at ? Date.parse(r.updated_at) : Date.now(),
        }));

        const mappedEntries: DonorEntry[] = (remoteEntries || []).map(e => ({
          id: String(e.id),
          registerId: Number(e.register_id),
          rowOrder: Number(e.row_order ?? 0),
          donorName: String(e.donor_name ?? ''),
          amounts: normalizeAmounts(e.amounts),
          updatedAt: e.updated_at ? Date.parse(e.updated_at) : Date.now(),
        }));

        await this.enqueueWrite(() =>
          this.adapter.replaceFullDatabase(
            JSON.stringify(mappedRegs),
            JSON.stringify(mappedEntries),
            false,
          ),
        );

        const hydrated = this.hydrateState({
          registers: mappedRegs,
          entries: mappedEntries,
          deletedRegisters: [],
          deletedEntries: [],
        });

        return { synced: true, database: hydrated };
      } catch (err) {
        return {
          synced: false,
          error:
            err instanceof Error ? err.message : 'Unable to reach Supabase DB.',
        };
      } finally {
        this.syncInFlight = null;
      }
    })();

    this.syncInFlight = run;
    return run;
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
export { createEmptyRow };
