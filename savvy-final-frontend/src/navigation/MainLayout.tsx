/**
 * MainLayout — root tab navigator
 * Updated: added Dineout, Recipe, Voice screens accessible from Home quick actions
 */
import React, { useState, useRef } from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import { Colors } from '../constants/theme';
import { PillNav } from '../components/ui/PillNav';
import HomeScreen        from '../screens/home/HomeScreen';
import AIOrderScreen     from '../screens/ai/AIOrderScreen';
import PantryScreen      from '../screens/pantry/PantryScreen';
import OffersScreen      from '../screens/offers/OffersScreen';
import ProfileScreen     from '../screens/profile/ProfileScreen';
import SplitBillsScreen  from '../screens/split/SplitBillsScreen';
import DineoutScreen     from '../screens/dineout/DineoutScreen';
import RecipeCartScreen  from '../screens/recipe/RecipeCartScreen';
import VoiceOrderScreen  from '../screens/voice/VoiceOrderScreen';

type Tab = 'Home' | 'Pantry' | 'AI' | 'Offers' | 'Profile' | 'Split' | 'Dineout' | 'Recipe' | 'Voice';

// Tabs that show on the pill nav (primary 5)
const NAV_TABS: Tab[] = ['Home', 'Pantry', 'AI', 'Offers', 'Profile'];

// Tabs that hide the pill nav (full-screen flows)
const FULLSCREEN_TABS: Tab[] = ['AI', 'Split', 'Dineout', 'Recipe', 'Voice'];

export default function MainLayout() {
  const [activeTab, setActiveTab] = useState<Tab>('Home');
  const [recipeInitialDish, setRecipeInitialDish] = useState<string | undefined>();
  const navigationHistory = useRef<Tab[]>([]);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const switchTab = (tab: string, recordHistory = true) => {
    const t = tab as Tab;
    if (t === activeTab) return;
    if (t !== 'Recipe') setRecipeInitialDish(undefined);
    if (recordHistory) navigationHistory.current.push(activeTab);
    fadeAnim.stopAnimation();
    fadeAnim.setValue(0);
    setActiveTab(t);
    Animated.timing(fadeAnim, { toValue: 1, duration: 160, useNativeDriver: true }).start();
  };

  const openRecipeCart = (dish: string) => {
    setRecipeInitialDish(dish);
    switchTab('Recipe');
  };

  const goBack = () => {
    const previousTab = navigationHistory.current.pop() || 'Home';
    switchTab(previousTab, false);
  };

  const renderScreen = () => {
    switch (activeTab) {
      case 'Home':    return <HomeScreen onNavigate={switchTab} />;
      case 'AI':      return <AIOrderScreen onBack={goBack} onVoice={() => switchTab('Voice')} onRecipeConfirmed={openRecipeCart} />;
      case 'Pantry':  return <PantryScreen onRecipeSelected={openRecipeCart} onOpenHousehold={() => switchTab('Split')} />;
      case 'Offers':  return <OffersScreen />;
      case 'Profile': return <ProfileScreen />;
      case 'Split':   return <SplitBillsScreen onBack={goBack} />;
      case 'Dineout': return <DineoutScreen onBack={goBack} />;
      case 'Recipe':  return <RecipeCartScreen key={recipeInitialDish || 'recipe'} initialDish={recipeInitialDish} onBack={goBack} />;
      case 'Voice':   return <VoiceOrderScreen onBack={goBack} onRecipeConfirmed={openRecipeCart} />;
      default:        return <HomeScreen onNavigate={switchTab} />;
    }
  };

  const hidesNav = FULLSCREEN_TABS.includes(activeTab);

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.screenWrap, { opacity: fadeAnim }]}>
        {renderScreen()}
      </Animated.View>
      {!hidesNav && (
        <View style={styles.navWrap}>
          <PillNav activeTab={activeTab} onTabPress={switchTab} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root:       { flex: 1, backgroundColor: Colors.offWhite },
  screenWrap: { flex: 1 },
  navWrap:    { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
