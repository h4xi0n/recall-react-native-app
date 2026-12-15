import React, { useCallback, useEffect, useRef } from 'react';
import {
  createNavigationContainerRef,
  DarkTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '@core/theme/ThemeContext';
import { UniversalCaptureModal } from '@features/capture/screens/UniversalCaptureModal';
import { MemoryDetailScreen } from '@features/timeline/screens/MemoryDetailScreen';
import { ExpenseDetailModal } from '@features/expenses/screens/ExpenseDetailModal';
import { ReminderDetailModal } from '@features/reminders/screens/ReminderDetailModal';
import { SettingsAuthScreen } from '@features/settings/screens/SettingsAuthScreen';
import {
  addShareIntentListener,
  consumeInitialShareIntent,
  mapShareIntentToCaptureParams,
  type ShareIntentPayload,
} from '../../../modules/recall-android-capture/src';
import { MainTabNavigator } from './MainTabNavigator';
import { linkingConfig } from './linking';
import { createNavigationDebounce } from './navigationGuard';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator(): React.JSX.Element {
  const { colors } = useTheme();
  const navigationRef = useRef(createNavigationContainerRef<RootStackParamList>()).current;
  const navDebounce = useRef(createNavigationDebounce(500)).current;

  const openCaptureFromShareIntent = useCallback(
    (payload: ShareIntentPayload) => {
      if (!navigationRef.isReady()) {
        return;
      }
      const params = mapShareIntentToCaptureParams(payload);
      navDebounce.run('UniversalCaptureModal:share', () => {
        navigationRef.navigate('UniversalCaptureModal', params);
      });
    },
    [navDebounce, navigationRef],
  );

  const handleNavigationReady = useCallback(() => {
    void consumeInitialShareIntent().then((payload) => {
      if (payload) {
        openCaptureFromShareIntent(payload);
      }
    });
  }, [openCaptureFromShareIntent]);

  useEffect(() => {
    const subscription = addShareIntentListener((payload) => {
      openCaptureFromShareIntent(payload);
    });
    return () => {
      subscription.remove();
    };
  }, [openCaptureFromShareIntent]);

  const navigationTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: colors.bg.canvas,
      card: colors.bg.surface,
      text: colors.text.primary,
      border: colors.border.hairline,
      primary: colors.accent.violet,
      notification: colors.accent.blue,
    },
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navigationTheme}
      linking={linkingConfig}
      onReady={handleNavigationReady}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg.canvas },
        }}
      >
        <Stack.Screen name="MainTabs" component={MainTabNavigator} />
        <Stack.Screen
          name="UniversalCaptureModal"
          component={UniversalCaptureModal}
          options={{ presentation: 'modal' }}
        />
        <Stack.Screen name="MemoryDetail" component={MemoryDetailScreen} />
        <Stack.Screen
          name="ExpenseDetailModal"
          component={ExpenseDetailModal}
          options={{ presentation: 'modal' }}
        />
        <Stack.Screen
          name="ReminderDetailModal"
          component={ReminderDetailModal}
          options={{ presentation: 'modal' }}
        />
        <Stack.Screen name="SettingsAuth" component={SettingsAuthScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
