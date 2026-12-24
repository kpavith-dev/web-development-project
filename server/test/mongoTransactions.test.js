import { describe, expect, test } from 'vitest';
import {
  checkTransactionSupport,
  describeTopology,
  isTransactionUnsupportedError,
  transactionSupportProblem
} from '../utils/mongoTransactions.js';

const fakeDb = (replies) => {
  const calls = [];
  return {
    calls,
    admin: () => ({ command: async (command) => { calls.push(command); return replies[Math.min(calls.length - 1, replies.length - 1)]; } })
  };
};

describe('MongoDB transaction support detection', () => {
  test('classifies standalone, replica set, and sharded topologies', () => {
    expect(describeTopology({ isWritablePrimary: true })).toMatchObject({ kind: 'standalone', transactions: false });
    expect(describeTopology({ setName: 'rs0', isWritablePrimary: true })).toMatchObject({ kind: 'replica-set', setName: 'rs0', transactions: true, writablePrimary: true });
    expect(describeTopology({ setName: 'rs0', isWritablePrimary: false, secondary: true })).toMatchObject({ kind: 'replica-set', writablePrimary: false });
    expect(describeTopology({ msg: 'isdbgrid' })).toMatchObject({ kind: 'sharded', transactions: true });
  });

  test('recognises only the "transactions not supported" server error', () => {
    expect(isTransactionUnsupportedError(Object.assign(new Error('Transaction numbers are only allowed on a replica set member or mongos'), { code: 20 }))).toBe(true);
    // The Node driver rewords the same error when the first operation in the transaction is a write.
    expect(isTransactionUnsupportedError(new Error('This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.'))).toBe(true);
    // A write conflict between concurrent transactions is not a configuration problem.
    expect(isTransactionUnsupportedError(new Error('WriteConflict error: this operation conflicted with another operation. Please retry your operation or multi-document transaction.'))).toBe(false);
    expect(isTransactionUnsupportedError(new Error('Check-in is only available during the reservation arrival window.'))).toBe(false);
    expect(isTransactionUnsupportedError(undefined)).toBe(false);
  });

  test('waits for a freshly started replica set to elect a writable primary', async () => {
    const db = fakeDb([{ setName: 'rs0', isWritablePrimary: false }, { setName: 'rs0', isWritablePrimary: false }, { setName: 'rs0', isWritablePrimary: true }]);
    const topology = await checkTransactionSupport(db, { timeoutMs: 5000, intervalMs: 1 });
    expect(topology).toMatchObject({ kind: 'replica-set', writablePrimary: true });
    expect(db.calls).toHaveLength(3);
    expect(transactionSupportProblem(topology)).toEqual([]);
  });

  test('does not wait on a standalone server and explains how to fix it', async () => {
    const db = fakeDb([{ isWritablePrimary: true }]);
    const topology = await checkTransactionSupport(db, { timeoutMs: 5000, intervalMs: 1 });
    expect(db.calls).toHaveLength(1);
    const problem = transactionSupportProblem(topology).join('\n');
    expect(problem).toMatch(/standalone/);
    expect(problem).toMatch(/docker compose -f docker-compose\.dev\.yml up -d --wait/);
    expect(problem).toMatch(/rs\.initiate\(\)/);
    expect(problem).toMatch(/npm run db:check/);
  });

  test('gives up waiting for a primary after the timeout and says why', async () => {
    const db = fakeDb([{ setName: 'rs0', isWritablePrimary: false }]);
    const topology = await checkTransactionSupport(db, { timeoutMs: 20, intervalMs: 5 });
    expect(topology.writablePrimary).toBe(false);
    expect(transactionSupportProblem(topology).join('\n')).toMatch(/no writable primary/);
  });
});
