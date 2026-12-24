import crypto from 'crypto';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', 'mongodb', 'mongo']);

const hostsOf = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i.exec(uri || '');
  if (!match) return [];
  return match[1].split(',').map((host) => host.replace(/^\[|\](?::\d+)?$/g, '').replace(/:\d+$/, '').toLowerCase());
};

/**
 * The seed script deletes every user, vehicle, reservation, area, and slot.
 * Refuse to run it anywhere that could hold real data.
 */
export const assertSafeToSeed = (env = process.env) => {
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is "production". The seed script wipes all data and must never run against production.');
  }
  if (!env.MONGO_URI) throw new Error('MONGO_URI is not set.');
  const isSrv = /^mongodb\+srv:/i.test(env.MONGO_URI);
  const remote = isSrv || hostsOf(env.MONGO_URI).some((host) => !LOCAL_HOSTS.has(host));
  if (remote && env.ALLOW_REMOTE_SEED !== 'true') {
    throw new Error('Refusing to seed a non-local database. If this is a disposable development database, re-run with ALLOW_REMOTE_SEED=true.');
  }
};

/**
 * Seeding replaces data. Unless --reset is given, only seed a database with no accounts, parking
 * areas, or reservations yet, so running the command again (or against the wrong local database)
 * cannot silently wipe someone's work. existing maps a label to a document count.
 */
export const assertEmptyOrResetConfirmed = ({ existing, reset }) => {
  const present = Object.entries(existing).filter(([, count]) => count > 0);
  if (!present.length || reset) return;
  const summary = present.map(([label, count]) => `${count} ${label}`).join(', ');
  throw new Error(`Refusing to seed: this database already holds ${summary}. Seeding deletes them. If the database is disposable, re-run with: npm run seed -- --reset`);
};

const STRONG_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,}$/;

/**
 * Demo account password: SEED_PASSWORD when provided (must be strong), otherwise a random
 * one generated per run, so no well-known default credential ever exists.
 */
export const resolveSeedPassword = (env = process.env) => {
  if (env.SEED_PASSWORD) {
    if (!STRONG_PASSWORD.test(env.SEED_PASSWORD)) {
      throw new Error('SEED_PASSWORD must be at least 10 characters and include upper-case, lower-case, and a number.');
    }
    return { password: env.SEED_PASSWORD, generated: false };
  }
  return { password: `Seed-${crypto.randomBytes(9).toString('base64url')}1a`, generated: true };
};
