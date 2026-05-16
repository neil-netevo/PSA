import React, { createContext, useContext, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const ThemeContext = createContext();

const COLOR_SCHEMES = {
  blue: { light: '217 91% 50%', dark: '217 91% 60%' },
  purple: { light: '259 89% 50%', dark: '259 89% 60%' },
  green: { light: '142 76% 36%', dark: '142 76% 46%' },
  red: { light: '0 84% 60%', dark: '0 84% 70%' },
  orange: { light: '29 89% 43%', dark: '29 89% 53%' },
  pink: { light: '330 81% 60%', dark: '330 81% 70%' },
  cyan: { light: '188 94% 40%', dark: '188 94% 50%' },
};

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState('light');
  const [color, setColor] = useState('blue');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const user = await base44.auth.me();
        const savedTheme = user?.theme || 'light';
        const savedColor = user?.color_scheme || 'blue';
        setTheme(savedTheme);
        setColor(savedColor);
        applyTheme(savedTheme, savedColor);
      } catch {
        applyTheme('light', 'blue');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const applyTheme = (themeName, colorName) => {
    const root = document.documentElement;
    
    // Apply light/dark mode
    if (themeName === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    
    // Apply primary color
    const colorScheme = COLOR_SCHEMES[colorName] || COLOR_SCHEMES.blue;
    const primaryColor = themeName === 'dark' ? colorScheme.dark : colorScheme.light;
    root.style.setProperty('--primary', primaryColor);
  };

  const changeTheme = async (themeName) => {
    setTheme(themeName);
    applyTheme(themeName, color);
    try {
      await base44.auth.updateMe({ theme: themeName });
    } catch (err) {
      console.error('Failed to save theme:', err);
    }
  };

  const changeColor = async (colorName) => {
    setColor(colorName);
    applyTheme(theme, colorName);
    try {
      await base44.auth.updateMe({ color_scheme: colorName });
    } catch (err) {
      console.error('Failed to save color scheme:', err);
    }
  };

  if (loading) return children;

  return (
    <ThemeContext.Provider value={{ theme, changeTheme, color, changeColor }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}