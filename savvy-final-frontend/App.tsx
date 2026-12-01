/**
 * Savvy App — SDK 58 compatible
 */
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  useFonts,
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from '@expo-google-fonts/dm-sans';
import {
  Fraunces_400Regular,
  Fraunces_600SemiBold,
  Fraunces_400Regular_Italic,
} from '@expo-google-fonts/fraunces';
import RootNavigator from './src/navigation/RootNavigator';
import { useSavvyStore } from './src/store';

// Keep startup resilient if the native splash screen is already hidden.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [appReady, setAppReady]  = useState(false);
  const restoreSession = useSavvyStore(s => s.restoreSession);

  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    Fraunces_400Regular,
    Fraunces_600SemiBold,
    Fraunces_400Regular_Italic,
  });

  useEffect(() => {
    if (!fontsLoaded && !fontError) return;
    (async () => {
      try { await restoreSession(); } catch { /* show auth */ }
      SplashScreen.hideAsync().catch(() => {});
      setAppReady(true);
    })();
  }, [fontsLoaded, fontError]);

  if (!appReady) {
    return <View style={s.splash}><StatusBar style="light" /></View>;
  }

  return (
    <GestureHandlerRootView style={s.root}>
      <SafeAreaProvider>
        <StatusBar style="auto" />
        <RootNavigator />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const s = StyleSheet.create({
  root:   { flex: 1 },
  splash: { flex: 1, backgroundColor: '#0C0C0E' },
});
