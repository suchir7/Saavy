import React, { useState, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, Platform, KeyboardAvoidingView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from '../../utils/haptics';
import Svg, { Path } from 'react-native-svg';
import { RootStackParamList } from '../../types';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { OrangeButton, SocialButton, GlassInput, OrDivider } from '../../components/ui';
import { useSavvyStore } from '../../store';

type Props = { navigation: NativeStackNavigationProp<RootStackParamList, 'SignIn'> };

export default function SignInScreen({ navigation }: Props) {
  const [email,       setEmail]       = useState('');
  const [password,    setPassword]    = useState('');
  const [showPass,    setShowPass]    = useState(false);
  const { signIn, isLoading } = useSavvyStore();

  const shake = useRef(new Animated.Value(0)).current;

  const triggerShake = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    Animated.sequence([
      Animated.timing(shake, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -10,duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 6,  duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0,  duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const handleSignIn = async () => {
    if (!email.trim() || !password.trim()) { triggerShake(); return; }
    try {
      await signIn(email.trim().toLowerCase(), password);
    } catch (err: any) {
      triggerShake();
      Alert.alert('Sign in failed', err.message || 'Check your credentials and try again.');
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Back */}
          <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
              <Path d="M9 2L4 7l5 5" stroke={Colors.ink} strokeWidth={1.8} strokeLinecap="round"/>
            </Svg>
          </TouchableOpacity>

          <Text style={styles.heading}>Welcome back</Text>
          <Text style={styles.subheading}>Sign in to continue to Savvy</Text>

          {/* Social */}
          <View style={styles.socialRow}>
            <SocialButton accessibilityLabel="Continue with Apple" provider="apple" onPress={() => Alert.alert('Not available yet', 'Apple sign-in is not configured. Please use email and password.')} />
            <SocialButton accessibilityLabel="Continue with Google" provider="google" onPress={() => Alert.alert('Not available yet', 'Google sign-in is not configured. Please use email and password.')} />
          </View>

          <OrDivider label="or sign in with email" />

          <Animated.View style={{ transform: [{ translateX: shake }] }}>
            <GlassInput
              label="Email address"
              placeholder="you@email.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <View style={styles.passWrap}>
              <GlassInput
                label="Password"
                placeholder="Your password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPass}
                rightElement={
                  <TouchableOpacity onPress={() => setShowPass(p => !p)}>
                    <Text style={styles.showPass}>{showPass ? 'Hide' : 'Show'}</Text>
                  </TouchableOpacity>
                }
              />
              <TouchableOpacity style={styles.forgotWrap} onPress={() => Alert.alert('Not available yet', 'Password reset is not configured. Please contact the app administrator.')}>
                <Text style={styles.forgot}>Forgot?</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          <OrangeButton label="Sign in" onPress={handleSignIn} loading={isLoading} style={styles.cta} />

          <TouchableOpacity onPress={() => navigation.navigate('SignUp')} style={styles.switchRow}>
            <Text style={styles.switchTxt}>
              Don't have an account?{' '}
              <Text style={styles.link}>Create one</Text>
            </Text>
          </TouchableOpacity>

          {/* Security note */}
          <View style={styles.securityCard}>
            <View style={styles.secIcon}>
              <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
                <Path d="M7 1L2 3.5v4C2 10 4.2 12.5 7 13c2.8-.5 5-3 5-5.5v-4L7 1z" stroke={Colors.orange} strokeWidth={1.3} fill="none"/>
                <Path d="M5 7l1.5 1.5L9 5.5" stroke={Colors.orange} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round"/>
              </Svg>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.secTitle}>In-app security</Text>
              <Text style={styles.secBody}>
                Your sign-in token is stored in the device's secure storage. Sign in with your email and password.
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: Colors.offWhite },
  scroll:   { paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing['4xl'] },
  backBtn:  {
    width: 34, height: 34, borderRadius: Radius.sm,
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderWidth: 1, borderColor: 'rgba(0,0,0,0.09)',
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xl,
  },
  heading:    { fontFamily: Typography.display,  fontSize: 26, color: Colors.ink, letterSpacing: -0.7, marginBottom: 5 },
  subheading: { fontFamily: Typography.regular, fontSize: 13, color: Colors.textSecondary, marginBottom: Spacing.xl },
  socialRow: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 2 },
  showPass: { fontFamily: Typography.semiBold, fontSize: 11.5, color: Colors.orange },
  passWrap: { position: 'relative' },
  forgotWrap: { position: 'absolute', top: 0, right: 0 },
  forgot:   { fontFamily: Typography.semiBold, fontSize: 11.5, color: Colors.orange },
  cta:      { marginTop: Spacing.sm },
  switchRow:{ alignItems: 'center', marginTop: Spacing.md },
  switchTxt:{ fontFamily: Typography.regular, fontSize: 12.5, color: Colors.textSecondary },
  link:     { color: Colors.orange, fontFamily: Typography.semiBold },
  securityCard: {
    marginTop: Spacing.xl,
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderRadius: Radius.md,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.88)',
    padding: 12,
  },
  secIcon:  {
    width: 30, height: 30, borderRadius: 9,
    backgroundColor: Colors.orangeFade,
    alignItems: 'center', justifyContent: 'center',
  },
  secTitle: { fontFamily: Typography.bold, fontSize: 11, color: Colors.textPrimary, marginBottom: 3 },
  secBody:  { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, lineHeight: 16 },
});
