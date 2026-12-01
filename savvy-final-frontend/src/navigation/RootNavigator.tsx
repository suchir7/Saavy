/**
 * RootNavigator
 *
 * BUG FIX: React Navigation does NOT allow wrapping Stack.Screen components
 * in a React Fragment (<>) inside Stack.Navigator. This caused a runtime crash:
 * "A navigator can only contain 'Screen', 'Group' and 'NavigationContent' as children."
 *
 * Fix: Use Stack.Group (the correct RN Navigation API) instead of <>.
 */

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useSavvyStore } from '../store';
import SplashScreen  from '../screens/auth/SplashScreen';
import SignUpScreen  from '../screens/auth/SignUpScreen';
import SignInScreen  from '../screens/auth/SignInScreen';
import MainLayout    from './MainLayout';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  const { isAuthenticated } = useSavvyStore();

  return (
    <NavigationContainer>
      <Stack.Navigator id="root" screenOptions={{ headerShown: false, animation: 'fade_from_bottom' }}>
        {!isAuthenticated ? (
          <Stack.Group>
            <Stack.Screen name="Splash" component={SplashScreen} />
            <Stack.Screen
              name="SignUp"
              component={SignUpScreen}
              options={{ animation: 'slide_from_right' }}
            />
            <Stack.Screen
              name="SignIn"
              component={SignInScreen}
              options={{ animation: 'slide_from_right' }}
            />
          </Stack.Group>
        ) : (
          <Stack.Screen name="Main" component={MainLayout} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
