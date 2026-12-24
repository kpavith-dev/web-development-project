import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import MainLayout from './layouts/MainLayout';
import LoginPage from './pages/LoginPage';
import { useAuth } from './context/AuthContext';
import { useTheme } from './context/ThemeContext';

// Pages are code-split so each role only downloads the screens it opens.
// LoginPage stays in the main bundle because it is the first screen most visitors see.
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ReservationsPage = lazy(() => import('./pages/ReservationsPage'));
const AreasPage = lazy(() => import('./pages/AreasPage'));
const SlotsPage = lazy(() => import('./pages/SlotsPage'));
const SecurityPage = lazy(() => import('./pages/SecurityPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const VehiclesPage = lazy(() => import('./pages/VehiclesPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));

const PageFallback = () => (
  <div role="status" aria-live="polite" className="flex min-h-[40vh] items-center justify-center text-sm text-text-secondary">
    Loading…
  </div>
);

const App = () => {
  const { user } = useAuth();
  const { theme } = useTheme();
  const protectedPage = (page, roles) => (user && (!roles || roles.includes(user.role)) ? <MainLayout>{page}</MainLayout> : <Navigate to={user ? '/dashboard' : '/login'} replace />);

  return (
    <>
      <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />
        <Route path="/register" element={user ? <Navigate to="/dashboard" replace /> : <RegisterPage />} />
        <Route path="/forgot-password" element={user ? <Navigate to="/dashboard" replace /> : <ForgotPasswordPage />} />
        <Route path="/reset-password" element={user ? <Navigate to="/dashboard" replace /> : <ResetPasswordPage />} />
        {/* Not redirected when signed in: the link may belong to a different account. */}
        <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={protectedPage(<DashboardPage />)} />
        <Route path="/reservations" element={protectedPage(<ReservationsPage />)} />
        <Route path="/areas" element={protectedPage(<AreasPage />, ['admin'])} />
        <Route path="/slots" element={protectedPage(<SlotsPage />, ['admin'])} />
        <Route path="/security" element={protectedPage(<SecurityPage />, ['security', 'admin'])} />
        <Route path="/reports" element={protectedPage(<ReportsPage />, ['admin'])} />
        <Route path="/profile" element={protectedPage(<ProfilePage />)} />
        <Route path="/users" element={protectedPage(<UsersPage />, ['admin'])} />
        <Route path="/vehicles" element={protectedPage(<VehiclesPage />, ['admin'])} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      <ToastContainer position="top-right" theme={theme} />
    </>
  );
};

export default App;
