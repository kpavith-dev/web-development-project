import dotenv from 'dotenv';
import mongoose from 'mongoose';
import http from 'http';
import { initializeSocket } from './socket.js';
import { processReservationLifecycle } from './services/reservationLifecycle.js';
import { logger } from './utils/logger.js';
import validateEnvironment from './utils/validateEnv.js';
import { createApp } from './app.js';
import { checkTransactionSupport, recordTransactionSupport, transactionSupportProblem } from './utils/mongoTransactions.js';

dotenv.config();
try { validateEnvironment(); } catch (error) { console.error('Environment validation failed:', error.message); process.exit(1); }
mongoose.set('strictQuery', false);
const app = createApp();
const httpServer = http.createServer(app);
const PORT = process.env.PORT || 5000;

const printBlock = (lines) => console.error(['', '='.repeat(78), ...lines, '='.repeat(78), ''].join('\n'));

// Bookings and check-in/check-out need transactions. Say so loudly at startup instead of
// letting the first booking fail; requests that need a transaction answer 503 meanwhile.
const reportTransactionSupport = async () => {
  try {
    const topology = await checkTransactionSupport(mongoose.connection.db);
    recordTransactionSupport(topology);
    const problem = transactionSupportProblem(topology);
    if (problem.length) printBlock(problem);
    else console.log(topology.kind === 'sharded' ? 'MongoDB sharded cluster: transactions available' : `MongoDB replica set "${topology.setName}": transactions available`);
  } catch (error) {
    console.warn('Could not check MongoDB transaction support:', error.message);
  }
};

const connectDatabase = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log('MongoDB connected');
  } catch (error) {
    printBlock([
      `MongoDB connection failed: ${error.message}`,
      'The server keeps running for a preview without data; API routes that need the database answer 503.',
      'Check that MongoDB is running and that MONGO_URI in server/.env points at it. For a local database:',
      '  docker compose -f docker-compose.dev.yml up -d --wait     (see "Database" in the README)',
      'If MONGO_URI names a replica set that was never initialised, run  mongosh --eval "rs.initiate()"  once.'
    ]);
    return false;
  }
  await reportTransactionSupport();
  return true;
};

connectDatabase().then(() => {
  initializeSocket(httpServer);
  processReservationLifecycle().catch((error) => logger.error('Reservation lifecycle failed', error));
  setInterval(() => processReservationLifecycle().catch((error) => logger.error('Reservation lifecycle failed', error)), 60 * 1000);
  httpServer.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));
}).catch((error) => { console.error('Server startup failed:', error); process.exit(1); });
