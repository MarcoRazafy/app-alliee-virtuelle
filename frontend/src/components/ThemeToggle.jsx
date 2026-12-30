import useThemeStore from '../store/themeStore.js';
import { IconMoon, IconSun } from './icons.jsx';

function ThemeToggle({ className = '' }) {
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`}
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
      title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
    >
      {theme === 'dark' ? <IconSun width="16" height="16" /> : <IconMoon width="16" height="16" />}
    </button>
  );
}

export default ThemeToggle;
