/**
 * PantryScreen — Smart Pantry with Swiggy go-to items + auto-refill
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Alert, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSavvyStore } from '../../store';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { getGoToItems, triggerAutoRefill, GotoItem } from '../../services/instamartService';
import { addPantryItem } from '../../services/pantryService';
import { PantryItem } from '../../types';

const EMOJI_MAP: Record<string, string> = {
  rice:'🌾', dal:'🟡', milk:'🥛', oil:'🫙', atta:'🌾',
  flour:'🌾', onion:'🧅', tomato:'🍅', egg:'🥚', butter:'🧈',
  bread:'🍞', sugar:'🍬', salt:'🧂', tea:'🍵', coffee:'☕',
};
function getEmoji(name: string) {
  const key = name.toLowerCase().split(' ')[0];
  return EMOJI_MAP[key] ?? '📦';
}

const STOCK_COLORS = {
  high:   { bar: Colors.green,  bg: Colors.greenPale,  text: Colors.green },
  medium: { bar: Colors.amber,  bg: Colors.amberPale,  text: Colors.amber },
  low:    { bar: Colors.red,    bg: Colors.redPale,    text: Colors.red },
};

function PantryCard({ item, onRemove }: { item: PantryItem; onRemove: (id: string) => void }) {
  const pct = item.stockLevel === 'high' ? 0.85 : item.stockLevel === 'medium' ? 0.45 : 0.15;
  const colors = STOCK_COLORS[item.stockLevel];
  return (
    <View style={[card.wrap, { backgroundColor: colors.bg }]}>
      <View style={card.row}>
        <Text style={card.emoji}>{getEmoji(item.name)}</Text>
        <View style={card.info}>
          <Text style={card.name}>{item.name}</Text>
          <Text style={card.sub}>{item.category}</Text>
        </View>
        <View style={card.right}>
          <Text style={[card.qty, { color: colors.text }]}>{item.quantity}{item.unit}</Text>
          <Text style={card.days}>{item.daysLeft}d left</Text>
        </View>
      </View>
      <View style={card.barBg}>
        <View style={[card.barFill, { width: `${Math.round(pct * 100)}%` as any, backgroundColor: colors.bar }]} />
      </View>
    </View>
  );
}

const card = StyleSheet.create({
  wrap: { borderRadius: Radius.md, padding: 12, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  emoji: { fontSize: 24, marginRight: 10 },
  info: { flex: 1 },
  name: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.ink },
  sub: { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, marginTop: 1 },
  right: { alignItems: 'flex-end' },
  qty: { fontFamily: Typography.bold, fontSize: 13 },
  days: { fontFamily: Typography.regular, fontSize: 10.5, color: Colors.textSecondary },
  barBg: { height: 4, backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: 2 },
  barFill: { height: 4, borderRadius: 2 },
});

export default function PantryScreen() {
  const { pantryItems, pantryLoading, loadPantry, removePantryItem } = useSavvyStore();
  const [gotoItems, setGotoItems] = useState<GotoItem[]>([]);
  const [gotoLoading, setGotoLoading] = useState(false);
  const [refilling, setRefilling] = useState(false);
  const [activeTab, setActiveTab] = useState<'pantry' | 'goto'>('pantry');
  const [refreshing, setRefreshing] = useState(false);

  const lowStock = pantryItems.filter(i => i.stockLevel === 'low');
  const byCategory = pantryItems.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {} as Record<string, PantryItem[]>);

  useEffect(() => { loadPantry(); }, []);

  useEffect(() => {
    if (activeTab === 'goto') loadGotoItems();
  }, [activeTab]);

  const loadGotoItems = async () => {
    setGotoLoading(true);
    try { setGotoItems(await getGoToItems()); } catch { /* fallback to empty */ }
    finally { setGotoLoading(false); }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadPantry();
    if (activeTab === 'goto') await loadGotoItems();
    setRefreshing(false);
  }, [activeTab]);

  const handleAddGotoItem = async (item: GotoItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await addPantryItem({
        name: item.name,
        category: item.category || 'Grocery',
        unit: item.unit || 'pcs',
        total_qty: 1,
        instamart_item_id: item.id,
        auto_refill: true,
      });
      await Promise.all([loadPantry(), loadGotoItems()]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert('Household required', 'Create or join a household in Split Bills before adding pantry items.');
    }
  };

  const handleAutoRefill = async () => {
    if (lowStock.length === 0) { Alert.alert('All good!', 'Nothing is low on stock right now.'); return; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setRefilling(true);
    try {
      const result = await triggerAutoRefill();
      Alert.alert('Cart ready! 🛒', `Added ${result.items?.length || 0} items to your Instamart cart.`);
    } catch {
      Alert.alert('Error', 'Could not build auto-refill cart. Please try again.');
    } finally { setRefilling(false); }
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.title}>My Pantry</Text>
        {lowStock.length > 0 && (
          <TouchableOpacity style={s.refillBtn} onPress={handleAutoRefill} disabled={refilling}>
            {refilling
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={s.refillTxt}>Auto-Refill {lowStock.length} →</Text>}
          </TouchableOpacity>
        )}
      </View>

      {/* Tabs */}
      <View style={s.tabs}>
        {(['pantry', 'goto'] as const).map(t => (
          <TouchableOpacity key={t} style={[s.tab, activeTab === t && s.tabActive]} onPress={() => setActiveTab(t)}>
            <Text style={[s.tabTxt, activeTab === t && s.tabTxtActive]}>
              {t === 'pantry' ? '🏠 My Pantry' : '⭐ Go-To Items'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
      >
        {activeTab === 'pantry' ? (
          pantryLoading
            ? <ActivityIndicator style={{ marginTop: 40 }} color={Colors.orange} />
            : pantryItems.length === 0
              ? (
                <View style={s.emptyState}>
                  <Text style={s.emptyTitle}>Your pantry is empty</Text>
                  <Text style={s.emptyText}>Add go-to grocery items to start tracking your household stock. Create or join a household in Split Bills first.</Text>
                </View>
              )
              : Object.entries(byCategory).map(([cat, items]) => (
                <View key={cat} style={{ marginBottom: 16 }}>
                  <Text style={s.catLabel}>{cat}</Text>
                  {items.map(item => <PantryCard key={item.id} item={item} onRemove={removePantryItem} />)}
                </View>
              ))
        ) : (
          gotoLoading
            ? <ActivityIndicator style={{ marginTop: 40 }} color={Colors.orange} />
            : (
              <>
                <Text style={s.sectionNote}>Items you order frequently on Swiggy Instamart</Text>
                {gotoItems.map(item => (
                  <View key={item.id} style={goto.card}>
                    <View style={goto.left}>
                      <Text style={goto.name}>{item.name}</Text>
                      <Text style={goto.unit}>{item.unit} · {item.category}</Text>
                    </View>
                    <View style={goto.right}>
                      <Text style={goto.price}>₹{item.price}</Text>
                      {item.mrp > item.price && (
                        <Text style={goto.mrp}>₹{item.mrp}</Text>
                      )}
                      {item.already_in_pantry
                        ? <Text style={goto.inPantry}>In pantry ✓</Text>
                        : <TouchableOpacity style={goto.addBtn} onPress={() => handleAddGotoItem(item)}>
                            <Text style={goto.addTxt}>+ Add</Text>
                          </TouchableOpacity>}
                    </View>
                  </View>
                ))}
              </>
            )
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.offWhite },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  title: { fontFamily: Typography.bold, fontSize: 22, color: Colors.ink },
  refillBtn: { backgroundColor: Colors.orange, borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 7 },
  refillTxt: { fontFamily: Typography.bold, fontSize: 12, color: '#fff' },
  tabs: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 3 },
  tab: { flex: 1, paddingVertical: 7, alignItems: 'center', borderRadius: Radius.sm },
  tabActive: { backgroundColor: '#fff', ...Platform.select({ ios: { shadowColor:'#000', shadowOpacity:0.08, shadowRadius:4, shadowOffset:{width:0,height:2} }, android:{elevation:2} }) },
  tabTxt: { fontFamily: Typography.medium, fontSize: 12.5, color: Colors.textSecondary },
  tabTxtActive: { fontFamily: Typography.bold, color: Colors.ink },
  scroll: { flex: 1 },
  catLabel: { fontFamily: Typography.bold, fontSize: 11, color: Colors.textSecondary, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  sectionNote: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginBottom: 12 },
  emptyState: { backgroundColor:'#fff', borderRadius:Radius.md, borderWidth:1, borderColor:Colors.border, padding:18, marginTop:12 },
  emptyTitle: { fontFamily:Typography.bold, fontSize:15, color:Colors.ink, marginBottom:6 },
  emptyText: { fontFamily:Typography.regular, fontSize:12, lineHeight:18, color:Colors.textSecondary },
});

const goto = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: Radius.md, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  left: { flex: 1 },
  name: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.ink },
  unit: { fontFamily: Typography.regular, fontSize: 11.5, color: Colors.textSecondary, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 2 },
  price: { fontFamily: Typography.bold, fontSize: 14, color: Colors.ink },
  mrp: { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, textDecorationLine: 'line-through' },
  inPantry: { fontFamily: Typography.medium, fontSize: 11, color: Colors.green },
  addBtn: { backgroundColor: Colors.orangeFade, borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 4 },
  addTxt: { fontFamily: Typography.bold, fontSize: 11, color: Colors.orange },
});
