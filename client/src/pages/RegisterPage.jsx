import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaUserPlus, FaUser, FaEnvelope, FaLock, FaEye, FaEyeSlash, FaUserTag } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';
import { AuthShell, Card3D, Input, Select, Button, ResendVerificationButton } from '../components';

const RegisterPage = () => {
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'student' });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Set after a successful registration: { email, emailSent }.
  const [registered, setRegistered] = useState(null);
  const { register } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password.length < 6 || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(form.password)) {
      return toast.error('Password must contain at least 6 characters, including uppercase, lowercase and a number.');
    }
    setSubmitting(true);
    try {
      const response = await register(form);
      toast.success(response.message || 'Registration successful');
      setRegistered({
        email: response.data?.user?.email || form.email,
        emailSent: response.data?.verificationEmailSent !== false
      });
    } catch (error) {
      const backendErrors = error.response?.data?.errors;
      if (Array.isArray(backendErrors) && backendErrors.length > 0) {
        backendErrors.forEach((err) => {
          const msg = typeof err === 'string' ? err : err?.message || err?.msg;
          if (msg) toast.error(msg);
        });
      } else {
        toast.error(error.response?.data?.message || 'Unable to create your account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (registered) {
    return (
      <AuthShell title="Check your email" subtitle="One more step before you can sign in.">
        <div role="status" className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-4 text-sm text-text-main">
          {registered.emailSent ? (
            <p>
              We sent a verification link to <strong className="break-all">{registered.email}</strong>. Open it within 24 hours to activate your account.
            </p>
          ) : (
            <p>
              Your account was created, but we could not send the verification email to <strong className="break-all">{registered.email}</strong> just now. Use the button below to try again.
            </p>
          )}
        </div>
        <div className="mt-5 space-y-3">
          <ResendVerificationButton email={registered.email} />
          <p className="text-center text-xs text-text-muted">Can&apos;t find the email? Check your spam folder.</p>
        </div>
        <p className="mt-5 text-center text-sm">
          <Link className="font-medium text-cyan-400 hover:text-cyan-300 hover:underline transition-colors" to="/login">
            Back to sign in
          </Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080D1A] px-4 py-12">
      {/* Ambient cyan and blue glow */}
      <div className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-cyan-500/10 blur-[100px]" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-blue-600/10 blur-[100px]" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[450px] w-[450px] rounded-full bg-primary-600/5 blur-[120px]" />

      <Card3D className="relative z-10 w-full max-w-md border-white/10 shadow-3d-lg" elevation="lg">
        {/* Glowing Campus Parking Emblem & Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 shadow-[0_10px_25px_-5px_rgba(34,211,238,0.4),inset_0_1px_1px_rgba(255,255,255,0.4)] border border-cyan-300/30">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-canvas-deep/40 backdrop-blur-xs border border-white/20">
              <span className="text-2xl font-black tracking-wider text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                P
              </span>
            </div>
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-text-main">Create Account</h1>
          <p className="mt-2 text-sm text-text-secondary">Join the university parking system.</p>
        </div>

        {/* Registration Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            required
            autoComplete="name"
            placeholder="Full Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            leftIcon={<FaUser className="text-text-muted" />}
          />
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            leftIcon={<FaEnvelope className="text-text-muted" />}
          />
          <div>
            <Input
              type={showPassword ? 'text' : 'password'}
              required
              minLength="6"
              autoComplete="new-password"
              placeholder="Password (minimum 6 characters)"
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
            <p className="mt-1.5 text-xs text-text-muted">
              Password must contain at least 6 characters, including uppercase, lowercase and a number.
            </p>
          </div>
          <Select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            leftIcon={<FaUserTag className="text-text-muted" />}
            options={[
              { value: 'student', label: 'Student' },
              { value: 'staff', label: 'Staff' },
              { value: 'lecturer', label: 'Lecturer' },
            ]}
          />
          <Button
            type="submit"
            fullWidth
            variant="primary"
            size="lg"
            disabled={submitting}
            loading={submitting}
            loadingText="Creating Account..."
            leftIcon={<FaUserPlus />}
          >
            Register
          </Button>
        </form>

        {/* Footer Navigation */}
        <p className="mt-5 text-center text-sm text-text-secondary">
          Already have an account?{' '}
          <Link className="font-semibold text-cyan-400 hover:text-cyan-300 hover:underline transition-colors" to="/login">
            Sign In
          </Link>
        </p>
      </Card3D>
    </div>
  );
};

export default RegisterPage;
