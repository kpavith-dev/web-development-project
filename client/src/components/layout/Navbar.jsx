import { FaBars, FaBell, FaSignOutAlt } from 'react-icons/fa';
import NotificationDropdown from './NotificationDropdown';
import Badge from '../Badge';
import ThemeToggle from '../ThemeToggle';
import PropTypes from 'prop-types';
import { userShape, notificationShape } from '../../utils/propShapes';

/**
 * Navbar - Premium 3D Dark SaaS Top Navigation Bar
 *
 * Provides responsive control center branding, active user pill,
 * real-time notification trigger with badge indicators, and sign-out action.
 */
const Navbar = ({
  user,
  logout,
  onOpenMobileMenu,
  notifications = [],
  showNotifications,
  setShowNotifications,
  markAllRead,
  markRead,
}) => {
  return (
    <header className="relative mb-6 flex items-center justify-between gap-4 rounded-2xl border border-contrast/[0.08] bg-panel/85 px-4 py-3.5 shadow-3d-sm backdrop-blur-xl sm:px-6">
      {/* Top subtle inner bevel highlight */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/25 to-transparent" />

      {/* Left: Mobile Toggle & Page Header */}
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        <button
          type="button"
          aria-label="Open menu"
          onClick={onOpenMobileMenu}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-contrast/10 bg-contrast/[0.03] text-slate-300 shadow-3d-sm transition-all duration-200 hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-300 active:scale-95 lg:hidden"
        >
          <FaBars className="h-4 w-4" />
        </button>

        {/* Below 640px there is no room for the title next to the controls; the sidebar shows the brand. */}
        <div className="hidden min-w-0 sm:block">
          <h2 className="truncate text-base sm:text-xl font-bold tracking-tight text-text-main flex items-center gap-2">
            <span>Campus Parking Control Center</span>
          </h2>
          <p className="hidden sm:block text-xs text-slate-400 truncate mt-0.5">
            Manage reservations, slots, and analytics in one place.
          </p>
        </div>
      </div>

      {/* Right: User Chip, Notifications, Sign Out */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* User Status Chip (avatar only on phones, so the controls beside it stay on screen) */}
        <div className="flex items-center gap-2 rounded-full border border-contrast/10 bg-secondary/80 px-1.5 py-1.5 shadow-3d-sm backdrop-blur-md sm:px-3.5" title={user?.name || 'User'}>
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-primary text-xs font-bold text-white shadow-glow-cyan-sm">
            {(user?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <span className="sr-only sm:not-sr-only sm:max-w-[12rem] sm:truncate text-xs sm:text-sm font-medium capitalize text-cyan-300">
            {user?.name || 'User'}
          </span>
          <Badge variant="cyan" size="sm" className="hidden md:inline-flex capitalize">
            {user?.role || 'student'}
          </Badge>
        </div>

        <ThemeToggle />

        {/* Notifications Popover Controller */}
        <div className="relative">
          <button
            type="button"
            aria-label="Notifications"
            onClick={() => setShowNotifications((prev) => !prev)}
            className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition-all duration-200 shadow-3d-sm active:scale-95 ${
              showNotifications
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 shadow-glow-cyan-sm'
                : 'border-contrast/10 bg-contrast/[0.03] text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-300'
            }`}
          >
            <FaBell className="h-4 w-4" />
            {notifications.some((notification) => !notification.isRead) && (
              <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3 items-center justify-center">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
              </span>
            )}
          </button>

          <NotificationDropdown
            isOpen={showNotifications}
            onClose={() => setShowNotifications(false)}
            notifications={notifications}
            markAllRead={markAllRead}
            markRead={markRead}
          />
        </div>

        {/* Sign Out Button */}
        <button
          type="button"
          onClick={logout}
          className="flex h-10 items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 sm:h-auto sm:px-3.5 sm:py-2 text-xs sm:text-sm font-medium text-rose-300 shadow-3d-sm transition-all duration-200 hover:border-rose-500/50 hover:bg-rose-500/20 hover:text-rose-200 hover:shadow-[0_0_15px_-3px_rgba(244,63,94,0.35)] active:scale-95"
        >
          <FaSignOutAlt className="h-3.5 w-3.5" aria-hidden="true" />
          {/* Icon-only on phones; the text stays available to screen readers. */}
          <span className="sr-only sm:not-sr-only">Sign out</span>
        </button>
      </div>
    </header>
  );
};

Navbar.propTypes = {
  user: userShape,
  logout: PropTypes.func.isRequired,
  onOpenMobileMenu: PropTypes.func,
  notifications: PropTypes.arrayOf(notificationShape),
  showNotifications: PropTypes.bool,
  setShowNotifications: PropTypes.func,
  markAllRead: PropTypes.func,
  markRead: PropTypes.func
};

export default Navbar;

