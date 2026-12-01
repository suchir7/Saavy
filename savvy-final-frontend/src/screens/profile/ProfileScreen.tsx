/**
 * ProfileScreen — Settings, Health Mode, Swiggy connection
 */
import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Switch, TextInput,
  TouchableOpacity, Alert, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from '../../utils/haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import { useSavvyStore } from '../../store';
import { getSwiggyStatus, connectSwiggy, disconnectSwiggy } from '../../services/swiggyAuthService';
import { createHousehold, joinHousehold } from '../../services';
import api from '../../services/api';

const DIETARY_OPTIONS = [
  { value: 'none',        label: 'No preference', icon: '🍽️' },
  { value: 'vegetarian',  label: 'Vegetarian',     icon: '🥗' },
  { value: 'vegan',       label: 'Vegan',           icon: '🌱' },
  { value: 'high_protein',label: 'High Protein',    icon: '💪' },
  { value: 'low_oil',     label: 'Low Oil',          icon: '🫗' },
];
const PAYMENT_OPTIONS = [
  { value: 'upi',         label: 'UPI',         icon: '📲' },
  { value: 'credit_card', label: 'Credit Card', icon: '💳' },
  { value: 'debit_card',  label: 'Debit Card',  icon: '🏦' },
  { value: 'wallet',      label: 'Wallet',      icon: '👜' },
];

function SettingRow({ icon, label, children }: { icon:string; label:string; children:React.ReactNode }) {
  return (
    <View style={row.wrap}>
      <Text style={row.icon}>{icon}</Text>
      <Text style={row.label}>{label}</Text>
      <View style={row.right}>{children}</View>
    </View>
  );
}
const row = StyleSheet.create({
  wrap: { flexDirection:'row', alignItems:'center', paddingVertical:13, borderBottomWidth:1, borderBottomColor:'rgba(0,0,0,0.05)' },
  icon: { fontSize:18, width:28 },
  label: { flex:1, fontFamily:Typography.medium, fontSize:14, color:Colors.ink },
  right: { alignItems:'flex-end' },
});

export default function ProfileScreen() {
  const { user, signOut } = useSavvyStore();
  const [healthMode, setHealthMode]     = useState(user?.health_mode || false);
  const [dietary, setDietary]           = useState(user?.dietary_preference || 'none');
  const [payment, setPayment]           = useState('upi');
  const [swiggyStatus, setSwiggyStatus] = useState<{ connected:boolean; mcp_available:boolean } | null>(null);
  const [connecting, setConnecting]     = useState(false);
  const [household, setHousehold] = useState<{ name: string; invite_code?: string; members?: unknown[] } | null>(null);
  const [householdLoading, setHouseholdLoading] = useState(true);
  const [householdAction, setHouseholdAction] = useState<'create' | 'join' | null>(null);
  const [householdName, setHouseholdName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [householdBusy, setHouseholdBusy] = useState(false);
  const [householdError, setHouseholdError] = useState<string | null>(null);

  const refreshHousehold = async () => {
    setHouseholdLoading(true);
    try {
      const { data } = await api.get('/household');
      setHousehold(data.household || (data.id ? data : null));
      setHouseholdError(null);
    } catch {
      setHouseholdError('Could not load household details. Try again.');
    } finally {
      setHouseholdLoading(false);
    }
  };

  useEffect(() => {
    loadSwiggyStatus();
    refreshHousehold();
    api.get('/user/me').then(({ data }) => {
      if (data?.user) {
        if (data.user.health_mode !== undefined) setHealthMode(Boolean(data.user.health_mode));
        if (data.user.dietary_preference) setDietary(data.user.dietary_preference);
        if (data.user.preferred_payment) setPayment(data.user.preferred_payment);
      }
    }).catch(() => {});
  }, []);

  const loadSwiggyStatus = async () => {
    try { setSwiggyStatus(await getSwiggyStatus()); } catch { /* not critical */ }
  };

  const submitHouseholdAction = async () => {
    if (householdBusy || !householdAction) return;
    if (householdAction === 'create' && !householdName.trim()) {
      Alert.alert('Name required', 'Enter a name for your household.');
      return;
    }
    if (householdAction === 'join' && !/^[A-Z0-9]{6}$/i.test(inviteCode.trim())) {
      Alert.alert('Invite code required', 'Enter the 6-character household invite code.');
      return;
    }

    setHouseholdBusy(true);
    try {
      if (householdAction === 'create') {
        const created = await createHousehold(householdName.trim());
        setHousehold({ name: created.name, invite_code: created.invite_code, members: [] });
        setHouseholdName('');
        setHouseholdAction(null);
        Alert.alert('Household created', `Share this invite code: ${created.invite_code}`);
      } else {
        const joined = await joinHousehold(inviteCode.trim().toUpperCase());
        setInviteCode('');
        setHouseholdAction(null);
        await refreshHousehold();
        Alert.alert('Household joined', joined.name ? `You joined ${joined.name}.` : 'You joined the household.');
      }
    } catch (err: any) {
      Alert.alert('Household setup failed', err.response?.data?.error || err.message || 'Please try again.');
    } finally {
      setHouseholdBusy(false);
    }
  };

  const toggleHealthMode = async (val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setHealthMode(val);
    try { await api.patch('/user/me', { health_mode: val }); } catch { /* silent */ }
  };

  const handleSwiggyConnect = async () => {
    if (swiggyStatus?.connected) {
      Alert.alert('Disconnect Swiggy?', 'You will need to reconnect to place orders.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Disconnect', style: 'destructive', onPress: async () => {
          await disconnectSwiggy();
          loadSwiggyStatus();
        }},
      ]);
    } else {
      if (!swiggyStatus?.mcp_available) {
        Alert.alert('Coming soon', 'Swiggy MCP credentials are being set up. Mock data is in use for now.');
        return;
      }
      setConnecting(true);
      const ok = await connectSwiggy();
      if (ok) { Alert.alert('Connected! 🎉', 'Your Swiggy account is now linked.'); }
      else { Alert.alert('Cancelled', 'Swiggy connection was not completed.'); }
      await loadSwiggyStatus();
      setConnecting(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign out?', 'You will need to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: signOut },
    ]);
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <Text style={s.title}>Profile</Text>

      <ScrollView contentContainerStyle={{ padding:16, paddingBottom:120 }}>
        {/* User card */}
        <View style={s.userCard}>
          <View style={s.avatar}>
            <Text style={s.avatarTxt}>{user?.name?.[0]?.toUpperCase() || '?'}</Text>
          </View>
          <View>
            <Text style={s.name}>{user?.name || 'Savvy User'}</Text>
            <Text style={s.email}>{user?.email || ''}</Text>
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Household & bill splitting</Text>
          {householdLoading ? (
            <ActivityIndicator color={Colors.orange} />
          ) : household ? (
            <>
              <Text style={s.householdName}>{household.name}</Text>
              <Text style={s.householdMeta}>
                {household.members?.length ?? 1} member{(household.members?.length ?? 1) === 1 ? '' : 's'} · Shared pantry and order splits
              </Text>
              {household.invite_code && (
                <View style={s.inviteCodeRow}>
                  <Text style={s.inviteCodeLabel}>Invite code</Text>
                  <Text style={s.inviteCode}>{household.invite_code}</Text>
                </View>
              )}
            </>
          ) : (
            <>
              <Text style={s.householdMeta}>You’re using Savvy solo. You can create or join a shared household at any time.</Text>
              <View style={s.householdActions}>
                <TouchableOpacity style={s.householdAction} onPress={() => setHouseholdAction('create')}>
                  <Text style={s.householdActionText}>Create household</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.householdAction} onPress={() => setHouseholdAction('join')}>
                  <Text style={s.householdActionText}>Join with code</Text>
                </TouchableOpacity>
              </View>
              {householdAction && (
                <>
                  <TextInput
                    style={s.householdInput}
                    value={householdAction === 'create' ? householdName : inviteCode}
                    onChangeText={householdAction === 'create' ? setHouseholdName : value => setInviteCode(value.toUpperCase())}
                    placeholder={householdAction === 'create' ? 'Household name' : '6-character invite code'}
                    placeholderTextColor={Colors.textSecondary}
                    autoCapitalize={householdAction === 'create' ? 'words' : 'characters'}
                    maxLength={householdAction === 'join' ? 6 : 80}
                  />
                  <View style={s.householdFormActions}>
                    <TouchableOpacity style={s.cancelHousehold} onPress={() => setHouseholdAction(null)}>
                      <Text style={s.cancelHouseholdText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.submitHousehold, householdBusy && { opacity: 0.65 }]}
                      onPress={submitHouseholdAction}
                      disabled={householdBusy}
                    >
                      {householdBusy
                        ? <ActivityIndicator color="#fff" size="small" />
                        : <Text style={s.submitHouseholdText}>{householdAction === 'create' ? 'Create' : 'Join'}</Text>}
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </>
          )}
          {householdError && (
            <TouchableOpacity onPress={refreshHousehold} style={s.retryHousehold}>
              <Text style={s.retryHouseholdText}>{householdError} Tap to retry.</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Swiggy connection */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Swiggy Account</Text>
          <TouchableOpacity
            style={[s.swiggyBtn, swiggyStatus?.connected && s.swiggyBtnConnected]}
            onPress={handleSwiggyConnect}
            disabled={connecting}
          >
            {connecting
              ? <ActivityIndicator color="#fff" size="small" />
              : <>
                  <Text style={s.swiggyIcon}>{swiggyStatus?.connected ? '✅' : '🔗'}</Text>
                  <Text style={s.swiggyTxt}>
                    {swiggyStatus?.connected ? 'Swiggy Connected' : swiggyStatus?.mcp_available ? 'Connect Swiggy Account' : 'Swiggy (Demo Mode)'}
                  </Text>
                </>}
          </TouchableOpacity>
          {!swiggyStatus?.mcp_available && (
            <Text style={s.demoNote}>Using mock data. Credentials arrive after Builders Club approval.</Text>
          )}
        </View>

        {/* Health & Preferences */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Health & Preferences</Text>
          <SettingRow icon="💚" label="Health Mode">
            <Switch
              value={healthMode}
              onValueChange={toggleHealthMode}
              trackColor={{ false: Colors.border, true: '#16A34A' }}
              thumbColor="#fff"
            />
          </SettingRow>
          {healthMode && <Text style={s.healthNote}>Filters for low-oil, high-protein options and nudges after 5 days of ordering outside.</Text>}

          <Text style={s.subLabel}>Dietary preference</Text>
          <View style={s.chips}>
            {DIETARY_OPTIONS.map(opt => (
              <TouchableOpacity
                key={opt.value}
                style={[s.chip, dietary === opt.value && s.chipActive]}
                onPress={() => { Haptics.selectionAsync(); setDietary(opt.value); api.patch('/user/me', { dietary_preference: opt.value }).catch(()=>{}); }}
              >
                <Text style={s.chipIco}>{opt.icon}</Text>
                <Text style={[s.chipTxt, dietary === opt.value && s.chipTxtActive]}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.subLabel}>Preferred payment</Text>
          <View style={s.chips}>
            {PAYMENT_OPTIONS.map(opt => (
              <TouchableOpacity
                key={opt.value}
                style={[s.chip, payment === opt.value && s.chipActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setPayment(opt.value);
                  api.patch('/user/me', { preferred_payment: opt.value }).catch(() => {});
                }}
              >
                <Text style={s.chipIco}>{opt.icon}</Text>
                <Text style={[s.chipTxt, payment === opt.value && s.chipTxtActive]}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Sign out */}
        <TouchableOpacity style={s.logoutBtn} onPress={handleLogout}>
          <Text style={s.logoutTxt}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex:1, backgroundColor:Colors.offWhite },
  title: { fontFamily:Typography.bold, fontSize:22, color:Colors.ink, paddingHorizontal:16, paddingTop:8, paddingBottom:10 },
  userCard: { backgroundColor:Colors.ink, borderRadius:Radius.md, padding:16, flexDirection:'row', alignItems:'center', gap:14, marginBottom:16 },
  avatar: { width:52, height:52, borderRadius:26, backgroundColor:Colors.orange, alignItems:'center', justifyContent:'center' },
  avatarTxt: { fontFamily:Typography.bold, fontSize:22, color:'#fff' },
  name: { fontFamily:Typography.bold, fontSize:16, color:'#fff' },
  email: { fontFamily:Typography.regular, fontSize:12, color:'rgba(255,255,255,0.6)', marginTop:2 },
  section: { backgroundColor:'#fff', borderRadius:Radius.md, padding:14, marginBottom:12, borderWidth:1, borderColor:Colors.border },
  sectionTitle: { fontFamily:Typography.bold, fontSize:13, color:Colors.ink, marginBottom:10 },
  householdName: { fontFamily:Typography.bold, fontSize:16, color:Colors.ink, marginBottom:4 },
  householdMeta: { fontFamily:Typography.regular, fontSize:12, color:Colors.textSecondary, lineHeight:18 },
  inviteCodeRow: {
    flexDirection:'row', alignItems:'center', justifyContent:'space-between',
    marginTop:12, padding:11, borderRadius:Radius.sm,
    backgroundColor:Colors.surface, borderWidth:1, borderColor:Colors.border,
  },
  inviteCodeLabel: { fontFamily:Typography.medium, fontSize:12, color:Colors.textSecondary },
  inviteCode: { fontFamily:Typography.bold, fontSize:16, color:Colors.orange, letterSpacing:1.5 },
  householdActions: { flexDirection:'row', gap:8, marginTop:12 },
  householdAction: {
    flex:1, minHeight:42, alignItems:'center', justifyContent:'center',
    paddingHorizontal:8, borderRadius:Radius.sm, backgroundColor:Colors.surface,
    borderWidth:1, borderColor:Colors.border,
  },
  householdActionText: { fontFamily:Typography.semiBold, fontSize:11.5, color:Colors.ink, textAlign:'center' },
  householdInput: {
    minHeight:44, marginTop:10, paddingHorizontal:12,
    borderRadius:Radius.sm, borderWidth:1, borderColor:Colors.border,
    backgroundColor:Colors.offWhite, color:Colors.ink,
    fontFamily:Typography.regular, fontSize:13,
  },
  householdFormActions: { flexDirection:'row', justifyContent:'flex-end', gap:8, marginTop:10 },
  cancelHousehold: { minWidth:74, minHeight:40, alignItems:'center', justifyContent:'center', borderRadius:Radius.sm, backgroundColor:Colors.surface },
  cancelHouseholdText: { fontFamily:Typography.semiBold, fontSize:12, color:Colors.textSecondary },
  submitHousehold: { minWidth:90, minHeight:40, alignItems:'center', justifyContent:'center', borderRadius:Radius.sm, backgroundColor:Colors.orange },
  submitHouseholdText: { fontFamily:Typography.bold, fontSize:12, color:'#fff' },
  retryHousehold: { marginTop:8 },
  retryHouseholdText: { fontFamily:Typography.medium, fontSize:12, color:Colors.red },
  swiggyBtn: { flexDirection:'row', alignItems:'center', backgroundColor:Colors.ink, borderRadius:Radius.sm, padding:12, gap:10 },
  swiggyBtnConnected: { backgroundColor:'#16A34A' },
  swiggyIcon: { fontSize:18 },
  swiggyTxt: { fontFamily:Typography.bold, fontSize:13.5, color:'#fff', flex:1 },
  demoNote: { fontFamily:Typography.regular, fontSize:11.5, color:Colors.textSecondary, marginTop:6 },
  healthNote: { fontFamily:Typography.regular, fontSize:12, color:'#16A34A', backgroundColor:'#DCFCE7', borderRadius:6, padding:8, marginTop:4 },
  subLabel: { fontFamily:Typography.bold, fontSize:12, color:Colors.textSecondary, textTransform:'uppercase', letterSpacing:0.4, marginTop:12, marginBottom:8 },
  chips: { flexDirection:'row', flexWrap:'wrap', gap:8 },
  chip: { flexDirection:'row', alignItems:'center', gap:5, borderRadius:Radius.full, paddingHorizontal:12, paddingVertical:7, backgroundColor:Colors.surface, borderWidth:1, borderColor:Colors.border },
  chipActive: { backgroundColor:Colors.ink, borderColor:Colors.ink },
  chipIco: { fontSize:14 },
  chipTxt: { fontFamily:Typography.medium, fontSize:12.5, color:Colors.textSecondary },
  chipTxtActive: { color:'#fff' },
  logoutBtn: { borderRadius:Radius.md, paddingVertical:14, alignItems:'center', borderWidth:1.5, borderColor:'#DC2626', marginTop:8 },
  logoutTxt: { fontFamily:Typography.bold, fontSize:14, color:'#DC2626' },
});
