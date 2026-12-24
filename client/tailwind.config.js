import defaultColors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

/*
 * Theming
 * -------
 * Light/dark is switched by the `dark` class on <html> (darkMode: 'class'), which
 * public/theme-init.js sets before first paint and ThemeContext keeps in sync.
 * Colours are CSS variables, so almost every class works in both themes without
 * `dark:` variants:
 *
 * 1. Design tokens (canvas, secondary, card, panel, text-*, contrast) have explicit
 *    light and dark values in src/index.css.
 * 2. The colour palettes below were designed for the dark theme. In light mode their
 *    shades are remapped (LIGHT_SHADE_MAP): light foreground shades (50–400) become
 *    dark ones and dark surface/border shades (700–950) become light ones, so e.g.
 *    `text-emerald-300` renders as emerald-800 and `border-slate-800` as slate-200.
 *    Shades 500–600 (tints, borders, accents) stay mid-tone.
 * 3. Use `contrast` rather than `white` for lines and overlays on surfaces
 *    (`border-contrast/10`, `hover:bg-contrast/5`). Keep `white` for text on
 *    coloured fills such as the primary button, and put such text on `bg-solid-*`
 *    or a brand gradient rather than a remapped palette shade.
 */

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
// Chosen so remapped text shades keep WCAG AA (4.5:1) contrast on light surfaces.
const LIGHT_SHADE_MAP = { 50: 950, 100: 900, 200: 800, 300: 800, 400: 700, 500: 600, 600: 600, 700: 300, 800: 200, 900: 100, 950: 50 };

const brandCyan = { 50: '#ECFEFF', 100: '#CFFAFE', 200: '#A5F3FC', 300: '#67E8F9', 400: '#22D3EE', 500: '#06B6D4', 600: '#0891B2', 700: '#0E7490', 800: '#155E75', 900: '#164E63', 950: '#083344' };
const brandPrimary = { 50: '#EFF6FF', 100: '#DBEAFE', 200: '#BFDBFE', 300: '#93C5FD', 400: '#60A5FA', 500: '#3B82F6', 600: '#2563EB', 700: '#1D4ED8', 800: '#1E40AF', 900: '#1E3A8A', 950: '#172554' };

const PALETTES = {
  slate: defaultColors.slate,
  cyan: brandCyan,
  primary: brandPrimary,
  blue: defaultColors.blue,
  emerald: defaultColors.emerald,
  amber: defaultColors.amber,
  rose: defaultColors.rose,
  red: defaultColors.red,
  violet: defaultColors.violet,
  purple: defaultColors.purple
};

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const paletteVar = (name, shade) => `rgb(var(--palette-${name}-${shade}) / <alpha-value>)`;
const themedScale = (name) => Object.fromEntries(SHADES.map((shade) => [shade, paletteVar(name, shade)]));
const paletteVariables = (theme) => Object.fromEntries(Object.entries(PALETTES).flatMap(([name, scale]) => SHADES.map((shade) => [
  `--palette-${name}-${shade}`,
  channels(scale[theme === 'light' ? LIGHT_SHADE_MAP[shade] : shade])
])));

const token = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Surfaces (values in src/index.css)
        canvas: { DEFAULT: token('canvas'), deep: token('canvas-deep'), subtle: token('canvas-subtle') },
        secondary: { DEFAULT: token('secondary'), light: token('secondary-light'), dark: token('secondary-dark') },
        card: { DEFAULT: token('card'), hover: token('card-hover'), active: token('card-active'), subtle: token('card-subtle') },
        // Headers, sidebar, navbar, and dropdown backgrounds
        panel: { DEFAULT: token('panel'), deep: token('panel-deep') },
        // Hairlines and hover overlays: white in dark mode, slate-900 in light mode
        contrast: token('contrast'),
        // Text
        'text-main': token('text-main'),
        'text-secondary': token('text-secondary'),
        'text-muted': token('text-muted'),
        // Solid fills behind white text: fixed in both themes and at least 4.5:1 against white
        solid: { cyan: '#0E7490', emerald: '#047857', amber: '#B45309', rose: '#BE123C' },
        // Palettes, remapped in light mode (see above)
        ...Object.fromEntries(Object.keys(PALETTES).map((name) => [name, themedScale(name)])),
        primary: { ...themedScale('primary'), DEFAULT: paletteVar('primary', 500), blue: paletteVar('primary', 500) },
        cyan: { ...themedScale('cyan'), DEFAULT: paletteVar('cyan', 400), accent: paletteVar('cyan', 400) }
      },
      textColor: {
        main: token('text-main'),
        secondary: token('text-secondary'),
        muted: token('text-muted')
      },
      borderColor: {
        subtle: 'rgb(var(--color-contrast) / 0.08)',
        highlight: 'rgb(var(--color-contrast) / 0.15)',
        'glow-cyan': 'rgba(34, 211, 238, 0.35)',
        'glow-blue': 'rgba(59, 130, 246, 0.35)'
      },
      // 3D & depth shadows (theme values in src/index.css); glows are the same in both themes
      boxShadow: {
        '3d-sm': 'var(--shadow-3d-sm)',
        '3d': 'var(--shadow-3d)',
        '3d-lg': 'var(--shadow-3d-lg)',
        '3d-hover': 'var(--shadow-3d-hover)',
        'glow-cyan-sm': '0 0 15px -2px rgba(34, 211, 238, 0.3)',
        'glow-cyan': '0 0 25px -3px rgba(34, 211, 238, 0.38)',
        'glow-cyan-lg': '0 0 40px -4px rgba(34, 211, 238, 0.5)',
        'glow-blue-sm': '0 0 15px -2px rgba(59, 130, 246, 0.3)',
        'glow-blue': '0 0 25px -3px rgba(59, 130, 246, 0.38)',
        'glow-blue-lg': '0 0 40px -4px rgba(59, 130, 246, 0.5)',
        'inner-bevel': 'var(--shadow-inner-bevel)',
        'inner-depth': 'var(--shadow-inner-depth)'
      },
      backgroundImage: {
        'gradient-canvas': 'var(--gradient-canvas)',
        'gradient-card': 'var(--gradient-card)',
        'gradient-card-elevated': 'var(--gradient-card-elevated)',
        'gradient-card-hover': 'var(--gradient-card-hover)',
        'gradient-glass': 'var(--gradient-glass)',
        // Brand fills carry white text and look the same in both themes
        'gradient-primary': 'linear-gradient(135deg, #2563EB 0%, #0891B2 100%)',
        'gradient-primary-hover': 'linear-gradient(135deg, #1D4ED8 0%, #0E7490 100%)',
        'gradient-accent': 'linear-gradient(135deg, #22D3EE 0%, #3B82F6 100%)',
        'gradient-danger': 'linear-gradient(135deg, #DC2626 0%, #B91C1C 100%)'
      },
      borderRadius: {
        '2.5xl': '1.25rem',
        '3xl': '1.5rem',
        '4xl': '2rem'
      },
      transitionTimingFunction: {
        'bounce-soft': 'cubic-bezier(0.16, 1, 0.3, 1)',
        '3d': 'cubic-bezier(0.2, 0.8, 0.2, 1)'
      },
      transitionDuration: {
        '250': '250ms',
        '350': '350ms',
        '400': '400ms'
      }
    }
  },
  plugins: [
    plugin(({ addBase }) => addBase({
      ':root': paletteVariables('light'),
      '.dark': paletteVariables('dark')
    }))
  ]
};
