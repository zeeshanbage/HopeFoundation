import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { HopeColors } from '../theme/theme';

interface HopeLogoProps {
  size?: 'small' | 'medium' | 'large';
}

const LOGO_SOURCE = require('../assets/hope-logo.png');

export const HopeLogo: React.FC<HopeLogoProps> = ({ size = 'medium' }) => {
  const dim = size === 'large' ? 124 : size === 'medium' ? 48 : 36;

  return (
    <View
      style={[
        styles.wrapper,
        {
          width: dim,
          height: dim,
          borderRadius: dim / 2,
        },
      ]}
      accessibilityLabel="HOPE FOUNDATION Logo">
      <Image
        source={LOGO_SOURCE}
        style={{
          width: dim - 4,
          height: dim - 4,
          borderRadius: (dim - 4) / 2,
        }}
        resizeMode="cover"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: HopeColors.white,
    borderWidth: 1.5,
    borderColor: HopeColors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
