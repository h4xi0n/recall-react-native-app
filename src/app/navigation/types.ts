import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { CaptureMode } from '@store/slices/captureSlice';

export type MainTabParamList = {
  HomeTab: undefined;
  TimelineTab: { initialQuery?: string } | undefined;
  ChatTab: { sessionId?: string } | undefined;
  ExpensesTab: undefined;
  RemindersTab: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  UniversalCaptureModal:
    | {
        initialMode?: CaptureMode;
        sharedText?: string;
        sharedMediaUri?: string;
        sharedMimeType?: string;
        sharedFileName?: string;
      }
    | undefined;
  MemoryDetail: { memoryId: string };
  ExpenseDetailModal: { expenseId: string };
  ReminderDetailModal: { reminderId: string };
  SettingsAuth: undefined;
};

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

export type MainTabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
