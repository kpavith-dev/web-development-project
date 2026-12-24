/*
 * Reservations and security check-in/check-out use MongoDB multi-document transactions so
 * that overlap checks, slot state, logs, and notifications commit together. Transactions only
 * work on a replica set (Atlas, Docker Compose, or a local single-node replica set) or a
 * sharded cluster. A standalone mongod rejects them, and the app never falls back to writing
 * without one.
 */

// What a standalone server answers inside a transaction. A read gets the server's own message
// (code 20, IllegalOperation). A write gets the Node driver's rewording of the same error, which
// suggests retryWrites=false; that would not make transactions work, so it is reported the same way.
const UNSUPPORTED_MESSAGE = /Transaction numbers are only allowed on a replica set member or mongos|does not support retryable writes/i;

export const TRANSACTIONS_REQUIRED_MESSAGE = 'MongoDB transactions are unavailable: the database must run as a replica set. See "Database" in the README.';

export const isTransactionUnsupportedError = (error) => Boolean(error && UNSUPPORTED_MESSAGE.test(error.message || ''));

/** Classifies a `hello` reply. */
export const describeTopology = (hello = {}) => {
  if (hello.msg === 'isdbgrid') return { kind: 'sharded', transactions: true, writablePrimary: true };
  if (hello.setName) {
    return { kind: 'replica-set', setName: hello.setName, transactions: true, writablePrimary: Boolean(hello.isWritablePrimary ?? hello.ismaster) };
  }
  return { kind: 'standalone', transactions: false, writablePrimary: Boolean(hello.isWritablePrimary ?? hello.ismaster) };
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * Reports whether the connected server supports transactions. For a replica set it also waits
 * (up to timeoutMs) for a writable primary, because a single-node replica set that has just
 * started needs a few seconds to elect itself.
 */
export const checkTransactionSupport = async (db, { timeoutMs = 30000, intervalMs = 500 } = {}) => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const topology = describeTopology(await db.admin().command({ hello: 1 }));
    if (!topology.transactions || topology.writablePrimary || Date.now() >= deadline) return topology;
    await wait(intervalMs);
  }
};

/** Startup/CLI diagnostic for a topology that cannot run the booking workflow. Empty when fine. */
export const transactionSupportProblem = (topology) => {
  if (topology.transactions && topology.writablePrimary) return [];
  if (topology.kind === 'replica-set') {
    return [
      `MongoDB replica set "${topology.setName}" has no writable primary yet, so bookings and check-ins will fail until it has one.`,
      'Check it with: mongosh "<your MONGO_URI>" --eval "rs.status().members.map(m => m.stateStr)"',
      'A brand-new local replica set must be initialised once with rs.initiate(). docker-compose.dev.yml does this automatically.'
    ];
  }
  return [
    'MongoDB is running as a standalone server. Reservations and security check-in/check-out need',
    'multi-document transactions, which only a replica set provides, so those requests will answer 503.',
    'Fix it with one of these (details under "Database" in the README):',
    '  1. Docker:  docker compose -f docker-compose.dev.yml up -d --wait',
    '             MONGO_URI=mongodb://127.0.0.1:27020/smart-campus-parking?replicaSet=rs0',
    '  2. An installed MongoDB: set "replication: replSetName: rs0" in mongod.cfg (or start mongod with',
    '     --replSet rs0), restart it, run  mongosh --eval "rs.initiate()"  once, and add ?replicaSet=rs0 to MONGO_URI.',
    '  3. MongoDB Atlas (always a replica set).',
    'Then run  npm run db:check  in server/ to confirm.'
  ];
};

// Last result of the startup check, reported by /api/health.
let lastKnownSupport = 'unknown';
export const recordTransactionSupport = (topology) => {
  lastKnownSupport = topology ? (topology.transactions && topology.writablePrimary ? 'supported' : 'unavailable') : 'unknown';
};
export const transactionSupportStatus = () => lastKnownSupport;
