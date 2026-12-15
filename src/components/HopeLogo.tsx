import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { HopeColors } from '../theme/theme';

interface HopeLogoProps {
  size?: 'small' | 'medium' | 'large';
}

export const HopeLogo: React.FC<HopeLogoProps> = ({ size = 'medium' }) => {
  const boxSize = size === 'large' ? 88 : size === 'medium' ? 46 : 36;
  const iconSize = size === 'large' ? 46 : size === 'medium' ? 24 : 20;
  const radius = size === 'large' ? 22 : size === 'medium' ? 12 : 10;

  return (
    <View
      style={[
        styles.badge,
        {
          width: boxSize,
          height: boxSize,
          borderRadius: radius,
        },
      ]}
      accessibilityLabel="HOPE FOUNDATION Logo">
      <Icon name="hand-heart" size={iconSize} color={HopeColors.white} />
      <View
        style={[
          styles.greenDot,
          size === 'large' && styles.greenDotLarge,
        ]}>
        <Text style={[styles.dotPlus, size === 'large' && styles.dotPlusLarge]}>
          +
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    backgroundColor: HopeColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: HopeColors.primaryBorder,
    position: 'relative',
  },
  greenDot: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: HopeColors.green,
    borderWidth: 2,
    borderColor: HopeColors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greenDotLarge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    right: -4,
    bottom: -4,
    borderWidth: 3,
  },
  dotPlus: {
    color: HopeColors.white,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  dotPlusLarge: {
    fontSize: 16,
    lineHeight: 18,
  },
});

