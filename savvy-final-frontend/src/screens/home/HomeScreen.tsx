import React, { useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator,
  Platform, RefreshControl, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { AnimatedPressable, StatusBadge } from '../../components/ui';
import { useSavvyStore } from '../../store';

interface QuickAction {
  key: string;
  label: string;
  detail: string;
  bg: string;
  icon: React.ReactNode;
  onPress: () => void;
}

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
  const {
    user, pantryItems, todaySavings, notifications,
    notificationsLoading, notificationsError, loadPantry, loadNotifications,
  } = useSavvyStore();
  const [refreshing, setRefreshing] = React.useState(false);
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 640);

  const lowStockCount = pantryItems.filter(i => i.stockLevel === 'low').length;

  const QUICK_ACTIONS: QuickAction[] = [
    { key:'food',   label:'Order food',  detail:'Find a meal you will love', bg:'#FFF0EA', icon:<FoodIcon />,   onPress: () => onNavigate('AI')      },
    { key:'grocer', label:'Groceries',   detail:'Shop with less guesswork',  bg:'#ECFDF5', icon:<GrocIcon />,   onPress: () => onNavigate('AI')      },
    { key:'pantry', label:'My pantry',   detail:'See what is in stock',      bg:'#F5F3FF', icon:<PantryIcon />, onPress: () => onNavigate('Pantry')  },
    { key:'split',  label:'Split bills', detail:'Keep shared costs clear',   bg:'#FFF1F2', icon:<SplitIcon />,  onPress: () => onNavigate('Split')   },
    { key:'dine',   label:'Dine out',    detail:'Discover nearby offers',    bg:'#FFF8ED', icon:<DineIcon />,   onPress: () => onNavigate('Dineout') },
    { key:'recipe', label:'Recipe cart', detail:'Cook with what you have',   bg:'#EFF6FF', icon:<RecipeIcon />, onPress: () => onNavigate('Recipe')  },
  ];

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadPantry(), loadNotifications()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadPantry, loadNotifications]);

  React.useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : 'SV';

  const timeAgo = (value?: string) => {
    if (!value) return '';
    const sentAt = Date.parse(value);
    if (Number.isNaN(sentAt)) return '';
    const minutes = Math.max(0, Math.floor((Date.now() - sentAt) / 60000));
    if (minutes < 1) return 'now';
    if (minutes < 60) return `${minutes}m`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
    return `${Math.floor(minutes / 1440)}d`;
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.orange} />}
      >
        <SafeAreaView edges={['top']} style={styles.headerSafe}>
          <View style={styles.headerTop}>
            <View>
              <Text style={styles.greeting}>{greeting()}</Text>
              <Text style={styles.userName}>{user?.name ?? 'there'}</Text>
            </View>
            <AnimatedPressable onPress={() => onNavigate('Profile')} style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </AnimatedPressable>
          </View>

          <View style={styles.heroCard}>
            <LinearGradient colors={Colors.gradientDark} style={StyleSheet.absoluteFill} />
            <View style={styles.headerOrb} />
            <View style={styles.heroGlow} />
            <Text style={styles.heroLabel}>SAVVY SNAPSHOT</Text>
            <Text style={styles.heroTitle}>Your kitchen,{'\n'}in good hands.</Text>
            <Text style={styles.heroDescription}>Smarter meals, easier groceries, happier housemates.</Text>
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

        <View style={styles.askRow}>
          <AnimatedPressable onPress={() => onNavigate('AI')} style={styles.askButton}>
            <View style={styles.askMark}><Text style={styles.askMarkText}>✦</Text></View>
            <View style={styles.askCopy}>
              <Text style={styles.askTitle}>Ask Savvy</Text>
              <Text style={styles.askHint}>What are you craving today?</Text>
            </View>
            <Text style={styles.askArrow}>→</Text>
          </AnimatedPressable>
          <AnimatedPressable onPress={() => onNavigate('Voice')} style={styles.voiceButton}>
            <Text style={styles.voiceIcon}>🎙</Text>
            <Text style={styles.voiceLabel}>Speak</Text>
          </AnimatedPressable>
        </View>

        {/* Quick access */}
        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>Your shortcuts</Text>
              <Text style={styles.sectionHint}>Everything for a smoother kitchen</Text>
            </View>
          </View>
          <View style={styles.qaGrid}>
            {QUICK_ACTIONS.map(a => (
              <AnimatedPressable
                key={a.key}
                onPress={a.onPress}
                style={[styles.qaCard, { width: (contentWidth - Spacing.xl * 2 - 12) / 2 }]}
              >
                <View style={[styles.qaIcon, { backgroundColor: a.bg }]}>{a.icon}</View>
                <View style={styles.qaCopy}>
                  <Text style={styles.qaLabel}>{a.label}</Text>
                  <Text style={styles.qaDetail}>{a.detail}</Text>
                </View>
              </AnimatedPressable>
            ))}
          </View>
        </View>

        {/* Low-stock alert */}
        {lowStockCount > 0 && (
          <AnimatedPressable onPress={() => onNavigate('Pantry')} style={styles.alertBanner}>
            <View style={styles.alertDot} />
            <Text style={styles.alertText}>
              <Text style={{ fontFamily: Typography.bold }}>{lowStockCount} {lowStockCount === 1 ? 'item' : 'items'}</Text>
              {' '}running low in your pantry
            </Text>
            <Text style={styles.alertCta}>Review →</Text>
          </AnimatedPressable>
        )}

        {/* Notifications */}
        <View style={styles.section}>
          <View style={styles.sectionRow}>
            <View>
              <Text style={styles.sectionTitle}>Recent updates</Text>
              <Text style={styles.sectionHint}>Helpful nudges from your kitchen</Text>
            </View>
            {notifications.length > 0 && (
              <View style={styles.newBadge}>
                <Text style={styles.newBadgeText}>{notifications.length} updates</Text>
              </View>
            )}
          </View>

          {notifications.length === 0 ? (
            <AnimatedPressable onPress={() => void loadNotifications()} style={styles.emptyActivity}>
              <View style={styles.emptyActivityMark}><Text style={styles.emptyActivityIcon}>✦</Text></View>
              <View style={styles.notifInfo}>
                <Text style={styles.notifTitle}>
                  {notificationsError ? 'Updates unavailable' : notificationsLoading ? 'Loading updates' : 'No updates yet'}
                </Text>
                <Text style={styles.notifMsg}>
                  {notificationsError ?? 'Pantry, offer and price alerts will appear here.'}
                </Text>
              </View>
              {notificationsLoading && <ActivityIndicator size="small" color={Colors.orange} />}
            </AnimatedPressable>
          ) : notifications.slice(0, 4).map((notification: any, index: number) => {
            const type = String(notification.type ?? '').toLowerCase();
            const isPantry = type.includes('pantry');
            const isOffer = type.includes('offer') || type.includes('price');
            const iconBg = isPantry ? '#ECFDF5' : isOffer ? '#FFF0EA' : '#EFF6FF';
            const iconColor = isPantry ? '#059669' : isOffer ? '#E8551F' : '#3B82F6';
            const destination = isPantry ? 'Pantry' : isOffer ? 'Offers' : 'AI';
            const title = String(notification.title ?? 'Kitchen update');
            const body = String(notification.body ?? '');

            return (
              <AnimatedPressable
                key={String(notification.id ?? `${type}-${index}`)}
                onPress={() => onNavigate(destination)}
                style={styles.notifCard}
              >
                <View style={[styles.notifAv, { backgroundColor: iconBg }]}>
                  <Text style={[styles.notifAvTxt, { color: iconColor }]}>{isPantry ? 'PT' : isOffer ? 'OF' : 'SV'}</Text>
                </View>
                <View style={styles.notifInfo}>
                  <Text style={styles.notifTitle}>{title}</Text>
                  <Text style={styles.notifMsg}>{body}</Text>
                  <StatusBadge
                    label={isPantry ? 'PANTRY' : isOffer ? 'SAVINGS' : 'UPDATE'}
                    variant={isPantry ? 'success' : isOffer ? 'orange' : 'info'}
                    style={{ marginTop: 5 }}
                  />
                </View>
                <Text style={styles.notifTime}>{timeAgo(notification.sent_at)}</Text>
              </AnimatedPressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.offWhite },
  scrollContent: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.sm,
    paddingBottom: 128,
  },
  headerSafe: { paddingHorizontal: 0 },
  headerOrb: {
    position: 'absolute', width: 230, height: 230, borderRadius: 115,
    backgroundColor: 'rgba(255,100,40,0.08)', top: -115, right: -95,
  },

  headerTop: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingTop: Spacing.xs, marginBottom: Spacing.lg,
  },
  greeting: { fontFamily: Typography.medium, fontSize: 12, color: Colors.textSecondary, marginBottom: 2 },
  userName: { fontFamily: Typography.display, fontSize: 24, color: Colors.ink, letterSpacing: -0.5 },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.orangePale,
    borderWidth: 1, borderColor: 'rgba(255,100,40,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontFamily: Typography.bold, fontSize: 13, color: Colors.orangeDark },

  heroCard: {
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: Radius.xl, padding: Spacing.lg,
    marginBottom: Spacing.xl,
    position: 'relative', overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#101B2D', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 18 },
      android: { elevation: 5 },
    }),
  },
  heroGlow: {
    position: 'absolute', right: -38, bottom: -62,
    width: 180, height: 180, borderRadius: 90,
    backgroundColor: 'rgba(255,100,40,0.12)',
  },
  heroLabel: { fontFamily: Typography.bold, fontSize: 9, color: 'rgba(255,255,255,0.55)', letterSpacing: 1.2, marginBottom: 7 },
  heroTitle: { fontFamily: Typography.display, fontSize: 24, color: '#fff', letterSpacing: -0.5, marginBottom: 3, lineHeight: 29 },
  heroDescription: { fontFamily: Typography.regular, fontSize: 11, color: 'rgba(255,255,255,0.65)', marginBottom: Spacing.md },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.09)', borderRadius: 12, padding: 10 },
  statLabel: { fontFamily: Typography.medium, fontSize: 8, color: 'rgba(255,255,255,0.58)', textTransform: 'uppercase', letterSpacing: 0.55, marginBottom: 3 },
  statValue: { fontFamily: Typography.display, fontSize: 17, color: '#fff', letterSpacing: -0.3 },
  statSub:   { fontFamily: Typography.regular, fontSize: 8, marginTop: 1 },

  askRow: { flexDirection: 'row', gap: 10, marginBottom: Spacing.xl },
  askButton: {
    flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: Colors.white, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 12, ...Platform.select({
      ios: { shadowColor: '#101B2D', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  askMark: { width: 34, height: 34, borderRadius: 12, backgroundColor: Colors.orangePale, alignItems: 'center', justifyContent: 'center' },
  askMarkText: { fontFamily: Typography.bold, fontSize: 19, color: Colors.orangeDark },
  askCopy: { flex: 1 },
  askTitle: { fontFamily: Typography.bold, fontSize: 12, color: Colors.ink },
  askHint: { fontFamily: Typography.regular, fontSize: 10, color: Colors.textSecondary, marginTop: 2 },
  askArrow: { fontFamily: Typography.bold, fontSize: 18, color: Colors.orangeDark },
  voiceButton: {
    width: 64, minHeight: 58, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.orange, borderRadius: Radius.lg, gap: 1,
  },
  voiceIcon: { fontSize: 18 },
  voiceLabel: { fontFamily: Typography.semiBold, fontSize: 9, color: Colors.white },

  section: { marginBottom: Spacing.xl },
  sectionHeading: { marginBottom: Spacing.md },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
  sectionTitle: { fontFamily: Typography.bold, fontSize: 16, color: Colors.ink, letterSpacing: -0.2 },
  sectionHint: { fontFamily: Typography.regular, fontSize: 10, color: Colors.textSecondary, marginTop: 3 },
  newBadge: { backgroundColor: Colors.orangePale, borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 5 },
  newBadgeText: { fontFamily: Typography.bold, fontSize: 9, color: Colors.orangeDark },

  qaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  qaCard: {
    minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: Colors.white,
    borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border,
    paddingVertical: 11, paddingHorizontal: 10,
    ...Platform.select({
      ios: { shadowColor: '#101B2D', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6 },
      android: { elevation: 1 },
    }),
  },
  qaIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  qaCopy: { flex: 1 },
  qaLabel: { fontFamily: Typography.semiBold, fontSize: 11, color: Colors.ink, lineHeight: 15 },
  qaDetail: { fontFamily: Typography.regular, fontSize: 8.5, color: Colors.textSecondary, lineHeight: 12, marginTop: 2 },

  alertBanner: {
    marginBottom: Spacing.xl,
    backgroundColor: '#FFF8EC',
    borderRadius: Radius.lg, borderWidth: 1, borderColor: 'rgba(201,168,76,0.25)',
    flexDirection: 'row', alignItems: 'center', gap: 9, padding: 14,
  },
  alertDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.amber },
  alertText: { flex: 1, fontFamily: Typography.regular, fontSize: 12, color: '#6B4800', lineHeight: 16 },
  alertCta:  { fontFamily: Typography.bold, fontSize: 11, color: '#C9841C' },

  notifCard: {
    backgroundColor: Colors.white,
    borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border,
    padding: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 9,
    ...Platform.select({
      ios: { shadowColor: '#101B2D', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.035, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  notifAv:   { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  notifAvTxt:{ fontFamily: Typography.bold, fontSize: 11 },
  notifInfo: { flex: 1 },
  notifTitle:{ fontFamily: Typography.semiBold, fontSize: 12, color: Colors.ink },
  notifMsg:  { fontFamily: Typography.regular, fontSize: 10, color: Colors.textSecondary, marginTop: 3, lineHeight: 15 },
  notifTime: { fontFamily: Typography.medium, fontSize: 9, color: Colors.textTertiary },
  emptyActivity: {
    backgroundColor: Colors.white, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.border,
    padding: 14, flexDirection: 'row', alignItems: 'center', gap: 11,
  },
  emptyActivityMark: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.orangePale, alignItems: 'center', justifyContent: 'center' },
  emptyActivityIcon: { fontFamily: Typography.bold, fontSize: 18, color: Colors.orangeDark },
});
