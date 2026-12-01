/**
 * RecipeCartScreen — Type a dish → AI parses recipe → pantry cross-check → Instamart cart
 */
import React, { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import {
  View, Text, StyleSheet, ScrollView, TextInput,
  TouchableOpacity, ActivityIndicator, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from '../../utils/haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import api from '../../services/api';
import { addShoppingItems } from '../../services/householdService';

interface Ingredient {
  name: string; qty: string; unit: string;
  in_pantry: boolean;
  product?: { id: string; name: string; price: number; unit: string };
}
interface RecipeResult {
  dish_name: string; servings: number; ingredients: Ingredient[];
  total_cost: number; items_to_buy: number; items_in_pantry: number;
  ai_provider?: string;
  cuisine?: string;
  instructions?: string[];
}

const SUGGESTIONS = ['Butter Chicken', 'Dal Makhani', 'Pasta Arrabiata', 'Omelette', 'Fried Rice', 'Sambar', 'Paneer Tikka', 'Khichdi'];

interface Props {
  onBack?: () => void;
  initialDish?: string;
}

export default function RecipeCartScreen({ onBack, initialDish }: Props) {
  const [query, setQuery]       = useState('');
  const [servings, setServings] = useState('2');
  const [loading, setLoading]   = useState(false);
  const [recipe, setRecipe]     = useState<RecipeResult | null>(null);
  const [adding, setAdding]     = useState(false);
  const [cartAdded, setCartAdded] = useState(false);
  const [savingSharedList, setSavingSharedList] = useState(false);

  const adjustServings = (delta: number) => {
    setServings(current => {
      const count = Number.parseInt(current, 10) || 2;
      return String(Math.min(20, Math.max(1, count + delta)));
    });
  };

  const handleParse = async (dish = query) => {
    const dishName = dish.trim();
    if (!dishName) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setQuery(dishName);
    setLoading(true); setRecipe(null); setCartAdded(false); setSavingSharedList(false);
    try {
      const { data } = await api.post('/recipe/parse', {
        dish_name: dishName,
        servings: parseInt(servings) || 2,
      });
      setRecipe(data);
    } catch (error) {
      const backendError = isAxiosError(error) ? error.response?.data?.error : null;
      Alert.alert(
        'Recipe unavailable',
        typeof backendError === 'string' ? backendError : "Couldn't reach the recipe service. Check the backend and try again."
      );
    } finally { setLoading(false); }
  };

  useEffect(() => {
    if (initialDish?.trim()) void handleParse(initialDish);
  }, [initialDish]);

  const handleAddToCart = async () => {
    if (!recipe) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setAdding(true);
    try {
      await api.post('/recipe/cart', {
        dish_name: recipe.dish_name,
        items: buyableItems.map(i => ({ product_id: i.product!.id, name: i.name, quantity: 1 })),
      });
      setCartAdded(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert('Error', 'Could not add to cart. Please try again.');
    } finally { setAdding(false); }
  };

  const handleAddToSharedList = async () => {
    if (!recipe || toBuy.length === 0) return;
    setSavingSharedList(true);
    try {
      const result = await addShoppingItems(toBuy.map(item => ({
        name: item.name,
        quantity: Number.isFinite(Number(item.qty)) && Number(item.qty) > 0 ? Number(item.qty) : 1,
        unit: item.unit || null,
      })));
      Alert.alert(
        'Shared list updated',
        `${result.added} item${result.added === 1 ? '' : 's'} added${result.skipped ? ` · ${result.skipped} already on the list` : ''}.`
      );
    } catch (error) {
      const backendError = isAxiosError(error) ? error.response?.data?.error : null;
      Alert.alert(
        'Could not update shared list',
        typeof backendError === 'string' ? backendError : 'Create or join a household, then try again.'
      );
    } finally {
      setSavingSharedList(false);
    }
  };

  const toBuy    = recipe?.ingredients.filter(i => !i.in_pantry) ?? [];
  const buyableItems = recipe?.ingredients.filter(i => !i.in_pantry && i.product) ?? [];
  const unavailableCount = toBuy.length - buyableItems.length;
  const inPantry = recipe?.ingredients.filter(i => i.in_pantry)  ?? [];

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.header}>
        {onBack && (
          <TouchableOpacity style={s.backButton} onPress={onBack} hitSlop={{ top:10,bottom:10,left:10,right:10 }}>
            <Text style={s.back}>‹</Text>
          </TouchableOpacity>
        )}
        <View>
          <Text style={s.title}>Recipe & groceries</Text>
          <Text style={s.headerSub}>Review ingredients before adding them</Text>
        </View>
      </View>

      {/* Input */}
      <View style={s.box}>
        <View style={s.row}>
          <View style={s.inputWrap}>
            <TextInput
              style={s.input}
              value={query}
              onChangeText={setQuery}
              placeholder="What would you like to cook?"
              placeholderTextColor={Colors.textTertiary}
              returnKeyType="search"
              onSubmitEditing={() => handleParse()}
              underlineColorAndroid="transparent"
            />
          </View>
          <View style={s.srv}>
            <Text style={s.srvLbl}>SERVES</Text>
            <View style={s.stepper}>
              <TouchableOpacity
                style={s.stepButton}
                onPress={() => adjustServings(-1)}
                disabled={parseInt(servings, 10) <= 1}
                accessibilityLabel="Decrease servings"
              >
                <Text style={[s.step, parseInt(servings, 10) <= 1 && s.stepDisabled]}>−</Text>
              </TouchableOpacity>
              <Text style={s.srvN}>{servings}</Text>
              <TouchableOpacity
                style={s.stepButton}
                onPress={() => adjustServings(1)}
                disabled={parseInt(servings, 10) >= 20}
                accessibilityLabel="Increase servings"
              >
                <Text style={[s.step, parseInt(servings, 10) >= 20 && s.stepDisabled]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <TouchableOpacity
          style={[s.btn, (!query.trim() || loading) && { opacity: 0.55 }]}
          onPress={() => handleParse()}
          disabled={loading || !query.trim()}
        >
          {loading
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text style={s.btnTxt}>Parse Recipe 🍳</Text>}
        </TouchableOpacity>
      </View>

      {/* Suggestions */}
      {!recipe && !loading && (
        <View style={s.suggestions}>
          <Text style={s.suggestionLabel}>QUICK IDEAS</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 12 }}>
            {SUGGESTIONS.map(d => (
              <TouchableOpacity key={d} style={s.chip} onPress={() => setQuery(d)}>
                <Text style={s.chipTxt}>{d}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <ScrollView contentContainerStyle={s.resultsContent} keyboardShouldPersistTaps="handled">
        {recipe && (
          <>
            {/* Summary */}
            <View style={s.sum}>
              <Text style={s.dish}>{recipe.dish_name}</Text>
              {recipe.cuisine && <Text style={s.cuisine}>{recipe.cuisine} · {recipe.servings} servings</Text>}
              {recipe.ai_provider && <Text style={s.aiSource}>Generated by {recipe.ai_provider}</Text>}
              <View style={s.stats}>
                {[
                  { v: String(recipe.ingredients.length), l: 'total', c: '#fff' },
                  { v: String(recipe.items_in_pantry),    l: 'in pantry', c: '#4ADE80' },
                  { v: String(recipe.items_to_buy),       l: 'to buy',    c: Colors.orange },
                  { v: `₹${recipe.total_cost}`,           l: 'cost',      c: '#fff' },
                ].map((st, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && <View style={s.divider} />}
                    <View style={s.stat}>
                      <Text style={[s.statV, { color: st.c }]}>{st.v}</Text>
                      <Text style={s.statL}>{st.l}</Text>
                    </View>
                  </React.Fragment>
                ))}
              </View>
            </View>

            {/* To buy */}
            {toBuy.length > 0 && (
              <>
                <Text style={s.sec}>🛒 Need to buy</Text>
                {toBuy.map((ing, i) => (
                  <View key={i} style={[s.ing, s.ingBuy]}>
                    <View style={s.ingMain}>
                      <Text style={s.ingN} numberOfLines={1}>{ing.name}</Text>
                      <Text style={s.ingQ}>{ing.qty} {ing.unit}</Text>
                    </View>
                    {ing.product && (
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={s.ingP}>₹{ing.product.price}</Text>
                        <Text style={s.ingU}>{ing.product.unit}</Text>
                      </View>
                    )}
                  </View>
                ))}
              </>
            )}

            {/* In pantry */}
            {inPantry.length > 0 && (
              <>
                <Text style={s.sec}>✅ Already in pantry</Text>
                {inPantry.map((ing, i) => (
                  <View key={i} style={[s.ing, s.ingOk]}>
                    <View style={s.ingMain}>
                      <Text style={s.ingN} numberOfLines={1}>{ing.name}</Text>
                      <Text style={[s.ingQ, { color: '#16A34A' }]}>{ing.qty} {ing.unit}</Text>
                    </View>
                    <Text style={s.pantryCheck}>✓</Text>
                  </View>
                ))}
              </>
            )}

            {!!recipe.instructions?.length && (
              <>
                <Text style={s.sec}>How to make it</Text>
                <View style={s.methodCard}>
                  {recipe.instructions.map((step, index) => (
                    <View key={`${index}-${step}`} style={s.methodStep}>
                      <View style={s.stepNumber}>
                        <Text style={s.stepNumberText}>{index + 1}</Text>
                      </View>
                      <Text style={s.methodText}>{step}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            {/* CTA */}
            {unavailableCount > 0 && (
              <Text style={s.unavailable}>
                {unavailableCount} ingredient{unavailableCount === 1 ? '' : 's'} could not be matched on Instamart.
              </Text>
            )}

            {toBuy.length === 0 && (
              <View style={s.allPantry}>
                <Text style={s.allPantryTitle}>You have everything you need</Text>
                <Text style={s.allPantryText}>All recipe ingredients are already in your pantry.</Text>
              </View>
            )}

            {buyableItems.length > 0 && !cartAdded && (
              <TouchableOpacity
                style={[s.cart, adding && { opacity: 0.7 }]}
                onPress={handleAddToCart}
                disabled={adding}
              >
                {adding
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={s.cartTxt}>Add {buyableItems.length} matched items to Instamart →</Text>}
              </TouchableOpacity>
            )}

            {toBuy.length > 0 && (
              <TouchableOpacity
                style={[s.sharedList, savingSharedList && { opacity: 0.65 }]}
                onPress={handleAddToSharedList}
                disabled={savingSharedList}
                accessibilityRole="button"
                accessibilityLabel="Add missing recipe ingredients to the household shopping list"
              >
                {savingSharedList
                  ? <ActivityIndicator color={Colors.ink} />
                  : <Text style={s.sharedListText}>Add missing items to shared list</Text>}
              </TouchableOpacity>
            )}

            {cartAdded && (
              <View style={s.success}>
                <Text style={s.successTxt}>🎉 Cart ready! Open Instamart to checkout.</Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.offWhite },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, gap: 11 },
  backButton: { width: 38, height: 38, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border },
  back: { fontFamily: Typography.regular, fontSize: 30, lineHeight: 32, color: Colors.ink, marginTop: -3 },
  title: { fontFamily: Typography.bold, fontSize: 20, color: Colors.ink },
  headerSub: { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  box: { marginHorizontal: 16, backgroundColor: '#fff', borderRadius: Radius.lg, padding: 13, marginBottom: 14, borderWidth: 1, borderColor: Colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inputWrap: { flex: 1, minWidth: 0, height: 48, borderRadius: Radius.md, backgroundColor: Colors.offWhite, borderWidth: 1, borderColor: Colors.border, justifyContent: 'center', paddingHorizontal: 12 },
  input: { fontFamily: Typography.regular, fontSize: 13, color: Colors.ink, paddingVertical: 0, backgroundColor: 'transparent', includeFontPadding: false, textAlignVertical: 'center' },
  srv: { alignItems: 'center', gap: 3 },
  srvLbl: { fontFamily: Typography.bold, fontSize: 9, color: Colors.textTertiary, letterSpacing: 0.5 },
  stepper: { height: 36, flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.offWhite, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border },
  stepButton: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center' },
  step: { fontFamily: Typography.bold, fontSize: 18, color: Colors.orange },
  stepDisabled: { color: Colors.textTertiary },
  srvN: { fontFamily: Typography.bold, fontSize: 13, color: Colors.ink, minWidth: 20, textAlign: 'center' },
  btn: { backgroundColor: Colors.ink, borderRadius: Radius.md, height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 11 },
  btnTxt: { fontFamily: Typography.bold, fontSize: 14, color: '#fff' },
  suggestions: { marginBottom: 2 },
  suggestionLabel: { fontFamily: Typography.bold, fontSize: 10, color: Colors.textTertiary, letterSpacing: 0.7, paddingHorizontal: 16, marginBottom: 8 },
  chip: { backgroundColor: '#fff', borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8, borderWidth: 1, borderColor: Colors.border },
  chipTxt: { fontFamily: Typography.medium, fontSize: 12.5, color: Colors.ink },
  resultsContent: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 28 },
  sum: { backgroundColor: Colors.ink, borderRadius: Radius.lg, padding: 16, marginBottom: 16 },
  dish: { fontFamily: Typography.bold, fontSize: 20, color: '#fff', marginBottom: 3 },
  cuisine: { fontFamily: Typography.medium, fontSize: 12, color: 'rgba(255,255,255,0.72)', marginBottom: 5 },
  aiSource: { fontFamily: Typography.regular, fontSize: 10, color: 'rgba(255,255,255,0.55)', marginBottom: 14 },
  stats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  statV: { fontFamily: Typography.bold, fontSize: 18, color: '#fff' },
  statL: { fontFamily: Typography.regular, fontSize: 10.5, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  divider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.15)' },
  sec: { fontFamily: Typography.bold, fontSize: 11, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8, marginTop: 8 },
  ing: { borderRadius: Radius.sm, padding: 11, marginBottom: 7, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ingBuy: { backgroundColor: Colors.orangeFade, borderLeftWidth: 3, borderLeftColor: Colors.orange },
  ingOk: { backgroundColor: '#DCFCE7', borderLeftWidth: 3, borderLeftColor: '#16A34A' },
  ingMain: { flex: 1, minWidth: 0 },
  ingN: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.ink },
  ingQ: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  pantryCheck: { fontFamily: Typography.bold, fontSize: 17, color: '#16A34A', marginLeft: 10 },
  ingP: { fontFamily: Typography.bold, fontSize: 13, color: Colors.ink },
  ingU: { fontFamily: Typography.regular, fontSize: 10.5, color: Colors.textSecondary },
  methodCard: { backgroundColor: '#fff', borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: 12, marginBottom: 14 },
  methodStep: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 11 },
  stepNumber: { width: 23, height: 23, borderRadius: Radius.full, backgroundColor: Colors.orangeFade, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  stepNumberText: { fontFamily: Typography.bold, fontSize: 11, color: Colors.orangeDark },
  methodText: { flex: 1, fontFamily: Typography.regular, fontSize: 12.5, lineHeight: 18, color: Colors.ink, paddingTop: 2 },
  allPantry: { backgroundColor: Colors.greenPale, borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(5,150,105,0.15)', padding: 14, marginTop: 12 },
  allPantryTitle: { fontFamily: Typography.bold, fontSize: 13, color: Colors.green },
  allPantryText: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 3 },
  cart: { backgroundColor: Colors.orange, borderRadius: Radius.md, minHeight: 48, paddingHorizontal: 14, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  cartTxt: { fontFamily: Typography.bold, fontSize: 14, color: '#fff', textAlign: 'center' },
  sharedList: { minHeight: 46, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, marginTop: 8, marginBottom: 24 },
  sharedListText: { fontFamily: Typography.bold, fontSize: 13, color: Colors.ink },
  unavailable: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 10, textAlign: 'center', lineHeight: 18 },
  success: { backgroundColor: '#DCFCE7', borderRadius: Radius.md, padding: 14, marginTop: 16, alignItems: 'center' },
  successTxt: { fontFamily: Typography.semiBold, fontSize: 14, color: '#16A34A' },
});
