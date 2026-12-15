import { Platform, type TextStyle } from 'react-native';

export const monoFontFamily = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const typography = {
  display: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
  } satisfies TextStyle,
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
  } satisfies TextStyle,
  body: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  } satisfies TextStyle,
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  } satisfies TextStyle,
  micro: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  } satisfies TextStyle,
  tabularNums: {
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,
  mono: {
    fontFamily: monoFontFamily,
    fontSize: 12,
    lineHeight: 18,
  } satisfies TextStyle,
} as const;

export type Typography = typeof typography;
