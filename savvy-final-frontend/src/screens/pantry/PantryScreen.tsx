/**
 * PantryScreen — Smart Pantry with Swiggy go-to items + auto-refill
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Alert, Platform, TextInput,
} from 'react-native';
import { isAxiosError } from 'axios';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from '../../utils/haptics';
import { useSavvyStore } from '../../store';
import { Colors, Typography, Radius } from '../../constants/theme';
import { getGoToItems, triggerAutoRefill, GotoItem } from '../../services/instamartService';
import * as PantryService from '../../services/pantryService';
import HouseholdShoppingList from './HouseholdShoppingList';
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

function PantryCard({
  item,
  onRemove,
  onUpdateExpiry,
  onUpdateQuantity,
}: {
  item: PantryItem;
  onRemove: (id: string) => void;
  onUpdateExpiry: (id: string, expiresAt: string | null) => Promise<void>;
  onUpdateQuantity: (id: string, quantity: number) => Promise<void>;
}) {
  const [expiryEditor, setExpiryEditor] = useState(false);
  const [expiryDraft, setExpiryDraft] = useState(item.expiresAt?.slice(0, 10) || '');
  const [quantityEditor, setQuantityEditor] = useState(false);
  const [quantityDraft, setQuantityDraft] = useState(String(item.quantity));
  const pct = item.stockLevel === 'high' ? 0.85 : item.stockLevel === 'medium' ? 0.45 : 0.15;
  const colors = STOCK_COLORS[item.stockLevel];
  const expiryDay = item.expiresAt ? new Date(`${item.expiresAt.slice(0, 10)}T00:00:00`) : null;
  const daysUntilExpiry = expiryDay
    ? Math.ceil((expiryDay.getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
    : null;
  const saveExpiry = async () => {
    const value = expiryDraft.trim();
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      Alert.alert('Invalid date', 'Use YYYY-MM-DD, for example 2026-12-24.');
      return;
    }
    try {
      await onUpdateExpiry(item.id, value || null);
      setExpiryEditor(false);
    } catch {
      Alert.alert('Could not update expiry', 'Check the date and try again.');
    }
  };
  const saveQuantity = async () => {
    const quantity = Number(quantityDraft);
    if (!Number.isFinite(quantity) || quantity < 0) {
      Alert.alert('Invalid quantity', 'Enter a quantity of zero or more.');
      return;
    }
    try {
      await onUpdateQuantity(item.id, quantity);
      setQuantityEditor(false);
    } catch {
      Alert.alert('Could not update stock', 'The available quantity cannot exceed the recorded total stock.');
    }
  };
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
          <Text style={card.days}>Stock ~{item.daysLeft}d</Text>
          <TouchableOpacity onPress={() => setQuantityEditor(value => !value)} accessibilityRole="button" accessibilityLabel={`Edit ${item.name} quantity`}>
            <Text style={card.qtyAction}>{quantityEditor ? 'Cancel' : 'Edit stock'}</Text>
          </TouchableOpacity>
        </View>
      </View>
      <View style={card.barBg}>
        <View style={[card.barFill, { width: `${Math.round(pct * 100)}%` as any, backgroundColor: colors.bar }]} />
      </View>
      <View style={card.expiryRow}>
        <Text style={card.expiryText}>
          {daysUntilExpiry === null
            ? 'Expiry not set'
            : daysUntilExpiry < 0
              ? 'Past expiry date'
              : daysUntilExpiry === 0
                ? 'Expires today'
                : `Expires in ${daysUntilExpiry}d`}
        </Text>
        <TouchableOpacity
          onPress={() => setExpiryEditor(value => !value)}
          accessibilityRole="button"
          accessibilityLabel={item.expiresAt ? 'Edit expiry date' : 'Set expiry date'}
        >
          <Text style={card.expiryAction}>{expiryEditor ? 'Cancel' : item.expiresAt ? 'Edit' : 'Set date'}</Text>
        </TouchableOpacity>
        {onRemove && (
          <TouchableOpacity onPress={() => onRemove(item.id)} accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`}>
            <Text style={card.remove}>×</Text>
          </TouchableOpacity>
        )}
      </View>
      {expiryEditor && (
        <View style={card.expiryEditor}>
          <TextInput
            style={card.expiryInput}
            value={expiryDraft}
            onChangeText={setExpiryDraft}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={Colors.textTertiary}
            maxLength={10}
            accessibilityLabel="Pantry item expiry date"
          />
          <TouchableOpacity onPress={saveExpiry} style={card.expirySave} accessibilityRole="button">
            <Text style={card.expirySaveText}>Save</Text>
          </TouchableOpacity>
        </View>
      )}
      {quantityEditor && (
        <View style={card.expiryEditor}>
          <TextInput
            style={card.expiryInput}
            value={quantityDraft}
            onChangeText={setQuantityDraft}
            keyboardType="decimal-pad"
            placeholder="Current quantity"
            placeholderTextColor={Colors.textTertiary}
            accessibilityLabel="Current pantry quantity"
          />
          <TouchableOpacity onPress={saveQuantity} style={card.expirySave} accessibilityRole="button">
            <Text style={card.expirySaveText}>Save stock</Text>
          </TouchableOpacity>
        </View>
      )}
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
  qtyAction: { fontFamily: Typography.bold, fontSize: 9.5, color: Colors.ink, marginTop: 3 },
  days: { fontFamily: Typography.regular, fontSize: 10.5, color: Colors.textSecondary },
  barBg: { height: 4, backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: 2 },
  barFill: { height: 4, borderRadius: 2 },
  expiryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  expiryText: { flex: 1, fontFamily: Typography.medium, fontSize: 10.5, color: Colors.textSecondary },
  expiryAction: { fontFamily: Typography.bold, fontSize: 10.5, color: Colors.ink },
  remove: { fontFamily: Typography.regular, fontSize: 19, lineHeight: 20, color: Colors.red },
  expiryEditor: { flexDirection: 'row', gap: 8, marginTop: 8 },
  expiryInput: { flex: 1, height: 36, paddingHorizontal: 10, borderRadius: Radius.sm, backgroundColor: Colors.white, fontFamily: Typography.regular, fontSize: 12, color: Colors.ink },
  expirySave: { justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radius.sm, backgroundColor: Colors.ink },
  expirySaveText: { fontFamily: Typography.bold, fontSize: 11, color: Colors.white },
});

interface PantryScreenProps {
  onRecipeSelected: (dishName: string) => void;
  onOpenHousehold: () => void;
}

function getApiError(error: unknown, fallback: string): string {
  if (isAxiosError(error)) {
    const message = error.response?.data?.error;
    if (typeof message === 'string') return message;
  }
  return fallback;
}

export default function PantryScreen({ onRecipeSelected, onOpenHousehold }: PantryScreenProps) {
  const { pantryItems, pantryLoading, loadPantry, removePantryItem } = useSavvyStore();
  const [gotoItems, setGotoItems] = useState<GotoItem[]>([]);
  const [gotoLoading, setGotoLoading] = useState(false);
  const [refilling, setRefilling] = useState(false);
  const [activeTab, setActiveTab] = useState<'pantry' | 'shopping' | 'goto'>('pantry');
  const [refreshing, setRefreshing] = useState(false);
  const [gotoError, setGotoError] = useState('');
  const [mealSuggestions, setMealSuggestions] = useState<PantryService.MealSuggestion[]>([]);
  const [mealProvider, setMealProvider] = useState('');
  const [mealLoading, setMealLoading] = useState(false);
  const [mealError, setMealError] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newQuantity, setNewQuantity] = useState('1');
  const [newUnit, setNewUnit] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [shoppingRefreshToken, setShoppingRefreshToken] = useState(0);

  const lowStock = pantryItems.filter(i => i.stockLevel === 'low');
  const byCategory = pantryItems.reduce((acc, item) => {
    if (!acc[item.category]) acc[item.category] = [];
    acc[item.category].push(item);
    return acc;
  }, {} as Record<string, PantryItem[]>);

  const loadGotoItems = useCallback(async () => {
    setGotoLoading(true);
    setGotoError('');
    try {
      setGotoItems(await getGoToItems());
    } catch (error) {
      setGotoError(getApiError(error, 'Could not load Go-To Items. Check your connection and retry.'));
    }
    finally { setGotoLoading(false); }
  }, []);

  useEffect(() => { void loadPantry(); }, [loadPantry]);

  useEffect(() => {
    if (activeTab === 'goto') void loadGotoItems();
  }, [activeTab, loadGotoItems]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (activeTab === 'goto') await loadGotoItems();
      else if (activeTab === 'pantry') await loadPantry();
      else setShoppingRefreshToken(value => value + 1);
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, loadGotoItems, loadPantry]);

  const handleAddGotoItem = async (item: GotoItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await PantryService.addPantryItem({
        name: item.name,
        category: item.category || 'Grocery',
        unit: item.unit || 'pcs',
        total_qty: 1,
        instamart_item_id: item.id,
        auto_refill: true,
      });
      await Promise.all([loadPantry(), loadGotoItems()]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      Alert.alert('Could not add pantry item', getApiError(error, 'Create or join a household before adding pantry items.'));
    }
  };

  const handleAddPantryItem = async () => {
    const cleanName = newName.trim();
    const quantity = Number(newQuantity);
    if (!cleanName || !Number.isFinite(quantity) || quantity <= 0 ||
        (newExpiry.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(newExpiry.trim()))) {
      Alert.alert('Check the item details', 'Enter a name, positive quantity, and expiry date in YYYY-MM-DD format.');
      return;
    }
    setSavingItem(true);
    try {
      await PantryService.addPantryItem({
        name: cleanName,
        category: newCategory.trim() || 'Other',
        unit: newUnit.trim() || 'units',
        total_qty: quantity,
        expires_at: newExpiry.trim() || null,
      });
      setNewName('');
      setNewQuantity('1');
      setNewUnit('');
      setNewCategory('');
      setNewExpiry('');
      setShowAddForm(false);
      await loadPantry();
    } catch (error) {
      Alert.alert('Could not add pantry item', getApiError(error, 'Check your connection and try again.'));
    } finally {
      setSavingItem(false);
    }
  };

  const handleUpdateExpiry = async (id: string, expiresAt: string | null) => {
    await PantryService.updatePantryItem(id, { expires_at: expiresAt });
    await loadPantry();
  };

  const handleUpdateQuantity = async (id: string, quantity: number) => {
    await PantryService.updatePantryItem(id, { current_qty: quantity });
    await loadPantry();
  };

  const handleRemovePantryItem = (id: string) => {
    const item = pantryItems.find(pantryItem => pantryItem.id === id);
    Alert.alert('Remove pantry item?', `Remove ${item?.name || 'this item'} from your pantry?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await removePantryItem(id);
          } catch {
            Alert.alert('Could not remove item', 'Your pantry was refreshed. Please try again.');
          }
        },
      },
    ]);
  };

  const handleMealSuggestions = async () => {
    setMealLoading(true);
    setMealError('');
    setMealSuggestions([]);
    try {
      const result = await PantryService.getMealSuggestions();
      setMealSuggestions(result.suggestions);
      setMealProvider(result.ai_provider);
    } catch (error) {
      setMealError(getApiError(error, 'Could not get meal suggestions. Check your connection and try again.'));
    } finally {
      setMealLoading(false);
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
        {(['pantry', 'shopping', 'goto'] as const).map(t => (
          <TouchableOpacity key={t} style={[s.tab, activeTab === t && s.tabActive]} onPress={() => setActiveTab(t)}>
            <Text style={[s.tabTxt, activeTab === t && s.tabTxtActive]}>
              {t === 'pantry' ? '🏠 Pantry' : t === 'shopping' ? '🛒 Shared list' : '⭐ Go-To'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
      >
        {activeTab === 'shopping' ? (
          <HouseholdShoppingList onOpenHousehold={onOpenHousehold} refreshToken={shoppingRefreshToken} />
        ) : activeTab === 'pantry' ? (
          <>
            <View style={s.mealCard}>
              <View style={s.mealCardHeading}>
                <View style={{ flex: 1 }}>
                  <Text style={s.mealTitle}>Cook with what you have</Text>
                  <Text style={s.mealSubtitle}>
                    {pantryItems.some(item => item.expiresAt)
                      ? 'AI suggestions prioritize fresh, soon-to-expire ingredients.'
                      : 'Get AI meal ideas matched to your household pantry.'}
                  </Text>
                </View>
                <Text style={s.mealIcon}>🍳</Text>
              </View>
              <TouchableOpacity
                style={[s.mealButton, (mealLoading || pantryItems.length === 0) && { opacity: 0.6 }]}
                onPress={handleMealSuggestions}
                disabled={mealLoading || pantryItems.length === 0}
                accessibilityRole="button"
                accessibilityLabel="Suggest meals using my pantry"
              >
                {mealLoading
                  ? <ActivityIndicator size="small" color={Colors.white} />
                  : <Text style={s.mealButtonText}>Suggest meals</Text>}
              </TouchableOpacity>
              {mealError ? <Text style={s.mealError}>{mealError}</Text> : null}
              {mealProvider ? <Text style={s.providerText}>Generated by {mealProvider}</Text> : null}
            </View>

            {mealSuggestions.map(suggestion => (
              <TouchableOpacity
                key={suggestion.dish_name}
                style={s.suggestionCard}
                onPress={() => onRecipeSelected(suggestion.dish_name)}
                accessibilityRole="button"
                accessibilityLabel={`Review recipe for ${suggestion.dish_name}`}
              >
                <View style={s.suggestionHeader}>
                  <Text style={s.suggestionDish}>{suggestion.dish_name}</Text>
                  <Text style={s.suggestionArrow}>›</Text>
                </View>
                <Text style={s.suggestionReason}>{suggestion.reason}</Text>
                <Text style={s.suggestionIngredients}>Uses: {suggestion.uses_ingredients.join(', ')}</Text>
                <Text style={s.suggestionAction}>Review recipe and missing groceries</Text>
              </TouchableOpacity>
            ))}

            <View style={s.pantryActions}>
              <Text style={s.sectionNote}>Your household stock and expiry dates</Text>
              <TouchableOpacity
                style={s.addPantryButton}
                onPress={() => setShowAddForm(value => !value)}
                accessibilityRole="button"
                accessibilityLabel={showAddForm ? 'Cancel adding pantry item' : 'Add pantry item'}
              >
                <Text style={s.addPantryText}>{showAddForm ? 'Cancel' : '+ Add item'}</Text>
              </TouchableOpacity>
            </View>

            {showAddForm && (
              <View style={s.addCard}>
                <TextInput style={s.formInput} value={newName} onChangeText={setNewName} placeholder="Item name" placeholderTextColor={Colors.textTertiary} maxLength={120} accessibilityLabel="Pantry item name" />
                <View style={s.formRow}>
                  <TextInput style={s.formQuantity} value={newQuantity} onChangeText={setNewQuantity} placeholder="Quantity" placeholderTextColor={Colors.textTertiary} keyboardType="decimal-pad" accessibilityLabel="Pantry item quantity" />
                  <TextInput style={s.formUnit} value={newUnit} onChangeText={setNewUnit} placeholder="Unit (kg, pcs…)" placeholderTextColor={Colors.textTertiary} maxLength={20} accessibilityLabel="Pantry item unit" />
                </View>
                <View style={s.formRow}>
                  <TextInput style={s.formUnit} value={newCategory} onChangeText={setNewCategory} placeholder="Category (optional)" placeholderTextColor={Colors.textTertiary} maxLength={80} accessibilityLabel="Pantry item category" />
                  <TextInput style={s.formUnit} value={newExpiry} onChangeText={setNewExpiry} placeholder="Expiry YYYY-MM-DD" placeholderTextColor={Colors.textTertiary} maxLength={10} accessibilityLabel="Pantry item expiry date" />
                </View>
                <TouchableOpacity style={[s.savePantryButton, savingItem && { opacity: 0.6 }]} onPress={handleAddPantryItem} disabled={savingItem}>
                  <Text style={s.savePantryText}>{savingItem ? 'Saving…' : 'Save to pantry'}</Text>
                </TouchableOpacity>
              </View>
            )}

            {pantryLoading ? (
              <ActivityIndicator style={{ marginTop: 24 }} color={Colors.orange} />
            ) : pantryItems.length === 0 ? (
              <View style={s.emptyState}>
                <Text style={s.emptyTitle}>Your pantry is empty</Text>
                <Text style={s.emptyText}>Add pantry items or start with your frequently ordered groceries. A household is required to share stock.</Text>
                <TouchableOpacity style={s.emptyAction} onPress={onOpenHousehold}>
                  <Text style={s.emptyActionText}>Set up a household</Text>
                </TouchableOpacity>
              </View>
            ) : Object.entries(byCategory).map(([cat, items]) => (
              <View key={cat} style={{ marginBottom: 16 }}>
                <Text style={s.catLabel}>{cat}</Text>
                {items.map(item => (
                  <PantryCard
                    key={item.id}
                    item={item}
                    onRemove={handleRemovePantryItem}
                    onUpdateExpiry={handleUpdateExpiry}
                    onUpdateQuantity={handleUpdateQuantity}
                  />
                ))}
              </View>
            ))}
          </>
        ) : (
          gotoLoading
            ? <ActivityIndicator style={{ marginTop: 40 }} color={Colors.orange} />
            : (
              <>
                <Text style={s.sectionNote}>Items you order frequently on Swiggy Instamart</Text>
                {gotoError ? (
                  <View style={s.emptyState}>
                    <Text style={s.errorText}>{gotoError}</Text>
                    <TouchableOpacity onPress={() => void loadGotoItems()}><Text style={s.retryText}>Try again</Text></TouchableOpacity>
                  </View>
                ) : null}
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
                {!gotoError && gotoItems.length === 0 && (
                  <View style={s.emptyState}><Text style={s.emptyText}>No Go-To Items available yet.</Text></View>
                )}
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
  pantryActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  addPantryButton: { backgroundColor: Colors.ink, paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.full },
  addPantryText: { fontFamily: Typography.bold, fontSize: 11, color: Colors.white },
  addCard: { backgroundColor: Colors.white, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: 12, marginBottom: 16, gap: 8 },
  formInput: { height: 42, borderRadius: Radius.sm, backgroundColor: Colors.offWhite, paddingHorizontal: 10, fontFamily: Typography.regular, fontSize: 13, color: Colors.ink },
  formRow: { flexDirection: 'row', gap: 8 },
  formQuantity: { width: 90, height: 40, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, fontFamily: Typography.regular, fontSize: 12, color: Colors.ink },
  formUnit: { flex: 1, height: 40, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 10, fontFamily: Typography.regular, fontSize: 12, color: Colors.ink },
  savePantryButton: { backgroundColor: Colors.orange, borderRadius: Radius.sm, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  savePantryText: { fontFamily: Typography.bold, fontSize: 12, color: Colors.white },
  mealCard: { padding: 14, marginBottom: 12, backgroundColor: Colors.ink, borderRadius: Radius.md },
  mealCardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  mealTitle: { fontFamily: Typography.bold, fontSize: 15, color: Colors.white },
  mealSubtitle: { fontFamily: Typography.regular, fontSize: 11, lineHeight: 16, color: 'rgba(255,255,255,0.68)', marginTop: 4 },
  mealIcon: { fontSize: 28 },
  mealButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.orange, borderRadius: Radius.sm, paddingHorizontal: 12 },
  mealButtonText: { fontFamily: Typography.bold, fontSize: 12, color: Colors.white },
  mealError: { fontFamily: Typography.medium, fontSize: 11, lineHeight: 16, color: '#FFD2C5', marginTop: 8 },
  errorText: { fontFamily: Typography.medium, fontSize: 11, lineHeight: 16, color: Colors.red, marginTop: 8 },
  providerText: { fontFamily: Typography.regular, fontSize: 9, color: 'rgba(255,255,255,0.48)', marginTop: 7 },
  suggestionCard: { backgroundColor: Colors.white, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: 13, marginBottom: 8 },
  suggestionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  suggestionDish: { flex: 1, fontFamily: Typography.bold, fontSize: 14, color: Colors.ink },
  suggestionArrow: { fontFamily: Typography.regular, fontSize: 22, color: Colors.orange },
  suggestionReason: { fontFamily: Typography.regular, fontSize: 11.5, lineHeight: 17, color: Colors.textSecondary, marginTop: 4 },
  suggestionIngredients: { fontFamily: Typography.medium, fontSize: 10.5, lineHeight: 15, color: Colors.green, marginTop: 5 },
  suggestionAction: { fontFamily: Typography.bold, fontSize: 10.5, color: Colors.orange, marginTop: 7 },
  emptyState: { backgroundColor:'#fff', borderRadius:Radius.md, borderWidth:1, borderColor:Colors.border, padding:18, marginTop:12 },
  emptyAction: { alignSelf: 'flex-start', marginTop: 12, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: Colors.ink, borderRadius: Radius.sm },
  emptyActionText: { fontFamily: Typography.bold, fontSize: 11, color: Colors.white },
  retryText: { fontFamily: Typography.bold, fontSize: 11, color: Colors.orange, marginTop: 8 },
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
