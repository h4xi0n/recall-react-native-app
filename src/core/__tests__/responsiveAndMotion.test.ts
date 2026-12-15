import React from 'react';
import { renderHook } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  getBreakpointForWidth,
  MEDIUM_CONTENT_MAX_WIDTH,
  useResponsiveLayout,
} from '@core/hooks/useResponsiveLayout';
import {
  resolveMotionDuration,
  STREAM_PULSE_DURATION_MS,
  TIMING_DURATION_MS,
  useMotionConfig,
} from '@core/theme/motion';
import {
  emptyState,
  errorState,
  idleState,
  isStateLoading,
  isStateSuccess,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';
import { formatMinorCurrency, parseMajorToMinor } from '@core/utils/currency';
import { generateUuidV4, UUID_V4_REGEX } from '@core/utils/uuid';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(SafeAreaProvider, { initialMetrics: INITIAL_METRICS }, children);
}

describe('Responsive breakpoints & layout hook', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('maps width boundaries to compact, medium, and expanded breakpoints', () => {
    expect(getBreakpointForWidth(0)).toBe('compact');
    expect(getBreakpointForWidth(375)).toBe('compact');
    expect(getBreakpointForWidth(599)).toBe('compact');
    expect(getBreakpointForWidth(600)).toBe('medium');
    expect(getBreakpointForWidth(839)).toBe('medium');
    expect(getBreakpointForWidth(840)).toBe('expanded');
    expect(getBreakpointForWidth(1280)).toBe('expanded');
  });

  it('returns 1 column for compact phone widths', async () => {
    ReactNative.Dimensions.set({
      window: { width: 390, height: 844, scale: 3, fontScale: 1 },
    });

    const { result } = await renderHook(() => useResponsiveLayout(), { wrapper });
    expect(result.current.breakpoint).toBe('compact');
    expect(result.current.isCompact).toBe(true);
    expect(result.current.columns).toBe(1);
    expect(result.current.contentMaxWidth).toBeUndefined();
  });

  it('returns 2 columns and 680dp max width for medium foldables', async () => {
    ReactNative.Dimensions.set({
      window: { width: 720, height: 800, scale: 2, fontScale: 1 },
    });

    const { result } = await renderHook(() => useResponsiveLayout(), { wrapper });
    expect(result.current.breakpoint).toBe('medium');
    expect(result.current.isMedium).toBe(true);
    expect(result.current.columns).toBe(2);
    expect(result.current.contentMaxWidth).toBe(MEDIUM_CONTENT_MAX_WIDTH);
  });

  it('returns expanded two-pane state for >= 840dp tablets/landscape', async () => {
    ReactNative.Dimensions.set({
      window: { width: 1024, height: 768, scale: 2, fontScale: 1 },
    });

    const { result } = await renderHook(() => useResponsiveLayout(), { wrapper });
    expect(result.current.breakpoint).toBe('expanded');
    expect(result.current.isExpanded).toBe(true);
    expect(result.current.isLandscape).toBe(true);
    expect(result.current.columns).toBe(2);
  });
});

describe('Motion & reduced motion helper', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('resolves duration to 0 when reduced motion is enabled', () => {
    expect(resolveMotionDuration(200, false)).toBe(200);
    expect(resolveMotionDuration(200, true)).toBe(0);
  });

  it('collapses timing and pulse durations to 0 when useReducedMotion returns true', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);

    const { result } = await renderHook(() => useMotionConfig());
    expect(result.current.reducedMotion).toBe(true);
    expect(result.current.timingDuration).toBe(0);
    expect(result.current.pulseDuration).toBe(0);
    expect(result.current.getDuration(350)).toBe(0);
  });

  it('preserves standard timing and pulse durations when useReducedMotion returns false', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(false);

    const { result } = await renderHook(() => useMotionConfig());
    expect(result.current.reducedMotion).toBe(false);
    expect(result.current.timingDuration).toBe(TIMING_DURATION_MS);
    expect(result.current.pulseDuration).toBe(STREAM_PULSE_DURATION_MS);
    expect(result.current.getDuration(350)).toBe(350);
  });
});

describe('Core utils (AsyncState, currency, UUIDv4)', () => {
  it('constructs and narrows AsyncState discriminated unions', () => {
    const idle = idleState<string[]>();
    const loading = loadingState<string[]>();
    const empty = emptyState<string[]>();
    const failed = errorState<string[]>(toAppError(new Error('Disk full'), 'SQLITE_ERR'));
    const ok = successState(['mem-1']);

    expect(idle.status).toBe('idle');
    expect(isStateLoading(loading)).toBe(true);
    expect(empty.status).toBe('empty');
    expect(failed.status).toBe('error');
    if (failed.status === 'error') {
      expect(failed.error.code).toBe('SQLITE_ERR');
      expect(failed.error.message).toBe('Disk full');
    }
    expect(isStateSuccess(ok)).toBe(true);
    if (isStateSuccess(ok)) {
      expect(ok.data).toEqual(['mem-1']);
    }
  });

  it('formats and parses minor-unit currency without float drift', () => {
    expect(formatMinorCurrency(1254, 'USD')).toBe('$12.54');
    expect(formatMinorCurrency(49900, 'INR')).toBe('₹499.00');
    expect(parseMajorToMinor('12.54', 'USD')).toBe(1254);
    expect(parseMajorToMinor('₹499.00', 'INR')).toBe(49900);
  });

  it('generates valid UUIDv4 strings', () => {
    const id = generateUuidV4();
    expect(id).toMatch(UUID_V4_REGEX);
  });
});
