/**
 * SplitBillsScreen — Household bill split + QR invite
 * Updated: QR uses expo-camera instead of deprecated expo-barcode-scanner
 */
import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, ActivityIndicator, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import * as Haptics from '../../utils/haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import { useSavvyStore } from '../../store';
import api from '../../services/api';

interface Member { id: string; name: string; email: string; role: string }
interface Split  { user_id: string; name: string; amount: number; paid: boolean }

export default function SplitBillsScreen({ onBack }: { onBack?: () => void }) {
  const { user } = useSavvyStore();
  const [members, setMembers]     = useState<Member[]>([]);
  const [splits, setSplits]       = useState<Split[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showQR, setShowQR]       = useState(false);
  const [scanning, setScanning]   = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [permission, requestPermission] = useCameraPermissions();

  useEffect(() => { loadHousehold(); }, []);

  const loadHousehold = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/household');
      setMembers(data.members || []);
      setInviteCode(data.invite_code || '');
      // Load latest splits
      const splitsRes = await api.get('/household/splits').catch(() => ({ data: { splits: [] } }));
      setSplits(splitsRes.data.splits || []);
    } catch {
      // No household yet
    } finally { setLoading(false); }
  };

  const handleCreateHousehold = async () => {
    try {
      const name = `${user?.name || 'My'}'s Home`;
      await api.post('/household', { name });
      loadHousehold();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert('Error', 'Could not create household.');
    }
  };

  const handleScanQR = async () => {
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) { Alert.alert('Permission needed', 'Camera access is required to scan QR codes.'); return; }
    }
    setScanning(true);
  };

  const joinByCode = async (rawCode: string) => {
    const cleaned = rawCode.includes('/') ? (rawCode.split('/').pop() || '') : rawCode;
    const code = cleaned.trim().toUpperCase();
    if (!code) {
      Alert.alert('Invalid code', 'Please enter or scan a valid invite code.');
      return;
    }
    try {
      await api.post('/household/join', { invite_code: code });
      setJoinCodeInput('');
      Alert.alert('Joined! 🏠', 'You are now part of the household.');
      loadHousehold();
    } catch {
      Alert.alert('Invalid code', 'That invite code is not valid or has expired.');
    }
  };

  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    setScanning(false);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await joinByCode(data);
  };

  const totalOwed = splits.filter(s => !s.paid).reduce((sum, s) => sum + s.amount, 0);

  if (loading) {
    return (
      <SafeAreaView style={s.safe} edges={['top']}>
        <ActivityIndicator color={Colors.orange} style={{ marginTop: 60 }} />
      </SafeAreaView>
    );
  }

  // QR Scanner modal
  if (scanning) {
    return (
      <View style={{ flex: 1 }}>
        <CameraView
          style={{ flex: 1 }}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={handleBarCodeScanned}
        />
        <TouchableOpacity style={s.cancelScan} onPress={() => setScanning(false)}>
          <Text style={s.cancelScanTxt}>Cancel</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        {onBack && (
          <TouchableOpacity onPress={onBack} hitSlop={{ top:10,bottom:10,left:10,right:10 }}>
            <Text style={s.back}>←</Text>
          </TouchableOpacity>
        )}
        <Text style={s.title}>Roommate Split</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {members.length === 0 ? (
          /* No household — offer create or join */
          <View style={s.empty}>
            <Text style={s.emptyEmoji}>🏠</Text>
            <Text style={s.emptyTitle}>No household yet</Text>
            <Text style={s.emptyDesc}>Create one for your PG or hostel room, or scan a housemate's QR to join.</Text>
            <TouchableOpacity style={s.createBtn} onPress={handleCreateHousehold}>
              <Text style={s.createTxt}>Create Household</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.joinBtn} onPress={handleScanQR}>
              <Text style={s.joinTxt}>📷 Scan QR to Join</Text>
            </TouchableOpacity>
            <View style={s.manualJoinRow}>
              <TextInput
                style={s.codeInput}
                value={joinCodeInput}
                onChangeText={setJoinCodeInput}
                placeholder="Or enter invite code"
                placeholderTextColor={Colors.textSecondary}
                autoCapitalize="characters"
              />
              <TouchableOpacity style={s.codeJoinBtn} onPress={() => joinByCode(joinCodeInput)}>
                <Text style={s.codeJoinTxt}>Join</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            {/* Invite QR */}
            <View style={s.inviteCard}>
              <View style={s.inviteLeft}>
                <Text style={s.inviteLabel}>Invite Code</Text>
                <Text style={s.inviteCode}>{inviteCode}</Text>
                <Text style={s.inviteHint}>Share this code with housemates</Text>
              </View>
              <TouchableOpacity style={s.qrBtn} onPress={() => setShowQR(!showQR)}>
                <Text style={s.qrBtnTxt}>{showQR ? 'Hide QR' : 'Show QR'}</Text>
              </TouchableOpacity>
            </View>

            {/* QR invite payload is parsed by joinByCode after scanning. */}
            {showQR && (
              <View style={s.qrBox}>
                <View style={s.qrPlaceholder}>
                  <QRCode
                    value={`savvy://household/invite/${inviteCode}`}
                    size={180}
                    backgroundColor="#fff"
                    color={Colors.ink}
                  />
                </View>
                <Text style={s.qrHint}>{inviteCode} · Let your housemate scan this to join</Text>
              </View>
            )}

            {/* Members */}
            <Text style={s.secLabel}>Members ({members.length})</Text>
            {members.map(m => (
              <View key={m.id} style={s.memberCard}>
                <View style={s.memberAvatar}>
                  <Text style={s.memberAvatarTxt}>{m.name[0]?.toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.memberName}>{m.name}</Text>
                  <Text style={s.memberRole}>{m.role}</Text>
                </View>
                {m.id === user?.id && <View style={s.youBadge}><Text style={s.youTxt}>You</Text></View>}
              </View>
            ))}

            {/* Bill splits */}
            {splits.length > 0 && (
              <>
                <Text style={s.secLabel}>Current Split</Text>
                {totalOwed > 0 && (
                  <View style={s.totalCard}>
                    <Text style={s.totalLabel}>Total outstanding</Text>
                    <Text style={s.totalAmt}>₹{totalOwed.toFixed(0)}</Text>
                  </View>
                )}
                {splits.map((sp, i) => (
                  <View key={i} style={s.splitCard}>
                    <Text style={s.splitName}>{sp.name}</Text>
                    <View style={s.splitRight}>
                      <Text style={[s.splitAmt, sp.paid && s.splitPaid]}>
                        {sp.paid ? '✓ ' : ''}₹{sp.amount.toFixed(0)}
                      </Text>
                      <Text style={sp.paid ? s.paidLbl : s.owesLbl}>
                        {sp.paid ? 'Paid' : 'Owes'}
                      </Text>
                    </View>
                  </View>
                ))}
              </>
            )}

            {/* Join another */}
            <TouchableOpacity style={s.scanBtn} onPress={handleScanQR}>
              <Text style={s.scanBtnTxt}>📷 Scan another QR</Text>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex:1, backgroundColor:Colors.offWhite },
  header: { flexDirection:'row', alignItems:'center', paddingHorizontal:16, paddingTop:8, paddingBottom:10 },
  back: { fontSize:22, color:Colors.ink, marginRight:10 },
  title: { fontFamily:Typography.bold, fontSize:22, color:Colors.ink },
  empty: { alignItems:'center', paddingTop:48 },
  emptyEmoji: { fontSize:52, marginBottom:12 },
  emptyTitle: { fontFamily:Typography.bold, fontSize:20, color:Colors.ink, marginBottom:6 },
  emptyDesc: { fontFamily:Typography.regular, fontSize:13.5, color:Colors.textSecondary, textAlign:'center', paddingHorizontal:28, marginBottom:24 },
  createBtn: { backgroundColor:Colors.ink, borderRadius:Radius.md, paddingHorizontal:28, paddingVertical:12, marginBottom:10 },
  createTxt: { fontFamily:Typography.bold, fontSize:14, color:'#fff' },
  joinBtn: { borderRadius:Radius.md, paddingHorizontal:28, paddingVertical:12, borderWidth:1.5, borderColor:Colors.ink },
  joinTxt: { fontFamily:Typography.bold, fontSize:14, color:Colors.ink },
  manualJoinRow: { flexDirection:'row', gap:8, marginTop:14, paddingHorizontal:28, width:'100%' },
  codeInput: { flex:1, backgroundColor:'#fff', borderRadius:Radius.md, paddingHorizontal:12, paddingVertical:10, borderWidth:1, borderColor:Colors.border, fontFamily:Typography.semiBold, fontSize:13, color:Colors.ink },
  codeJoinBtn: { backgroundColor:Colors.orange, borderRadius:Radius.md, paddingHorizontal:18, justifyContent:'center' },
  codeJoinTxt: { fontFamily:Typography.bold, fontSize:13, color:'#fff' },
  inviteCard: { backgroundColor:Colors.ink, borderRadius:Radius.md, padding:14, flexDirection:'row', alignItems:'center', marginBottom:10 },
  inviteLeft: { flex:1 },
  inviteLabel: { fontFamily:Typography.regular, fontSize:11, color:'rgba(255,255,255,0.5)', marginBottom:2 },
  inviteCode: { fontFamily:Typography.bold, fontSize:22, color:'#fff', letterSpacing:3 },
  inviteHint: { fontFamily:Typography.regular, fontSize:11, color:'rgba(255,255,255,0.5)', marginTop:3 },
  qrBtn: { backgroundColor:'rgba(255,255,255,0.12)', borderRadius:Radius.sm, paddingHorizontal:12, paddingVertical:7 },
  qrBtnTxt: { fontFamily:Typography.bold, fontSize:12, color:'#fff' },
  qrBox: { alignItems:'center', marginBottom:16 },
  qrPlaceholder: { backgroundColor:'#fff', borderRadius:Radius.md, padding:12, alignItems:'center', borderWidth:2, borderColor:Colors.border },
  qrHint: { fontFamily:Typography.regular, fontSize:11.5, color:Colors.textSecondary, marginTop:8 },
  secLabel: { fontFamily:Typography.bold, fontSize:12, color:Colors.textSecondary, textTransform:'uppercase', letterSpacing:0.5, marginBottom:8, marginTop:4 },
  memberCard: { backgroundColor:'#fff', borderRadius:Radius.md, padding:12, flexDirection:'row', alignItems:'center', marginBottom:8, borderWidth:1, borderColor:Colors.border },
  memberAvatar: { width:40, height:40, borderRadius:20, backgroundColor:Colors.orange, alignItems:'center', justifyContent:'center', marginRight:12 },
  memberAvatarTxt: { fontFamily:Typography.bold, fontSize:16, color:'#fff' },
  memberName: { fontFamily:Typography.semiBold, fontSize:14, color:Colors.ink },
  memberRole: { fontFamily:Typography.regular, fontSize:11.5, color:Colors.textSecondary, textTransform:'capitalize' },
  youBadge: { backgroundColor:Colors.orangeFade, borderRadius:Radius.full, paddingHorizontal:10, paddingVertical:3 },
  youTxt: { fontFamily:Typography.bold, fontSize:11, color:Colors.orange },
  totalCard: { backgroundColor:Colors.orangeFade, borderRadius:Radius.sm, padding:12, flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:8 },
  totalLabel: { fontFamily:Typography.medium, fontSize:13, color:Colors.orange },
  totalAmt: { fontFamily:Typography.bold, fontSize:18, color:Colors.orange },
  splitCard: { backgroundColor:'#fff', borderRadius:Radius.sm, padding:12, flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:8, borderWidth:1, borderColor:Colors.border },
  splitName: { fontFamily:Typography.semiBold, fontSize:14, color:Colors.ink },
  splitRight: { alignItems:'flex-end' },
  splitAmt: { fontFamily:Typography.bold, fontSize:15, color:Colors.ink },
  splitPaid: { color:'#16A34A' },
  paidLbl: { fontFamily:Typography.regular, fontSize:11, color:'#16A34A' },
  owesLbl: { fontFamily:Typography.regular, fontSize:11, color:Colors.amber },
  scanBtn: { borderRadius:Radius.md, padding:13, alignItems:'center', borderWidth:1.5, borderColor:Colors.ink, marginTop:12 },
  scanBtnTxt: { fontFamily:Typography.bold, fontSize:13.5, color:Colors.ink },
  cancelScan: { position:'absolute', bottom:48, alignSelf:'center', backgroundColor:'#000', borderRadius:Radius.full, paddingHorizontal:24, paddingVertical:12 },
  cancelScanTxt: { fontFamily:Typography.bold, fontSize:14, color:'#fff' },
});
