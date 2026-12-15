import React, { createContext, useContext } from 'react';
import { themeTokens, type ThemeTokens } from './tokens';
import { typography, type Typography } from './typography';

export interface ThemeContextValue extends ThemeTokens {
  readonly typography: Typography;
}

const defaultTheme: ThemeContextValue = {
  ...themeTokens,
  typography,
};

const ThemeContext = createContext<ThemeContextValue>(defaultTheme);

export interface ThemeProviderProps {
  readonly children: React.ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps): React.JSX.Element {
  return <ThemeContext.Provider value={defaultTheme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
