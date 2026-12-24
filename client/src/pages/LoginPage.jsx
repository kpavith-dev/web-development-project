import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FaSignInAlt, FaEnvelope, FaLock, FaEye, FaEyeSlash } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';
import { AuthShell, Input, Button, ResendVerificationButton } from '../components';

const LoginPage = () => {
  const location = useLocation();
  // The verify-email page passes the address along so the user only types a password.
  const [form, setForm] = useState({ email: location.state?.email || '', password: '' });
  // Set when the password was right but the email address is not verified yet.
  const [unverified, setUnverified] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const response = await login(form);
      toast.success(response.message || 'Login successful');
      navigate('/dashboard', { replace: true });
    } catch (error) {
      if (error.response?.data?.code === 'EMAIL_NOT_VERIFIED') {
        setUnverified({ email: form.email, message: error.response.data.message });
      } else {
        setUnverified(null);
        toast.error(error.response?.data?.message || 'Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Welcome Back" subtitle="Sign in to manage your parking reservations.">
      {unverified && (
        <div role="alert" className="mb-5 space-y-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          <p className="font-semibold text-amber-200">Verify your email to sign in</p>
          <p>{unverified.message}</p>
          <ResendVerificationButton email={unverified.email} />
        </div>
      )}

      {/* Login Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          type="email"
          required
          autoComplete="email"
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          leftIcon={<FaEnvelope className="text-text-muted" />}
        />
        <Input
          type={showPassword ? 'text' : 'password'}
          required
          minLength="6"
          autoComplete="current-password"
          placeholder="Password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          leftIcon={<FaLock className="text-text-muted" />}
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="p-1 text-text-muted hover:text-text-main focus:outline-none transition-colors"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <FaEyeSlash className="h-4 w-4" /> : <FaEye className="h-4 w-4" />}
            </button>
          }
        />
        <Button
          type="submit"
          fullWidth
          variant="primary"
          size="lg"
          disabled={submitting}
          loading={submitting}
          loadingText="Signing In..."
          leftIcon={<FaSignInAlt />}
        >
          Sign In
        </Button>
      </form>

      {/* Footer Navigation */}
      <p className="mt-5 text-center text-sm text-text-secondary">
        Don&apos;t have an account?{' '}
        <Link className="font-semibold text-cyan-400 hover:text-cyan-300 hover:underline transition-colors" to="/register">
          Register
        </Link>
      </p>
      <p className="mt-3 text-center text-sm">
        <Link className="font-medium text-cyan-400 hover:text-cyan-300 hover:underline transition-colors" to="/forgot-password">
          Forgot password?
        </Link>
      </p>
    </AuthShell>
  );
};

export default LoginPage;
