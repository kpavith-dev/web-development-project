import PropTypes from 'prop-types';
import { FaMoon, FaSun } from 'react-icons/fa';
import { useTheme } from '../context/ThemeContext';

/** Switches between the light and dark themes; the label names the theme it switches to. */
const ThemeToggle = ({ className = '' }) => {
  const { theme, toggleTheme } = useTheme();
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-contrast/10 bg-contrast/[0.03] text-slate-300 shadow-3d-sm transition-all duration-200 hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 active:scale-95 ${className}`}
    >
      {theme === 'dark' ? <FaSun aria-hidden="true" className="h-4 w-4" /> : <FaMoon aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
};

ThemeToggle.propTypes = {
  className: PropTypes.string
};

export default ThemeToggle;
