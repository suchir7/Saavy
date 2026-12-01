import React, { useRef, useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Animated, Dimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from '../../utils/haptics';
import { Colors, Typography, Shadows, Radius } from '../../constants/theme';
import Svg, { Path, Rect, Circle } from 'react-native-svg';

interface NavItem {
  key: string;
  label: string;
  icon: (active: boolean) => React.ReactNode;
}

interface PillNavProps {
  activeTab: string;
  onTabPress: (key: string) => void;
}

const HomeIcon = ({ active }: { active: boolean }) => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Path d="M2.5 8L9 2.5 15.5 8v7a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V8z"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.8 : 1.4}
      fill="none"
    />
    <Rect x="6.5" y="11" width="5" height="5" rx="1"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.6 : 1.3}
    />
  </Svg>
);

const PantryIcon = ({ active }: { active: boolean }) => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Rect x="2" y="2.5" width="14" height="13" rx="2.5"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.8 : 1.4}
    />
    <Path d="M5 7.5h8M5 11h5"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.6 : 1.4}
      strokeLinecap="round"
    />
  </Svg>
);

const OffersIcon = ({ active }: { active: boolean }) => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Path d="M1.5 5h15M3.5 9h11M6.5 13h5"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.8 : 1.4}
      strokeLinecap="round"
    />
  </Svg>
);

const ProfileIcon = ({ active }: { active: boolean }) => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Circle cx="9" cy="6" r="3"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.8 : 1.4}
    />
    <Path d="M2 15c0-2.5 2.9-4.5 7-4.5S16 12.5 16 15"
      stroke={active ? Colors.ink : 'rgba(0,0,0,0.28)'}
      strokeWidth={active ? 1.8 : 1.4}
      strokeLinecap="round"
    />
  </Svg>
);

const AIIcon = () => (
  <Svg width={20} height={20} viewBox="0 0 20 20" fill="none">
    <Circle cx="10" cy="10" r="5" stroke="rgba(255,255,255,0.5)" strokeWidth={1.4} />
    <Circle cx="10" cy="10" r="2" fill="white" opacity={0.95} />
    <Path d="M10 4V2.5M10 17.5V16M4 10H2.5M17.5 10H16"
      stroke="rgba(255,255,255,0.38)"
      strokeWidth={1.2}
      strokeLinecap="round"
    />
  </Svg>
);

const NAV_ITEMS: NavItem[] = [
  { key: 'Home',    label: 'Home',    icon: (a) => <HomeIcon    active={a} /> },
  { key: 'Pantry',  label: 'Pantry',  icon: (a) => <PantryIcon  active={a} /> },
  { key: 'AI',      label: '',        icon: ()  => <AIIcon /> },
  { key: 'Offers',  label: 'Offers',  icon: (a) => <OffersIcon  active={a} /> },
  { key: 'Profile', label: 'Profile', icon: (a) => <ProfileIcon active={a} /> },
];

export const PillNav: React.FC<PillNavProps> = ({ activeTab, onTabPress }) => {
  const fabScale = useRef(new Animated.Value(1)).current;
  const tabScales = useRef(NAV_ITEMS.map(() => new Animated.Value(1))).current;

  const handlePress = (key: string, index: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.sequence([
      Animated.timing(tabScales[index], { toValue: 0.88, duration: 80, useNativeDriver: true }),
      Animated.spring(tabScales[index], { toValue: 1, friction: 4, tension: 200, useNativeDriver: true }),
    ]).start();
    onTabPress(key);
  };

  const handleFabPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.sequence([
      Animated.timing(fabScale, { toValue: 0.90, duration: 80, useNativeDriver: true }),
      Animated.spring(fabScale, { toValue: 1, friction: 3, tension: 200, useNativeDriver: true }),
    ]).start();
    onTabPress('AI');
  };

  const Container = Platform.OS === 'ios' ? BlurView : View;
  const containerProps = Platform.OS === 'ios'
    ? { intensity: 72, tint: 'light' as const }
    : {};

  return (
    <View style={styles.wrapper}>
      <Container {...containerProps} style={[styles.pill, Platform.OS === 'android' && styles.androidPill]}>
        {NAV_ITEMS.map((item, index) => {
          if (item.key === 'AI') {
            return (
              <Animated.View key="AI" style={[styles.fabColumn, { transform: [{ scale: fabScale }] }]}>
                <TouchableOpacity onPress={handleFabPress} activeOpacity={0.9} style={styles.fabWrap}>
                  <LinearGradient
                    colors={['#FF7A45', '#E8461A']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.fab}
                  >
                    <AIIcon />
                  </LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            );
          }
          const active = activeTab === item.key;
          return (
            <Animated.View key={item.key} style={[styles.navColumn, { transform: [{ scale: tabScales[index] }] }]}>
              <TouchableOpacity
                onPress={() => handlePress(item.key, index)}
                style={styles.navItem}
                activeOpacity={0.7}
              >
                {item.icon(active)}
                {item.label ? (
                  <Text style={[
                    styles.navLabel,
                    active ? styles.navLabelActive : styles.navLabelInactive,
                  ]}>
                    {item.label}
                  </Text>
                ) : null}
              </TouchableOpacity>
            </Animated.View>
          );
        })}
      </Container>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingBottom: Platform.OS === 'ios' ? 6 : 12,
    paddingTop: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderRadius: Radius.full,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.72)',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 24,
      },
      android: {
        backgroundColor: 'rgba(255,255,255,0.28)',
        elevation: 8,
      },
    }),
  },
  androidPill: { backgroundColor: 'rgba(255,255,255,0.78)' },
  navColumn: { flex: 1, alignItems: 'center' },
  fabColumn: { width: 48, alignItems: 'center' },
  navItem: {
    width: '100%',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    minWidth: 34,
  },
  navLabel: {
    fontFamily: Typography.semiBold,
    fontSize: 9.5,
    letterSpacing: 0.3,
  },
  navLabelActive: {
    color: Colors.ink,
  },
  navLabelInactive: {
    color: 'rgba(0,0,0,0.28)',
  },
  fabWrap: {
    marginTop: -6,
  },
  fab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#E8461A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.52,
        shadowRadius: 12,
      },
      android: { elevation: 6 },
    }),
  },
});
