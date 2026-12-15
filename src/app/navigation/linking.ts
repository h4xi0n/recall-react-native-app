import type { LinkingOptions } from '@react-navigation/native';
import * as Linking from 'expo-linking';
import type { RootStackParamList } from './types';

export const linkingConfig: LinkingOptions<RootStackParamList> = {
  prefixes: [Linking.createURL('/'), 'recall://'],
  config: {
    screens: {
      UniversalCaptureModal: 'capture',
      MemoryDetail: 'memory/:memoryId',
      SettingsAuth: 'settings',
      MainTabs: {
        screens: {
          HomeTab: 'home',
          TimelineTab: 'timeline',
          ChatTab: 'chat/:sessionId?',
          ExpensesTab: 'expenses',
          RemindersTab: 'reminders',
        },
      },
    },
  },
};
