import { createContext, useContext, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const ThemeContext = createContext();

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState('light');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const user = await base44.auth.me();
        if (user?.theme) {
          setTheme(user.theme);
          applyTheme(user.theme);
        }
        setLoading(false);
      } catch {
        setLoading(false);
      }
    })();
  }, []);

  const applyTheme = (themeName) => {
    if (themeName === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const changeTheme = async (themeName) => {
    setTheme(themeName);
    applyTheme(themeName);
    try {
      await base44.auth.updateMe({ theme: themeName });
    } catch (err) {
      console.error('Failed to save theme:', err);
    }
  };

  if (loading) return children;

  return (
    <ThemeContext.Provider value={{ theme, changeTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}