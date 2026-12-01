import React, { useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, Animated, Platform,
  Dimensions, StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../types';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { DarkButton, GhostButton } from '../../components/ui';

const { width: W, height: H } = Dimensions.get('window');

type Props = { navigation: NativeStackNavigationProp<RootStackParamList, 'Splash'> };

interface FeatPill { label: string; dotColor: string; align: 'left' | 'right' | 'center'; delay: number }

const PILLS: FeatPill[] = [
  { label: 'Order Food',    dotColor: Colors.orange, align: 'left',   delay: 600 },
  { label: 'Smart Pantry', dotColor: Colors.green,  align: 'right',  delay: 800 },
  { label: 'Split Bills',  dotColor: Colors.purple, align: 'center', delay: 1000 },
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

  // ── Orb pulse ────────────────────────────────────────────────────
  const orbPulse1 = useRef(new Animated.Value(1)).current;
  const orbPulse2 = useRef(new Animated.Value(1)).current;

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

    // Orb pulse loop
    const pulse = (anim: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(anim, { toValue: 1.08, duration: 3200, useNativeDriver: true, delay }),
          Animated.timing(anim, { toValue: 1,    duration: 3200, useNativeDriver: true }),
        ])
      ).start();
    pulse(orbPulse1, 0);
    pulse(orbPulse2, 1600);
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />

      {/* Background gradient */}
      <LinearGradient colors={['#0C0C0E', '#1a1a1f']} style={StyleSheet.absoluteFill} />

      {/* Orbs */}
      <Animated.View style={[styles.orb1, { transform: [{ scale: orbPulse1 }] }]} />
      <Animated.View style={[styles.orb2, { transform: [{ scale: orbPulse2 }] }]} />
      <Animated.View style={styles.orb3} />

      {/* Dot grid */}
      <View style={styles.dotGrid} />

      {/* ── Top section: logo + pills ── */}
      <SafeAreaView style={styles.top} edges={['top']}>
        {/* Logo mark */}
        <Animated.View style={[styles.iconWrap, { opacity: logoOpacity, transform: [{ translateY: logoTranslY }] }]}>
          <LinearGradient
            colors={['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.06)']}
            style={styles.iconGradient}
          >
            {/* Savvy icon — stylised person + glow */}
            <Text style={styles.iconText}>S</Text>
          </LinearGradient>
        </Animated.View>

        {/* Wordmark */}
        <Animated.Text style={[
          styles.wordmark,
          { opacity: wordOpacity, transform: [{ scale: wordScale }] },
        ]}>
          Savvy
        </Animated.Text>

        {/* Floating feature pills */}
        <View style={styles.pillContainer}>
          {PILLS.map((pill, i) => {
            const anim = pillAnims[i];
            const alignStyle =
              pill.align === 'right'  ? { alignSelf: 'flex-end' as const }  :
              pill.align === 'center' ? { alignSelf: 'center'   as const }  :
                                        { alignSelf: 'flex-start' as const };
            return (
              <Animated.View
                key={pill.label}
                style={[
                  alignStyle,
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
  root: { flex: 1, backgroundColor: Colors.ink },

  orb1: {
    position: 'absolute', width: 300, height: 300, borderRadius: 150,
    backgroundColor: 'rgba(255,100,40,0.28)',
    top: -90, right: -70,
    // blur via opacity layers
  },
  orb2: {
    position: 'absolute', width: 230, height: 230, borderRadius: 115,
    backgroundColor: 'rgba(80,130,255,0.16)',
    bottom: H * 0.35, left: -55,
  },
  orb3: {
    position: 'absolute', width: 150, height: 150, borderRadius: 75,
    backgroundColor: 'rgba(170,90,255,0.13)',
    top: '45%', left: '38%',
  },
  dotGrid: {
    position: 'absolute', inset: 0,
    // simulated with opacity overlay; real dot pattern done via canvas on native
    backgroundColor: 'transparent',
  },

  top: {
    flex: 1,
    alignItems: 'center',
    paddingTop: Spacing['2xl'],
    paddingHorizontal: Spacing.xl,
  },
  iconWrap: { marginBottom: Spacing.md },
  iconGradient: {
    width: 72, height: 72, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
  },
  iconText: {
    fontFamily: Typography.display,
    fontSize: 36, color: '#fff', letterSpacing: -1,
  },
  wordmark: {
    fontFamily: Typography.display,
    fontSize: 38, color: '#fff',
    letterSpacing: -1.5, lineHeight: 44,
    marginBottom: Spacing['2xl'],
  },

  pillContainer: {
    width: '100%',
    gap: 10,
  },
  pillBlur: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  pillAndroid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.11)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  pillDot: { width: 7, height: 7, borderRadius: 4 },
  pillText: {
    fontFamily: Typography.medium,
    fontSize: 13, color: 'rgba(255,255,255,0.82)',
  },

  bottomCard: {
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    overflow: 'hidden',
  },
  bottomBlur: {},
  bottomAndroid: {
    backgroundColor: 'rgba(12,12,14,0.62)',
  },
  bottomInner: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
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
    fontSize: 12, color: 'rgba(255,255,255,0.36)',
    lineHeight: 19, marginBottom: Spacing.xl,
  },
});
