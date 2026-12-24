// Applies the saved (or system) theme before the first paint so the page never flashes
// the wrong colours. It is a file rather than an inline <script> because the production
// Content-Security-Policy only allows same-origin scripts. Keep in sync with ThemeContext.jsx.
(function () {
  var stored = null;
  try {
    stored = window.localStorage.getItem('parking_theme');
  } catch {
    // Storage can be blocked (private mode, strict settings); fall back to the system theme.
  }
  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  var dark = stored === 'dark' || (stored !== 'light' && prefersDark);
  var root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#080D1A' : '#F1F5F9');
})();
