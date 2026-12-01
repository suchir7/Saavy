import React, { useState, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, Platform, KeyboardAvoidingView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Path } from 'react-native-svg';
import { RootStackParamList } from '../../types';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import {
  OrangeButton, SocialButton, GlassInput, CheckBox, OrDivider,
} from '../../components/ui';
import { createHousehold, joinHousehold } from '../../services';
import { useSavvyStore } from '../../store';

type Props = { navigation: NativeStackNavigationProp<RootStackParamList, 'SignUp'> };

export default function SignUpScreen({ navigation }: Props) {
  const [name,     setName]     = useState('');
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [privacy,  setPrivacy]  = useState(false);
  const [accountMode, setAccountMode] = useState<'single' | 'shared'>('single');
  const [sharedAction, setSharedAction] = useState<'create' | 'join'>('create');
  const [householdName, setHouseholdName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const { signUp, isLoading } = useSavvyStore();

  // Shake animation for validation
  const shake = useRef(new Animated.Value(0)).current;
  const triggerShake = () => {
    Animated.sequence([
      Animated.timing(shake, { toValue: 8,  duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -8, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 6,  duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0,  duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const handleSignUp = async () => {
    if (!name.trim() || !email.trim() || !password.trim()) {
      triggerShake();
      Alert.alert('Missing fields', 'Please fill in all fields.');
      return;
    }
    if (!privacy) {
      triggerShake();
      Alert.alert('Privacy Policy', 'Please agree to the Terms & Privacy Policy to continue.');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Weak password', 'Password must be at least 6 characters.');
      return;
    }
    if (accountMode === 'shared' && sharedAction === 'create' && !householdName.trim()) {
      Alert.alert('Household name required', 'Enter a name for your shared household.');
      return;
    }
    if (accountMode === 'shared' && sharedAction === 'join' && !/^[A-Z0-9]{6}$/i.test(inviteCode.trim())) {
      Alert.alert('Invite code required', 'Enter the 6-character invite code for your household.');
      return;
    }
    try {
      await signUp(name.trim(), email.trim().toLowerCase(), password);
    } catch (err: any) {
      Alert.alert('Sign up failed', err.message || 'Please try again.');
      return;
    }

    if (accountMode === 'shared') {
      try {
        if (sharedAction === 'create') {
          const household = await createHousehold(householdName.trim());
          Alert.alert('Household created', `Share this invite code with your household: ${household.invite_code}`);
        } else {
          const household = await joinHousehold(inviteCode.trim().toUpperCase());
          Alert.alert('Household joined', household.name ? `You joined ${household.name}.` : 'You joined the household.');
        }
      } catch (err: any) {
        const detail = err.response?.data?.error;
        Alert.alert(
          'Account created',
          `Your account is ready, but household setup did not finish. You can create or join one later from Profile.${detail ? ` ${detail}` : ''}`
        );
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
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

          {/* Header */}
          <Text style={styles.heading}>Create account</Text>
          <Text style={styles.subheading}>Join Savvy and start saving smarter</Text>

          {/* Social */}
          <View style={styles.socialRow}>
            <SocialButton
              accessibilityLabel="Continue with Apple"
              provider="apple"
              onPress={() => Alert.alert('Not available yet', 'Apple sign-up is not configured. Please use email and password.')}
            />
            <SocialButton
              accessibilityLabel="Continue with Google"
              provider="google"
              onPress={() => Alert.alert('Not available yet', 'Google sign-up is not configured. Please use email and password.')}
            />
          </View>

          <OrDivider label="or sign up with email" />

          {/* Fields */}
          <Animated.View style={{ transform: [{ translateX: shake }] }}>
            <GlassInput
              label="Full name"
              placeholder="Suchir Pitti"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
            <GlassInput
              label="Email address"
              placeholder="you@email.com"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <GlassInput
              label="Password"
              placeholder="Min 6 characters"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
              rightElement={
                <TouchableOpacity onPress={() => setShowPass(p => !p)}>
                  <Text style={styles.showPass}>{showPass ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              }
            />
            <Text style={styles.householdLabel}>How will you use Savvy?</Text>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[styles.modeCard, accountMode === 'single' && styles.modeCardActive]}
                onPress={() => setAccountMode('single')}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeTitle, accountMode === 'single' && styles.modeTitleActive]}>Just me</Text>
                <Text style={[styles.modeDetail, accountMode === 'single' && styles.modeDetailActive]}>Join or create a household later</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeCard, accountMode === 'shared' && styles.modeCardActive]}
                onPress={() => setAccountMode('shared')}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeTitle, accountMode === 'shared' && styles.modeTitleActive]}>Shared household</Text>
                <Text style={[styles.modeDetail, accountMode === 'shared' && styles.modeDetailActive]}>Share pantry and split orders</Text>
              </TouchableOpacity>
            </View>
            {accountMode === 'shared' && (
              <>
                <View style={styles.actionRow}>
                  {(['create', 'join'] as const).map(action => (
                    <TouchableOpacity
                      key={action}
                      style={[styles.actionOption, sharedAction === action && styles.actionOptionActive]}
                      onPress={() => setSharedAction(action)}
                    >
                      <Text style={[styles.actionOptionText, sharedAction === action && styles.actionOptionTextActive]}>
                        {action === 'create' ? 'Create household' : 'Join with code'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {sharedAction === 'create' ? (
                  <GlassInput
                    label="Household name"
                    placeholder="e.g. Flat 4B"
                    value={householdName}
                    onChangeText={setHouseholdName}
                    autoCapitalize="words"
                  />
                ) : (
                  <GlassInput
                    label="6-character invite code"
                    placeholder="ABC123"
                    value={inviteCode}
                    onChangeText={value => setInviteCode(value.toUpperCase())}
                    autoCapitalize="characters"
                  />
                )}
              </>
            )}
          </Animated.View>

          {/* Privacy policy */}
          <CheckBox
            checked={privacy}
            onToggle={() => setPrivacy(p => !p)}
            label={
              <Text style={styles.privacyTxt}>
                I agree to Savvy's{' '}
                <Text style={styles.link}>Terms of Service</Text>
                {' '}and{' '}
                <Text style={styles.link}>Privacy Policy</Text>
                {'. '}I confirm I'm 13 or older.
              </Text>
            }
          />

          {/* CTA */}
          <OrangeButton
            label="Create account"
            onPress={handleSignUp}
            loading={isLoading}
            style={styles.cta}
          />

          {/* Sign in link */}
          <TouchableOpacity onPress={() => navigation.navigate('SignIn')} style={styles.switchRow}>
            <Text style={styles.switchTxt}>
              Already have an account?{' '}
              <Text style={styles.link}>Sign in</Text>
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: Colors.offWhite },
  scroll:   { paddingHorizontal: Spacing.xl, paddingTop: Spacing.lg, paddingBottom: Spacing['2xl'] },
  backBtn:  {
    width: 34, height: 34, borderRadius: Radius.sm,
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderWidth: 1, borderColor: 'rgba(0,0,0,0.09)',
    alignItems: 'center', justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  heading:    { fontFamily: Typography.display,  fontSize: 26, color: Colors.ink, letterSpacing: -0.7, marginBottom: 5 },
  subheading: { fontFamily: Typography.regular, fontSize: 13, color: Colors.textSecondary, marginBottom: Spacing.xl },
  socialRow: { flexDirection: 'row', justifyContent: 'center', gap: 12, marginBottom: 2 },
  showPass:   { fontFamily: Typography.semiBold, fontSize: 11.5, color: Colors.orange },
  householdLabel: { fontFamily: Typography.bold, fontSize: 12, color: Colors.ink, marginTop: 5, marginBottom: 8 },
  modeRow: { flexDirection: 'row', gap: 9, marginBottom: 10 },
  modeCard: {
    flex: 1, minHeight: 76, justifyContent: 'center',
    paddingHorizontal: 11, paddingVertical: 10,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  modeCardActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  modeTitle: { fontFamily: Typography.bold, fontSize: 12.5, color: Colors.ink, marginBottom: 4 },
  modeTitleActive: { color: '#fff' },
  modeDetail: { fontFamily: Typography.regular, fontSize: 10.5, color: Colors.textSecondary, lineHeight: 14 },
  modeDetailActive: { color: 'rgba(255,255,255,0.72)' },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 11 },
  actionOption: {
    flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center',
    borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: '#fff', paddingHorizontal: 8,
  },
  actionOptionActive: { backgroundColor: Colors.orangeFade, borderColor: Colors.orange },
  actionOptionText: { fontFamily: Typography.semiBold, fontSize: 11, color: Colors.textSecondary },
  actionOptionTextActive: { color: Colors.orangeDark },
  privacyTxt: { fontFamily: Typography.regular, fontSize: 11.5, color: Colors.textSecondary, lineHeight: 17, flex: 1 },
  link:       { color: Colors.orange, fontFamily: Typography.semiBold },
  cta:        { marginTop: Spacing.sm },
  switchRow:  { alignItems: 'center', marginTop: Spacing.md },
  switchTxt:  { fontFamily: Typography.regular, fontSize: 12.5, color: Colors.textSecondary },
});
