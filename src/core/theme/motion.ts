import { useMemo } from 'react';
import { useReducedMotion, type WithSpringConfig } from 'react-native-reanimated';

export const SPRING_PRESET: WithSpringConfig = {
  damping: 20,
  stiffness: 260,
  mass: 0.9,
};

export const TIMING_DURATION_MS = 200;
export const STREAM_PULSE_DURATION_MS = 900;
export const PRESS_SCALE = 0.98;

export function resolveMotionDuration(durationMs: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : durationMs;
}

export interface MotionConfig {
  readonly reducedMotion: boolean;
  readonly springPreset: WithSpringConfig;
  readonly timingDuration: number;
  readonly pulseDuration: number;
  readonly getDuration: (durationMs: number) => number;
}

export function useMotionConfig(): MotionConfig {
  const reducedMotion = useReducedMotion();

  return useMemo(
    () => ({
      reducedMotion,
      springPreset: SPRING_PRESET,
      timingDuration: resolveMotionDuration(TIMING_DURATION_MS, reducedMotion),
      pulseDuration: resolveMotionDuration(STREAM_PULSE_DURATION_MS, reducedMotion),
      getDuration: (durationMs: number) => resolveMotionDuration(durationMs, reducedMotion),
    }),
    [reducedMotion],
  );
}
