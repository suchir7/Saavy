/**
 * RecipeCartScreen — Type a dish → AI parses recipe → pantry cross-check → Instamart cart
 */
import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput,
  TouchableOpacity, ActivityIndicator, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import api from '../../services/api';

interface Ingredient {
  name: string; qty: string; unit: string;
  in_pantry: boolean;
  product?: { id: string; name: string; price: number; unit: string };
}
interface RecipeResult {
  dish_name: string; servings: number; ingredients: Ingredient[];
  total_cost: number; items_to_buy: number; items_in_pantry: number;
}

const SUGGESTIONS = ['Butter Chicken', 'Dal Makhani', 'Pasta Arrabiata', 'Omelette', 'Fried Rice', 'Sambar', 'Paneer Tikka', 'Khichdi'];

export default function RecipeCartScreen({ onBack }: { onBack?: () => void }) {
  const [query, setQuery]       = useState('');
  const [servings, setServings] = useState('2');
  const [loading, setLoading]   = useState(false);
  const [recipe, setRecipe]     = useState<RecipeResult | null>(null);
  const [adding, setAdding]     = useState(false);
  const [cartAdded, setCartAdded] = useState(false);

  const handleParse = async () => {
    if (!query.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setLoading(true); setRecipe(null); setCartAdded(false);
    try {
      const { data } = await api.post('/recipe/parse', {
        dish_name: query.trim(),
        servings: parseInt(servings) || 2,
      });
      setRecipe(data);
    } catch {
      Alert.alert('Oops', "Couldn't parse that recipe. Try another dish.");
    } finally { setLoading(false); }
  };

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

  const toBuy    = recipe?.ingredients.filter(i => !i.in_pantry) ?? [];
  const buyableItems = recipe?.ingredients.filter(i => !i.in_pantry && i.product) ?? [];
  const unavailableCount = toBuy.length - buyableItems.length;
  const inPantry = recipe?.ingredients.filter(i => i.in_pantry)  ?? [];

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        {onBack && (
          <TouchableOpacity onPress={onBack} hitSlop={{ top:10,bottom:10,left:10,right:10 }}>
            <Text style={s.back}>← </Text>
          </TouchableOpacity>
        )}
        <Text style={s.title}>Recipe → Cart</Text>
      </View>

      {/* Input */}
      <View style={s.box}>
        <View style={s.row}>
          <TextInput
            style={s.input}
            value={query}
            onChangeText={setQuery}
            placeholder="What do you want to cook?"
            placeholderTextColor={Colors.textSecondary}
            returnKeyType="search"
            onSubmitEditing={handleParse}
          />
          <View style={s.srv}>
            <TouchableOpacity onPress={() => setServings(v => String(Math.max(1, parseInt(v) - 1)))}>
              <Text style={s.step}>−</Text>
            </TouchableOpacity>
            <Text style={s.srvN}>{servings}</Text>
            <TouchableOpacity onPress={() => setServings(v => String(parseInt(v) + 1))}>
              <Text style={s.step}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={s.srvLbl}>servings</Text>
        <TouchableOpacity
          style={[s.btn, (!query.trim() || loading) && { opacity: 0.5 }]}
          onPress={handleParse}
          disabled={loading || !query.trim()}
        >
          {loading
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text style={s.btnTxt}>Parse Recipe 🍳</Text>}
        </TouchableOpacity>
      </View>

      {/* Suggestions */}
      {!recipe && !loading && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          {SUGGESTIONS.map(d => (
            <TouchableOpacity key={d} style={s.chip} onPress={() => setQuery(d)}>
              <Text style={s.chipTxt}>{d}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }}>
        {recipe && (
          <>
            {/* Summary */}
            <View style={s.sum}>
              <Text style={s.dish}>{recipe.dish_name}</Text>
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
                    <View>
                      <Text style={s.ingN}>{ing.name}</Text>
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
                    <Text style={s.ingN}>{ing.name}</Text>
                    <Text style={[s.ingQ, { color: '#16A34A' }]}>{ing.qty} {ing.unit} ✓</Text>
                  </View>
                ))}
              </>
            )}

            {/* CTA */}
            {unavailableCount > 0 && (
              <Text style={s.unavailable}>
                {unavailableCount} ingredient{unavailableCount === 1 ? '' : 's'} could not be matched on Instamart.
              </Text>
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
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  back: { fontSize: 22, color: Colors.ink },
  title: { fontFamily: Typography.bold, fontSize: 22, color: Colors.ink },
  box: { marginHorizontal: 16, backgroundColor: '#fff', borderRadius: Radius.md, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, fontFamily: Typography.regular, fontSize: 14, color: Colors.ink, paddingVertical: 4 },
  srv: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.surface, borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 5 },
  step: { fontFamily: Typography.bold, fontSize: 18, color: Colors.orange },
  srvN: { fontFamily: Typography.bold, fontSize: 14, color: Colors.ink, minWidth: 18, textAlign: 'center' },
  srvLbl: { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, textAlign: 'right', marginTop: 2 },
  btn: { backgroundColor: Colors.ink, borderRadius: Radius.sm, paddingVertical: 11, alignItems: 'center', marginTop: 12 },
  btnTxt: { fontFamily: Typography.bold, fontSize: 14, color: '#fff' },
  chip: { backgroundColor: '#fff', borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8, borderWidth: 1, borderColor: Colors.border },
  chipTxt: { fontFamily: Typography.medium, fontSize: 12.5, color: Colors.ink },
  sum: { backgroundColor: Colors.ink, borderRadius: Radius.md, padding: 16, marginBottom: 16 },
  dish: { fontFamily: Typography.bold, fontSize: 20, color: '#fff', marginBottom: 14 },
  stats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  statV: { fontFamily: Typography.bold, fontSize: 18, color: '#fff' },
  statL: { fontFamily: Typography.regular, fontSize: 10.5, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  divider: { width: 1, height: 32, backgroundColor: 'rgba(255,255,255,0.15)' },
  sec: { fontFamily: Typography.bold, fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 8 },
  ing: { borderRadius: Radius.sm, padding: 11, marginBottom: 7, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ingBuy: { backgroundColor: Colors.orangeFade, borderLeftWidth: 3, borderLeftColor: Colors.orange },
  ingOk: { backgroundColor: '#DCFCE7', borderLeftWidth: 3, borderLeftColor: '#16A34A' },
  ingN: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.ink },
  ingQ: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  ingP: { fontFamily: Typography.bold, fontSize: 13, color: Colors.ink },
  ingU: { fontFamily: Typography.regular, fontSize: 10.5, color: Colors.textSecondary },
  cart: { backgroundColor: Colors.orange, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
  cartTxt: { fontFamily: Typography.bold, fontSize: 15, color: '#fff' },
  unavailable: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 10, textAlign: 'center' },
  success: { backgroundColor: '#DCFCE7', borderRadius: Radius.md, padding: 14, marginTop: 16, alignItems: 'center' },
  successTxt: { fontFamily: Typography.semiBold, fontSize: 14, color: '#16A34A' },
});
