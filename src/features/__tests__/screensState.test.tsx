import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider } from '@core/theme/ThemeContext';
import {
  emptyState,
  errorState,
  loadingState,
  successState,
} from '@core/utils/asyncState';
import type { MemoryRow, ReminderRow } from '@db/schema';
import {
  useHomeDashboard,
  type HomeDashboardData,
  type HomeSyncSummary,
} from '@features/home/hooks/useHomeDashboard';
import { HomeScreen } from '@features/home/screens/HomeScreen';
import { useMemoryDetail } from '@features/timeline/hooks/useMemoryDetail';
import { useMemoryTimeline } from '@features/timeline/hooks/useMemoryTimeline';
import { MemoryDetailScreen } from '@features/timeline/screens/MemoryDetailScreen';
import { MemoryTimelineScreen } from '@features/timeline/screens/MemoryTimelineScreen';

jest.mock('@features/home/hooks/useHomeDashboard', () => ({
  useHomeDashboard: jest.fn(),
}));

jest.mock('@features/timeline/hooks/useMemoryTimeline', () => ({
  useMemoryTimeline: jest.fn(),
}));

jest.mock('@features/timeline/hooks/useMemoryDetail', () => ({
  useMemoryDetail: jest.fn(),
}));

const mockedUseHomeDashboard = useHomeDashboard as jest.MockedFunction<
  typeof useHomeDashboard
>;
const mockedUseMemoryTimeline = useMemoryTimeline as jest.MockedFunction<
  typeof useMemoryTimeline
>;
const mockedUseMemoryDetail = useMemoryDetail as jest.MockedFunction<
  typeof useMemoryDetail
>;

const BASE_SYNC_SUMMARY: HomeSyncSummary = {
  mode: 'mock',
  connectionStatus: 'connected',
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  deadLetterCount: 0,
  lastSyncAt: null,
  lastSyncError: null,
};

const SAMPLE_MEMORY: MemoryRow = {
  id: 'mem-1',
  captureId: null,
  title: 'Coffee Receipt',
  summary: 'Blue Bottle $12.54',
  body: 'Blue Bottle $12.54 espresso',
  category: 'expense',
  tagsJson: '["coffee"]',
  sourceLabel: 'Camera Receipt',
  isPinned: 0,
  isArchived: 0,
  aurxDocumentId: null,
  createdAt: Date.UTC(2026, 11, 15, 9, 0, 0),
  updatedAt: Date.UTC(2026, 11, 15, 9, 0, 0),
};

const SAMPLE_REMINDER: ReminderRow = {
  id: 'rem-1',
  memoryId: 'mem-1',
  captureId: null,
  title: 'Submit Q4 Invoice',
  notes: null,
  dueAt: Date.UTC(2026, 11, 16, 17, 0, 0),
  recurrenceRule: null,
  priority: 'high',
  status: 'pending',
  localNotificationId: null,
  completedAt: null,
  createdAt: Date.UTC(2026, 11, 15, 9, 0, 0),
  updatedAt: Date.UTC(2026, 11, 15, 9, 0, 0),
};

async function renderWithProviders(ui: React.ReactElement) {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, left: 0, right: 0, bottom: 34 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('M4 Screen AsyncState rendering (Test #13)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('HomeScreen', () => {
    const navigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    } as unknown as Parameters<typeof HomeScreen>[0]['navigation'];
    const route = {
      key: 'HomeTab',
      name: 'HomeTab',
    } as unknown as Parameters<typeof HomeScreen>[0]['route'];

    it('renders loading Skeleton state', async () => {
      mockedUseHomeDashboard.mockReturnValue({
        state: loadingState(),
        syncSummary: BASE_SYNC_SUMMARY,
        refresh: jest.fn(),
      });

      await renderWithProviders(
        <HomeScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('home-loading')).toBeTruthy();
    });

    it('renders empty state and triggers QuickCapture CTA', async () => {
      mockedUseHomeDashboard.mockReturnValue({
        state: emptyState(),
        syncSummary: BASE_SYNC_SUMMARY,
        refresh: jest.fn(),
      });

      await renderWithProviders(
        <HomeScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('home-empty')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('quick-capture-camera'));
      expect(navigation.navigate).toHaveBeenCalledWith('UniversalCaptureModal', {
        initialMode: 'camera',
      });
    });

    it('renders error banner and retries on press', async () => {
      const refresh = jest.fn(async () => undefined);
      mockedUseHomeDashboard.mockReturnValue({
        state: errorState({
          code: 'HOME_DASHBOARD_LOAD_ERROR',
          message: 'SQLite read failed',
          recoverable: true,
        }),
        syncSummary: BASE_SYNC_SUMMARY,
        refresh,
      });

      await renderWithProviders(
        <HomeScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('home-error')).toBeTruthy();
      expect(screen.getByText('SQLite read failed')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('home-retry-button'));
      expect(refresh).toHaveBeenCalled();
    });

    it('renders success state with TodaySummaryWidget, Upcoming Reminders, and RecentMemoriesCard', async () => {
      const data: HomeDashboardData = {
        recentMemories: [SAMPLE_MEMORY],
        upcomingReminders: [SAMPLE_REMINDER],
        todayEvents: [],
        dailySummary: {
          todayMemoryCount: 1,
          pendingReminderCount: 1,
          todayEventCount: 0,
          headline: '1 capture today · 1 pending reminder',
          narrative: 'Latest memory: "Coffee Receipt".',
        },
        syncSummary: BASE_SYNC_SUMMARY,
      };
      mockedUseHomeDashboard.mockReturnValue({
        state: successState(data),
        syncSummary: BASE_SYNC_SUMMARY,
        refresh: jest.fn(),
      });

      await renderWithProviders(
        <HomeScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('home-success')).toBeTruthy();
      expect(screen.getByTestId('today-summary-widget')).toBeTruthy();
      expect(screen.getByTestId('recent-memories-card')).toBeTruthy();
      expect(screen.getByText('Coffee Receipt')).toBeTruthy();
      expect(screen.getByText('Submit Q4 Invoice')).toBeTruthy();
    });
  });

  describe('MemoryTimelineScreen', () => {
    const navigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    } as unknown as Parameters<typeof MemoryTimelineScreen>[0]['navigation'];
    const route = {
      key: 'TimelineTab',
      name: 'TimelineTab',
    } as unknown as Parameters<typeof MemoryTimelineScreen>[0]['route'];

    const baseTimelineReturn = {
      searchQuery: '',
      setSearchQuery: jest.fn(),
      categoryFilter: 'all' as const,
      setCategoryFilter: jest.fn(),
      dateRange: 'all' as const,
      setDateRange: jest.fn(),
      refresh: jest.fn(async () => undefined),
    };

    it('renders loading Skeleton state', async () => {
      mockedUseMemoryTimeline.mockReturnValue({
        ...baseTimelineReturn,
        state: loadingState(),
      });

      await renderWithProviders(
        <MemoryTimelineScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('timeline-loading')).toBeTruthy();
    });

    it('renders empty state', async () => {
      mockedUseMemoryTimeline.mockReturnValue({
        ...baseTimelineReturn,
        state: emptyState(),
      });

      await renderWithProviders(
        <MemoryTimelineScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('timeline-empty')).toBeTruthy();
    });

    it('renders error banner and retries on press', async () => {
      const refresh = jest.fn(async () => undefined);
      mockedUseMemoryTimeline.mockReturnValue({
        ...baseTimelineReturn,
        state: errorState({
          code: 'TIMELINE_LOAD_ERROR',
          message: 'FTS5 query error',
          recoverable: true,
        }),
        refresh,
      });

      await renderWithProviders(
        <MemoryTimelineScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('timeline-error')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('timeline-retry-button'));
      expect(refresh).toHaveBeenCalled();
    });

    it('renders success FlashList and navigates to MemoryDetail on item press', async () => {
      mockedUseMemoryTimeline.mockReturnValue({
        ...baseTimelineReturn,
        state: successState([SAMPLE_MEMORY]),
      });

      await renderWithProviders(
        <MemoryTimelineScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('timeline-success')).toBeTruthy();
      expect(screen.getByText('Coffee Receipt')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('timeline-item-mem-1'));
      expect(navigation.navigate).toHaveBeenCalledWith('MemoryDetail', {
        memoryId: 'mem-1',
      });
    });
  });

  describe('MemoryDetailScreen', () => {
    it('renders memory details and RelatedMemoriesGraph', async () => {
      const navigation = {
        navigate: jest.fn(),
        push: jest.fn(),
        goBack: jest.fn(),
      } as unknown as Parameters<typeof MemoryDetailScreen>[0]['navigation'];
      const route = {
        key: 'MemoryDetail',
        name: 'MemoryDetail',
        params: { memoryId: 'mem-1' },
      } as unknown as Parameters<typeof MemoryDetailScreen>[0]['route'];

      mockedUseMemoryDetail.mockReturnValue({
        state: successState({
          memory: SAMPLE_MEMORY,
          capture: null,
          expenses: [],
          reminders: [SAMPLE_REMINDER],
          events: [],
          relatedMemories: [],
          linkCandidates: [],
        }),
        isMutating: false,
        refresh: jest.fn(async () => undefined),
        editMemory: jest.fn(async () => SAMPLE_MEMORY),
        deleteCurrentMemory: jest.fn(async () => true),
        linkRelatedMemory: jest.fn(async () => undefined),
        unlinkRelatedMemory: jest.fn(async () => undefined),
      });

      await renderWithProviders(
        <MemoryDetailScreen navigation={navigation} route={route} />,
      );
      expect(screen.getByTestId('memory-detail-success')).toBeTruthy();
      expect(screen.getByTestId('related-memories-graph')).toBeTruthy();
      expect(screen.getByText('Coffee Receipt')).toBeTruthy();
      expect(screen.getByText('Submit Q4 Invoice')).toBeTruthy();
    });
  });
});
