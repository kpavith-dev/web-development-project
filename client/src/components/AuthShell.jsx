import PropTypes from 'prop-types';
import Card3D from './Card3D';
import ThemeToggle from './ThemeToggle';

/**
 * AuthShell - centred card with the parking emblem, used by the signed-out pages.
 * The signed-out pages have no navbar, so the theme toggle sits in the corner here.
 */
const AuthShell = ({ title, subtitle, children }) => (
  <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4 py-12">
    {/* Ambient cyan and blue glow */}
    <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-cyan-500/10 blur-[100px]" />
    <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-blue-600/10 blur-[100px]" />
    <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[450px] w-[450px] rounded-full bg-primary-600/5 blur-[120px]" />

    <ThemeToggle className="absolute right-4 top-4 z-20" />

    <Card3D className="relative z-10 w-full max-w-md border-contrast/10 shadow-3d-lg" elevation="lg">
      <div className="mb-6 text-center">
        {/* Brand mark: fixed colours so it looks the same in both themes */}
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#06B6D4] shadow-[0_10px_25px_-5px_rgba(34,211,238,0.4),inset_0_1px_1px_rgba(255,255,255,0.4)] border border-[#67E8F9]/30">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#04070E]/40 backdrop-blur-xs border border-white/20">
            <span className="text-2xl font-black tracking-wider text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">P</span>
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-text-main">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-text-secondary">{subtitle}</p>}
      </div>
      {children}
    </Card3D>
  </div>
);

AuthShell.propTypes = {
  title: PropTypes.node.isRequired,
  subtitle: PropTypes.node,
  children: PropTypes.node
};

export default AuthShell;
