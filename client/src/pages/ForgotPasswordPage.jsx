import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaEnvelope, FaPaperPlane } from 'react-icons/fa';
import { toast } from 'react-toastify';
import api from '../services/api';
import { AuthShell, Input, Button, Badge } from '../components';

const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to request a reset link.');
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell title="Reset your password" subtitle="Enter your email and we'll send a reset link if an eligible account exists.">
      {sent ? (
        <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-5 shadow-[0_0_20px_-3px_rgba(16,185,129,0.25)] backdrop-blur-sm animate-fadeIn">
          <div className="mb-2">
            <Badge variant="success" dot size="sm">
              Request Sent
            </Badge>
          </div>
          <p className="text-sm font-medium leading-relaxed text-emerald-200">
            If an account exists for that email, a reset link has been sent.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder="Email address"
            aria-label="Email address"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            leftIcon={<FaEnvelope className="text-text-muted" />}
          />
          <Button
            type="submit"
            fullWidth
            variant="primary"
            size="lg"
            disabled={sending}
            loading={sending}
            loadingText="Sending…"
            leftIcon={<FaPaperPlane />}
          >
            Send reset link
          </Button>
        </form>
      )}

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

export default ForgotPasswordPage;
