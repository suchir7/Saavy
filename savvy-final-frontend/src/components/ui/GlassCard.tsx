import React from 'react';
import {
  View, StyleSheet, ViewStyle, StyleProp, Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Colors, Radius, Shadows } from '../../constants/theme';

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  dark?: boolean;
  noPadding?: boolean;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  style,
  intensity = 60,
  dark = false,
  noPadding = false,
}) => {
  const bg = dark ? Colors.glassDark : Colors.glassOverlay;
  const border = dark
    ? 'rgba(255,255,255,0.13)'
    : Colors.borderLight;

  if (Platform.OS === 'ios') {
    return (
      <BlurView
        intensity={intensity}
        tint={dark ? 'dark' : 'light'}
        style={[
          styles.base,
          { borderColor: border },
          !noPadding && styles.padding,
          style,
        ]}
      >
        {children}
      </BlurView>
    );
  }

  // Android fallback — solid semi-transparent
  return (
    <View
      style={[
        styles.base,
        { backgroundColor: bg, borderColor: border },
        !noPadding && styles.padding,
        Shadows.glass,
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.09,
        shadowRadius: 16,
      },
      android: { elevation: 4 },
    }),
  },
  padding: {
    padding: 14,
  },
});
