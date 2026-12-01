/**
 * OffersScreen — Live Coupon Engine
 * Fetches real coupons from Swiggy MCP, auto-selects best for user's payment mode
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, TextInput, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from '../../utils/haptics';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import api from '../../services/api';

interface Coupon {
  id: string;
  title: string;
  description: string;
  discount_type: 'percentage' | 'flat' | 'free_delivery';
  discount_value: number;
  max_discount: number | null;
  min_order: number;
  payment_modes: string[];
  coupon_code: string;
  valid_until: string | null;
  is_best?: boolean;
}

interface CouponCardProps {
  coupon: Coupon;
  onApply: (c: Coupon) => void;
  paymentMode: string;
}

const PAYMENT_LABELS: Record<string, string> = {
  upi: 'UPI', credit_card: 'Credit Card', debit_card: 'Debit Card', wallet: 'Wallet',
};
const PAYMENT_ICONS: Record<string, string> = {
  upi: '📲', credit_card: '💳', debit_card: '🏦', wallet: '👜',
};

function savingsText(c: Coupon, orderAmt: number): string {
  if (c.discount_type === 'free_delivery') return 'Free delivery';
  if (c.discount_type === 'flat') return `Save ₹${c.discount_value}`;
  const pct = c.discount_value;
  const raw = Math.round((orderAmt * pct) / 100);
  const capped = c.max_discount ? Math.min(raw, c.max_discount) : raw;
  return `Save ₹${capped} (${pct}% off)`;
}

function CouponCard({ coupon, onApply, paymentMode }: CouponCardProps) {
  const modeMatch = coupon.payment_modes.length === 0 || coupon.payment_modes.includes(paymentMode);
  return (
    <View style={[cc.wrap, coupon.is_best && cc.bestWrap]}>
      {coupon.is_best && <View style={cc.bestBadge}><Text style={cc.bestTxt}>BEST FOR YOU ✨</Text></View>}
      <View style={cc.row}>
        <View style={cc.codeBox}>
          <Text style={cc.code}>{coupon.coupon_code}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={cc.title}>{coupon.title}</Text>
          {coupon.description ? <Text style={cc.desc}>{coupon.description}</Text> : null}
          {coupon.min_order > 0 && (
            <Text style={cc.cond}>Min order ₹{coupon.min_order}</Text>
          )}
          {coupon.payment_modes.length > 0 && (
            <View style={cc.modes}>
              {coupon.payment_modes.map(m => (
                <View key={m} style={[cc.modePill, !modeMatch && cc.modePillDim]}>
                  <Text style={cc.modeTxt}>{PAYMENT_ICONS[m]} {PAYMENT_LABELS[m] || m}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        <TouchableOpacity
          style={[cc.applyBtn, !modeMatch && cc.applyBtnDim]}
          onPress={() => onApply(coupon)}
        >
          <Text style={[cc.applyTxt, !modeMatch && cc.applyTxtDim]}>Apply</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const cc = StyleSheet.create({
  wrap: { backgroundColor: '#fff', borderRadius: Radius.md, padding: 14, marginBottom: 10, borderWidth: 1.5, borderColor: Colors.border },
  bestWrap: { borderColor: Colors.orange, borderWidth: 2 },
  bestBadge: { backgroundColor: Colors.orangeFade, borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start', marginBottom: 8 },
  bestTxt: { fontFamily: Typography.bold, fontSize: 10, color: Colors.orange, letterSpacing: 0.4 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  codeBox: { backgroundColor: Colors.surface, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: Colors.border, borderStyle: 'dashed' },
  code: { fontFamily: Typography.bold, fontSize: 13, color: Colors.ink, letterSpacing: 1 },
  title: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.ink, marginBottom: 3 },
  desc: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginBottom: 3 },
  cond: { fontFamily: Typography.regular, fontSize: 11, color: Colors.amber, marginTop: 2 },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 5 },
  modePill: { backgroundColor: Colors.surface, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  modePillDim: { opacity: 0.4 },
  modeTxt: { fontFamily: Typography.medium, fontSize: 10.5, color: Colors.textSecondary },
  applyBtn: { backgroundColor: Colors.orange, borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: 7, marginLeft: 8, alignSelf: 'center' },
  applyBtnDim: { backgroundColor: Colors.border },
  applyTxt: { fontFamily: Typography.bold, fontSize: 12, color: '#fff' },
  applyTxtDim: { color: Colors.textSecondary },
});

export default function OffersScreen() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [orderAmt, setOrderAmt] = useState('');
  const [paymentMode, setPaymentMode] = useState('upi');
  const [activeTab, setActiveTab] = useState<'food' | 'grocery'>('food');
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [savings, setSavings] = useState<number | null>(null);

  const rankCoupons = useCallback((list: Coupon[], mode: string, amtStr: string): Coupon[] => {
    const amt = parseFloat(amtStr) || 200;
    let best: Coupon | null = null;
    let bestSaving = 0;
    for (const c of list) {
      if (c.min_order > amt) continue;
      const modeOk = c.payment_modes.length === 0 || c.payment_modes.includes(mode);
      if (!modeOk) continue;
      let saving = 0;
      if (c.discount_type === 'flat') saving = c.discount_value;
      else if (c.discount_type === 'percentage') {
        saving = Math.round((amt * c.discount_value) / 100);
        if (c.max_discount) saving = Math.min(saving, c.max_discount);
      } else if (c.discount_type === 'free_delivery') saving = 40;
      if (saving > bestSaving) { bestSaving = saving; best = c; }
    }
    return list.map(c => ({ ...c, is_best: c.id === best?.id }));
  }, []);

  const fetchCoupons = useCallback(async () => {
    try {
      const { data } = await api.post('/ai/intent', {
        message: activeTab === 'food' ? 'show me best food offers and coupons' : 'show me grocery offers',
      });
      const list: Coupon[] = data.coupons || [];
      setCoupons(rankCoupons(list, paymentMode, orderAmt));
    } catch {
      setCoupons([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeTab, paymentMode, orderAmt, rankCoupons]);

  useEffect(() => { setLoading(true); fetchCoupons(); }, [activeTab]);

  useEffect(() => {
    setCoupons(prev => prev.length ? rankCoupons(prev, paymentMode, orderAmt) : prev);
  }, [paymentMode, orderAmt, rankCoupons]);

  const onRefresh = () => { setRefreshing(true); fetchCoupons(); };

  const handleApply = (c: Coupon) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const amt = parseFloat(orderAmt) || 200;
    let saving = 0;
    if (c.discount_type === 'flat') saving = c.discount_value;
    else if (c.discount_type === 'percentage') {
      saving = Math.round((amt * c.discount_value) / 100);
      if (c.max_discount) saving = Math.min(saving, c.max_discount);
    } else if (c.discount_type === 'free_delivery') saving = 40;
    setAppliedCode(c.coupon_code);
    setSavings(saving);
    Alert.alert('Coupon applied! 🎉', `${c.coupon_code} — You save ₹${saving}${saving === 0 ? ' (free delivery)' : ''}`);
  };

  const PAYMENT_MODES = ['upi', 'credit_card', 'debit_card', 'wallet'];

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <Text style={s.title}>Offers & Coupons</Text>

      {/* Order amount + payment mode */}
      <View style={s.filterBox}>
        <View style={s.amtRow}>
          <Text style={s.label}>Order amount</Text>
          <TextInput
            style={s.amtInput}
            value={orderAmt}
            onChangeText={setOrderAmt}
            placeholder="₹200"
            keyboardType="numeric"
            placeholderTextColor={Colors.textSecondary}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
          {PAYMENT_MODES.map(m => (
            <TouchableOpacity key={m} style={[s.modeChip, paymentMode === m && s.modeChipActive]} onPress={() => setPaymentMode(m)}>
              <Text style={[s.modeChipTxt, paymentMode === m && s.modeChipTxtActive]}>
                {PAYMENT_ICONS[m]} {PAYMENT_LABELS[m]}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        {appliedCode && savings !== null && (
          <View style={s.savedBanner}>
            <Text style={s.savedTxt}>✅ {appliedCode} applied — you save ₹{savings}</Text>
          </View>
        )}
      </View>

      {/* Tabs */}
      <View style={s.tabs}>
        {(['food','grocery'] as const).map(t => (
          <TouchableOpacity key={t} style={[s.tab, activeTab===t && s.tabActive]} onPress={() => setActiveTab(t)}>
            <Text style={[s.tabTxt, activeTab===t && s.tabTxtActive]}>
              {t === 'food' ? '🍜 Food' : '🛒 Grocery'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
      >
        {loading
          ? <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />
          : coupons.length === 0
            ? <Text style={s.empty}>No offers available right now</Text>
            : coupons.map(c => (
                <CouponCard key={c.id} coupon={c} onApply={handleApply} paymentMode={paymentMode} />
              ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.offWhite },
  title: { fontFamily: Typography.bold, fontSize: 22, color: Colors.ink, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  filterBox: { marginHorizontal: 16, backgroundColor: '#fff', borderRadius: Radius.md, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  amtRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: Typography.medium, fontSize: 13, color: Colors.textSecondary },
  amtInput: { fontFamily: Typography.bold, fontSize: 15, color: Colors.ink, borderBottomWidth: 1.5, borderColor: Colors.orange, paddingBottom: 2, minWidth: 80, textAlign: 'right' },
  modeChip: { borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: Colors.surface, marginRight: 8, borderWidth: 1, borderColor: Colors.border },
  modeChipActive: { backgroundColor: Colors.orange, borderColor: Colors.orange },
  modeChipTxt: { fontFamily: Typography.medium, fontSize: 12, color: Colors.textSecondary },
  modeChipTxtActive: { color: '#fff' },
  savedBanner: { marginTop: 10, backgroundColor: Colors.greenPale, borderRadius: Radius.sm, padding: 8 },
  savedTxt: { fontFamily: Typography.semiBold, fontSize: 12.5, color: Colors.green },
  tabs: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 10, backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 3 },
  tab: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: Radius.sm },
  tabActive: { backgroundColor: '#fff' },
  tabTxt: { fontFamily: Typography.medium, fontSize: 13, color: Colors.textSecondary },
  tabTxtActive: { fontFamily: Typography.bold, color: Colors.ink },
  empty: { fontFamily: Typography.regular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center', marginTop: 40 },
});
