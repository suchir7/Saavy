/**
 * DineoutScreen — Browse dine-in restaurants via Swiggy Dineout MCP
 */
import React, { useState, useCallback } from 'react';
import { isAxiosError } from 'axios';
import {
  View, Text, StyleSheet, FlatList, TextInput, Image,
  TouchableOpacity, ActivityIndicator, RefreshControl, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import * as Haptics from '../../utils/haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import api from '../../services/api';

interface Restaurant {
  id: string; name: string; rating: number;
  cuisine: string; price: number; delivery_time_mins: number;
  discount: string | null; is_veg: boolean; image?: string | null;
  locality?: string | null; distance_km?: number | null;
}

function RestaurantCard({ item, onPress }: { item: Restaurant; onPress: () => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUri = item.image
    ? item.image.startsWith('http')
      ? item.image
      : `https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy,f_auto,q_auto,w_800/${item.image}`
    : null;

  return (
    <TouchableOpacity style={c.wrap} onPress={onPress} activeOpacity={0.7}>
      <View style={c.hero}>
        {imageUri && !imageFailed ? (
          <Image
            source={{ uri: imageUri }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <LinearGradient colors={['#E6EDE2', '#F6E8D8']} style={StyleSheet.absoluteFill}>
            <View style={c.imageFallback}>
              <Text style={c.monogram}>{item.name.trim().charAt(0).toUpperCase() || 'D'}</Text>
            </View>
          </LinearGradient>
        )}
        <LinearGradient
          colors={['rgba(16,27,45,0.12)', 'transparent', 'rgba(16,27,45,0.18)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {item.discount && (
          <View style={c.discountBadge}><Text style={c.badgeTxt}>{item.discount}</Text></View>
        )}
        {item.is_veg && (
          <View style={c.vegBadge}><View style={c.vegDot} /><Text style={c.vegTxt}>VEG</Text></View>
        )}
      </View>
      <View style={c.info}>
        <View style={c.nameRow}>
          <View style={c.nameGroup}>
            <Text style={c.name} numberOfLines={1}>{item.name}</Text>
            <Text style={c.cuisine} numberOfLines={1}>{item.cuisine || 'Restaurant'}</Text>
            {(item.locality || item.distance_km !== null && item.distance_km !== undefined) && (
              <Text style={c.location} numberOfLines={1}>
                {[item.locality, item.distance_km !== null && item.distance_km !== undefined
                  ? `${item.distance_km.toFixed(1)} km`
                  : null].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
          <View style={c.ratingBadge}>
            <Text style={c.rating}>{item.rating > 0 ? `★ ${item.rating.toFixed(1)}` : 'New'}</Text>
          </View>
        </View>
        <View style={c.meta}>
          <Text style={c.meta2}>Avg. ₹{Math.round(item.price)} / person</Text>
          <View style={c.chevron}>
            <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
              <Path d="m6 3 5 5-5 5" stroke={Colors.textSecondary} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const c = StyleSheet.create({
  wrap: { backgroundColor: '#fff', borderRadius: Radius.lg, marginBottom: 14, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border },
  hero: { height: 144, overflow: 'hidden', backgroundColor: '#E6EDE2' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  monogram: { fontFamily: Typography.display, fontSize: 58, color: 'rgba(16,27,45,0.32)' },
  discountBadge: { position: 'absolute', bottom: 10, left: 10, backgroundColor: Colors.orange, borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 5 },
  badgeTxt: { fontFamily: Typography.bold, fontSize: 11, color: '#fff' },
  vegBadge: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFFFFF', borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 6 },
  vegDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.green },
  vegTxt: { fontFamily: Typography.bold, fontSize: 9, color: Colors.green },
  info: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 13 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameGroup: { flex: 1, minWidth: 0 },
  name: { fontFamily: Typography.bold, fontSize: 16, color: Colors.ink },
  cuisine: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 3 },
  location: { fontFamily: Typography.medium, fontSize: 10.5, color: Colors.green, marginTop: 3 },
  ratingBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: Radius.sm, backgroundColor: Colors.greenPale },
  rating: { fontFamily: Typography.bold, fontSize: 11, color: Colors.green },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  meta2: { fontFamily: Typography.medium, fontSize: 12, color: Colors.textSecondary },
  chevron: { width: 26, height: 26, borderRadius: Radius.full, backgroundColor: Colors.offWhite, alignItems: 'center', justifyContent: 'center' },
});

const CUISINES = ['All', 'Biryani', 'South Indian', 'Chinese', 'North Indian', 'Fast Food', 'Pizza'];

export default function DineoutScreen({ onBack }: { onBack?: () => void }) {
  const [query, setQuery]           = useState('');
  const [location, setLocation]     = useState('');
  const [budget, setBudget]         = useState('');
  const [maxDistance, setMaxDistance] = useState('');
  const [minRating, setMinRating]   = useState(0);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [source, setSource]         = useState<'swiggy' | 'mock' | ''>('');
  const [loading, setLoading]       = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [searched, setSearched]     = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const search = useCallback(async (q = query, cuisine = selectedCuisine) => {
    const budgetValue = budget.trim() ? Number(budget) : undefined;
    if (budget.trim() && (budgetValue === undefined || !Number.isFinite(budgetValue) || budgetValue < 1 || budgetValue > 50000)) {
      setSearchError('Enter a budget between ₹1 and ₹50,000 per person.');
      setRestaurants([]);
      setSearched(true);
      return;
    }
    setLoading(true);
    setSearchError(null);
    try {
      const { data } = await api.post('/dineout/search', {
        query: q.trim(),
        cuisine: cuisine === 'All' ? '' : cuisine,
        location: location.trim() || undefined,
        budget_per_person: budgetValue,
        max_distance_km: maxDistance ? Number(maxDistance) : undefined,
        min_rating: minRating,
      });
      setRestaurants(data.results || []);
      setSource(data.source || 'mock');
      if (!location.trim() && data.location) setLocation(data.location);
      setSearched(true);
    } catch (error) {
      setRestaurants([]);
      setSearched(true);
      const message = isAxiosError(error) ? error.response?.data?.error : null;
      setSearchError(typeof message === 'string' ? message : 'Could not load restaurants. Check your connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [budget, location, maxDistance, minRating, query, selectedCuisine]);

  const onRefresh = () => { setRefreshing(true); void search(); };

  const filtered = restaurants
    .filter(r => selectedCuisine === 'All' || r.cuisine.toLowerCase().includes(selectedCuisine.toLowerCase()))
    .filter(r => minRating === 0 || r.rating >= minRating)
    .filter(r => !budget.trim() || !Number.isFinite(Number(budget)) || r.price <= Number(budget))
    .filter(r => !maxDistance || (r.distance_km !== null && r.distance_km !== undefined && r.distance_km <= Number(maxDistance)));

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.header}>
        {onBack && (
          <TouchableOpacity style={s.backButton} onPress={onBack} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
              <Path d="M11 3.5 5.5 9l5.5 5.5M6 9h8" stroke={Colors.ink} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </TouchableOpacity>
        )}
        <View>
          <Text style={s.title}>Dine out</Text>
          <Text style={s.subtitle}>Restaurants for a table, not a delivery</Text>
        </View>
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
          underlineColorAndroid="transparent"
        />
        <TouchableOpacity
          style={s.searchBtn}
          onPress={() => search()}
          accessibilityRole="button"
          accessibilityLabel="Search restaurants"
          disabled={loading}
        >
          <Svg width={20} height={20} viewBox="0 0 20 20" fill="none">
            <Circle cx="8.7" cy="8.7" r="5.9" stroke="#fff" strokeWidth="1.8" />
            <Path d="m13.2 13.2 4 4" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
          </Svg>
        </TouchableOpacity>
      </View>

      <View style={s.locationRow}>
        <TextInput
          style={[s.input, s.locationInput]}
          value={location}
          onChangeText={setLocation}
          placeholder="Area or city (uses your saved city)"
          placeholderTextColor={Colors.textSecondary}
          returnKeyType="search"
          onSubmitEditing={() => search()}
          underlineColorAndroid="transparent"
          accessibilityLabel="Restaurant area or city"
        />
        <TextInput
          style={[s.input, s.budgetInput]}
          value={budget}
          onChangeText={setBudget}
          placeholder="₹ / person"
          placeholderTextColor={Colors.textSecondary}
          keyboardType="number-pad"
          returnKeyType="search"
          onSubmitEditing={() => search()}
          underlineColorAndroid="transparent"
          accessibilityLabel="Maximum budget per person"
        />
      </View>
      <ScrollView
        horizontal
        style={s.distanceScroll}
        contentContainerStyle={s.distanceRow}
        showsHorizontalScrollIndicator={false}
      >
        <Text style={s.distanceLabel}>Within</Text>
        {[
          { label: 'Any', value: '' },
          { label: '5 km', value: '5' },
          { label: '10 km', value: '10' },
          { label: '20 km', value: '20' },
        ].map(option => (
          <TouchableOpacity
            key={option.value || 'any'}
            style={[s.distanceChip, maxDistance === option.value && s.distanceChipActive]}
            onPress={() => setMaxDistance(option.value)}
            accessibilityRole="button"
            accessibilityLabel={`Filter restaurants within ${option.label}`}
          >
            <Text style={[s.distanceChipText, maxDistance === option.value && s.distanceChipTextActive]}>{option.label}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={[s.distanceChip, minRating > 0 && s.distanceChipActive]}
          onPress={() => setMinRating(value => value > 0 ? 0 : 4)}
          accessibilityRole="button"
          accessibilityLabel={minRating > 0 ? 'Show all ratings' : 'Show restaurants rated 4 stars and above'}
        >
          <Text style={[s.distanceChipText, minRating > 0 && s.distanceChipTextActive]}>
            {minRating > 0 ? '★ 4+' : '★ Rating'}
          </Text>
        </TouchableOpacity>
      </ScrollView>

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

      {searched && !loading && !searchError && source === 'mock' && (
        <Text style={s.mockNotice}>Preview data · connect Swiggy to see live restaurant availability.</Text>
      )}

      {/* Results */}
      {loading ? (
        <ActivityIndicator color={Colors.orange} style={{ marginTop: 40 }} />
      ) : !searched ? (
        <View style={s.empty}>
          <Text style={s.emptyEmoji}>🍽️</Text>
          <Text style={s.emptyTitle}>Find a place to dine</Text>
          <Text style={s.emptyDesc}>Search for a restaurant or tap a cuisine above</Text>
          <TouchableOpacity style={s.nearBtn} onPress={() => search('')}>
            <Text style={s.nearTxt}>Show nearby restaurants</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={i => i.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
          ListEmptyComponent={(
            <View style={s.noResults}>
              <Text style={s.emptyTitle}>{searchError ? 'Search unavailable' : 'No matches yet'}</Text>
              <Text style={s.emptyDesc}>
                {searchError || (maxDistance
                  ? 'No restaurants with reported distance matched this radius. Try a wider distance or clear the filter.'
                  : 'Try another restaurant name or cuisine.')}
              </Text>
              {searchError && (
                <TouchableOpacity style={s.retryBtn} onPress={() => search()}>
                  <Text style={s.retryTxt}>Try again</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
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
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, gap: 11 },
  backButton: { width: 38, height: 38, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border },
  title: { fontFamily: Typography.bold, fontSize: 21, color: Colors.ink },
  subtitle: { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
  searchRow: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, gap: 9 },
  input: { flex: 1, height: 50, backgroundColor: '#fff', borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 0, fontFamily: Typography.regular, fontSize: 14, color: Colors.ink, borderWidth: 1, borderColor: Colors.border, includeFontPadding: false, textAlignVertical: 'center' },
  searchBtn: { backgroundColor: Colors.ink, borderRadius: Radius.md, width: 50, alignItems: 'center', justifyContent: 'center' },
  locationRow: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, gap: 8 },
  locationInput: { height: 42, fontSize: 12, paddingHorizontal: 11 },
  budgetInput: { flex: 0, width: 100, height: 42, fontSize: 11, paddingHorizontal: 9 },
  distanceScroll: { flexGrow: 0, marginBottom: 9 },
  distanceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  distanceLabel: { fontFamily: Typography.medium, fontSize: 10, color: Colors.textSecondary },
  distanceChip: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: Radius.full, backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border },
  distanceChipActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  distanceChipText: { fontFamily: Typography.medium, fontSize: 9.5, color: Colors.textSecondary },
  distanceChipTextActive: { color: Colors.white },
  mockNotice: { fontFamily: Typography.medium, fontSize: 10, color: Colors.amber, paddingHorizontal: 16, paddingBottom: 6 },
  filter: { minHeight: 36, borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border },
  filterActive: { backgroundColor: Colors.ink, borderColor: Colors.ink },
  filterTxt: { fontFamily: Typography.medium, fontSize: 12.5, color: Colors.textSecondary },
  filterTxtActive: { color: '#fff' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 50 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontFamily: Typography.bold, fontSize: 18, color: Colors.ink, marginBottom: 6 },
  emptyDesc: { fontFamily: Typography.regular, fontSize: 13.5, color: Colors.textSecondary, textAlign: 'center', paddingHorizontal: 32 },
  nearBtn: { marginTop: 20, backgroundColor: Colors.orange, borderRadius: Radius.full, paddingHorizontal: 20, paddingVertical: 12 },
  nearTxt: { fontFamily: Typography.bold, fontSize: 13, color: '#fff' },
  noResults: { alignItems: 'center', paddingHorizontal: 28, paddingTop: 42 },
  retryBtn: { marginTop: 16, paddingHorizontal: 20, paddingVertical: 10, borderRadius: Radius.full, backgroundColor: Colors.orange },
  retryTxt: { fontFamily: Typography.bold, fontSize: 13, color: '#fff' },
});
