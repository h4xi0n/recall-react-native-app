import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Recall AI',
  slug: 'recall-ai',
  version: '0.1.0',
  orientation: 'default',
  scheme: 'recall',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0D0E12',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.recallai.app',
    buildNumber: '1',
  },
  android: {
    package: 'com.recallai.app',
    versionCode: 1,
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#0D0E12',
    },
    permissions: [
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
    ],
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: false,
        data: [{ scheme: 'recall' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  plugins: [
    'expo-dev-client',
    'expo-status-bar',
    'expo-sqlite',
    'expo-secure-store',
    'expo-camera',
    'expo-audio',
    'expo-document-picker',
    'expo-notifications',
  ],
  experiments: {
    typedRoutes: false,
  },
});
