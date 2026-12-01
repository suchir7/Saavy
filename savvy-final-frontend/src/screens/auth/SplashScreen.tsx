import React, { useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, Animated, Platform, StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { RootStackParamList } from '../../types';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { DarkButton, GhostButton } from '../../components/ui';

type Props = { navigation: NativeStackNavigationProp<RootStackParamList, 'Splash'> };

interface FeatPill { label: string; dotColor: string; delay: number }

const PILLS: FeatPill[] = [
  { label: 'Order Food', dotColor: Colors.orange, delay: 600 },
  { label: 'Smart Pantry', dotColor: Colors.green, delay: 800 },
  { label: 'Split Bills', dotColor: Colors.purple, delay: 1000 },
];

export default function SplashScreen({ navigation }: Props) {
  // ── Entrance animations ──────────────────────────────────────────
  const logoOpacity  = useRef(new Animated.Value(0)).current;
  const logoTranslY  = useRef(new Animated.Value(-24)).current;
  const wordOpacity  = useRef(new Animated.Value(0)).current;
  const wordScale    = useRef(new Animated.Value(0.88)).current;
  const pillAnims    = useRef(PILLS.map(() => ({
    opacity:   new Animated.Value(0),
    translateX: new Animated.Value(-20),
    translateY: new Animated.Value(10),
  }))).current;
  const cardOpacity  = useRef(new Animated.Value(0)).current;
  const cardTranslY  = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    // Logo in
    Animated.parallel([
      Animated.timing(logoOpacity, { toValue: 1, duration: 500, useNativeDriver: true, delay: 200 }),
      Animated.spring(logoTranslY, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true, delay: 200 } as any),
      Animated.timing(wordOpacity, { toValue: 1, duration: 500, useNativeDriver: true, delay: 350 }),
      Animated.spring(wordScale,   { toValue: 1, friction: 7, tension: 60, useNativeDriver: true, delay: 350 } as any),
    ]).start();

    // Pills staggered
    pillAnims.forEach((anim, i) => {
      Animated.parallel([
        Animated.timing(anim.opacity, { toValue: 1, duration: 450, delay: PILLS[i].delay, useNativeDriver: true }),
        Animated.spring(anim.translateX, { toValue: 0, friction: 8, tension: 80, delay: PILLS[i].delay, useNativeDriver: true } as any),
        Animated.spring(anim.translateY, { toValue: 0, friction: 8, tension: 80, delay: PILLS[i].delay, useNativeDriver: true } as any),
      ]).start();
    });

    // Bottom card
    Animated.parallel([
      Animated.timing(cardOpacity, { toValue: 1, duration: 500, delay: 1200, useNativeDriver: true }),
      Animated.spring(cardTranslY, { toValue: 0, friction: 8, tension: 60, delay: 1200, useNativeDriver: true } as any),
    ]).start();

  }, []);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient colors={['#F8F4EC', '#EAF0E8']} style={StyleSheet.absoluteFill} />

      {/* ── Top section: logo + pills ── */}
      <SafeAreaView style={styles.top} edges={['top']}>
        <View style={styles.brandLockup}>
          <Animated.View style={[styles.iconWrap, { opacity: logoOpacity, transform: [{ translateY: logoTranslY }] }]}>
            <LinearGradient colors={['#FF8754', '#E84F25']} style={styles.iconGradient}>
              <Text style={styles.iconText}>S</Text>
            </LinearGradient>
          </Animated.View>
          <Animated.Text style={[
            styles.wordmark,
            { opacity: wordOpacity, transform: [{ scale: wordScale }] },
          ]}>
            Savvy
          </Animated.Text>
        </View>

        <View style={styles.heroArtwork}>
          <HeroArtwork />
        </View>

        {/* Floating feature pills */}
        <View style={styles.pillContainer}>
          {PILLS.map((pill, i) => {
            const anim = pillAnims[i];
            return (
              <Animated.View
                key={pill.label}
                style={[
                  styles.pillItem,
                  {
                    opacity: anim.opacity,
                    transform: [
                      { translateX: anim.translateX },
                      { translateY: anim.translateY },
                    ],
                  },
                ]}
              >
                {Platform.OS === 'ios' ? (
                  <BlurView intensity={24} tint="dark" style={styles.pillBlur}>
                    <View style={[styles.pillDot, { backgroundColor: pill.dotColor }]} />
                    <Text style={styles.pillText}>{pill.label}</Text>
                  </BlurView>
                ) : (
                  <View style={styles.pillAndroid}>
                    <View style={[styles.pillDot, { backgroundColor: pill.dotColor }]} />
                    <Text style={styles.pillText}>{pill.label}</Text>
                  </View>
                )}
              </Animated.View>
            );
          })}
        </View>
      </SafeAreaView>

      {/* ── Bottom card ── */}
      <Animated.View style={[
        styles.bottomCard,
        { opacity: cardOpacity, transform: [{ translateY: cardTranslY }] },
      ]}>
        {Platform.OS === 'ios' ? (
          <BlurView intensity={55} tint="dark" style={styles.bottomBlur}>
            <BottomContent navigation={navigation} />
          </BlurView>
        ) : (
          <View style={styles.bottomAndroid}>
            <BottomContent navigation={navigation} />
          </View>
        )}
      </Animated.View>
    </View>
  );
}

function HeroArtwork() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 220">
      <Ellipse cx="180" cy="190" rx="88" ry="13" fill="#65745E" opacity="0.12" />
      <Circle cx="180" cy="102" r="87" fill="#FFFFFF" stroke="#E7DED0" strokeWidth="2" />
      <Circle cx="180" cy="102" r="72" fill="#F8F3E9" stroke="#EFE6D9" strokeWidth="1.5" />
      <Ellipse cx="180" cy="104" rx="53" ry="43" fill="#D8854A" />
      <Ellipse cx="180" cy="104" rx="44" ry="34" fill="#E4A75D" />
      <Path d="M145 97c9-11 20-15 35-14 14 1 25 7 34 17-11 10-22 15-35 15-14 0-25-6-34-18z" fill="#B95E36" />
      <Circle cx="155" cy="96" r="9" fill="#F2D59B" />
      <Circle cx="186" cy="88" r="8" fill="#F5E5BD" />
      <Circle cx="205" cy="108" r="8" fill="#F2D59B" />
      <Circle cx="175" cy="119" r="8" fill="#F6E8C9" />
      <Circle cx="164" cy="111" r="4" fill="#63834E" />
      <Circle cx="195" cy="99" r="4" fill="#63834E" />
      <Circle cx="185" cy="124" r="4" fill="#63834E" />
      <Path d="M129 73c13-19 29-29 48-31-5 17-17 30-38 38" fill="#6F8D63" />
      <Path d="M231 130c-12 18-28 29-47 32 5-18 17-30 38-39" fill="#7E9A6E" />
      <Circle cx="127" cy="137" r="7" fill="#E77A58" />
      <Circle cx="231" cy="70" r="6" fill="#E77A58" />
    </Svg>
  );
}

function BottomContent({ navigation }: Pick<Props, 'navigation'>) {
  return (
    <SafeAreaView style={styles.bottomInner} edges={['bottom']}>
      {/* Eyebrow */}
      <View style={styles.eyebrow}>
        <View style={styles.eyebrowDot} />
        <Text style={styles.eyebrowText}>AI-POWERED</Text>
      </View>

      <Text style={styles.headline}>
        Order <Text style={styles.headlineItalic}>smarter{'\n'}</Text>every day
      </Text>

      <Text style={styles.body}>
        Budget-aware ordering, pantry tracking, and real-time offer matching — built for students.
      </Text>

      <DarkButton
        label="Get started"
        onPress={() => navigation.navigate('SignUp')}
        style={{ marginBottom: Spacing.sm }}
      />
      <GhostButton
        label="I already have an account"
        onPress={() => navigation.navigate('SignIn')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8F4EC' },

  top: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.xl,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  iconWrap: { marginRight: 11 },
  iconGradient: {
    width: 54, height: 54, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)',
  },
  iconText: {
    fontFamily: Typography.display,
    fontSize: 29, color: '#fff', letterSpacing: -1,
  },
  wordmark: {
    fontFamily: Typography.display,
    fontSize: 36, color: Colors.ink,
    letterSpacing: -1.5, lineHeight: 44,
    marginBottom: 0,
  },
  heroArtwork: { width: '100%', maxWidth: 330, height: 190, marginBottom: Spacing.sm },

  pillContainer: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  pillItem: { alignSelf: 'center' },
  pillBlur: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(16,27,45,0.10)',
    overflow: 'hidden',
  },
  pillAndroid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderWidth: 1,
    borderColor: 'rgba(16,27,45,0.10)',
  },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: {
    fontFamily: Typography.medium,
    fontSize: 12, color: 'rgba(16,27,45,0.82)',
  },

  bottomCard: {
    borderTopWidth: 1,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
    backgroundColor: Colors.ink,
  },
  bottomBlur: {},
  bottomAndroid: {
    backgroundColor: Colors.ink,
  },
  bottomInner: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xs,
  },

  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,100,40,0.13)',
    borderWidth: 1,
    borderColor: 'rgba(255,100,40,0.26)',
    borderRadius: Radius.full,
    paddingVertical: 4,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
    marginBottom: 14,
  },
  eyebrowDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.orange },
  eyebrowText: {
    fontFamily: Typography.bold,
    fontSize: 10, color: 'rgba(255,160,100,0.9)',
    letterSpacing: 0.6,
  },

  headline: {
    fontFamily: Typography.display,
    fontSize: 27, color: '#fff',
    letterSpacing: -0.8, lineHeight: 34,
    marginBottom: 8,
  },
  headlineItalic: {
    fontFamily: Typography.displayItalic,
    color: Colors.orange,
  },
  body: {
    fontFamily: Typography.regular,
    fontSize: 12, color: 'rgba(255,255,255,0.62)',
    lineHeight: 18, marginBottom: Spacing.md,
  },
});
