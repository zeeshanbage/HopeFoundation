import 'react-native-url-polyfill/auto';
import React, { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  Linking,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SplashScreen } from './src/components/SplashScreen';
import { UpdateModal } from './src/components/UpdateModal';
import { DashboardScreen, SyncStatus } from './src/screens/DashboardScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MonthlyRegisterScreen } from './src/screens/MonthlyRegisterScreen';
import { SetPasswordScreen } from './src/screens/SetPasswordScreen';
import { AuthService, AuthSession } from './src/services/AuthService';
import { createEmptyRow, StorageService } from './src/services/StorageService';
import {
  checkForAppUpdate,
  ReleaseUpdateInfo,
} from './src/services/UpdateService';
import { HopeColors } from './src/theme/theme';
import {
  DonorEntry,
  HopeDatabaseState,
  RegisterRecord,
} from './src/types/donation';
import {
  createDefaultDatabase,
  getNextRegisterId,
} from './src/utils/donationUtils';

const SPLASH_MIN_DURATION_MS = 900;

interface AppProps {
  skipSplashDelayForTest?: boolean;
}

export default function App({ skipSplashDelayForTest = false }: AppProps) {
  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authScreen, setAuthScreen] = useState<'none' | 'setPassword'>('none');
  const [canCancelSetPassword, setCanCancelSetPassword] = useState(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [database, setDatabase] = useState<HopeDatabaseState>(() =>
    createDefaultDatabase(),
  );
  const [selectedRegisterId, setSelectedRegisterId] = useState<number | null>(
    null,
  );

  const [availableUpdate, setAvailableUpdate] =
    useState<ReleaseUpdateInfo | null>(null);
  const [updateModalVisible, setUpdateModalVisible] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckFeedback, setUpdateCheckFeedback] = useState<string | null>(
    null,
  );

  const runCloudSync = useCallback(async () => {
    setSyncStatus('syncing');
    const res = await StorageService.syncWithSupabase();
    if (res.synced) {
      if (res.database) {
        setDatabase(res.database);
      }
      setSyncStatus('synced');
    } else {
      setSyncStatus('offline');
    }
  }, []);

  const loadUserDatabase = useCallback(
    async (userSession: AuthSession, syncNow: boolean) => {
      StorageService.setCurrentUser(userSession.userId);
      const loaded = await StorageService.loadLocalDatabase(userSession.userId);
      setDatabase(loaded);
      setSelectedRegisterId(null);
      if (syncNow) {
        runCloudSync();
      }
    },
    [runCloudSync],
  );

  const runUpdateCheck = useCallback(async (manual: boolean) => {
    if (manual) {
      setCheckingUpdate(true);
      setUpdateCheckFeedback(null);
    }
    try {
      const info = await checkForAppUpdate();
      setAvailableUpdate(info);
      if (info.hasUpdate) {
        setUpdateModalVisible(true);
      } else if (manual) {
        setUpdateCheckFeedback(
          `You are on the latest version (v${info.currentVersion}).`,
        );
      }
    } catch (err) {
      if (manual) {
        setUpdateCheckFeedback(
          err instanceof Error ? err.message : 'Unable to check for updates.',
        );
      }
    } finally {
      if (manual) {
        setCheckingUpdate(false);
      }
    }
  }, []);

  const handleIncomingDeepLink = useCallback(
    async (url: string | null) => {
      if (!url) return false;
      try {
        const res = await AuthService.handleAuthCallbackUrl(url);
        if (res && res.session) {
          setSession(res.session);
          await loadUserDatabase(res.session, !skipSplashDelayForTest);
          if (res.shouldSetPassword) {
            setCanCancelSetPassword(false);
            setAuthScreen('setPassword');
          }
          return true;
        }
      } catch (err) {
        setInitError(
          err instanceof Error
            ? err.message
            : 'Unable to open invite or reset link.',
        );
      }
      return false;
    },
    [loadUserDatabase, skipSplashDelayForTest],
  );

  const initializeApp = useCallback(async () => {
    setInitError(null);
    const startTime = Date.now();
    try {
      // Check if launched via Supabase invite / recovery deep link
      let openedViaLink = false;
      if (!skipSplashDelayForTest && Linking?.getInitialURL) {
        const initialUrl = await Linking.getInitialURL().catch(() => null);
        openedViaLink = await handleIncomingDeepLink(initialUrl);
      }

      if (!openedViaLink) {
        const savedSession = await AuthService.loadSavedSession();
        setSession(savedSession);
        if (savedSession) {
          await loadUserDatabase(savedSession, !skipSplashDelayForTest);
        }
      }

      if (!skipSplashDelayForTest) {
        const elapsed = Date.now() - startTime;
        const remaining = SPLASH_MIN_DURATION_MS - elapsed;
        if (remaining > 0) {
          await new Promise<void>(resolve => setTimeout(resolve, remaining));
        }
      }

      setIsReady(true);

      if (!skipSplashDelayForTest) {
        runUpdateCheck(false);
      }
    } catch (err) {
      setInitError(
        err instanceof Error
          ? err.message
          : 'Failed to initialize application.',
      );
      setIsReady(true);
    }
  }, [
    skipSplashDelayForTest,
    handleIncomingDeepLink,
    loadUserDatabase,
    runUpdateCheck,
  ]);

  useEffect(() => {
    initializeApp();
  }, [initializeApp]);

  useEffect(() => {
    if (skipSplashDelayForTest || !Linking?.addEventListener) return;
    const sub = Linking.addEventListener('url', event => {
      handleIncomingDeepLink(event.url);
    });
    return () => sub.remove();
  }, [skipSplashDelayForTest, handleIncomingDeepLink]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (authScreen === 'setPassword' && canCancelSetPassword) {
          setAuthScreen('none');
          return true;
        }
        if (selectedRegisterId !== null) {
          StorageService.flushPendingWrites().finally(() => {
            setSelectedRegisterId(null);
          });
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [selectedRegisterId, authScreen, canCancelSetPassword]);

  const handleSignedIn = useCallback(
    async (newSession: AuthSession) => {
      setSession(newSession);
      setAuthScreen('none');
      await loadUserDatabase(newSession, !skipSplashDelayForTest);
    },
    [loadUserDatabase, skipSplashDelayForTest],
  );

  const handleLinkToSetPassword = useCallback(
    async (newSession: AuthSession) => {
      setSession(newSession);
      await loadUserDatabase(newSession, !skipSplashDelayForTest);
      setCanCancelSetPassword(false);
      setAuthScreen('setPassword');
    },
    [loadUserDatabase, skipSplashDelayForTest],
  );

  const handleSignOut = useCallback(async () => {
    await StorageService.flushPendingWrites();
    await AuthService.signOut();
    setSession(null);
    setAuthScreen('none');
    setSelectedRegisterId(null);
    setDatabase(createDefaultDatabase());
    setSyncStatus('idle');
  }, []);

  const handleAddRegister = useCallback((name: string) => {
    const now = Date.now();
    setDatabase(prev => {
      const nextId = getNextRegisterId(prev.registers);
      const nextReg: RegisterRecord = {
        id: nextId,
        name: name.trim(),
        sortOrder: prev.registers.length + 1,
        updatedAt: now,
      };
      StorageService.saveRegister(nextReg).catch(() => undefined);
      return {
        registers: [...prev.registers, nextReg],
        entriesByRegister: {
          ...prev.entriesByRegister,
          [nextId]: [createEmptyRow(nextId, 0)],
        },
      };
    });
  }, []);

  const handleRenameRegister = useCallback(
    (registerId: number, newName: string) => {
      const now = Date.now();
      setDatabase(prev => {
        const updatedRegs = prev.registers.map(reg => {
          if (reg.id !== registerId) return reg;
          const nextReg = { ...reg, name: newName.trim(), updatedAt: now };
          StorageService.saveRegister(nextReg).catch(() => undefined);
          return nextReg;
        });
        return { ...prev, registers: updatedRegs };
      });
    },
    [],
  );

  const handleDeleteRegister = useCallback(
    (registerId: number) => {
      StorageService.deleteRegister(registerId).catch(() => undefined);
      setDatabase(prev => {
        const remainingRegs = prev.registers.filter(r => r.id !== registerId);
        const nextEntries = { ...prev.entriesByRegister };
        delete nextEntries[registerId];
        return { registers: remainingRegs, entriesByRegister: nextEntries };
      });
      if (selectedRegisterId === registerId) {
        setSelectedRegisterId(null);
      }
    },
    [selectedRegisterId],
  );

  const handleUpdateEntries = useCallback(
    (registerId: number, nextEntries: DonorEntry[]) => {
      setDatabase(prev => ({
        ...prev,
        entriesByRegister: {
          ...prev.entriesByRegister,
          [registerId]: nextEntries,
        },
      }));
    },
    [],
  );

  const handleDataRestored = useCallback((restoredDb: HopeDatabaseState) => {
    setDatabase(restoredDb);
  }, []);

  const selectedRegister =
    selectedRegisterId !== null
      ? database.registers.find(r => r.id === selectedRegisterId) ?? null
      : null;

  if (!isReady) {
    return (
      <SafeAreaProvider>
        <StatusBar
          barStyle="dark-content"
          backgroundColor={HopeColors.background}
        />
        <SafeAreaView style={styles.safeArea}>
          <SplashScreen />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor={HopeColors.surface} />
      <SafeAreaView style={styles.safeArea}>
        {initError && (
          <View style={styles.errorBar}>
            <Text style={styles.errorText}>{initError}</Text>
            <TouchableOpacity onPress={() => setInitError(null)}>
              <Text style={styles.retryText}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        )}

        {!session ? (
          <LoginScreen
            onSignedIn={handleSignedIn}
            onLinkAcceptedToSetPassword={handleLinkToSetPassword}
          />
        ) : authScreen === 'setPassword' ? (
          <SetPasswordScreen
            userEmail={session.email}
            canCancel={canCancelSetPassword}
            onSuccess={() => setAuthScreen('none')}
            onCancel={() => setAuthScreen('none')}
          />
        ) : selectedRegister === null ? (
          <DashboardScreen
            database={database}
            userEmail={session.email}
            syncStatus={syncStatus}
            availableUpdate={availableUpdate}
            updateCheckFeedback={updateCheckFeedback}
            checkingUpdate={checkingUpdate}
            onManualSync={runCloudSync}
            onCheckForUpdate={() => runUpdateCheck(true)}
            onOpenUpdateModal={() => setUpdateModalVisible(true)}
            onOpenResetPassword={() => {
              setCanCancelSetPassword(true);
              setAuthScreen('setPassword');
            }}
            onSignOut={handleSignOut}
            onSelectRegister={setSelectedRegisterId}
            onAddRegister={handleAddRegister}
            onRenameRegister={handleRenameRegister}
            onDeleteRegister={handleDeleteRegister}
            onDataRestored={handleDataRestored}
          />
        ) : (
          <MonthlyRegisterScreen
            register={selectedRegister}
            allRegisters={database.registers}
            entries={database.entriesByRegister[selectedRegister.id] || []}
            onSwitchRegister={setSelectedRegisterId}
            onRenameRegister={handleRenameRegister}
            onUpdateEntries={handleUpdateEntries}
            onBackToDashboard={() => setSelectedRegisterId(null)}
          />
        )}

        <UpdateModal
          visible={updateModalVisible}
          updateInfo={availableUpdate}
          onClose={() => setUpdateModalVisible(false)}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: HopeColors.surface,
  },
  errorBar: {
    backgroundColor: HopeColors.errorSoft,
    borderBottomWidth: 1,
    borderBottomColor: HopeColors.errorBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: HopeColors.error,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '800',
    color: HopeColors.primary,
  },
});
