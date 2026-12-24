import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FaLock, FaEye, FaEyeSlash, FaCheckCircle } from 'react-icons/fa';
import { toast } from 'react-toastify';
import api from '../services/api';
import { AuthShell, Input, Button } from '../components';

const ResetPasswordPage = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!params.get('token')) return toast.error('This reset link is invalid.');
    if (form.password.length < 6 || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(form.password)) {
      return toast.error('Password must contain at least 6 characters, including uppercase, lowercase and a number.');
    }
    if (form.password !== form.confirm) return toast.error('Passwords do not match.');
    setSaving(true);
    try {
      const { data } = await api.post('/auth/reset-password', { token: params.get('token'), password: form.password });
      toast.success(data.message || 'Password reset successful.');
      navigate('/login', { replace: true });
    } catch (error) {
      const backendErrors = error.response?.data?.errors;
      if (Array.isArray(backendErrors) && backendErrors.length > 0) {
        backendErrors.forEach((err) => {
          const msg = typeof err === 'string' ? err : err?.message || err?.msg;
          if (msg) toast.error(msg);
        });
      } else {
        toast.error(error.response?.data?.message || 'Unable to reset password.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell title="Choose a new password" subtitle="Create a new, strong password to secure your account.">
      {/* Reset Password Form */}
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Input
            type={showPassword ? 'text' : 'password'}
            required
            minLength="6"
            autoComplete="new-password"
            placeholder="New password"
            aria-label="New password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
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
          <p className="mt-1.5 text-xs text-text-muted">
            Password must contain at least 6 characters, including uppercase, lowercase and a number.
          </p>
        </div>

        <Input
          type={showConfirm ? 'text' : 'password'}
          required
          minLength="6"
          autoComplete="new-password"
          placeholder="Confirm new password"
          aria-label="Confirm new password"
          value={form.confirm}
          onChange={(event) => setForm({ ...form, confirm: event.target.value })}
          leftIcon={<FaLock className="text-text-muted" />}
          rightElement={
            <button
              type="button"
              onClick={() => setShowConfirm((prev) => !prev)}
              className="p-1 text-text-muted hover:text-text-main focus:outline-none transition-colors"
              aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
            >
              {showConfirm ? <FaEyeSlash className="h-4 w-4" /> : <FaEye className="h-4 w-4" />}
            </button>
          }
        />

        <Button
          type="submit"
          fullWidth
          variant="primary"
          size="lg"
          disabled={saving}
          loading={saving}
          loadingText="Saving…"
          leftIcon={<FaCheckCircle />}
        >
          Reset password
        </Button>
      </form>

      {/* Footer Navigation */}
      <p className="mt-5 text-center text-sm text-text-secondary">
        <Link
          to="/login"
          className="font-medium text-cyan-400 hover:text-cyan-300 hover:underline transition-colors"
        >
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export default ResetPasswordPage;
