import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { HopeColors } from '../theme/theme';
import { HopeLogo } from './HopeLogo';

export const SplashScreen: React.FC = () => {
  return (
    <View style={styles.container} testID="splash-screen">
      <View style={styles.card}>
        <HopeLogo size="large" />
        <Text style={styles.title}>HOPE FOUNDATION</Text>
        <Text style={styles.subtitle}>Offline Donation Register</Text>
        <View style={styles.divider} />
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={HopeColors.green} />
          <Text style={styles.loadingText}>Loading local donation records...</Text>
        </View>
      </View>
      <Text style={styles.footerText}>10 Registers • 12 Monthly Sheets • 100% Offline</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: HopeColors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: HopeColors.surface,
    borderRadius: 20,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: HopeColors.border,
    elevation: 3,
  },
  title: {
    marginTop: 20,
    fontSize: 22,
    fontWeight: '800',
    color: HopeColors.primary,
    letterSpacing: 1,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: '600',
    color: HopeColors.green,
    textAlign: 'center',
  },
  divider: {
    width: 56,
    height: 3,
    borderRadius: 2,
    backgroundColor: HopeColors.primarySoft,
    marginVertical: 20,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: HopeColors.textSecondary,
    fontWeight: '500',
  },
  footerText: {
    position: 'absolute',
    bottom: 32,
    fontSize: 12,
    color: HopeColors.textMuted,
    fontWeight: '600',
  },
});

