import React, { useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, Platform, RefreshControl, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { AnimatedPressable, StatusBadge } from '../../components/ui';
import { useSavvyStore } from '../../store';

const { width: W } = Dimensions.get('window');

interface QuickAction { key: string; label: string; bg: string; icon: React.ReactNode; onPress: () => void }

// ── Quick action icons ─────────────────────────────────────────────
const FoodIcon  = () => <Svg width={17} height={17} viewBox="0 0 17 17" fill="none"><Path d="M2 5.5h13M3.5 5.5V4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v1.5M3 5.5l1.5 9h8l1.5-9" stroke="#E8551F" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round"/></Svg>;
const GrocIcon  = () => <Svg width={17} height={17} viewBox="0 0 17 17" fill="none"><Path d="M2 4h1.5l2.5 7h7L15 6H5" stroke="#059669" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round"/><Circle cx="7.5" cy="14" r="1.2" fill="#059669"/><Circle cx="13" cy="14" r="1.2" fill="#059669"/></Svg>;
const PantryIcon= () => <Svg width={17} height={17} viewBox="0 0 17 17" fill="none"><Rect x="2" y="2.5" width="13" height="12" rx="2" stroke="#7C3AED" strokeWidth={1.3}/><Path d="M5 7.5h7M5 10.5h5" stroke="#7C3AED" strokeWidth={1.3} strokeLinecap="round"/></Svg>;
const SplitIcon = () => <Svg width={17} height={17} viewBox="0 0 17 17" fill="none"><Circle cx="5.5" cy="5" r="2.2" stroke="#E11D48" strokeWidth={1.3}/><Circle cx="11.5" cy="5" r="2.2" stroke="#E11D48" strokeWidth={1.3}/><Path d="M1.5 14c0-2 1.6-3.2 4-3.2M15.5 14c0-2-1.6-3.2-4-3.2" stroke="#E11D48" strokeWidth={1.3} strokeLinecap="round"/></Svg>;
const DineIcon  = () => <Svg width={17} height={17} viewBox="0 0 17 17" fill="none"><Path d="M2 7c0-1.1.9-2 2-2h9a2 2 0 0 1 2 2v2H2V7z" stroke="#D97706" strokeWidth={1.3} fill="none"/><Path d="M2 9h13v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9z" stroke="#D97706" strokeWidth={1.3} fill="none"/></Svg>;
const RecipeIcon= () => <Svg width={17} height={17} viewBox="0 0 17 17" fill="none"><Path d="M8.5 2v3M6 3C4 4 3 6.5 5 8.5l3.5 4.5 3.5-4.5C14 6.5 13 4 11 3" stroke="#3B82F6" strokeWidth={1.3} strokeLinecap="round"/></Svg>;

interface Props {
  onNavigate: (screen: string) => void;
}

export default function HomeScreen({ onNavigate }: Props) {
  const { user, pantryItems, todaySavings } = useSavvyStore();
  const [refreshing, setRefreshing] = React.useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;

  const lowStockCount = pantryItems.filter(i => i.stockLevel === 'low').length;

  const QUICK_ACTIONS: QuickAction[] = [
    { key:'food',   label:'Order\nFood',   bg:'#FFF0EA', icon:<FoodIcon />,   onPress: () => onNavigate('AI')      },
    { key:'grocer', label:'Insta-\nmart',  bg:'#ECFDF5', icon:<GrocIcon />,   onPress: () => onNavigate('AI')      },
    { key:'pantry', label:'My\nPantry',    bg:'#F5F3FF', icon:<PantryIcon />, onPress: () => onNavigate('Pantry')  },
    { key:'split',  label:'Split\nBills',  bg:'#FFF1F2', icon:<SplitIcon />,  onPress: () => onNavigate('Split')   },
    { key:'dine',   label:'Dine\nOut',     bg:'#FFF8ED', icon:<DineIcon />,   onPress: () => onNavigate('Dineout') },
    { key:'recipe', label:'Recipe\nCart',  bg:'#EFF6FF', icon:<RecipeIcon />, onPress: () => onNavigate('Recipe')  },
  ];

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await new Promise(r => setTimeout(r, 900));
    setRefreshing(false);
  }, []);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : 'SC';

  // Header parallax
  const headerTranslate = scrollY.interpolate({
    inputRange: [0, 120], outputRange: [0, -30], extrapolate: 'clamp',
  });

  return (
    <View style={styles.root}>
      {/* ── Dark Header ── */}
      <Animated.View style={[styles.header, { transform: [{ translateY: headerTranslate }] }]}>
        <LinearGradient colors={['#0C0C0E', '#1a1a1f']} style={StyleSheet.absoluteFill} />

        {/* Orb accent */}
        <View style={styles.headerOrb} />

        <SafeAreaView edges={['top']} style={styles.headerSafe}>
          {/* Top row */}
          <View style={styles.headerTop}>
            <View>
              <Text style={styles.greeting}>{greeting()}</Text>
              <Text style={styles.userName}>{user?.name ?? 'Suchir'}</Text>
            </View>
            <AnimatedPressable onPress={() => onNavigate('Profile')} style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </AnimatedPressable>
          </View>

          {/* Hero stats card */}
          <View style={styles.heroCard}>
            <View style={styles.heroGlow} />
            <Text style={styles.heroLabel}>Your snapshot</Text>
            <Text style={styles.heroTitle}>Food & Grocery{'\n'}Dashboard</Text>
            <View style={styles.statsRow}>
              {[
                { label: 'Saved', value: `₹${todaySavings}`, color: Colors.green  },
                { label: 'In Stock', value: `${pantryItems.length - lowStockCount}`, color: 'rgba(255,255,255,0.3)' },
                { label: 'Low Stock', value: `${lowStockCount}`, color: Colors.orangeLight },
              ].map((s, i) => (
                <View key={i} style={styles.statBox}>
                  <Text style={styles.statLabel}>{s.label}</Text>
                  <Text style={styles.statValue}>{s.value}</Text>
                  <Text style={[styles.statSub, { color: s.color }]}>
                    {i === 0 ? 'today' : i === 1 ? 'items' : 'reorder'}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </SafeAreaView>
      </Animated.View>

      {/* ── Scrollable body ── */}
      <Animated.ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
      >
        {/* Spacer matching header */}
        <View style={styles.headerSpacer} />

        {/* Quick access */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Quick Access</Text>
          <View style={styles.qaGrid}>
            {QUICK_ACTIONS.map(a => (
              <AnimatedPressable key={a.key} onPress={a.onPress} style={styles.qaCard}>
                <View style={[styles.qaIcon, { backgroundColor: a.bg }]}>{a.icon}</View>
                <Text style={styles.qaLabel}>{a.label}</Text>
              </AnimatedPressable>
            ))}
          </View>
        </View>

        {/* Low-stock alert */}
        {lowStockCount > 0 && (
          <AnimatedPressable onPress={() => onNavigate('Pantry')} style={styles.alertBanner}>
            <View style={styles.alertDot} />
            <Text style={styles.alertText}>
              <Text style={{ fontFamily: Typography.bold }}>{lowStockCount} items</Text> running low — refill cart ready
            </Text>
            <Text style={styles.alertCta}>Review →</Text>
          </AnimatedPressable>
        )}

        {/* Notifications */}
        <View style={styles.section}>
          <View style={styles.sectionRow}>
            <Text style={styles.sectionLabel}>Notifications</Text>
            <View style={styles.newBadge}><Text style={styles.newBadgeText}>3 new</Text></View>
          </View>

          {[
            { id:'1', icon:'SW', iconBg:'#FFF0EA', iconColor:'#E8551F', title:'Offer alert',  msg:'40% off at Wok Express — valid till midnight.', pill:'Claim now', pillVariant:'orange' as const, time:'2m' },
            { id:'2', icon:'PT', iconBg:'#ECFDF5', iconColor:'#059669', title:'Pantry alert', msg:'Oil & Milk running low. Refill cart ready — ₹186.', pill:'Review', pillVariant:'warning' as const, time:'8m' },
            { id:'3', icon:'PR', iconBg:'#EFF6FF', iconColor:'#3B82F6', title:'Price drop',   msg:'Sunflower Oil dropped 15% on Instamart.', pill:'Add to cart', pillVariant:'info' as const, time:'22m' },
          ].map(n => (
            <AnimatedPressable
              key={n.id}
              onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
              style={styles.notifCard}
            >
              <View style={[styles.notifAv, { backgroundColor: n.iconBg }]}>
                <Text style={[styles.notifAvTxt, { color: n.iconColor }]}>{n.icon}</Text>
              </View>
              <View style={styles.notifInfo}>
                <Text style={styles.notifTitle}>{n.title}</Text>
                <Text style={styles.notifMsg}>{n.msg}</Text>
                <StatusBadge label={n.pill} variant={n.pillVariant} style={{ marginTop: 5 }} />
              </View>
              <Text style={styles.notifTime}>{n.time}</Text>
            </AnimatedPressable>
          ))}
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const HEADER_H = Platform.OS === 'ios' ? 260 : 240;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.offWhite },

  header: {
    position: 'absolute', top: 0, left: 0, right: 0,
    zIndex: 10, overflow: 'hidden',
  },
  headerSafe: { paddingHorizontal: Spacing.xl },
  headerOrb: {
    position: 'absolute', width: 180, height: 180, borderRadius: 90,
    backgroundColor: 'rgba(255,100,40,0.20)', top: -50, right: -40,
  },

  headerTop: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'flex-start', paddingTop: Spacing.sm, marginBottom: Spacing.md,
  },
  greeting: { fontFamily: Typography.regular, fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 2 },
  userName: { fontFamily: Typography.display, fontSize: 20, color: '#fff', letterSpacing: -0.5 },
  avatar: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(255,100,40,0.2)',
    borderWidth: 1.5, borderColor: 'rgba(255,100,40,0.38)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontFamily: Typography.bold, fontSize: 12, color: Colors.orangeLight },

  heroCard: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: Radius.lg, padding: 14,
    marginBottom: Spacing.md,
    position: 'relative', overflow: 'hidden',
  },
  heroGlow: {
    position: 'absolute', right: -28, top: -28,
    width: 100, height: 100, borderRadius: 50,
    backgroundColor: 'rgba(255,100,40,0.20)',
  },
  heroLabel: { fontFamily: Typography.regular, fontSize: 9.5, color: 'rgba(255,255,255,0.3)', marginBottom: 3 },
  heroTitle: { fontFamily: Typography.display, fontSize: 16, color: '#fff', letterSpacing: -0.4, marginBottom: 12, lineHeight: 21 },
  statsRow: { flexDirection: 'row', gap: 7 },
  statBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: 9 },
  statLabel: { fontFamily: Typography.medium, fontSize: 8.5, color: 'rgba(255,255,255,0.32)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 3 },
  statValue: { fontFamily: Typography.display, fontSize: 18, color: '#fff', letterSpacing: -0.4 },
  statSub:   { fontFamily: Typography.regular, fontSize: 8.5, marginTop: 1 },

  scrollContent: { paddingBottom: 100 },
  headerSpacer:  { height: HEADER_H },

  section:     { paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
  sectionRow:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionLabel:{ fontFamily: Typography.bold, fontSize: 11, color: 'rgba(0,0,0,0.3)', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 10, marginTop: 2 },
  newBadge:    { backgroundColor: 'rgba(255,100,40,0.10)', borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 2 },
  newBadgeText:{ fontFamily: Typography.bold, fontSize: 10, color: '#C84A1A' },

  qaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  qaCard: {
    width: (W - Spacing.lg * 2 - 8 * 2) / 3 - 0.5,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: Radius.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.88)',
    paddingVertical: 11, paddingHorizontal: 6,
    alignItems: 'center', gap: 6,
    ...Platform.select({ ios: { shadowColor:'#000', shadowOffset:{width:0,height:2}, shadowOpacity:0.06, shadowRadius:6 }, android:{elevation:2} }),
  },
  qaIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  qaLabel: { fontFamily: Typography.semiBold, fontSize: 10, color: Colors.ink, textAlign: 'center', lineHeight: 14 },

  alertBanner: {
    marginHorizontal: Spacing.lg, marginBottom: Spacing.sm,
    backgroundColor: '#FFF8EC',
    borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(201,168,76,0.25)',
    flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12,
  },
  alertDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.amber },
  alertText: { flex: 1, fontFamily: Typography.regular, fontSize: 12, color: '#6B4800', lineHeight: 16 },
  alertCta:  { fontFamily: Typography.bold, fontSize: 11, color: '#C9841C' },

  notifCard: {
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.88)',
    padding: 12, flexDirection: 'row', gap: 10, marginBottom: 8,
    ...Platform.select({ ios: { shadowColor:'#000', shadowOffset:{width:0,height:1}, shadowOpacity:0.05, shadowRadius:4 }, android:{elevation:2} }),
  },
  notifAv:   { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  notifAvTxt:{ fontFamily: Typography.bold, fontSize: 11 },
  notifInfo: { flex: 1 },
  notifTitle:{ fontFamily: Typography.semiBold, fontSize: 12.5, color: Colors.ink },
  notifMsg:  { fontFamily: Typography.regular, fontSize: 11, color: Colors.textSecondary, marginTop: 2, lineHeight: 15 },
  notifTime: { fontFamily: Typography.regular, fontSize: 10, color: 'rgba(0,0,0,0.22)' },
});
