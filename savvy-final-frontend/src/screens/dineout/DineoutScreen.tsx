/**
 * DineoutScreen — Browse dine-in restaurants via Swiggy Dineout MCP
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import api from '../../services/api';

interface Restaurant {
  id: string; name: string; rating: number;
  cuisine: string; price: number; delivery_time_mins: number;
  discount: string | null; is_veg: boolean;
}

function RestaurantCard({ item, onPress }: { item: Restaurant; onPress: () => void }) {
  return (
    <TouchableOpacity style={c.wrap} onPress={onPress} activeOpacity={0.7}>
      {/* Placeholder image area */}
      <View style={c.imgBox}>
        <Text style={c.imgEmoji}>🍽️</Text>
        {item.discount && (
          <View style={c.badge}><Text style={c.badgeTxt}>{item.discount}</Text></View>
        )}
        {item.is_veg && (
          <View style={c.vegBadge}><Text style={c.vegTxt}>VEG</Text></View>
        )}
      </View>
      <View style={c.info}>
        <Text style={c.name} numberOfLines={1}>{item.name}</Text>
        <Text style={c.cuisine} numberOfLines={1}>{item.cuisine}</Text>
        <View style={c.meta}>
          <Text style={c.rating}>⭐ {item.rating}</Text>
          <Text style={c.dot}>·</Text>
          <Text style={c.meta2}>🕐 {item.delivery_time_mins} min</Text>
          <Text style={c.dot}>·</Text>
          <Text style={c.meta2}>₹{item.price} avg</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const c = StyleSheet.create({
  wrap: { backgroundColor: '#fff', borderRadius: Radius.md, marginBottom: 12, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border },
  imgBox: { height: 130, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  imgEmoji: { fontSize: 48 },
  badge: { position: 'absolute', bottom: 8, left: 8, backgroundColor: Colors.orange, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 },
  badgeTxt: { fontFamily: Typography.bold, fontSize: 11, color: '#fff' },
  vegBadge: { position: 'absolute', top: 8, right: 8, backgroundColor: '#16A34A', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  vegTxt: { fontFamily: Typography.bold, fontSize: 10, color: '#fff' },
  info: { padding: 12 },
  name: { fontFamily: Typography.bold, fontSize: 15, color: Colors.ink },
  cuisine: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 4 },
  rating: { fontFamily: Typography.semiBold, fontSize: 12, color: Colors.ink },
  dot: { color: Colors.textSecondary },
  meta2: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary },
});

const CUISINES = ['All', 'Biryani', 'South Indian', 'Chinese', 'North Indian', 'Fast Food', 'Pizza'];

export default function DineoutScreen({ onBack }: { onBack?: () => void }) {
  const [query, setQuery]           = useState('');
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading]       = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [searched, setSearched]     = useState(false);

  const search = useCallback(async (q?: string, cuisine?: string) => {
    const searchQ = (q ?? query) + (cuisine && cuisine !== 'All' ? ` ${cuisine}` : '');
    setLoading(true);
    try {
      const { data } = await api.post('/ai/intent', {
        message: `show me dineout restaurants${searchQ ? ` ${searchQ}` : ''}`,
      });
      setRestaurants(data.results || []);
      setSearched(true);
    } catch {
      setRestaurants([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [query]);

  const onRefresh = () => { setRefreshing(true); search(); };

  const filtered = selectedCuisine === 'All'
    ? restaurants
    : restaurants.filter(r => r.cuisine.toLowerCase().includes(selectedCuisine.toLowerCase()));

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        {onBack && (
          <TouchableOpacity onPress={onBack} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={s.back}>← </Text>
          </TouchableOpacity>
        )}
        <Text style={s.title}>Dineout 🍽️</Text>
      </View>

      {/* Search */}
      <View style={s.searchRow}>
        <TextInput
          style={s.input}
          value={query}
          onChangeText={setQuery}
          placeholder="Search restaurants, cuisines..."
          placeholderTextColor={Colors.textSecondary}
          returnKeyType="search"
          onSubmitEditing={() => search()}
        />
        <TouchableOpacity style={s.searchBtn} onPress={() => search()}>
          <Text style={s.searchBtnTxt}>🔍</Text>
        </TouchableOpacity>
      </View>

      {/* Cuisine filter */}
      <FlatList
        horizontal
        data={CUISINES}
        keyExtractor={i => i}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10 }}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[s.filter, selectedCuisine === item && s.filterActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setSelectedCuisine(item);
              if (searched) search(query, item);
              else search('', item);
            }}
          >
            <Text style={[s.filterTxt, selectedCuisine === item && s.filterTxtActive]}>{item}</Text>
          </TouchableOpacity>
        )}
      />

      {/* Results */}
      {loading ? (
        <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />
      ) : !searched ? (
        <View style={s.empty}>
          <Text style={s.emptyEmoji}>🍽️</Text>
          <Text style={s.emptyTitle}>Find a place to dine</Text>
          <Text style={s.emptyDesc}>Search for a restaurant or tap a cuisine above</Text>
          <TouchableOpacity style={s.nearBtn} onPress={() => search('restaurants near me')}>
            <Text style={s.nearTxt}>Show nearby restaurants</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={i => i.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
          ListEmptyComponent={<Text style={s.noResults}>No restaurants found. Try a different search.</Text>}
          renderItem={({ item }) => (
            <RestaurantCard item={item} onPress={() => Haptics.selectionAsync()} />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.offWhite },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  back: { fontSize: 22, color: Colors.ink, marginRight: 6 },
  title: { fontFamily: Typography.bold, fontSize: 22, color: Colors.ink },
  searchRow: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 10, gap: 8 },
  input: { flex: 1, backgroundColor: '#fff', borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 10, fontFamily: Typography.regular, fontSize: 14, color: Colors.ink, borderWidth: 1, borderColor: Colors.border },
  searchBtn: { backgroundColor: Colors.ink, borderRadius: Radius.md, width: 46, alignItems: 'center', justifyContent: 'center' },
  searchBtnTxt: { fontSize: 18 },
  filter: { borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border },
  filterActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  filterTxt: { fontFamily: Typography.medium, fontSize: 12.5, color: Colors.textSecondary },
  filterTxtActive: { color: '#fff' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontFamily: Typography.bold, fontSize: 18, color: Colors.ink, marginBottom: 6 },
  emptyDesc: { fontFamily: Typography.regular, fontSize: 13.5, color: Colors.textSecondary, textAlign: 'center', paddingHorizontal: 32 },
  nearBtn: { marginTop: 20, backgroundColor: Colors.orange, borderRadius: Radius.full, paddingHorizontal: 20, paddingVertical: 10 },
  nearTxt: { fontFamily: Typography.bold, fontSize: 13, color: '#fff' },
  noResults: { fontFamily: Typography.regular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center', marginTop: 40 },
});
