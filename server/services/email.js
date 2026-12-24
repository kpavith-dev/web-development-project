import nodemailer from 'nodemailer';

const getTransport = () => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_PORT || !process.env.SMTP_FROM) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER && process.env.SMTP_PASS ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
  });
};

// Links point at the React client, which calls the API. CLIENT_URL is required in production.
const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');

export const verificationLink = (token) => `${clientUrl()}/verify-email/${encodeURIComponent(token)}`;

export const sendPasswordResetEmail = async ({ email, token }) => {
  const transport = getTransport();
  if (!transport) return false;
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: 'Reset your Smart Campus Parking password',
    text: `Use this link to reset your password: ${clientUrl()}/reset-password?token=${encodeURIComponent(token)}. It expires in one hour.`
  });
  return true;
};

export const sendVerificationEmail = async ({ email, name, token }) => {
  const link = verificationLink(token);
  const transport = getTransport();
  if (!transport) {
    // Without SMTP a local developer could never finish signing up, so print the link
    // to the console. Only in development: links are credentials and must not reach logs elsewhere.
    if (process.env.NODE_ENV === 'development') {
      console.info(`[email] SMTP is not configured. Verification link for ${email}: ${link}`);
    }
    return false;
  }
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: 'Verify your Smart Campus Parking email address',
    text: [
      `Hi ${name || 'there'},`,
      '',
      'Confirm your email address to finish setting up your Smart Campus Parking account:',
      link,
      '',
      'The link expires in 24 hours. If you did not create an account, you can ignore this email.'
    ].join('\n')
  });
  return true;
};
