// Jest global setup for Recall AI

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View, Text, ScrollView, FlatList } = require('react-native');

  const Animated = {
    View,
    Text,
    ScrollView,
    FlatList,
    createAnimatedComponent: (Component: React.ComponentType<unknown>) => Component,
    call: () => {},
  };

  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useReducedMotion: jest.fn(() => false),
    useSharedValue: jest.fn((init: unknown) => ({ value: init })),
    useAnimatedStyle: jest.fn((fn: () => Record<string, unknown>) => fn()),
    withSpring: jest.fn((toValue: unknown) => toValue),
    withTiming: jest.fn((toValue: unknown) => toValue),
    withRepeat: jest.fn((animation: unknown) => animation),
    withSequence: jest.fn((...animations: unknown[]) => animations[animations.length - 1]),
  };
});

jest.mock('react-native-gesture-handler', () => {
  const View = require('react-native').View;
  return {
    GestureHandlerRootView: View,
    Swipeable: View,
    DrawerLayout: View,
    State: {},
    PanGestureHandler: View,
    TapGestureHandler: View,
    FlatList: require('react-native').FlatList,
    ScrollView: require('react-native').ScrollView,
  };
});

const mockSecureStoreMemory = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStoreMemory.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStoreMemory.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStoreMemory.delete(key);
  }),
}));

const mockKvStoreMemory = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItemSync: jest.fn((key: string) => mockKvStoreMemory.get(key) ?? null),
    setItemSync: jest.fn((key: string, value: string) => {
      mockKvStoreMemory.set(key, value);
    }),
    removeItemSync: jest.fn((key: string) => {
      mockKvStoreMemory.delete(key);
    }),
    getItem: jest.fn(async (key: string) => mockKvStoreMemory.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockKvStoreMemory.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockKvStoreMemory.delete(key);
    }),
  },
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({
    isConnected: true,
    isInternetReachable: true,
    type: 'wifi',
  })),
}));

jest.mock('lucide-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return (props: Record<string, unknown>) =>
          React.createElement(View, { ...props, accessibilityLabel: String(prop) });
      },
    },
  );
});

jest.mock('@shopify/flash-list', () => {
  const { FlatList } = require('react-native');
  return {
    FlashList: FlatList,
  };
});

jest.mock('expo-crypto', () => {
  const nodeCrypto = require('node:crypto');
  return {
    CryptoDigestAlgorithm: {
      SHA256: 'SHA-256',
    },
    digestStringAsync: jest.fn(async (_algorithm: string, data: string) =>
      nodeCrypto.createHash('sha256').update(data).digest('hex'),
    ),
  };
});

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: {
    DATE: 'date',
    TIME_INTERVAL: 'timeInterval',
    CALENDAR: 'calendar',
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly',
    YEARLY: 'yearly',
  },
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  scheduleNotificationAsync: jest.fn(async () => 'notif-mock-1'),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
}));
