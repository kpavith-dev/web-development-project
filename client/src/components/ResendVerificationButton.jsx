import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FaPaperPlane } from 'react-icons/fa';
import { toast } from 'react-toastify';
import api from '../services/api';
import Button from './Button';

// Matches the server's per-account cooldown, so a second click would not send anything anyway.
const COOLDOWN_SECONDS = 60;

/**
 * Asks the server to email a fresh verification link to `email`.
 * The server answers the same way for every address, so the toast is deliberately generic.
 */
const ResendVerificationButton = ({ email, variant = 'outline', fullWidth = true, className = '' }) => {
  const [sending, setSending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const resend = async () => {
    if (!email?.trim()) {
      toast.error('Enter the email address you registered with.');
      return;
    }
    setSending(true);
    try {
      const { data } = await api.post('/auth/resend-verification', { email: email.trim() });
      toast.success(data.message || 'If that account still needs verification, a new link has been sent.');
      setSecondsLeft(COOLDOWN_SECONDS);
    } catch (error) {
      const firstError = error.response?.data?.errors?.[0]?.message;
      toast.error(firstError || error.response?.data?.message || 'Unable to send a new verification email.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Button
      variant={variant}
      fullWidth={fullWidth}
      className={className}
      onClick={resend}
      disabled={secondsLeft > 0}
      loading={sending}
      loadingText="Sending…"
      leftIcon={<FaPaperPlane />}
    >
      {secondsLeft > 0 ? `Email sent — resend in ${secondsLeft}s` : 'Resend verification email'}
    </Button>
  );
};

ResendVerificationButton.propTypes = {
  email: PropTypes.string,
  variant: PropTypes.string,
  fullWidth: PropTypes.bool,
  className: PropTypes.string
};

export default ResendVerificationButton;
