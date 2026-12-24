import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';

// Must match public/theme-init.js, which applies the theme before React loads.
export const THEME_STORAGE_KEY = 'parking_theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_COLORS = { light: '#F1F5F9', dark: '#080D1A' };

const readStoredTheme = () => {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
};

const readSystemTheme = () => (window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light');

const ThemeContext = createContext(null);

/**
 * Light/dark theme. Until the user picks one with the toggle, it follows the operating
 * system (and updates live when that changes). The choice is saved in localStorage.
 */
export const ThemeProvider = ({ children }) => {
  const [storedTheme, setStoredTheme] = useState(readStoredTheme);
  const [systemTheme, setSystemTheme] = useState(readSystemTheme);
  const theme = storedTheme ?? systemTheme;

  useEffect(() => {
    const media = window.matchMedia?.(DARK_QUERY);
    const onSystemChange = (event) => setSystemTheme(event.matches ? 'dark' : 'light');
    // Keeps several open tabs in step when the theme is changed in one of them.
    const onStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY) setStoredTheme(readStoredTheme());
    };
    media?.addEventListener('change', onSystemChange);
    window.addEventListener('storage', onStorage);
    return () => {
      media?.removeEventListener('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  }, [theme]);

  const setTheme = useCallback((next) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked: the theme still applies for this visit.
    }
    setStoredTheme(next);
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [setTheme, theme]);

  const value = useMemo(
    () => ({ theme, followsSystem: storedTheme === null, setTheme, toggleTheme }),
    [theme, storedTheme, setTheme, toggleTheme]
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

ThemeProvider.propTypes = {
  children: PropTypes.node.isRequired
};

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider.
export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
};
