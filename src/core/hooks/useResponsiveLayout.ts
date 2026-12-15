import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';

export type ResponsiveBreakpoint = 'compact' | 'medium' | 'expanded';

export const COMPACT_MAX_WIDTH = 599;
export const MEDIUM_MIN_WIDTH = 600;
export const EXPANDED_MIN_WIDTH = 840;
export const MEDIUM_CONTENT_MAX_WIDTH = 680;

export function getBreakpointForWidth(width: number): ResponsiveBreakpoint {
  if (width >= EXPANDED_MIN_WIDTH) {
    return 'expanded';
  }
  if (width >= MEDIUM_MIN_WIDTH) {
    return 'medium';
  }
  return 'compact';
}

export interface ResponsiveLayout {
  readonly width: number;
  readonly height: number;
  readonly breakpoint: ResponsiveBreakpoint;
  readonly isCompact: boolean;
  readonly isMedium: boolean;
  readonly isExpanded: boolean;
  readonly isLandscape: boolean;
  readonly columns: 1 | 2;
  readonly contentMaxWidth: number | undefined;
  readonly insets: EdgeInsets;
}

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  return useMemo(() => {
    const breakpoint = getBreakpointForWidth(width);
    const isCompact = breakpoint === 'compact';
    const isMedium = breakpoint === 'medium';
    const isExpanded = breakpoint === 'expanded';

    return {
      width,
      height,
      breakpoint,
      isCompact,
      isMedium,
      isExpanded,
      isLandscape: width > height,
      columns: isCompact ? 1 : 2,
      contentMaxWidth: isMedium ? MEDIUM_CONTENT_MAX_WIDTH : undefined,
      insets,
    };
  }, [width, height, insets]);
}
