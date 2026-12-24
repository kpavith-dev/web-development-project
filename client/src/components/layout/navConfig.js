import {
  FaHome,
  FaCalendarAlt,
  FaMapMarkedAlt,
  FaParking,
  FaShieldAlt,
  FaChartBar,
  FaUser,
  FaUsers,
  FaCarSide
} from 'react-icons/fa';

// Navigation entries and which roles can see them (route guards live in App.jsx).
export const navItems = [
  { label: 'Dashboard', path: '/dashboard', icon: FaHome },
  { label: 'Reservations', path: '/reservations', icon: FaCalendarAlt },
  { label: 'Areas', path: '/areas', icon: FaMapMarkedAlt },
  { label: 'Slots', path: '/slots', icon: FaParking },
  { label: 'Security', path: '/security', icon: FaShieldAlt },
  { label: 'Reports', path: '/reports', icon: FaChartBar },
  { label: 'Users', path: '/users', icon: FaUsers },
  { label: 'Vehicles', path: '/vehicles', icon: FaCarSide },
  { label: 'Profile', path: '/profile', icon: FaUser }
];

export const roleNavMap = {
  student: ['/dashboard', '/reservations', '/profile'],
  lecturer: ['/dashboard', '/reservations', '/profile'],
  staff: ['/dashboard', '/reservations', '/profile'],
  security: ['/dashboard', '/security', '/profile'],
  admin: ['/dashboard', '/reservations', '/areas', '/slots', '/security', '/reports', '/users', '/vehicles', '/profile']
};
