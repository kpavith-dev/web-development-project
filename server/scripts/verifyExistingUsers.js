// One-off upgrade step for databases created before email verification existed.
// Those accounts never received a verification link, so they could no longer sign in.
// Accounts registered since (which carry a pending verification token) are left alone.
//
//   npm run migrate:verify-existing-users -- --dry-run   # report only
//   npm run migrate:verify-existing-users                # apply
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';

export const PRE_VERIFICATION_FILTER = { isVerified: { $ne: true }, emailVerificationToken: { $exists: false } };

export const markExistingUsersVerified = async ({ dryRun = false } = {}) => {
  if (dryRun) return { matched: await User.countDocuments(PRE_VERIFICATION_FILTER), modified: 0 };
  const result = await User.updateMany(PRE_VERIFICATION_FILTER, { $set: { isVerified: true } });
  return { matched: result.matchedCount, modified: result.modifiedCount };
};

const run = async () => {
  dotenv.config();
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set.');
  const dryRun = process.argv.includes('--dry-run');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const { matched, modified } = await markExistingUsersVerified({ dryRun });
    console.log(dryRun
      ? `Dry run: ${matched} existing account(s) would be marked as verified.`
      : `Marked ${modified} existing account(s) as verified.`);
  } finally {
    await mongoose.disconnect();
  }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
