import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FaCheckCircle, FaEnvelope, FaExclamationTriangle } from 'react-icons/fa';
import api from '../services/api';
import { AuthShell, Input, ResendVerificationButton } from '../components';

// A link can be redeemed only once, so share one request per token. Otherwise React's
// development double-mount would send a second request that fails as "already used".
const pendingVerifications = new Map();
const verifyOnce = (token) => {
  if (!pendingVerifications.has(token)) {
    pendingVerifications.set(token, api.get(`/auth/verify-email/${encodeURIComponent(token)}`).then(
      ({ data }) => ({ ok: true, message: data.message, email: data.data?.email }),
      (error) => ({ ok: false, message: error.response?.data?.message || 'We could not verify your email. Please try again.' })
    ));
  }
  return pendingVerifications.get(token);
};

const linkClass = 'font-medium text-cyan-400 hover:text-cyan-300 hover:underline transition-colors';

const VerifyEmailPage = () => {
  const { token } = useParams();
  const [result, setResult] = useState(null);
  const [email, setEmail] = useState('');

  useEffect(() => {
    let active = true;
    verifyOnce(token).then((outcome) => {
      if (active) setResult(outcome);
    });
    return () => {
      active = false;
    };
  }, [token]);

  if (!result) {
    return (
      <AuthShell title="Verifying your email" subtitle="This only takes a moment.">
        <p role="status" aria-live="polite" className="text-center text-sm text-text-secondary">Checking your link…</p>
      </AuthShell>
    );
  }

  if (result.ok) {
    return (
      <AuthShell title="Email verified" subtitle="Your account is ready to use.">
        <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <FaCheckCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <p>{result.message}</p>
        </div>
        <Link
          to="/login"
          state={{ email: result.email }}
          className="mt-5 flex w-full items-center justify-center rounded-xl border border-cyan-300/30 bg-gradient-primary px-6 py-3.5 text-base font-medium text-white shadow-3d-sm transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          Continue to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Link not valid" subtitle="Verification links work once and expire after 24 hours.">
      <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
        <FaExclamationTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <p>{result.message}</p>
      </div>
      <div className="mt-5 space-y-3">
        <p className="text-sm text-text-secondary">Already verified? Just sign in. Otherwise, we can email you a new link:</p>
        <Input
          type="email"
          autoComplete="email"
          placeholder="Email"
          aria-label="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          leftIcon={<FaEnvelope className="text-text-muted" />}
        />
        <ResendVerificationButton email={email} />
      </div>
      <p className="mt-5 text-center text-sm">
        <Link to="/login" className={linkClass}>Back to sign in</Link>
      </p>
    </AuthShell>
  );
};

export default VerifyEmailPage;
