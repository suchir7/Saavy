import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, Platform, KeyboardAvoidingView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import Svg, { Path, Rect } from 'react-native-svg';
import { RootStackParamList } from '../../types';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { OrangeButton, SocialButton, GlassInput, CheckBox, OrDivider } from '../../components/ui';
import { useSavvyStore } from '../../store';

type Props = { navigation: NativeStackNavigationProp<RootStackParamList, 'SignIn'> };

const AppleIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Path d="M12.5 2.5C12.5 2.5 13.2 4 12.2 5.8C11.2 7.5 9.8 7 9.8 7C9.8 7 9 5.5 10 3.5C11 1.8 12.5 2.5 12.5 2.5z" fill="white"/>
    <Path d="M6.5 7.5C6.5 7.5 4.2 8 3.8 11C3.3 14 5.3 15 6.2 14.6C6.7 14.4 7.5 14.1 8.5 14.6C9.5 15 11 15 12 14C13 13 12.5 11.5 12.5 11.5C12.5 11.5 10.5 11 10 9C9.5 7 11 5.8 11 5.8C11 5.8 9 5 7.5 5.8C6.8 6.2 6.5 7.5 6.5 7.5z" fill="white"/>
  </Svg>
);
const GoogleIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Path d="M16.5 9.2c0-.56-.05-1.1-.14-1.62H9v3.07h4.17c-.18.97-.73 1.8-1.56 2.35v1.96h2.52c1.47-1.36 2.37-3.36 2.37-5.76z" fill="#4285F4"/>
    <Path d="M9 17c2.16 0 3.97-.71 5.28-1.94l-2.52-1.96c-.71.48-1.63.76-2.76.76-2.12 0-3.91-1.43-4.55-3.36H1.85v2.02C3.1 15.52 5.84 17 9 17z" fill="#34A853"/>
    <Path d="M4.45 10.5A5.3 5.3 0 0 1 4.16 9c0-.52.09-1.03.29-1.5V5.48H1.85A8.97 8.97 0 0 0 1 9c0 1.45.35 2.82.97 4.02L4.45 10.5z" fill="#FBBC05"/>
    <Path d="M9 3.64c1.2 0 2.27.41 3.12 1.22l2.34-2.34A8.73 8.73 0 0 0 9 1C5.84 1 3.1 2.48 1.85 5L4.45 7c.64-1.93 2.43-3.36 4.55-3.36z" fill="#EA4335"/>
  </Svg>
);
const FaceIDIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
    <Rect x="1" y="1" width="16" height="16" rx="4" stroke={Colors.orange} strokeWidth={1.4}/>
    <Path d="M6 7v-.5M12 7v-.5M6.5 11.5c.6.8 1.3 1 2.5 1s1.9-.2 2.5-1" stroke={Colors.orange} strokeWidth={1.4} strokeLinecap="round"/>
    <Path d="M9 7v2.5" stroke={Colors.orange} strokeWidth={1.4} strokeLinecap="round"/>
  </Svg>
);

export default function SignInScreen({ navigation }: Props) {
  const [email,       setEmail]       = useState('');
  const [password,    setPassword]    = useState('');
  const [showPass,    setShowPass]    = useState(false);
  const [saveBiometric, setSaveBiometric] = useState(true);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const { signIn, isLoading } = useSavvyStore();

  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    (async () => {
      const compatible = await LocalAuthentication.hasHardwareAsync();
      const enrolled   = await LocalAuthentication.isEnrolledAsync();
      setBiometricAvailable(compatible && enrolled);
    })();
  }, []);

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

  const handleBiometric = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Sign in to Savvy',
      fallbackLabel: 'Use password',
      cancelLabel: 'Cancel',
    });
    if (result.success) {
      // In production: retrieve stored credentials from SecureStore
      await signIn('demo@savvy.app', 'password');
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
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
          <SocialButton label="Continue with Apple"  icon={<AppleIcon />}  onPress={() => Alert.alert('Apple Sign In')} dark />
          <SocialButton label="Continue with Google" icon={<GoogleIcon />} onPress={() => Alert.alert('Google Sign In')} />

          {/* Biometric shortcut */}
          {biometricAvailable && (
            <TouchableOpacity style={styles.bioBtn} onPress={handleBiometric}>
              <FaceIDIcon />
              <Text style={styles.bioText}>
                {Platform.OS === 'ios' ? 'Sign in with Face ID' : 'Sign in with Fingerprint'}
              </Text>
            </TouchableOpacity>
          )}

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
              <TouchableOpacity style={styles.forgotWrap} onPress={() => Alert.alert('Reset password', 'Check your email for a reset link.')}>
                <Text style={styles.forgot}>Forgot?</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          {/* Save biometric */}
          <CheckBox
            checked={saveBiometric}
            onToggle={() => setSaveBiometric(b => !b)}
            label={
              <Text style={styles.checkLabel}>
                Use Face ID / Fingerprint next time
              </Text>
            }
          />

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
                Your data is encrypted end-to-end. Face ID, Touch ID, and PIN lock keep your account safe.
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
  bioBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
    height: 46, borderRadius: Radius.md,
    backgroundColor: Colors.orangeFade,
    borderWidth: 1, borderColor: 'rgba(255,100,40,0.22)',
    marginBottom: 10,
  },
  bioText: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.orangeDark },
  showPass: { fontFamily: Typography.semiBold, fontSize: 11.5, color: Colors.orange },
  passWrap: { position: 'relative' },
  forgotWrap: { position: 'absolute', top: 0, right: 0 },
  forgot:   { fontFamily: Typography.semiBold, fontSize: 11.5, color: Colors.orange },
  checkLabel: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, lineHeight: 17 },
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
