// Checks that MONGO_URI is reachable and can run the transactions that bookings and
// check-in/check-out need. Waits up to 30 seconds for a replica set to elect a primary.
// Usage (in server/):  npm run db:check      Exit code 0 means ready. Reads only; writes nothing.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { checkTransactionSupport, transactionSupportProblem } from '../utils/mongoTransactions.js';

dotenv.config();

// host[:port]/database, without credentials or options.
const describeTarget = (uri) => uri.replace(/^mongodb(\+srv)?:\/\/([^@/]*@)?/, '').split('?')[0];

const main = async () => {
  const uri = process.env.MONGO_URI?.trim();
  if (!uri) {
    console.error('MONGO_URI is not set. Copy server/.env.example to server/.env first.');
    return 1;
  }
  const target = describeTarget(uri);
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  } catch (error) {
    console.error(`Cannot connect to ${target}: ${error.message}`);
    console.error('Is MongoDB running? For the bundled local replica set: docker compose -f docker-compose.dev.yml up -d --wait');
    console.error('If MONGO_URI names a replica set that was never initialised, run  mongosh --eval "rs.initiate()"  once.');
    return 1;
  }
  try {
    const topology = await checkTransactionSupport(mongoose.connection.db, { timeoutMs: 30000 });
    const problem = transactionSupportProblem(topology);
    if (problem.length) {
      console.error(`${target}:`);
      console.error(problem.join('\n'));
      return 1;
    }
    const kind = topology.kind === 'sharded' ? 'a sharded cluster' : `replica set "${topology.setName}" with a writable primary`;
    console.log(`OK: ${target} is ${kind}. Reservations and check-in/check-out can use transactions.`);
    return 0;
  } finally {
    await mongoose.disconnect();
  }
};

main().then((code) => process.exit(code), (error) => {
  console.error(`Database check failed: ${error.message}`);
  process.exit(1);
});
