import React, { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SplashScreen } from './src/components/SplashScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { MonthlyRegisterScreen } from './src/screens/MonthlyRegisterScreen';
import { StorageService } from './src/services/StorageService';
import { HopeColors } from './src/theme/theme';
import { AllRegistersData, MonthlySheetData } from './src/types/donation';
import { createEmptyDatabase } from './src/utils/donationUtils';

const SPLASH_MIN_DURATION_MS = 900;

interface AppProps {
  skipSplashDelayForTest?: boolean;
}

export default function App({ skipSplashDelayForTest = false }: AppProps) {
  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [allData, setAllData] = useState<AllRegistersData>(() =>
    createEmptyDatabase(),
  );
  const [selectedRegisterId, setSelectedRegisterId] = useState<number | null>(
    null,
  );

  const initializeApp = useCallback(async () => {
    setInitError(null);
    const startTime = Date.now();
    try {
      const loaded = await StorageService.loadAllData();
      if (!skipSplashDelayForTest) {
        const elapsed = Date.now() - startTime;
        const remaining = SPLASH_MIN_DURATION_MS - elapsed;
        if (remaining > 0) {
          await new Promise<void>(resolve => setTimeout(resolve, remaining));
        }
      }
      setAllData(loaded);
      setIsReady(true);
    } catch (err) {
      setInitError(
        err instanceof Error
          ? err.message
          : 'Failed to load local donation database.',
      );
      setIsReady(true);
    }
  }, [skipSplashDelayForTest]);

  useEffect(() => {
    initializeApp();
  }, [initializeApp]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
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
  }, [selectedRegisterId]);

  const handleUpdateSheet = useCallback(
    (registerId: number, monthIndex: number, nextSheet: MonthlySheetData) => {
      setAllData(prev => ({
        ...prev,
        [registerId]: {
          ...prev[registerId],
          [monthIndex]: nextSheet,
        },
      }));
    },
    [],
  );

  const handleDataRestored = useCallback((restoredData: AllRegistersData) => {
    setAllData(restoredData);
  }, []);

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
            <Text style={styles.errorText}>
              Database recovery warning: {initError}
            </Text>
            <TouchableOpacity onPress={initializeApp}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {selectedRegisterId === null ? (
          <DashboardScreen
            allData={allData}
            onSelectRegister={setSelectedRegisterId}
            onDataRestored={handleDataRestored}
          />
        ) : (
          <MonthlyRegisterScreen
            registerId={selectedRegisterId}
            registerSheets={allData[selectedRegisterId] || {}}
            onUpdateSheet={handleUpdateSheet}
            onBackToDashboard={() => setSelectedRegisterId(null)}
          />
        )}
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

