import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Bell, Clock, Home, MessageSquare, Receipt } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { HomeScreen } from '@features/home/screens/HomeScreen';
import { MemoryTimelineScreen } from '@features/timeline/screens/MemoryTimelineScreen';
import { AiChatScreen } from '@features/chat/screens/AiChatScreen';
import { ExpensesScreen } from '@features/expenses/screens/ExpensesScreen';
import { RemindersScreen } from '@features/reminders/screens/RemindersScreen';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

export function MainTabNavigator(): React.JSX.Element {
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent.violet,
        tabBarInactiveTintColor: colors.text.muted,
        tabBarStyle: {
          backgroundColor: colors.bg.surface,
          borderTopColor: colors.border.hairline,
          borderTopWidth: 1,
        },
        tabBarAllowFontScaling: true,
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Home color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="TimelineTab"
        component={MemoryTimelineScreen}
        options={{
          title: 'Timeline',
          tabBarIcon: ({ color, size }) => <Clock color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="ChatTab"
        component={AiChatScreen}
        options={{
          title: 'Chat',
          tabBarIcon: ({ color, size }) => <MessageSquare color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="ExpensesTab"
        component={ExpensesScreen}
        options={{
          title: 'Expenses',
          tabBarIcon: ({ color, size }) => <Receipt color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="RemindersTab"
        component={RemindersScreen}
        options={{
          title: 'Reminders',
          tabBarIcon: ({ color, size }) => <Bell color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}
